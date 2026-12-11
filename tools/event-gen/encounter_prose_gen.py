"""奇遇句子生成。

一条奇遇的句子是按槽拼起来的。后一槽抽到的任何一份，都可能接在前两槽的任何一份后面。
所以每写一槽，都把前两槽已经收下的句子放进提示词，让新句不要另起姿势、位置或物件。
四档结果和同行是替换项，不接在彼此后面，只接场面。

运行本文件会把句子写入 out/encounter-prose.json，并重写 event-place-lib.js。
不手写句子。事实仍用目录里的短句。
"""

from __future__ import annotations

import argparse
import copy
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from encounter_company import RELATIONS
from event_place_gen import (
    PROSE_PATH,
    _check_beings,
    _clauses,
    _conditional,
    _content_grams,
    assemble_defined,
    check_place,
    continuity_failures,
    load_addresses,
    load_prose,
    overlay_prose,
    pose_skips,
    skips_for,
    state_failures,
    write_lib,
)
from method_gen import load_key, parse_grades, post_chat

TIERS = ("通过很多", "通过", "勉强", "不通过")
SCENE_KEYS = ("到来", "异象", "反应")
CONDITIONAL = {"忌讳", "限制", "地气忌讳"}
PATH_WORDS = ("经脉", "丹田", "周天", "气海", "掌前", "身外", "绕开")
PAIRS = (("松", "蜷"), ("松", "缩"), ("松", "钻"), ("绷", "垂"), ("浮", "沉"), ("抬", "低"))
REST_SOURCES = {"形貌", "常性", "用处", "灵气落处", "寻常气象"}
SLOT_HINT = {
    "形貌": "写眼前看得见的样子，按事实里的状态，不要写成受惊之后。",
    "用处": "写它平时怎么被使用，不要写成已经用坏。",
    "显化": "写使用时看得见的那一下，接上上一槽，不要另起一个结果。",
    "限制": "写成还没发生的条件。用「要是」「若」或「一……就」。",
    "常性": "写它平时的习惯。不要把忌讳写成已经发生。",
    "异动": "只多写和常态相反的那一点，其余姿势接上一槽。不要把忌讳写成已经发生。",
    "忌讳": "写成还没发生的条件。用「要是」「若」或「一……就」。",
    "灵气落处": "写这口灵气停在哪里。不要写人。",
    "寻常气象": "写这一处平时的天气和声音。灵气停在哪里，接上一槽。",
    "地脉异象": "写不对劲的那一点，不要推翻上一槽已经写定的位置。",
    "地气忌讳": "写成还没发生的条件。用「要是」「若」或「一……就」。",
}
TIER_HINT = {
    "通过很多": "做成了。",
    "通过": "做成大半，还留一点没收住。",
    "勉强": "只做成一点，已经露出反噬，或者这东西开始躲开。",
    "不通过": "没做成。忌讳那一面可以出现，或者这东西离开。",
}
BASE: dict[str, dict] = {}


def load_base() -> None:
    if BASE:
        return
    for address in load_addresses():
        BASE[address.name] = assemble_defined(address)
    from encounter_beings import being_rows

    for row in being_rows():
        BASE[row["name"]] = row


def specs() -> list[dict]:
    load_base()
    found = []
    for row in BASE.values():
        found.append({
            "name": row["name"],
            "kind": row["kind"],
            "land": row["land"],
            "facts": [(attr["source"], attr["text"]) for attr in row["attributes"]],
        })
    return found


def clean_line(text: object) -> str:
    if not isinstance(text, str):
        return ""
    body = "".join(text.split()).strip("「」\"'")
    if body and not body.endswith("。"):
        body += "。"
    return body


