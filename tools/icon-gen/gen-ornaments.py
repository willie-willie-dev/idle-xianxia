#!/usr/bin/env python3
"""用 Grok 出浮生界面的边饰。落盘前一律转成 PNG。"""

import base64
import json
import os
import re
import urllib.error
import urllib.request

from png_out import knock_near_black, save_png

CRED_PATH = os.path.expanduser("~/.dsh/.credentials.yaml")
API = "https://api.x.ai/v1/images/generations"
MODEL = "grok-imagine-image-2.0"
OUT = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "mvp", "src", "ui", "ornaments")
)

STYLE = (
    "中国修仙游戏界面边饰，金线配浅玉色，平涂，线条清楚。"
    "背景必须是纯黑 #000000，不要渐变，不要文字，不要水印，不要印章上的字。"
)

PIECES = [
    (
        "corner",
        "1:1",
        "只画左上角一枚如意云纹拐角，贴着左边缘和上边缘，其余画面全部纯黑。",
    ),
    (
        "side-strip",
        "9:16",
        "一条竖直细金边，正中等距三朵小云纹，左右大片纯黑，用来贴在面板侧边。",
    ),
    (
        "flourish",
        "16:9",
        "一条横向云纹横批，居中偏扁，上下大片纯黑，用来压在状态区的上沿。",
    ),
    (
        "bar-cap",
        "1:1",
        "一枚小小的玉扣金箍，居中，四周纯黑，用来卡在修为条和体力条的两端。",
    ),
    (
        "slot-frame",
        "1:1",
        "一个方形细金框，四角各一朵小云纹，框内完全纯黑，没有字。",
    ),
]


def load_key():
    with open(CRED_PATH, encoding="utf-8") as fh:
        for line in fh:
            match = re.match(r"\s*XAI_API_KEY\s*:\s*(\S+)", line)
            if match:
                return match.group(1).strip().strip("'\"")
    raise SystemExit("凭据库找不到 XAI_API_KEY")


def post(payload, key):
    body = json.dumps(payload).encode()
    req = urllib.request.Request(API, data=body, method="POST")
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.loads(resp.read().decode())


def main():
    os.makedirs(OUT, exist_ok=True)
    key = load_key()
    failed = []
    for name, ratio, subject in PIECES:
        path = os.path.join(OUT, name + ".png")
        if os.path.isfile(path) and open(path, "rb").read(8) == b"\x89PNG\r\n\x1a\n":
            print("skip", name)
            continue
        print("gen", name)
        try:
            data = post(
                {
                    "model": MODEL,
                    "prompt": STYLE + subject,
                    "aspect_ratio": ratio,
                    "response_format": "b64_json",
                    "n": 1,
                },
                key,
            )
            raw = base64.b64decode(data["data"][0]["b64_json"])
            save_png(raw, path)
            knock_near_black(path)
            print("ok", name, os.path.getsize(path))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:180]
            print("fail", name, exc.code, detail)
            failed.append(name)
        except Exception as exc:  # noqa: BLE001
            print("fail", name, type(exc).__name__, exc)
            failed.append(name)
    if failed:
        raise SystemExit("未完成: " + ",".join(failed))


if __name__ == "__main__":
    main()
