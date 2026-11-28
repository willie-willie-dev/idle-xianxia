#!/usr/bin/env python3
"""用 Grok 出登仙物品图标。密钥只从凭据库读。"""

import base64
import json
import os
import re
import urllib.error
import urllib.request

from png_out import save_png

CRED_PATH = os.path.expanduser("~/.dsh/.credentials.yaml")
API = "https://api.x.ai/v1/images/generations"
MODEL = "grok-imagine-image-2.0"
OUT = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "mvp", "src", "ui", "icons")
)

STYLE = (
    "方形游戏物品图标，中国修仙风，物品居中占画面七成，"
    "深墨色单一背景，清晰描边，平涂上色，无文字无水印无边框。"
)

ITEMS = [
    ("qingmu", "一枚青绿色玉简，简面缠一枝细藤，木灵气。"),
    ("liehuo", "一卷赤红功法册，册角燃着一小簇火，火灵气。"),
    ("houtu", "一方黄土印，印面是厚实的土纹，土灵气。"),
    ("gengjin", "一块冷金色金属简，边缘如刀，金灵气。"),
    ("xuanshui", "一卷深蓝水纹绢轴，轴头滴着一粒水珠，水灵气。"),
    ("ruijin", "一枚锐利的金锋令牌，尖角朝上，金灵气。"),
    ("qingteng", "一圈青藤缠成的环，叶片鲜绿，木灵气。"),
    ("hantan", "一卷霜白带深蓝的寒潭卷轴，表面有薄冰，水灵气。"),
    ("yanyang", "一枚赤金太阳符，中心是一小团阳火，火灵气。"),
    ("zaiwu", "一只陶土小鼎，鼎身朴素，土灵气。"),
    ("huiqi-dan", "一枚圆润的青白丹药，表面有细裂纹，回气。"),
    ("zhixue-cao", "一束带齿的绿色止血草，根部一点暗红。"),
    ("juyuan-dan", "一枚金黄丹药，表面有螺旋纹，聚元。"),
    ("pojing-dan", "一枚朱红丹药，顶上印一枚小印，破境。"),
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
    for item_id, subject in ITEMS:
        path = os.path.join(OUT, item_id + ".png")
        if os.path.isfile(path) and os.path.getsize(path) > 1000:
            print("skip", item_id)
            continue
        prompt = STYLE + subject
        print("gen", item_id)
        try:
            data = post(
                {
                    "model": MODEL,
                    "prompt": prompt,
                    "aspect_ratio": "1:1",
                    "response_format": "b64_json",
                    "n": 1,
                },
                key,
            )
            raw = base64.b64decode(data["data"][0]["b64_json"])
            save_png(raw, path)
            print("ok", item_id, len(raw))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:180]
            print("fail", item_id, exc.code, detail)
            failed.append(item_id)
        except Exception as exc:  # noqa: BLE001
            print("fail", item_id, type(exc).__name__)
            failed.append(item_id)
    if failed:
        raise SystemExit("未完成: " + ",".join(failed))


if __name__ == "__main__":
    main()
