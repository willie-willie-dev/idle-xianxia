#!/usr/bin/env python3
"""按已经定下的颜色、形态、性子，给灵地、灵植、灵兽、神器出一张图。

密钥只从凭据库读。Admin 按 key 调用，不在这里改设定。
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.request

from png_out import knock_edge_white, save_png

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "world-gen"))
AVATAR_GEN = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "avatar-gen"))
sys.path.insert(0, ROOT)
sys.path.insert(0, AVATAR_GEN)

from generate import catalog_payload  # noqa: E402
from styles import thing_style  # noqa: E402

CRED_PATH = os.path.expanduser("~/.dsh/.credentials.yaml")
API = "https://api.x.ai/v1/images/generations"
MODEL = "grok-imagine-image-2.0"
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "world-icons"))

KIND_WORD = {"plant": "灵植", "beast": "灵兽", "artifact": "神器"}
STYLE_PATH = os.path.join(ROOT, "world-style.json")
UNIT = {"plant": "株", "beast": "只", "artifact": "件"}
QI = {
    "metal": "金",
    "wood": "木",
    "water": "水",
    "fire": "火",
    "earth": "土",
    "void": "空",
    "chaos": "混沌",
}


def load_key() -> str:
    with open(CRED_PATH, encoding="utf-8") as fh:
        for line in fh:
            match = re.match(r"\s*XAI_API_KEY\s*:\s*(\S+)", line)
            if match:
                return match.group(1).strip().strip("'\"")
    raise SystemExit("凭据库找不到 XAI_API_KEY")


def find_subject(key: str) -> dict[str, str]:
    catalog = catalog_payload()
    for land in catalog["lands"]:
        if land["id"] == key:
            return {
                "key": land["id"],
                "kind": "land",
                "name": land["name"],
                "dominant": land["dominant"],
            }
    for being in catalog["beings"]:
        if being["key"] == key:
            return being
    raise SystemExit("设定库里没有 " + key)


def world_style() -> str:
    with open(STYLE_PATH, encoding="utf-8") as fh:
        style = json.load(fh).get("id") or ""
    if not style:
        raise SystemExit("世界画风没有写 id")
    return style


def prompt_for(item: dict[str, str]) -> str:
    block = (
        "【画风锁定】写实静物。真实材质和纹理，主体单独居中，"
        "背景必须是纯白（#FFFFFF），没有地面，没有风景，没有投影，没有边框，无文字无水印。"
        "不要人物，不要动漫，不要赛璐璐描边，不要像素。"
    )
    if item["kind"] == "land":
        qi = QI.get(item["dominant"], item["dominant"])
        body = (
            "画一处名叫"
            + item["name"]
            + "的小景物，主灵气是"
            + qi
            + "。只留这一小块景物，其余全是纯白。不要人物，不要文字。"
        )
    else:
        kind = KIND_WORD[item["kind"]]
        body = (
            "只画这一"
            + UNIT[item["kind"]]
            + kind
            + "本身，名叫"
            + item["name"]
            + "。颜色："
            + item["color"]
            + "。形态："
            + item["form"]
            +             "。性子："
            + item["nature"].rstrip("。")
            + "。大小必须照形态来：形态写得很小，就画成很小的一件，不要放大成巨物。"
            + "不要画出它所在的地方，不要人物，不要文字。"
        )
    if world_style() != "realistic":
        block = thing_style(world_style()) + "背景必须是纯白（#FFFFFF）。"
    return block + body + block


def post(payload: dict, key: str) -> dict:
    body = json.dumps(payload).encode()
    req = urllib.request.Request(API, data=body, method="POST")
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:300]
        raise SystemExit("HTTP %s: %s" % (exc.code, detail)) from exc


def main() -> None:
    parser = argparse.ArgumentParser(description="给一条世界设定出图")
    parser.add_argument("--key", required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    item = find_subject(args.key)
    prompt = prompt_for(item)
    if args.dry_run:
        print(item["kind"], item["name"])
        print(prompt)
        return
    os.makedirs(OUT, exist_ok=True)
    data = post(
        {
            "model": MODEL,
            "prompt": prompt,
            "aspect_ratio": "1:1",
            "response_format": "b64_json",
            "n": 1,
        },
        load_key(),
    )
    raw = base64.b64decode(data["data"][0]["b64_json"])
    path = os.path.join(OUT, item["key"] + ".png")
    save_png(raw, path)
    if item["kind"] != "land":
        knock_edge_white(path)
    print("ok", path, len(raw))


if __name__ == "__main__":
    main()
