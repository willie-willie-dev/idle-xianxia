#!/usr/bin/env python3
"""登仙 · 历练事件生成器。

紧凑的家族卡（事实和组合）交给 Grok，落成事件 JSON。
密钥只从本机凭据库读，不进仓库。

样例（三四条，不打满一百）：
  python3 tools/event-gen/gen-events.py --family daily --count 3

打满日常一百条：
  python3 tools/event-gen/gen-events.py --family daily --count 100

只看提示词、不请求：
  python3 tools/event-gen/gen-events.py --family daily --count 3 --dry-run
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request

CRED_PATH = os.path.expanduser("~/.dsh/.credentials.yaml")
REF = "XAI_API_KEY"
API = "https://api.x.ai/v1/chat/completions"
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.join(HERE, "out")

REALMS = ("炼气", "筑基", "金丹")
STAGES = ("前期", "中期", "后期")
ELEMENTS = ("fire", "water", "wood", "metal", "earth")
SIDES = ("yang", "yin")
TIERS = ("huge-success", "success", "failure", "huge-failure")


class SchemaError(Exception):
    pass


def die(msg, code=1):
    print("FAIL " + msg, file=sys.stderr)
    raise SystemExit(code)


def reject(msg):
    raise SchemaError(msg)


def load_key():
    if not os.path.exists(CRED_PATH):
        die("凭据文件不存在：%s" % CRED_PATH)
    for line in open(CRED_PATH, encoding="utf-8"):
        matched = re.match(r"\s*%s\s*:\s*(\S+)" % REF, line)
        if matched:
            return matched.group(1).strip().strip("'\"")
    die("凭据库找不到 %s" % REF)


def load_family(name):
    path = os.path.join(HERE, "families", name + ".json")
    if not os.path.isfile(path):
        die("没有这个事件家族：%s" % path)
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def briefs(family, count, seed):
    """把家族卡收成 count 条组合，不先写成完整事件。"""
    chores = family["chores"]
    choices = family["choices"]
    realms = family["realms"]
    stages = family["stages"]
    items = family.get("items") or []
    out = []
    for index in range(count):
        n = seed + index * 17
        out.append({
            "slot": index + 1,
            "realm": realms[n % len(realms)],
            "stage": stages[(n // 3) % len(stages)],
            "chore": chores[n % len(chores)],
            "lean": choices[(n // 2) % len(choices)],
            "item": items[n % len(items)] if items and n % 3 == 0 else None,
        })
    return out


def prompt_for(family, slots):
    faces = json.dumps(family["faces"], ensure_ascii=False)
    factors = json.dumps(family["tierFactors"], ensure_ascii=False)
    return (
        "你在为修仙放置游戏写日常历练。只返回一个 JSON 数组，不要 Markdown。\n"
        "家族说明：" + family.get("notes", "") + "\n"
        "性格词表：" + faces + "\n"
        "四档修为倍数固定为：" + factors + "\n"
        "每条事件必须有：id, kind, realm, stage, title, text, options。\n"
        "kind 固定为 " + family["kind"] + "。id 用 " + family["idPrefix"]
        + "- 加三位序号。realm 只能是炼气/筑基/金丹，stage 只能是前期/中期/后期。\n"
        "另加 personality：boost 与 hinder 各 1 到 2 条，每条是 "
        "{element, side, word}。element 用 fire/water/wood/metal/earth，"
        "side 用 yang/yin，word 必须对上词表。boost 是帮这件事做成的性格，hinder 是拖后腿的。\n"
        "每个事件的 options 只能有 2 个或 3 个，不能是 1 个，也不能是 4 个或更多。\n"
        "每个选项必须有 text、outcome（至少 20 个汉字，不能空）、cultivationGain（正数）、"
        "tiers。tiers 四个键都要在：huge-success、success、failure、huge-failure。"
        "每档含 cultivationFactor（用上面的倍数，必须是 2、1、0.5、0.25）和 reward（一句话，说这一档比原选项多得到或失去什么）。\n"
        "每个选项另加 personalityText 和 checkText，两处都不要写进 outcome。outcome 仍是所有人共用的经过。\n"
        "personalityText 要有 fire、water、wood、metal、earth。每行 yang 与 yin 各一句，至少 8 个字，句子里必须出现对应的性格词，而且十句互不相同。写的是这种性格做这件事时的样子。\n"
        "checkText 只有 success 和 failure 两句，各至少 8 个字，两句必须不同。success 写做成了的样子，failure 写没做成的样子。大成与成功共用 success，失手与大败共用 failure。\n"
        "可选 staminaCost、plotFlag、itemGrants。itemGrants 只能用家族卡里的消耗品 id，日常不掉功法。\n"
        "按下面这些组合写，一条组合一条事件，不要合并：\n"
        + json.dumps(slots, ensure_ascii=False)
    )


def post_chat(model, text, key):
    payload = {
        "model": model,
        "temperature": 0.7,
        "reasoning_effort": "low",
        "messages": [
            {"role": "system", "content": "只输出 JSON 数组。"},
            {"role": "user", "content": text},
        ],
    }
    body = json.dumps(payload).encode()
    req = urllib.request.Request(API, data=body, method="POST")
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:400]
        die("HTTP %s: %s" % (exc.code, detail))
    except Exception as exc:  # noqa: BLE001
        die("网络错误 %s: %s" % (type(exc).__name__, exc))
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError):
        die("响应里没有文本")


def parse_events(raw):
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("[")
    end = text.rfind("]")
    if start < 0 or end < start:
        reject("模型没有返回 JSON 数组")
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        reject("JSON 解析失败：%s" % exc)
    if not isinstance(data, list):
        reject("返回的不是数组")
    return data


def clamp_options(event, family):
    """丢掉缺文案的选项，多于三个只留前三个，并去掉日常不该有的功法。"""
    options = event.get("options")
    if not isinstance(options, list):
        return
    allowed = set(family.get("items") or [])
    factors = family["tierFactors"]
    kept = []
    for option in options:
        if not isinstance(option, dict):
            continue
        text = str(option.get("text") or "").strip()
        outcome = str(option.get("outcome") or "").strip()
        if not text or len(outcome) < 20:
            continue
        option["text"] = text
        option["outcome"] = outcome
        option.pop("grants", None)
        items = option.get("itemGrants")
        if isinstance(items, list):
            option["itemGrants"] = [item for item in items if item in allowed]
            if not option["itemGrants"]:
                option.pop("itemGrants", None)
        tiers = option.get("tiers")
        if isinstance(tiers, dict):
            for name, expected in factors.items():
                tier = tiers.get(name)
                if not isinstance(tier, dict):
                    continue
                try:
                    got = float(tier.get("cultivationFactor"))
                except (TypeError, ValueError):
                    continue
                if abs(got - float(expected)) < 1e-9:
                    tier["cultivationFactor"] = expected
        kept.append(option)
    event["options"] = kept[:3]


def check_event(event, family, index):
    faces = family["faces"]
    factors = family["tierFactors"]
    if not isinstance(event, dict):
        reject("第 %d 条不是对象" % index)
    for key in ("id", "kind", "realm", "stage", "title", "text", "options", "personality"):
        if key not in event:
            reject("第 %d 条缺少 %s" % (index, key))
    if event["kind"] != family["kind"]:
        reject("%s 的 kind 不是 %s" % (event["id"], family["kind"]))
    if event["realm"] not in REALMS or event["stage"] not in STAGES:
        reject("%s 的境界或阶位不在表内" % event["id"])
    personality = event["personality"]
    if not isinstance(personality, dict):
        reject("%s 的 personality 不是对象" % event["id"])
    for bucket in ("boost", "hinder"):
        rows = personality.get(bucket)
        if not isinstance(rows, list) or not rows:
            reject("%s 的 personality.%s 为空" % (event["id"], bucket))
        for row in rows:
            if not isinstance(row, dict):
                reject("%s 的性格行不合法" % event["id"])
            element = row.get("element")
            side = row.get("side")
            word = row.get("word")
            if element not in ELEMENTS or side not in SIDES:
                reject("%s 的性格行不合法" % event["id"])
            if faces[element][side] != word:
                reject("%s 的性格词和词表不一致：%s" % (event["id"], word))
    options = event["options"]
    if not isinstance(options, list) or not (2 <= len(options) <= 3):
        reject("%s 的选项数不是 2 或 3" % event["id"])
    allowed_items = set(family.get("items") or [])
    for option in options:
        if not option.get("text") or len(str(option.get("outcome", ""))) < 20:
            reject("%s 有选项缺文案" % event["id"])
        gain = option.get("cultivationGain")
        if not isinstance(gain, (int, float)) or gain <= 0:
            reject("%s 的修为不是正数" % event["id"])
        tiers = option.get("tiers")
        if not isinstance(tiers, dict):
            reject("%s 缺少四档" % event["id"])
        for name in TIERS:
            tier = tiers.get(name)
            if not isinstance(tier, dict):
                reject("%s 缺少档位 %s" % (event["id"], name))
            if tier.get("cultivationFactor") != factors[name]:
                reject("%s 的 %s 倍数不是约定值" % (event["id"], name))
            if not tier.get("reward"):
                reject("%s 的 %s 没有 reward" % (event["id"], name))
        personality_text = option.get("personalityText")
        if not isinstance(personality_text, dict):
            reject("%s 缺少 personalityText" % event["id"])
        seen_lines = []
        for element in ELEMENTS:
            row = personality_text.get(element)
            if not isinstance(row, dict):
                reject("%s 的性格文案缺 %s" % (event["id"], element))
            for side in SIDES:
                line = str(row.get(side) or "").strip()
                word = faces[element][side]
                if len(line) < 8 or word not in line:
                    reject("%s 的 %s %s 文案不合格" % (event["id"], element, side))
                if line in seen_lines:
                    reject("%s 的性格文案重复" % event["id"])
                seen_lines.append(line)
        check_text = option.get("checkText")
        if not isinstance(check_text, dict):
            reject("%s 缺少 checkText" % event["id"])
        seen_checks = []
        for name in ("success", "failure"):
            line = str(check_text.get(name) or "").strip()
            if len(line) < 8:
                reject("%s 的检定文案缺 %s" % (event["id"], name))
            if line in seen_checks:
                reject("%s 的检定文案重复" % event["id"])
            seen_checks.append(line)
        for item_id in option.get("itemGrants") or []:
            if item_id not in allowed_items:
                reject("%s 掉了表外物品 %s" % (event["id"], item_id))
        if option.get("grants"):
            reject("%s 日常不应掉功法" % event["id"])


LANDS = ("金脉", "青林", "灵泉", "火山", "厚土", "空寂", "混沌")
TOGETHER_TITLES = (
    "结伴巡山",
    "同探灵脉",
    "并肩守夜",
    "联手破禁",
    "分路寻踪",
    "对坐论剑",
    "共炼一炉",
    "同渡灵潮",
    "结阵开路",
    "互为见证",
)

# 同一件事的两种同行方式。数值仍按原来的两档，文案跟着事情走。
TOGETHER_CHOICES = {
    "结伴巡山": (
        "沿山脊结伴走完这一段",
        "两人沿着{land}的山脊走到头，脚印并在一起，各自记下这一段的灵机。",
        "分前后两路，到山口会合",
        "一人走前一人断后，在{land}的山口会合，这一段是一起走完的。",
    ),
    "同探灵脉": (
        "两人一起下到灵脉里",
        "两人一起下到{land}的灵脉里，出来时袖口都是热的，各自记下摸到的走向。",
        "一人探路，一人在洞口接应",
        "一人进{land}探路，一人守在洞口，汇合时把见到的灵机对了一遍。",
    ),
    "并肩守夜": (
        "并排守到天明",
        "两人在{land}并排守到天明，灯油尽的时候，夜也尽了。",
        "轮流值一更，另一人打坐",
        "在{land}轮流值了一更，没值的那个在旁边打坐，天明时两人都还在。",
    ),
    "联手破禁": (
        "同时出手，把禁制拆开",
        "两人同时出手，把{land}的禁制拆开，裂缝合上之前已经走了过去。",
        "一人牵制，一人找裂缝",
        "一人牵住{land}的禁制，一人找到裂缝，事情是两个人一起做完的。",
    ),
    "分路寻踪": (
        "分头找，约定在旧址会合",
        "两人从{land}分头找，按约定回到旧址，把各自看见的痕迹对上。",
        "跟在对方半步后，只看不抢先",
        "你跟在对方半步后走过{land}，只看不抢先，会合时两份见闻是齐的。",
    ),
    "对坐论剑": (
        "对坐把这一式拆完",
        "两人在{land}对坐，把这一式拆完，剑意落下去的时候谁也没有再出第二剑。",
        "只过三招，点到为止",
        "在{land}只过了三招，点到为止，剩下的式子留到下一次。",
    ),
    "共炼一炉": (
        "两人守着同一炉到开炉",
        "两人守着{land}的同一炉直到开炉，药香起来时，谁也没有先离开。",
        "一人看火，一人只负责投药",
        "在{land}一人看火，一人投药，开炉的时候两双手都在。",
    ),
    "同渡灵潮": (
        "拉着彼此渡到对岸",
        "灵潮过来时两人拉着彼此，从{land}渡到对岸，衣襟湿了，人没有散。",
        "等潮头过去再一起走",
        "两人在{land}等到潮头过去，再一起走，这一程没有人单独下水。",
    ),
    "结阵开路": (
        "结成小阵，把路开出来",
        "两人在{land}结成小阵，把路开出来，阵散的时候路已经能走。",
        "只布半阵，够两人通过即可",
        "在{land}只布了半阵，够两人通过就收手，后面的路留着没开。",
    ),
    "互为见证": (
        "把经过彼此说完，互相作保",
        "两人把在{land}的经过彼此说完，互相作保，说完才各自离开。",
        "只见证眼前这一下，其余不写",
        "在{land}只见证了眼前这一下，其余的没有写进彼此的话里。",
    ),
}


def generate_together(count, seed):
    """本地生成多人历练，不请求模型。

    规则：
    - 抽取仍按境界 + 阶位分桶（炼气/筑基/金丹 × 前期/中期/后期）。
    - 每个境界至少一条 together 事件；条数够时三个阶位都要有。
    - together 为真。抽到时同世里要有同境界、同阶位的人，否则换本阶别的事件。
    """
    if count < len(REALMS):
        reject("多人历练至少每个境界一条，count 不能小于 %d" % len(REALMS))
    events = []
    for index in range(count):
        realm = REALMS[(seed + index) % len(REALMS)]
        stage = STAGES[((seed + index) // len(REALMS)) % len(STAGES)]
        title = TOGETHER_TITLES[index % len(TOGETHER_TITLES)]
        land = LANDS[index % len(LANDS)]
        serial = index + 1
        gain_a = 6 + (index % 5)
        gain_b = 4 + (index % 4)
        full, full_result, half, half_result = TOGETHER_CHOICES[title]
        options = [
            {
                "text": full,
                "outcome": full_result.format(land=land),
                "cultivationGain": gain_a,
            },
            {
                "text": half,
                "outcome": half_result.format(land=land),
                "cultivationGain": gain_b,
            },
        ]
        if realm == "炼气":
            for option in options:
                option["grants"] = ["@realm"]
        events.append({
            "id": "together-%02d" % serial,
            "kind": "daily",
            "realm": realm,
            "stage": stage,
            "together": True,
            "title": "%s·%s" % (title, realm),
            "text": "这一程要有同境界、同阶位的人同行。若同世里没有这样的人，这条历练作废，改抽本阶另一条。地点在%s。" % land,
            "location": land,
            "weeks": (index % 3) + 1,
            "options": options,
        })
    seen = {}
    for event in events:
        seen[event["realm"]] = seen.get(event["realm"], 0) + 1
        if event["together"] is not True:
            reject("%s 不是多人历练" % event["id"])
        if event["realm"] not in REALMS or event["stage"] not in STAGES:
            reject("%s 的境界或阶位不在表内" % event["id"])
    for realm in REALMS:
        if seen.get(realm, 0) < 1:
            reject("境界 %s 没有多人历练" % realm)
    return events


def main(argv=None):
    parser = argparse.ArgumentParser(description="用家族卡和 Grok 生成历练事件")
    parser.add_argument("--family", default="daily", help="families/ 下的家族名，默认 daily")
    parser.add_argument("--count", type=int, default=3, help="条数。日常打满用 100")
    parser.add_argument("--seed", type=int, default=1, help="组合起点，换种子换一批琐事")
    parser.add_argument("--model", default="grok-4.7")
    parser.add_argument("--out", default=DEFAULT_OUT)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.count < 1:
        die("--count 至少为 1")

    if args.family == "together":
        events = generate_together(args.count, args.seed)
        os.makedirs(args.out, exist_ok=True)
        dest = os.path.join(args.out, "together-%d.json" % args.count)
        with open(dest, "w", encoding="utf-8") as handle:
            json.dump(events, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        print("写入:", dest, "| 条数:", len(events))
        return

    family = load_family(args.family)
    slots = briefs(family, args.count, args.seed)
    text = prompt_for(family, slots)
    print("家族:", args.family, "| 条数:", args.count, "| 模型:", args.model)
    if args.dry_run:
        print(text)
        return

    events = None
    last_error = "校验失败"
    for attempt in range(1, 5):
        raw = post_chat(args.model, text, load_key())
        try:
            events = parse_events(raw)
            if len(events) != args.count:
                raise SchemaError("要 %d 条，模型给了 %d 条" % (args.count, len(events)))
            for index, event in enumerate(events, start=1):
                if isinstance(event, dict):
                    clamp_options(event, family)
                check_event(event, family, index)
            break
        except SchemaError as exc:
            last_error = str(exc)
            print("第 %d 次未过校验：%s" % (attempt, last_error), file=sys.stderr)
            events = None
    if not events:
        die(last_error)

    os.makedirs(args.out, exist_ok=True)
    dest = os.path.join(args.out, "%s-%d.json" % (args.family, args.count))
    with open(dest, "w", encoding="utf-8") as handle:
        json.dump(events, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("写入:", dest)
    print(json.dumps(events, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
