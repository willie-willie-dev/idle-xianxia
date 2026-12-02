"""极小世界：每种东西先有一条用例，生成器换种子就换一套，设定本身不变。"""

from __future__ import annotations

import json
import unittest

from catalog import ARTIFACTS, BEASTS, PLANTS
from generate import JSON_PATH, SQL_PATH, generate_world
from lands import LAND_BY_ID
from lore import LORE


def _by_name(pool, name):
    return next(item for item in pool if item.name == name)


class CatalogCase(unittest.TestCase):
    def test_plant_case_is_fixed(self) -> None:
        herb = _by_name(PLANTS, "白茎雪草")
        self.assertEqual(herb.land_id, "wood-grove")
        self.assertEqual(herb.color, "茎白，叶缘一点青")
        self.assertIn("汁能止血", herb.nature)
        self.assertIn("叶缘会收紧", herb.nature)

    def test_beast_case_is_fixed(self) -> None:
        fox = _by_name(BEASTS, "白灵狐")
        self.assertEqual(fox.land_id, "wood-grove")
        self.assertEqual(fox.color, "毛白，耳尖一点血色")
        self.assertIn("伤腿藏到身下", fox.nature)
        self.assertIn("把伤侧过来", fox.nature)

    def test_artifact_case_is_fixed(self) -> None:
        jade = _by_name(ARTIFACTS, "冷面玉简")
        self.assertEqual(jade.land_id, "metal-vein")
        self.assertEqual(jade.color, "玉色青白")
        self.assertIn("凉气压进去", jade.nature)
        self.assertIn("凉气就散", jade.nature)

    def test_every_setting_hangs_on_a_known_land(self) -> None:
        for setting in (*PLANTS, *BEASTS, *ARTIFACTS):
            self.assertIn(setting.land_id, LAND_BY_ID)
            self.assertTrue(setting.color)
            self.assertTrue(setting.form)
            self.assertTrue(setting.nature)

    def test_every_setting_has_origin_and_qi(self) -> None:
        keys = [item.key for item in (*PLANTS, *BEASTS, *ARTIFACTS)]
        self.assertEqual(sorted(keys), sorted(LORE))
        for key in keys:
            origin, qi = LORE[key]
            self.assertGreater(len(origin), 12, key)
            self.assertIn("灵气", qi)


class GeneratorCase(unittest.TestCase):
    def test_same_seed_is_the_same_set(self) -> None:
        self.assertEqual(generate_world(1), generate_world(1))

    def test_another_seed_picks_a_different_set(self) -> None:
        one = {item.name for item in generate_world(1).beings()}
        two = {item.name for item in generate_world(2).beings()}
        self.assertNotEqual(one, two)

    def test_picked_being_keeps_its_catalog_setting(self) -> None:
        fox = _by_name(BEASTS, "白灵狐")
        for seed in range(1, 30):
            found = [item for item in generate_world(seed).beasts if item.name == "白灵狐"]
            if not found:
                continue
            self.assertEqual(found[0].color, fox.color)
            self.assertEqual(found[0].form, fox.form)
            self.assertEqual(found[0].nature, fox.nature)
            self.assertEqual(found[0].land_name, "青林")
            return
        self.fail("三十个种子里白灵狐一次都没被抽到")

    def test_frozen_seed_one_matches_the_generator(self) -> None:
        frozen = json.loads(JSON_PATH.read_text(encoding="utf-8"))
        self.assertEqual(frozen, generate_world(1).as_json())
        sql = SQL_PATH.read_text(encoding="utf-8")
        for being in generate_world(1).beings():
            self.assertIn(being.name, sql)
            self.assertIn(being.land_id, sql)
        for land_id in ("wood-grove", "metal-vein", "spirit-spring", "volcano", "earth-field", "void-rift", "chaos-sea"):
            self.assertIn(land_id, sql)


if __name__ == "__main__":
    unittest.main()