def chat_json(model: str, prompt: str, key: str) -> dict:
    try:
        raw = post_chat(model, prompt, key)
    except SystemExit as exc:
        raise RuntimeError(str(exc)) from exc
    try:
        return parse_grades(raw)
    except (ValueError, json.JSONDecodeError):
        blob = raw.strip()
        if blob.startswith("```"):
            blob = blob.split("\n", 1)[-1]
            blob = blob.rsplit("```", 1)[0]
        start = min([index for index in (blob.find("{"), blob.find("[")) if index >= 0], default=-1)
        if start < 0:
            raise RuntimeError("模型没有返回 JSON")
        end = max(blob.rfind("}"), blob.rfind("]"))
        data = json.loads(blob[start:end + 1])
        if isinstance(data, list):
            return {"lines": data}
        if isinstance(data, dict):
            return data
        raise RuntimeError("返回的不是对象")


def clause_problems(text: str, low: int, high: int, min_len: int = 0) -> list[str]:
    problems = []
    count = _clauses(text)
    if count < low or count > high:
        problems.append(f"要写成{low}到{high}句：{text}")
    if text.startswith(("人", "谁")):
        problems.append(f"不要以「人」或「谁」起头：{text}")
    if "我" in text:
        problems.append(f"不要用「我」，叙述用「你」：{text}")
    if min_len and len(text) < min_len:
        problems.append(f"太短：{text}")
    if not text.endswith("。"):
        problems.append(f"要以句号收住：{text}")
    return problems


def opposition_problems(fact: str, line: str) -> list[str]:
    problems = []
    for left, right in PAIRS:
        if left in fact and right in line and right not in fact:
            problems.append(f"事实里是「{left}」，这句写成了「{right}」：{line}")
        if right in fact and left in line and left not in fact:
            problems.append(f"事实里是「{right}」，这句写成了「{left}」：{line}")
    return problems


def overlap_problem(label: str, text: str, pool: set[str], skips: tuple[str, ...]) -> str:
    hit = _content_grams(text, skips) & pool
    if not hit:
        return ""
    shown = "、".join(sorted(hit)[:8])
    return f"{label}和已有的文字重复：{text}｜{shown}"


def entity_skips(spec: dict) -> tuple[str, ...]:
    return skips_for({"name": spec["name"], "land": spec["land"]})


def rest_fact(spec: dict) -> str:
    return "".join(text for source, text in spec["facts"] if source in REST_SOURCES)


def fact_of(spec: dict, source: str) -> str:
    for key, text in spec["facts"]:
        if key == source:
            return text
    return ""


def sources_of(spec: dict) -> list[str]:
    return [source for source, _text in spec["facts"]]


def step_labels(spec: dict) -> list[str]:
    return sources_of(spec) + ["附近", *SCENE_KEYS, *TIERS, "同行"]


def chain_of(done: dict, spec: dict) -> list[tuple[str, list[str]]]:
    chain = []
    for label in step_labels(spec):
        if label in ("附近", "同行") or label in TIERS or label not in done:
            continue
        lines = done[label]
        chain.append((label, list(lines)))
    return chain


def format_prev(chain: list[tuple[str, list[str]]]) -> str:
    slots = chain[-2:]
    if not slots:
        return "这是这一串的开头。不要用「仍」「重新」「不再」去接一个还没写过的姿势。"
    lines = [
        "新句会接在下面两槽后面。每一槽都可能抽到其中任意一份，新句和任意一份连着读都要通。",
        "不要推翻它们已经写定的姿势、位置和物件，也不要把还没发生的事写成已经发生。",
    ]
    for label, group in slots:
        lines.append(label + "：")
        for text in group:
            lines.append("· " + text)
    return "\n".join(lines)


def prev_texts(chain: list[tuple[str, list[str]]]) -> list[str]:
    texts: list[str] = []
    for _label, group in chain[-2:]:
        texts.extend(group)
    return texts


def facts_block(spec: dict) -> str:
    lines = [f"奇遇是{spec['kind']}「{spec['name']}」，地图在{spec['land']}。事实不能改成反面："]
    for source, text in spec["facts"]:
        lines.append(f"- {source}：{text}")
    posed = pose_skips(*(text for _source, text in spec["facts"]))
    if posed:
        lines.append("这些姿势词可以前后再用：" + "、".join(posed) + "。可以再用这个词，不要为了换词改成相反的姿势。连续四个字仍不要和已有句子相同。")
    return "\n".join(lines)


