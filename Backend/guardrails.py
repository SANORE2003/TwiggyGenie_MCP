"""Ordering guardrails enforced in code, independent of any LLM prompt."""
import re

# Orders whose total is above this amount need a second, explicit confirmation.
HIGH_VALUE_LIMIT = 2000
DIETS = ("veg", "jain", "eggetarian", "nonveg")
ALLERGEN_ALIASES = {"wheat": "gluten", "milk": "dairy", "lactose": "dairy"}
MAX_ALLERGENS = 30


def norm(value):
    return str(value).lower().replace("-", "").replace("_", "").replace(" ", "")


def diet_ok(dish, diet):
    """Unknown veg_type values count as non-veg, to stay on the safe side."""
    kind = norm(dish.get("veg_type"))
    veg = kind in ("veg", "vegetarian", "vegan")
    if diet == "veg":
        return veg
    if diet == "jain":
        return veg and dish.get("jain_friendly") is True
    if diet == "eggetarian":
        return veg or kind in ("egg", "eggetarian")
    return True


def clean_allergens(raw):
    """Accept a list of strings (or ';'/',' separated string) -> clean list."""
    if raw is None:
        return []
    if isinstance(raw, str):
        raw = re.split(r"[;,]", raw)
    if not isinstance(raw, (list, tuple, set)):
        return []
    out = []
    for item in raw:
        text = str(item).strip().lower()[:40]
        if text and text not in out:
            out.append(text)
    return out[:MAX_ALLERGENS]


def has_allergen(dish, allergens):
    """'nut' also matches tree_nut and peanut. Accepts a list or 'gluten;tree_nut'."""
    found = dish.get("allergens") or []
    if isinstance(found, str):
        found = found.split(";")
    avoid = [
        norm(ALLERGEN_ALIASES.get(str(a).lower(), a)).rstrip("s")
        for a in clean_allergens(allergens)
    ]
    return any(a and a in norm(f) for a in avoid for f in found)


def blocked_reason(dish, user):
    """Why this user's saved profile forbids a dish, or None."""
    user = user or {}
    if not diet_ok(dish, user.get("diet")):
        return f"{dish['name']} does not fit your {user['diet']} diet."
    if has_allergen(dish, user.get("allergens", [])):
        return f"{dish['name']} contains one of your allergens."
    return None


def over_budget(total, user):
    budget = (user or {}).get("budget")
    return bool(budget) and total > budget
