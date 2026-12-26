"""Preference memory: what a user usually orders, worked out from past orders."""
from collections import Counter

from guardrails import blocked_reason

HISTORY_LIMIT = 50


def order_memory(db, user):
    """Return {"usual": [...], "last": [...], "has_history": bool}.

    `usual` is ranked by how many past orders contain the dish, then by how
    recent it is. Cancelled orders don't count. Dishes that are no longer sold,
    whose restaurant is closed, or that break the current diet/allergens are
    left out, so everything returned can be ordered now.
    """
    from commerce import DISHES, _dish

    orders = list(
        db.orders.find(
            {"user_id": user["_id"], "status": {"$nin": ["CANCELLED", "cancelled"]}},
            {"items": 1},
        )
        .sort("created_at", -1)
        .limit(HISTORY_LIMIT)
    )
    times, quantities = Counter(), {}
    for order in orders:  # newest first, so Counter ties keep the recent dish first
        for item in order.get("items") or []:
            dish_id = item.get("dish_id")
            times[dish_id] += 1
            quantities.setdefault(dish_id, Counter())[int(item.get("qty") or 1)] += 1

    def entry(dish_id, quantity):
        if dish_id not in DISHES:
            return None
        dish = _dish(dish_id)
        if not dish.get("is_open") or blocked_reason(dish, user):
            return None
        return {
            "item_id": dish_id,
            "name": dish.get("name"),
            "restaurant_id": dish.get("restaurant_id"),
            "restaurant_name": dish.get("restaurant_name"),
            "restaurant_city": dish.get("restaurant_city"),
            "price": dish.get("price"),
            "rating": dish.get("rating"),
            "quantity": quantity,
            "times": times[dish_id],
        }

    usual = [entry(i, quantities[i].most_common(1)[0][0]) for i, _ in times.most_common()]
    last = [
        entry(item.get("dish_id"), int(item.get("qty") or 1))
        for item in (orders[0].get("items") or [] if orders else [])
    ]
    return {
        "usual": [e for e in usual if e],
        "last": [e for e in last if e],
        "has_history": bool(orders),
    }