def card_notes(spec: dict, label: str, field: str = "") -> list[str]:
    from event_place_gen import STATE_CARDS

    card = STATE_CARDS.get(spec["name"])
    if not card:
        return []
    notes = []
    taboo = "、".join(card["body_taboo"])
    if label in ("形貌", "异象"):
        notes.append(f"歇着时身子要写出「{card['body_loose']}」，不要写{taboo}。尾巴不要垂下。")
    if label in ("常性", "异动"):
        notes.append("不要把尾巴写成垂下。不要写「重新绷」。不要写「不再摊」。")
    if label == "忌讳":
        notes.append(
            f"条件的触发物用「{card['trigger']}」。不要写「{card['place_forbid']}」。"
            "不要写「重新绷」「不再摊」。不要用「仍」接" + taboo + "。"
        )
    if label == "到来":
        notes.append(f"让「{card['trigger']}」在你身上出现，但不要打开，也不要让忌讳发生。")
    if label in TIERS and field == "做法":
        notes.append("不要另写功法路径：" + "、".join(card["path_words"]) + "。")
        notes.append(f"不要写「{card['place_forbid']}」。")
    if label in TIERS and field == "下落" and label in ("通过很多", "通过"):
        notes.append(
            f"身子仍是{card['body_loose']}的，不要写{taboo}。"
            f"只把绷着的尾巴改成{card['tail_drop']}下。"
        )
    if label in TIERS and field == "下落" and label in ("勉强", "不通过"):
        notes.append(f"可以写{taboo}，不要用「仍」接这些字。")
    return notes


def finish_prompt(body: str, attempt: int, last: str) -> str:
    text = body + "\n只返回 JSON，不要 Markdown。"
    if attempt:
        text += f"\n这是第 {attempt + 1} 次。上次没有通过：{last[:500]}\n换一种说法。姿势保持不变，但连续四个字不要和已有句子相同。"
        if "｜" in last:
            banned = last.split("｜", 1)[1].split("；", 1)[0]
            text += f"\n这些连续四字不许出现：{banned}"
    return text


def line_shape(text: str, low: int, high: int, min_len: int, chain: list, skips: tuple[str, ...], pool: set[str], label: str) -> list[str]:
    problems = clause_problems(text, low, high, min_len)
    problems.extend(continuity_failures(text, prev_texts(chain)))
    hit = overlap_problem(label, text, pool, skips)
    if hit:
        problems.append(hit)
    return problems


def partial_state(spec: dict, done: dict) -> list[str]:
    attributes = []
    for source, text in spec["facts"]:
        lines = done.get(source)
        if lines:
            attributes.append({"source": source, "text": text, "lines": list(lines)})
    scene = {key: done[key][0] for key in SCENE_KEYS if key in done}
    result = {}
    for tier in TIERS:
        packed = done.get(tier)
        if isinstance(packed, dict) and packed.get("下落"):
            result[tier] = packed
    return state_failures(spec["name"], attributes, scene, result)


def pool_from(texts: list[str], skips: tuple[str, ...]) -> set[str]:
    used: set[str] = set()
    for text in texts:
        used |= _content_grams(text, skips)
    return used


def attribute_pool(spec: dict, done: dict, skips: tuple[str, ...]) -> set[str]:
    texts = []
    for source, text in spec["facts"]:
        texts.append(text)
        texts.extend(done.get(source) or [])
    return pool_from(texts, skips)


def scene_pool(spec: dict, done: dict, skips: tuple[str, ...]) -> set[str]:
    texts = list(done.get("附近") or [])
    for source, text in spec["facts"]:
        texts.append(text)
        texts.extend(done.get(source) or [])
    for key in SCENE_KEYS:
        if key in done:
            texts.append(done[key][0])
    return pool_from(texts, skips)


