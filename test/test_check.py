"""python -B -m unittest test.test_check"""
import unittest

import numpy as np

from tools.check import check_order, check_today, day_of, read, HERE


class Orders(unittest.TestCase):
    def setUp(self):
        self.day = day_of(read(HERE / "public/july.json")["days"][1])
        self.load = self.day["homes"][1]
        self.mw = self.day["stations"][1]
        self.none = np.zeros(len(self.load) + len(self.mw))

    def test_same_bus_cannot_hide_a_station_above_its_remaining_limit(self):
        self.assertEqual(self.day["stations"][0][59], self.day["stations"][0][61])
        down = np.zeros_like(self.mw)
        down[59] = self.mw[59] * 0.3
        first = check_order(self.day, self.none, self.load * (down.sum() / self.load.sum()), down)
        down[:] = 0
        down[61] = 2
        homes = self.load * (2 / self.load.sum())
        check_order(self.day, first, homes, down)
        down[59] += 1
        down[61] -= 1
        with self.assertRaisesRegex(ValueError, "bounds"):
            check_order(self.day, first, homes, down)

    def test_parts_balance_and_combined_cap(self):
        homes = self.load * 0.06
        down = self.mw * (homes.sum() / self.mw.sum())
        first = check_order(self.day, self.none, homes, down)
        with self.assertRaisesRegex(ValueError, "cap"):
            check_order(self.day, first, homes, down)
        with self.assertRaisesRegex(ValueError, "balance"):
            check_order(self.day, self.none, homes, down / 2)
        for part in (-1, self.load[0] * 0.2 + 1):
            homes[0] = part
            with self.assertRaisesRegex(ValueError, "bounds"):
                check_order(self.day, self.none, homes, down)

    def test_nonfinite_values_never_reach_a_maximum(self):
        for x in (np.nan, np.inf, -np.inf):
            down = np.zeros_like(self.mw)
            down[0] = x
            with self.assertRaisesRegex(ValueError, "non-finite"):
                check_order(self.day, self.none, self.load * 0, down)
            with self.assertRaisesRegex(ValueError, "non-finite"):
                check_today(np.array([0, 0, x]))
