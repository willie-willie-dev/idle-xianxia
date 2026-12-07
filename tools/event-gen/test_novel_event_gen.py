"""重构后小说奇遇生成器（novel_event_gen.v2）门禁单元测试。"""

from __future__ import annotations

import copy
import sys
import unittest
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from novel_event_gen import (  # noqa: E402
    AuditError,
    BeatSpec,
    SAMPLE_CHIHU_FRAME,
    build_sample_pair,
    load_world,
    render_novel_event,
)


class NovelEventGenTest(unittest.TestCase):
    def setUp(self) -> None:
        self.beings = load_world()
        self.chihu = self.beings["chihu"]

    def test_sample_pair_passes_all_gates(self) -> None:
        events = build_sample_pair()
        self.assertEqual(len(events), 2)
        solo, together = events
        self.assertFalse(solo["together"])
        self.assertTrue(together["together"])
        self.assertEqual(len(solo["performance"]), 3)
        self.assertEqual(len(together["meetings"]), 5)
        self.assertNotIn("〈npc〉", together["background"])
        self.assertEqual(together["meetings"]["stranger"]["performance"][1]["lines"], [])
        self.assertGreaterEqual(len(together["meetings"]["friend"]["performance"][1]["lines"]), 1)

    def test_rejects_foreknowledge_in_entry(self) -> None:
        bad = replace(
            SAMPLE_CHIHU_FRAME,
            entry="你走到火山的热泉石沿，专程看这截焦尾还缩不缩，顺手去解水囊。",
        )
        with self.assertRaisesRegex(AuditError, "时序倒置"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_dictionary_rule_dump_in_act1(self) -> None:
        bad = replace(
            SAMPLE_CHIHU_FRAME,
            sighting=SAMPLE_CHIHU_FRAME.sighting + "怕水，靠近火才把身子松开。",
        )
        with self.assertRaisesRegex(AuditError, "直接粘贴了后台习性词条"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_undeclared_phantom_medium(self) -> None:
        stances = copy.deepcopy(SAMPLE_CHIHU_FRAME.stances)
        stances["冷酷"] = replace(
            stances["冷酷"],
            solo_results={
                **stances["冷酷"].solo_results,
                "failure": "你去抓赤灵狐，指节上的伤口忽然崩裂。火灵气只剩一点残在焦尾上，其余没到你手上。",
            },
        )
        bad = replace(SAMPLE_CHIHU_FRAME, stances=stances)
        with self.assertRaisesRegex(AuditError, "无主媒介词「伤口」"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_posture_contradiction(self) -> None:
        bad = replace(
            SAMPLE_CHIHU_FRAME,
            posture="distant",
            probe="它已经握在你手里，" + SAMPLE_CHIHU_FRAME.probe,
        )
        with self.assertRaisesRegex(AuditError, "姿态为 distant"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_wheel_talk_repeated_ngram(self) -> None:
        bad = replace(
            SAMPLE_CHIHU_FRAME,
            solo_poise="你一掌按稳袖后的水囊，赤灵狐紧绷的焦尾再度绷起，泉眼翻涌起数颗滚泡。",
        )
        with self.assertRaisesRegex(AuditError, "车轱辘话重复短语"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_fullname_stutter_in_outcome(self) -> None:
        stances = copy.deepcopy(SAMPLE_CHIHU_FRAME.stances)
        stances["守正"] = replace(
            stances["守正"],
            solo_results={
                **stances["守正"].solo_results,
                "success": "你挡开泉水，赤灵狐伏稳，赤灵狐吐出热意，火灵气顺着热意收进你掌心。",
            },
        )
        bad = replace(SAMPLE_CHIHU_FRAME, stances=stances)
        with self.assertRaisesRegex(AuditError, "应严格为 1 次"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=False)

    def test_rejects_stranger_speaking_or_slot(self) -> None:
        turns = dict(SAMPLE_CHIHU_FRAME.rival.turns)
        turns["stranger"] = BeatSpec(
            action=turns["stranger"].action,
            lines=(("你", "你不认识我，别动水袋。"),),
        )
        bad = replace(SAMPLE_CHIHU_FRAME, rival=replace(SAMPLE_CHIHU_FRAME.rival, turns=turns))
        with self.assertRaisesRegex(AuditError, "生人分支不互通姓名"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=True)

    def test_rejects_missing_rival_closure_in_together(self) -> None:
        stances = copy.deepcopy(SAMPLE_CHIHU_FRAME.stances)
        stances["守正"] = replace(
            stances["守正"],
            together_results={
                **stances["守正"].together_results,
                "success": "你挡住水星，赤灵狐伏稳原处，火灵气顺着热意收进你掌心。",
            },
        )
        bad = replace(SAMPLE_CHIHU_FRAME, stances=stances)
        with self.assertRaisesRegex(AuditError, "未回应「那人」的后续动作"):
            render_novel_event(self.chihu, bad, "炼气", "后期", together=True)


if __name__ == "__main__":
    unittest.main()