def ask(model: str, key: str, prompt: str, attempt: int, last: str, tag: str = "") -> dict:
    text = finish_prompt(prompt, attempt, last)
    mark = tag or "请求"
    print(f"  API {mark} 第{attempt + 1}次 提示{len(text)}字", flush=True)
    started = time.perf_counter()
    try:
        data = chat_json(model, text, key)
    except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
        elapsed = time.perf_counter() - started
        print(f"  API {mark} 第{attempt + 1}次 用时{elapsed:.1f}秒 失败 {exc}", flush=True)
        raise
    elapsed = time.perf_counter() - started
    print(f"  API {mark} 第{attempt + 1}次 用时{elapsed:.1f}秒", flush=True)
    return data


def generate_attribute(spec, source, chain, done, model, key) -> list[str]:
    fact = fact_of(spec, source)
    hint = SLOT_HINT.get(source, "按事实写成两三句。")
    skips = entity_skips(spec)
    min_len = 0 if spec["kind"] == "灵气" else 33
    last = ""
    for attempt in range(4):
        prompt = (
            "你在为修仙放置游戏写奇遇的一个特点。返回 {\"lines\": [\"...\", \"...\", \"...\"]}，三份。\n"
            + facts_block(spec)
            + f"\n这一槽是「{source}」。事实：{fact}\n{hint}\n"
            "三份说的是同一个状态，只换说法，这样不管抽到哪一份都能接上前后句。两到三句，三十五字以上。\n"
            + format_prev(chain)
            + "\n"
            + "\n".join(card_notes(spec, source))
        )
        try:
            data = ask(model, key, prompt, attempt, last, spec["name"] + " " + source)
        except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
            last = str(exc)
            print(" ", spec["name"], source, "重试", attempt + 1, last[:80], flush=True)
            continue
        lines = data.get("lines") if isinstance(data, dict) else None
        if not isinstance(lines, list) or len(lines) != 3:
            last = "要正好三份"
            continue
        lines = [clean_line(item) for item in lines]
        problems: list[str] = []
        if len(set(lines)) < 3:
            problems.append("三份不能相同")
        for line in lines:
            problems.extend(clause_problems(line, 2, 3, min_len))
            problems.extend(continuity_failures(line, prev_texts(chain)))
            if source not in CONDITIONAL:
                problems.extend(opposition_problems(fact, line))
            elif not _conditional(line):
                problems.append(f"要写成条件：{line}")
        if not problems:
            problems.extend(partial_state(spec, {**done, source: lines}))
        if problems:
            last = "；".join(problems)
            print(" ", spec["name"], source, "重试", attempt + 1, last[:80], flush=True)
            continue
        return lines
    raise RuntimeError(f"{spec['name']} 的{source}生成失败：{last}")


def generate_nearby(spec, done, model, key) -> list[str]:
    skips = entity_skips(spec)
    pool = attribute_pool(spec, done, skips)
    modes = (
        "直接：只写它在哪、离得远近，并点名",
        "绕一笔：先写怎么走到，再点名，不写样子",
        "现身：走近了才叫出名字，不描写看见的细节",
    )
    last = ""
    for attempt in range(6):
        prompt = (
            "你在写奇遇正文之前的附近。返回 {\"lines\": [\"直接\", \"绕一笔\", \"现身\"]}，按这个顺序三份。\n"
            + facts_block(spec)
            + f"\n三份都要出现「{spec['name']}」。每份一到两句。只写位置、远近和怎么走到。\n"
            "不要写毛色、瞳色、胖瘦、尾巴、身子、天气、灵气落点，也不要写四个特点里的姿势、习性和忌讳。那些留给后面的句子。\n"
            + "\n".join(modes)
            + "\n不要复用特点原文里连续的四个字。名字和地名可以重复。"
        )
        try:
            data = ask(model, key, prompt, attempt, last, spec["name"] + " 附近")
        except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
            last = str(exc)
            continue
        lines = data.get("lines") if isinstance(data, dict) else None
        if not isinstance(lines, list) or len(lines) != 3:
            last = "附近要正好三份"
            continue
        lines = [clean_line(item) for item in lines]
        problems = []
        if len(set(lines)) < 3:
            problems.append("三份不能相同")
        for line in lines:
            problems.extend(clause_problems(line, 1, 2))
            if spec["name"] not in line:
                problems.append(f"要出现名字：{line}")
            problems.extend(continuity_failures(line, ()))
            problems.extend(opposition_problems(rest_fact(spec), line))
            hit = overlap_problem("附近", line, pool, skips)
            if hit:
                problems.append(hit)
        if problems:
            last = "；".join(problems)
            print(" ", spec["name"], "附近", "重试", attempt + 1, last[:80], flush=True)
            continue
        return lines
    raise RuntimeError(f"{spec['name']} 的附近生成失败：{last}")


