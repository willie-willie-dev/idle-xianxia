"""把接口返回的图写成真正的 PNG。接口常给 JPEG，这里不把 JPEG 留在 .png 路径上。"""

import os
import struct
import subprocess
import zlib

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def save_png(raw: bytes, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    source = path + ".src"
    with open(source, "wb") as fh:
        fh.write(raw)
    try:
        subprocess.run(
            ["sips", "-s", "format", "png", source, "--out", path],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    finally:
        if os.path.isfile(source):
            os.remove(source)
    with open(path, "rb") as fh:
        magic = fh.read(8)
    if magic != PNG_MAGIC:
        raise RuntimeError("写出的文件不是 PNG")


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def _decode_png(path: str) -> tuple[int, int, list[bytearray]]:
    data = open(path, "rb").read()
    if data[:8] != PNG_MAGIC:
        raise RuntimeError("不是 PNG")
    pos = 8
    ihdr = None
    idat = b""
    while pos < len(data):
        size = struct.unpack(">I", data[pos : pos + 4])[0]
        tag = data[pos + 4 : pos + 8]
        body = data[pos + 8 : pos + 8 + size]
        pos += 12 + size
        if tag == b"IHDR":
            ihdr = body
        elif tag == b"IDAT":
            idat += body
        elif tag == b"IEND":
            break
    width, height, bit, color, interlace, _comp, _filt = struct.unpack(">IIBBBBB", ihdr)
    if bit != 8 or color not in (2, 6) or interlace != 0:
        raise RuntimeError("只处理 8 位非交错的 RGB PNG")
    bpp = 3 if color == 2 else 4
    raw = zlib.decompress(idat)
    stride = width * bpp
    rows: list[bytearray] = []
    index = 0
    prev = bytearray(stride)

    def paeth(left: int, up: int, up_left: int) -> int:
        guess = left + up - up_left
        la, ua, ula = abs(guess - left), abs(guess - up), abs(guess - up_left)
        if la <= ua and la <= ula:
            return left
        return up if ua <= ula else up_left

    for _y in range(height):
        filt = raw[index]
        index += 1
        row = bytearray(raw[index : index + stride])
        index += stride
        if filt == 1:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + left) & 255
        elif filt == 2:
            for x in range(stride):
                row[x] = (row[x] + prev[x]) & 255
        elif filt == 3:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + ((left + prev[x]) // 2)) & 255
        elif filt == 4:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                up_left = prev[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + paeth(left, prev[x], up_left)) & 255
        elif filt != 0:
            raise RuntimeError("不认识的 PNG 滤镜")
        rgba = bytearray(width * 4)
        for i in range(width):
            src = i * bpp
            rgba[i * 4] = row[src]
            rgba[i * 4 + 1] = row[src + 1]
            rgba[i * 4 + 2] = row[src + 2]
            rgba[i * 4 + 3] = row[src + 3] if bpp == 4 else 255
        rows.append(rgba)
        prev = row
    return width, height, rows


def _write_rgba(path: str, width: int, height: int, rows: list[bytearray]) -> None:
    packed = b"".join(b"\x00" + bytes(row) for row in rows)
    ihdr_out = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = PNG_MAGIC + _png_chunk(b"IHDR", ihdr_out) + _png_chunk(b"IDAT", zlib.compress(packed, 9)) + _png_chunk(b"IEND", b"")
    with open(path, "wb") as fh:
        fh.write(png)


def knock_edge_white(path: str, tol: int = 28) -> None:
    """从四边把连成一片的近白底抠成透明。物体内部的白不跟着掉。"""
    width, height, rows = _decode_png(path)
    floor = 255 - tol
    seen = bytearray(width * height)
    stack = [(x, 0) for x in range(width)]
    stack += [(x, height - 1) for x in range(width)]
    stack += [(0, y) for y in range(height)]
    stack += [(width - 1, y) for y in range(height)]
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= width or y >= height:
            continue
        mark = y * width + x
        if seen[mark]:
            continue
        seen[mark] = 1
        row = rows[y]
        i = x * 4
        if row[i + 3] == 0 or row[i] < floor or row[i + 1] < floor or row[i + 2] < floor:
            continue
        row[i + 3] = 0
        stack.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    _write_rgba(path, width, height, rows)


def knock_near_black(path: str) -> None:
    """边饰的纯黑底抠成透明，避免黑块盖住面板。"""
    data = open(path, "rb").read()
    if data[:8] != PNG_MAGIC:
        raise RuntimeError("不是 PNG")
    pos = 8
    ihdr = None
    idat = b""
    while pos < len(data):
        size = struct.unpack(">I", data[pos : pos + 4])[0]
        tag = data[pos + 4 : pos + 8]
        body = data[pos + 8 : pos + 8 + size]
        pos += 12 + size
        if tag == b"IHDR":
            ihdr = body
        elif tag == b"IDAT":
            idat += body
        elif tag == b"IEND":
            break
    width, height, bit, color, interlace, _comp, _filt = struct.unpack(">IIBBBBB", ihdr)
    if bit != 8 or color not in (2, 6) or interlace != 0:
        raise RuntimeError("只处理 8 位非交错的 RGB PNG")
    bpp = 3 if color == 2 else 4
    raw = zlib.decompress(idat)
    stride = width * bpp
    rows = []
    index = 0
    prev = bytearray(stride)

    def paeth(left: int, up: int, up_left: int) -> int:
        guess = left + up - up_left
        la, ua, ula = abs(guess - left), abs(guess - up), abs(guess - up_left)
        if la <= ua and la <= ula:
            return left
        return up if ua <= ula else up_left

    for _y in range(height):
        filt = raw[index]
        index += 1
        row = bytearray(raw[index : index + stride])
        index += stride
        if filt == 1:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + left) & 255
        elif filt == 2:
            for x in range(stride):
                row[x] = (row[x] + prev[x]) & 255
        elif filt == 3:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + ((left + prev[x]) // 2)) & 255
        elif filt == 4:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                up_left = prev[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + paeth(left, prev[x], up_left)) & 255
        elif filt != 0:
            raise RuntimeError("不认识的 PNG 滤镜")
        rows.append(row)
        prev = row
    out_rows = []
    for row in rows:
        nxt = bytearray()
        for i in range(0, len(row), bpp):
            red, green, blue = row[i], row[i + 1], row[i + 2]
            alpha = row[i + 3] if bpp == 4 else 255
            peak = max(red, green, blue)
            if peak < 22:
                alpha = 0
            elif peak < 56 and peak - min(red, green, blue) < 22:
                alpha = min(alpha, int((peak - 22) * 255 / 34))
            nxt.extend((red, green, blue, max(0, min(255, alpha))))
        out_rows.append(nxt)
    packed = b"".join(b"\x00" + bytes(row) for row in out_rows)
    ihdr_out = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = PNG_MAGIC + _png_chunk(b"IHDR", ihdr_out) + _png_chunk(b"IDAT", zlib.compress(packed, 9)) + _png_chunk(b"IEND", b"")
    with open(path, "wb") as fh:
        fh.write(png)
