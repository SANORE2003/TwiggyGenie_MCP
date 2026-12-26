"""Rules that must hold without a database, an LLM or the MCP server."""
import unittest
from datetime import datetime, timedelta, timezone

from flask import Flask

import agent
import suggestions
from guardrails import blocked_reason, diet_ok, has_allergen, over_budget
from simulator import CANCELLED, status_at


def dish(**changes):
    return {"name": "Test dish", "veg_type": "veg", "jain_friendly": True, "allergens": [], **changes}


class Guardrails(unittest.TestCase):
    def test_diets(self):
        self.assertFalse(diet_ok(dish(veg_type="nonveg"), "veg"))
        self.assertFalse(diet_ok(dish(veg_type="egg"), "veg"))
        self.assertTrue(diet_ok(dish(veg_type="egg"), "eggetarian"))
        self.assertFalse(diet_ok(dish(jain_friendly=False), "jain"))
        self.assertTrue(diet_ok(dish(veg_type="nonveg"), "nonveg"))

    def test_allergens_and_aliases(self):
        self.assertTrue(has_allergen(dish(allergens=["tree_nut"]), ["nut"]))
        self.assertTrue(has_allergen(dish(allergens=["dairy"]), ["milk"]))
        self.assertFalse(has_allergen(dish(allergens=["soy"]), ["peanut"]))
        self.assertIn("allergens", blocked_reason(dish(allergens=["peanut"]), {"diet": "veg", "allergens": ["peanut"]}))

    def test_budget(self):
        self.assertTrue(over_budget(501, {"budget": 500}))
        self.assertFalse(over_budget(500, {"budget": 500}))
        self.assertFalse(over_budget(9999, {"budget": None}))


class Lifecycle(unittest.TestCase):
    def test_status_follows_elapsed_time(self):
        now = datetime.now(timezone.utc)
        for share, expected in (
            (0.0, "PLACED"), (0.1, "ACCEPTED"), (0.3, "PREPARING"),
            (0.6, "OUT_FOR_DELIVERY"), (1.1, "DELIVERED"),
        ):
            order = {"status": "PLACED", "sim_eta_seconds": 100, "created_at": now - timedelta(seconds=100 * share)}
            self.assertEqual(status_at(order, now)["status"], expected)

    def test_cancelled_stays_cancelled(self):
        now = datetime.now(timezone.utc)
        order = {"status": CANCELLED, "sim_eta_seconds": 10, "created_at": now - timedelta(hours=1)}
        self.assertEqual(status_at(order, now)["status"], CANCELLED)


class MessageParsing(unittest.TestCase):
    def test_only_a_clear_yes_confirms(self):
        for text in ("yes", "Yes please", "ok", "go ahead"):
            self.assertTrue(agent._is_pure_yes(text), text)
        for text in ("yes but make it spicy", "yesterday", "no", "what is a dosa?"):
            self.assertFalse(agent._is_pure_yes(text), text)

    def test_questions_are_not_orders(self):
        self.assertTrue(agent._is_question("which biryani is the spiciest?"))
        self.assertFalse(agent._is_question("can you add masala dosa?"))

    def test_each_dish_keeps_its_own_quantity(self):
        raw = {"action": "add", "items": [{"query": "gulab jamun"}, {"query": "chicken biryani"}]}
        plan = agent._merge_rule_plan(raw, "add 2 gulab jamun and a chicken biryani", {})
        self.assertEqual([i["quantity"] for i in plan["items"]], [2, 1])

    def test_limits_come_from_the_text(self):
        plan = agent._merge_rule_plan({"action": "order"}, "something spicy under ₹300 in 30 minutes", {})
        self.assertEqual((plan["max_total"], plan["max_eta_minutes"], plan["min_spice"]), (300, 30, 3))

    def test_a_fully_blocked_cuisine_is_explained(self):
        profile = {"diet": "veg", "allergens": ["soy"]}
        self.assertIn("no soy", agent._catalog_blocked_reason({"query": "chinese"}, profile))
        self.assertIsNone(agent._catalog_blocked_reason({"query": "chinese"}, {"diet": "veg", "allergens": []}))


class Suggestions(unittest.TestCase):
    def test_time_picks_the_meal(self):
        for hour, slot in ((8, "breakfast"), (13, "lunch"), (17, "evening snack"), (20, "dinner"), (1, "late-night snack")):
            self.assertEqual(suggestions.slot_at(datetime(2026, 1, 1, hour, tzinfo=suggestions.IST)), slot)

    def test_weather_picks_the_mood(self):
        self.assertEqual(suggestions.mood_of(26, 63), "rainy")
        self.assertEqual(suggestions.mood_of(36, 0), "hot")
        self.assertEqual(suggestions.mood_of(12, 0), "cold")
        self.assertIsNone(suggestions.mood_of(25, 2))

    def test_only_plain_suggestion_requests_match(self):
        parse = suggestions.parse_request
        for text, slot, mood in (
            ("What should I eat right now?", None, None),
            ("suggest something for this weather", None, None),
            ("it's raining, what should I eat?", None, "rainy"),
            ("suggest something for a hot day", None, "hot"),
            ("recommend something good for dinner", "dinner", None),
            ("What’s good for breakfast today?", "breakfast", None),
        ):
            self.assertEqual(parse(text), {"slot": slot, "mood": mood}, text)
        for text in (
            "something nice", "get me a light jain lunch", "add masala dosa", "suggest something hot",
            "what should I eat, I am allergic to soy", "suggest a biryani for dinner", "yes", "make it two",
            "order something for dinner", "where is my order now?", "what did I order today?",
        ):
            self.assertIsNone(parse(text), text)

    def test_suggestions_respect_the_profile(self):
        context = Flask(__name__).app_context()
        context.push()
        self.addCleanup(context.pop)
        for diet in ("veg", "jain", "eggetarian", "nonveg"):
            for allergens in ([], ["dairy"], ["gluten", "peanut"]):
                user = {"diet": diet, "allergens": allergens}
                for slot in suggestions.SLOTS:
                    for mood in (None, *suggestions.MOODS):
                        dishes = suggestions.pick_dishes(user, slot, mood, "Pune")
                        self.assertTrue(dishes, (diet, allergens, slot, mood))
                        for found in dishes:
                            self.assertTrue(found["is_open"])
                            self.assertIsNone(blocked_reason(found, user))


if __name__ == "__main__":
    unittest.main()