def generate_scene(spec, key, chain, done, model, key_api) -> list[str]:
    skips = entity_skips(spec)
    pool = scene_pool(spec, done, skips)
    hint = {
        "到来": "以「你」开头。只写你怎么走到、在哪里停下。后面要用的随身物在这一句里先出现，但不要打开。不要描写对方的身子、尾巴、毛色，那些已经写在前面。两到三句。",
        "异象": "只写和常态相反的那一点，用新的说法，不要把前两槽的句子再抄一遍。不要把忌讳写成已经发生。两到三句。",
        "反应": "只写你的一个小动作，以及对方立刻怎样。不要把忌讳写成已经发生，也不要把前两槽的原句再写一遍。两到三句。",
    }[key]
    rest = rest_fact(spec)
    last = ""
    for attempt in range(6):
        prompt = (
            f"你在写奇遇场面里的「{key}」。返回 {{\"text\": \"...\"}}。\n"
            + facts_block(spec)
            + "\n"
            + hint
            + "\n"
            + format_prev(chain)
            + "\n"
            + "\n".join(card_notes(spec, key))
            + "\n不要复用已有句子里连续的四个字。叙述用「你」，不要用「我」。"
        )
        try:
            data = ask(model, key_api, prompt, attempt, last, spec["name"] + " " + key)
        except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
            last = str(exc)
            continue
        text = ""
        if isinstance(data, dict):
            text = clean_line(data.get("text") or "")
        problems = line_shape(text, 2, 3, 0, chain, skips, pool, key)
        if key == "到来" and not text.startswith("你"):
            problems.append("到来要以「你」开头")
        if key != "忌讳":
            problems.extend(opposition_problems(rest, text))
        from event_place_gen import STATE_CARDS

        card = STATE_CARDS.get(spec["name"])
        if key == "到来" and card and card["trigger"] not in text:
            problems.append(f"到来里要出现{card['trigger']}")
        trial = dict(done)
        trial[key] = [text]
        problems.extend(partial_state(spec, trial))
        if problems:
            last = "；".join(problems)
            print(" ", spec["name"], key, "重试", attempt + 1, last[:80], flush=True)
            continue
        return [text]
    raise RuntimeError(f"{spec['name']} 的{key}生成失败：{last}")


