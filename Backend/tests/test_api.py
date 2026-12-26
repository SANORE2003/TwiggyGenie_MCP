"""Commerce API tests. They use their own throwaway database and need MongoDB."""
import os
import unittest
from unittest import mock

os.environ["MONGO_DB_NAME"] = "twiggy_genie_unittest"
os.environ["ENABLE_EVAL_TOKEN"] = "1"

from app import app, client, db  # noqa: E402
from commerce import DISHES, LINKS, RESTAURANTS  # noqa: E402

try:
    client.admin.command("ping")
    MONGO_UP = True
except Exception:
    MONGO_UP = False


def find_dish(match, is_open=True):
    return next(
        d["id"] for d in DISHES.values()
        if (RESTAURANTS[LINKS[d["id"]]].get("is_open") is True) == is_open and match(d)
    )


def tearDownModule():
    if MONGO_UP and db.name == "twiggy_genie_unittest":
        client.drop_database(db.name)


@unittest.skipUnless(MONGO_UP, "MongoDB is not running")
class CommerceApi(unittest.TestCase):
    def setUp(self):
        self.http = app.test_client()

    def user(self, **profile):
        body = {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, **profile}
        response = self.http.post("/api/eval/token", json=body)
        self.assertEqual(response.status_code, 201)
        return {"Authorization": "Bearer " + response.get_json()["token"]}

    def add(self, user, dish_id, quantity=1):
        return self.http.post("/api/cart/items", json={"item_id": dish_id, "quantity": quantity}, headers=user)

    def preview(self, user, **body):
        return self.http.post("/api/orders/preview", json=body, headers=user).get_json()

    def place(self, user, confirmation_id):
        return self.http.post("/api/orders", json={"confirmation_id": confirmation_id}, headers=user)

    def test_login_is_required(self):
        self.assertEqual(self.http.get("/api/cart").status_code, 401)

    def test_cart_refuses_unsafe_dishes(self):
        user = self.user()
        safe = lambda d: d["veg_type"] == "veg" and "peanut" not in d["allergens"]  # noqa: E731
        self.assertEqual(self.add(user, find_dish(lambda d: d["veg_type"] == "nonveg")).status_code, 409)
        self.assertEqual(self.add(user, find_dish(lambda d: "peanut" in d["allergens"])).status_code, 409)
        self.assertEqual(self.add(user, find_dish(safe, is_open=False)).status_code, 409)
        self.assertEqual(self.add(user, find_dish(lambda d: safe(d) and d["price"] > 100), 5).status_code, 409)
        self.assertEqual(self.http.get("/api/cart", headers=user).get_json()["items"], [])

    def test_order_needs_a_valid_single_use_confirmation(self):
        user, other = self.user(), self.user()
        self.assertEqual(self.place(user, "made-up").status_code, 409)
        self.add(user, find_dish(lambda d: d["veg_type"] == "veg" and "peanut" not in d["allergens"] and d["price"] < 200))
        confirmation = self.preview(user)["confirmation_id"]
        self.assertEqual(self.place(other, confirmation).status_code, 409)
        placed = self.place(user, confirmation)
        self.assertEqual(placed.status_code, 201)
        self.assertEqual(self.place(user, confirmation).status_code, 409)
        order_id = placed.get_json()["order"]["id"]
        self.assertEqual(self.http.get(f"/api/orders/{order_id}", headers=other).status_code, 404)
        self.assertEqual(self.http.post(f"/api/orders/{order_id}/cancel", headers=user).status_code, 200)

    def test_above_2000_needs_a_second_yes(self):
        user = self.user(diet="nonveg", allergens=[], budget=None)
        self.add(user, find_dish(lambda d: d["price"] >= 250), 10)
        first = self.preview(user)
        self.assertTrue(first["requires_reconfirmation"])
        self.assertEqual(self.place(user, first["confirmation_id"]).status_code, 409)
        second = self.preview(user, confirm_high_value=True)
        self.assertEqual(self.place(user, second["confirmation_id"]).status_code, 201)

    def test_weather_suggestion_in_the_chat(self):
        user = self.user(budget=300)
        rain = {"temperature": 23, "mood": "rainy"}
        with mock.patch("suggestions.city_weather", return_value=rain):
            chip = self.http.get("/api/agent/suggestion", headers=user).get_json()["suggestion"]
            chat = self.http.post(
                "/api/agent/chat", json={"message": "suggest something for dinner in this weather under 250"}, headers=user
            ).get_json()
        self.assertEqual((chip["temperature"], chip["mood"], chip["city"]), (23, "rainy", "Bengaluru"))
        self.assertEqual(self.add(user, chip["item_id"]).status_code, 200)  # safe for this profile and budget
        self.http.delete(f"/api/cart/items/{chip['item_id']}", headers=user)
        self.assertIn("23°C and rainy in Bengaluru", chat["reply"])
        self.assertIn("for dinner", chat["reply"])
        self.assertEqual((chat["usage"]["calls"], chat["cart"]), (0, []))  # no model call, nothing added
        saved = db.agent_sessions.find_one({"_id": chat["conversation_id"]})["choices"]["options"]
        self.assertTrue(saved)
        self.assertTrue(all(o["price"] * 1.05 + 40 <= 251 for o in saved))

    def test_search_filters(self):
        found = self.http.get(
            "/api/restaurants?min_spice=4&max_price=300&max_eta_minutes=45&veg_type=veg&exclude_allergens=peanut",
            headers=self.user(),
        ).get_json()["dishes"]
        self.assertTrue(found)
        for d in found:
            self.assertGreaterEqual(d["spice_level"], 4)
            self.assertLessEqual(d["price"], 300)
            self.assertLessEqual(d["eta_minutes"], 45)
            self.assertEqual(d["veg_type"], "veg")
            self.assertNotIn("peanut", d["allergens"])


if __name__ == "__main__":
    unittest.main()