def generate_tier(spec, tier, chain, done, model, key) -> dict:
    skips = entity_skips(spec)
    scene_texts = [done[name][0] for name in SCENE_KEYS]
    base_pool = pool_from(scene_texts, skips)
    fields = ("做法", "下落", "灵气")
    hints = {
        "做法": "一两句。必须含有〈功法〉。只写这场动作做成了多少，不要写功法在体内走的路。",
        "下落": "一两句。写这东西留下、离开，还是变了姿势。不要写〈功法〉。",
        "灵气": "一两句。写这口灵气进了身上哪里，或没进来还留在原处。不要写〈功法〉。",
    }
    got: dict[str, str] = {}
    prev = list(prev_texts(chain))
    for field in fields:
        last = ""
        text = ""
        for attempt in range(6):
            local_prev = prev[-2:]
            prompt = (
                f"你在写奇遇结果。档位是「{tier}」，{TIER_HINT[tier]}这一栏是「{field}」。返回 {{\"text\": \"...\"}}。\n"
                + facts_block(spec)
                + "\n"
                + hints[field]
                + "\n紧挨着的前两句，新句接在它们后面：\n"
                + "\n".join("· " + line for line in local_prev)
                + "\n"
                + "\n".join(card_notes(spec, tier, field))
                + "\n不要复用场面里连续的四个字。不要把档位名称写进句子。"
            )
            try:
                data = ask(model, key, prompt, attempt, last, spec["name"] + " " + tier + field)
            except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
                last = str(exc)
                continue
            text = clean_line(data.get("text") or "") if isinstance(data, dict) else ""
            pool = set(base_pool)
            for earlier in got.values():
                pool |= _content_grams(earlier, skips)
            problems = line_shape(text, 1, 2, 0, [("上文", local_prev)], skips, pool, tier + field)
            if field == "做法" and "〈功法〉" not in text:
                problems.append("做法里要有〈功法〉")
            if field != "做法" and "〈功法〉" in text:
                problems.append(f"{field}里不要写〈功法〉")
            banned = set(PATH_WORDS)
            from event_place_gen import STATE_CARDS

            card = STATE_CARDS.get(spec["name"]) or {}
            if field == "做法":
                banned.update(card.get("path_words") or ())
                for word in banned:
                    if word in text:
                        problems.append(f"做法不另写功路：{word}")
                        break
            trial = dict(done)
            trial[tier] = {**got, field: text}
            problems.extend(partial_state(spec, trial))
            if problems:
                last = "；".join(problems)
                print(" ", spec["name"], tier, field, "重试", attempt + 1, last[:160], flush=True)
                continue
            got[field] = text
            prev.append(text)
            break
        else:
            raise RuntimeError(f"{spec['name']} 的{tier}{field}生成失败：{last}")
    return got


RELATION_HINT = {
    "生人": "保持距离，自己看一眼就退开。",
    "熟识": "提醒你别做错。",
    "朋友": "和你一起做一件小事。",
    "同门": "按旧例安排位子。",
    "仇": "挡路或抢先一步。",
    "恩情": "把好处让给你。",
}


def generate_company(spec, chain, model, key) -> dict:
    """六种关系分开写。一段只写这个人的动作，不再把兽的姿势重说一遍。"""

    skips = entity_skips(spec)
    got: dict[str, str] = {}
    used: set[str] = set()
    for name in RELATIONS:
        last = ""
        for attempt in range(6):
            earlier = "\n".join(f"· {got[other]}" for other in RELATIONS if other in got)
            prompt = (
                f"你在写同行里的「{name}」。返回 {{\"text\": \"...\"}}。\n"
                + facts_block(spec)
                + "\n"
                + format_prev(chain)
                + f"\n{name}：{RELATION_HINT[name]}\n"
                "两三句，至少三十六字。用〈同行〉称呼那个人，不要写具体名字。\n"
                "只写这个人怎么站、怎么动手。不要描写灵兽或物品的身子、尾巴、毛色，那些前面写过了。\n"
            )
            if earlier:
                prompt += "下面几段已经写下，不要复用其中连续四个字：\n" + earlier
            try:
                data = ask(model, key, prompt, attempt, last, spec["name"] + " 同行·" + name)
            except (RuntimeError, json.JSONDecodeError, ValueError) as exc:
                last = str(exc)
                continue
            text = clean_line(data.get("text") or "") if isinstance(data, dict) else ""
            bare = text.replace("〈同行〉", "")
            problems = clause_problems(text, 2, 3, 36)
            if bare.startswith(("人", "谁")):
                problems.append(f"同行·{name}不要以「人」起头")
            if "〈同行〉" not in text:
                problems.append(f"同行·{name}要有〈同行〉")
            problems.extend(continuity_failures(text, prev_texts(chain)))
            hit = overlap_problem("同行·" + name, bare, used, skips)
            if hit:
                problems.append(hit)
            if problems:
                last = "；".join(problems)
                print(" ", spec["name"], "同行·" + name, "重试", attempt + 1, last[:160], flush=True)
                continue
            got[name] = text
            used |= _content_grams(bare, skips)
            break
        else:
            raise RuntimeError(f"{spec['name']} 的同行·{name}生成失败：{last}")
    return got


def materialize(spec: dict, done: dict) -> dict:
    row = copy.deepcopy(BASE[spec["name"]])
    block = {
        "附近": done["附近"],
        "attributes": {source: done[source] for source, _text in spec["facts"]},
        "场面": {key: done[key][0] for key in SCENE_KEYS},
        "结果": {tier: done[tier] for tier in TIERS},
        "同行": done["同行"],
    }
    return overlay_prose(row, {spec["name"]: block})


def full_problems(spec: dict, done: dict) -> list[str]:
    row = materialize(spec, done)
    try:
        if spec["kind"] == "灵气":
            check_place(row)
        else:
            _check_beings((row,))
    except ValueError as exc:
        return [line for line in str(exc).splitlines() if line]
    return []


def blame(problems: list[str], labels: list[str]) -> str | None:
    text = "\n".join(problems)
    found = None
    for label in sorted(labels, key=len, reverse=True):
        if label in text:
            found = label
            break
    return found


def run_steps(spec: dict, model: str, key: str, done: dict | None = None, start: str | None = None) -> dict:
    labels = step_labels(spec)
    if done is None:
        done = {}
    started = start is None
    for label in labels:
        if not started:
            if label != start:
                continue
            started = True
        print("生成", spec["name"], label, flush=True)
        chain = chain_of(done, spec)
        if label in sources_of(spec):
            done[label] = generate_attribute(spec, label, chain, done, model, key)
            state = partial_state(spec, done)
            if state:
                raise RuntimeError(state[0])
        elif label == "附近":
            done[label] = generate_nearby(spec, done, model, key)
        elif label in SCENE_KEYS:
            done[label] = generate_scene(spec, label, chain, done, model, key)
        elif label in TIERS:
            done[label] = generate_tier(spec, label, chain, done, model, key)
        elif label == "同行":
            done[label] = generate_company(spec, chain, model, key)
        save_partial(spec["name"], done)
    return done


def generate_spec(spec: dict, model: str, key: str, resume: bool = True) -> dict:
    labels = step_labels(spec)
    done = load_partial(spec["name"]) if resume else {}
    missing = next((label for label in labels if label not in done), None)
    if done and missing:
        print("续写", spec["name"], missing, flush=True)
        done = run_steps(spec, model, key, done, missing)
    elif missing is not None:
        done = run_steps(spec, model, key)
    for repair in range(3):
        problems = full_problems(spec, done)
        if not problems:
            return done
        label = blame(problems, labels)
        print("返工", spec["name"], label or "整条", problems[0][:80], flush=True)
        if label is None:
            raise RuntimeError("\n".join(problems))
        for name in labels[labels.index(label):]:
            done.pop(name, None)
        done = run_steps(spec, model, key, done, label)
    problems = full_problems(spec, done)
    if problems:
        raise RuntimeError("\n".join(problems))
    return done


def block_of(spec: dict, done: dict) -> dict:
    return {
        "附近": done["附近"],
        "attributes": {source: done[source] for source, _text in spec["facts"]},
        "场面": {key: done[key][0] for key in SCENE_KEYS},
        "结果": {tier: done[tier] for tier in TIERS},
        "同行": done["同行"],
    }


PARTIAL_PATH = PROSE_PATH.with_name("encounter-prose-partial.json")


def load_partial(name: str) -> dict:
    if not PARTIAL_PATH.exists():
        return {}
    data = json.loads(PARTIAL_PATH.read_text(encoding="utf-8"))
    found = data.get(name) if isinstance(data, dict) else None
    return found if isinstance(found, dict) else {}


def save_partial(name: str, done: dict) -> None:
    book = {}
    if PARTIAL_PATH.exists():
        loaded = json.loads(PARTIAL_PATH.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            book = loaded
    book[name] = done
    PARTIAL_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PARTIAL_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(book, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(PARTIAL_PATH)


def drop_partial(name: str) -> None:
    if not PARTIAL_PATH.exists():
        return
    book = json.loads(PARTIAL_PATH.read_text(encoding="utf-8"))
    if isinstance(book, dict) and name in book:
        book.pop(name, None)
        PARTIAL_PATH.write_text(json.dumps(book, ensure_ascii=False, indent=2), encoding="utf-8")


def save_book(book: dict) -> None:
    PROSE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PROSE_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(book, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(PROSE_PATH)


def stored_ok(book: dict, spec: dict) -> bool:
    block = book.get(spec["name"])
    if not isinstance(block, dict):
        return False
    try:
        row = overlay_prose(copy.deepcopy(BASE[spec["name"]]), {spec["name"]: block})
        if spec["kind"] == "灵气":
            check_place(row)
        else:
            _check_beings((row,))
    except (ValueError, KeyError, TypeError):
        return False
    return True


def self_check() -> None:
    assert continuity_failures("它仍蜷着。", ("身子是松的。",))
    assert continuity_failures("赤毛不再摊开。", ("身子松开。",))
    assert not continuity_failures("焦尾还绷着。", ("焦尾绷着，身子是松的。",))
    assert not continuity_failures("它不再松开。", ("身子松开，贴着烫石。",))
    load_base()
    for address in load_addresses():
        check_place(assemble_defined(address))
    from encounter_beings import being_rows

    kept = tuple(row for row in being_rows() if row["name"] != "赤灵狐")
    _check_beings(kept)
    fox = next(row for row in being_rows() if row["name"] == "赤灵狐")
    try:
        _check_beings((fox,))
    except ValueError:
        pass
    else:
        raise SystemExit("赤灵狐旧句应当还过不了状态卡")
    print("检查通过", flush=True)


def dry_run() -> None:
    found = next(spec for spec in specs() if spec["name"] == "赤灵狐")
    chain: list[tuple[str, list[str]]] = []
    print(format_prev(chain))
    print(facts_block(found))
    print("---")
    chain.append(("形貌", (
        "热泉石沿的干石上歇着这只赤灵狐，毛是赤的，瞳是金的。身子是松的，焦尾绷着。",
        "赤毛贴着干石，金瞳看着这一侧。瘦身子松着，尾尖那一截焦毛绷着。",
        "瘦狐毛赤瞳金，身子松在烫石上，焦尾仍绷着，没有垂下来。",
    )))
    print(format_prev(chain))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--names", nargs="*")
    parser.add_argument("--model", default="grok-4.7")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.check:
        self_check()
        return
    if args.dry_run:
        dry_run()
        return
    found = specs()
    by_name = {spec["name"]: spec for spec in found}
    if args.names:
        missing = [name for name in args.names if name not in by_name]
        if missing:
            raise SystemExit("没有这些奇遇：" + "、".join(missing))
        ordered = [by_name[name] for name in args.names]
    else:
        ordered = [by_name["赤灵狐"]] + [spec for spec in found if spec["name"] != "赤灵狐"]
    book = load_prose()
    key = load_key()
    failed = []
    for spec in ordered:
        if not args.force and stored_ok(book, spec):
            print("已有", spec["name"], flush=True)
            continue
        try:
            done = generate_spec(spec, args.model, key, resume=not args.force)
        except RuntimeError as exc:
            failed.append(spec["name"] + "：" + str(exc).splitlines()[0][:120])
            print("失败", spec["name"], str(exc).splitlines()[0][:160], flush=True)
            continue
        book[spec["name"]] = block_of(spec, done)
        save_book(book)
        drop_partial(spec["name"])
        if "赤灵狐" in book:
            write_lib()
        print("写入", spec["name"], flush=True)
    if failed:
        raise SystemExit("没有写完：\n" + "\n".join(failed))


if __name__ == "__main__":
    main()
