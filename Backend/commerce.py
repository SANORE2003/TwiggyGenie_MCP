"""Restaurant search, menu, cart, preview and cancel routes used by the MCP server."""
import json
import math
import os
import re
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, g, jsonify, request
from pymongo.errors import PyMongoError

from auth import _clean_address, _create_token, get_db, token_required
from guardrails import (
    DIETS,
    HIGH_VALUE_LIMIT,
    blocked_reason,
    clean_allergens,
    diet_ok,
    has_allergen,
    norm,
    over_budget,
)
from orders import (
    DELIVERY_FEE,
    FREE_DELIVERY_THRESHOLD,
    MAX_ITEMS,
    MAX_QTY_PER_ITEM,
    TAX_RATE,
)
from simulator import CANCELLABLE_STATUSES, CANCELLED, sync_order

commerce_bp = Blueprint("commerce", __name__, url_prefix="/api")
DATA_DIR = Path(__file__).resolve().parent / "twiggy_genie_v1"

AVG_DELIVERY_SPEED_KMH = float(os.getenv("AVG_DELIVERY_SPEED_KMH", "20") or 20)
CITY_CENTERS = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Pune": (18.5204, 73.8567),
    "Chennai": (13.0827, 80.2707),
}
FILLER = {"food", "dish", "dishes", "item", "items", "some", "something", "a", "the"}


def _load(name):
    with open(DATA_DIR / f"{name}.json", encoding="utf-8") as fh:
        data = json.load(fh)
    return data.get(name, []) if isinstance(data, dict) else data


def _rid(restaurant):
    return str(restaurant.get("id") or restaurant.get("restaurant_id"))


RESTAURANTS = {_rid(r): r for r in _load("restaurants")}
DISHES = {d["id"]: d for d in _load("dishes")}
NAMES = {str(r.get("name")): rid for rid, r in RESTAURANTS.items()}


def _restaurant_of(dish):
    """Find the dish's restaurant from any 'rest...' field (id, name or object)."""
    for key, value in dish.items():
        if "rest" in key.lower():
            value = value.get("id") if isinstance(value, dict) else value
            if str(value) in RESTAURANTS:
                return str(value)
            if str(value) in NAMES:
                return NAMES[str(value)]
    return None


LINKS = {dish_id: _restaurant_of(d) for dish_id, d in DISHES.items()}
print(
    f"Loaded {len(RESTAURANTS)} restaurants, {len(DISHES)} dishes, "
    f"{sum(1 for v in LINKS.values() if v)} dishes linked to a restaurant"
)


def _error(message, status=400):
    return jsonify({"message": message}), status


@commerce_bp.errorhandler(PyMongoError)
def _db_error(_):
    return _error("Database unavailable. Please try again.", 503)


# ---------------------------------------------------------------------------
# Profile / diet / allergen / ETA helpers
# ---------------------------------------------------------------------------


def _is_open(rid):
    return (RESTAURANTS.get(rid) or {}).get("is_open") is True


def _city_center(city):
    if not city:
        return None
    wanted = str(city).strip().lower()
    for name, (lat, lng) in CITY_CENTERS.items():
        if name.lower() == wanted:
            return {"lat": lat, "lng": lng}
    return None


def _delivery_point(user):
    """Where the user's delivery is going: saved profile coordinates or city centre."""
    user = user or {}
    address = user.get("address") or {}
    try:
        lat = float(address.get("lat"))
        lng = float(address.get("lng"))
        if -90 <= lat <= 90 and -180 <= lng <= 180:
            return {"lat": lat, "lng": lng}
    except (TypeError, ValueError):
        pass
    return _city_center(address.get("city") or user.get("city"))


def _distance_km(a, b):
    """Great-circle distance between two {lat, lng} points."""
    lat1, lng1 = math.radians(a["lat"]), math.radians(a["lng"])
    lat2, lng2 = math.radians(b["lat"]), math.radians(b["lng"])
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(min(1.0, h)))


def _restaurant_point(rid):
    restaurant = RESTAURANTS.get(rid) or {}
    try:
        lat, lng = float(restaurant["lat"]), float(restaurant["lng"])
        if -90 <= lat <= 90 and -180 <= lng <= 180:
            return {"lat": lat, "lng": lng}
    except (KeyError, TypeError, ValueError):
        pass
    return None


def _travel_minutes(rid, point):
    """Distance-based travel time from the restaurant to the delivery point."""
    if point is None:
        return 0
    rp = _restaurant_point(rid)
    if rp is None:
        return 0
    km = _distance_km(rp, point)
    if km <= 0.05:
        return 0
    return max(1, math.ceil(km / max(AVG_DELIVERY_SPEED_KMH, 1) * 60))


def _dish(dish_id, point=None):
    """Catalogue dish enriched with restaurant info and delivery ETA."""
    rid = LINKS.get(dish_id)
    restaurant = RESTAURANTS.get(rid) or {}
    base = {
        **DISHES[dish_id],
        "item_id": dish_id,
        "restaurant_id": rid,
        "restaurant_name": restaurant.get("name"),
        "restaurant_city": restaurant.get("city"),
        "cuisine": restaurant.get("cuisine"),
        "is_open": restaurant.get("is_open") is True,
    }
    if point is None and hasattr(g, "current_user"):
        point = _delivery_point(g.current_user)
    travel = _travel_minutes(rid, point)
    prep = int(base.get("prep_minutes", 0) or 0)
    base["travel_minutes"] = travel
    base["eta_minutes"] = prep + travel
    base["distance_km"] = (
        round(_distance_km(_restaurant_point(rid), point), 2)
        if point is not None and _restaurant_point(rid) is not None
        else None
    )
    return base


def _diet_ok(dish, diet):
    return diet_ok(dish, diet)


def _has_allergen(dish, allergens):
    return has_allergen(dish, allergens)


def _blocked(dish):
    """Why this user's saved profile forbids a dish, or None."""
    return blocked_reason(dish, g.current_user)


def _over_budget(total):
    return over_budget(total, g.current_user)


def _matches(words, *values):
    text = " ".join(str(v) for v in values if v is not None).lower()
    return all(word in text for word in words)


def _allergen_args(args):
    raw = args.getlist("exclude_allergens") if hasattr(args, "getlist") else []
    values = []
    for item in raw:
        values.extend(re.split(r"[,;]", str(item)))
    return clean_allergens(values)


def _wanted(dish, args):
    """Does the dish match the filters in this request?"""
    veg_type = args.get("veg_type")
    if veg_type == "nonveg":
        if norm(dish.get("veg_type")) != "nonveg":
            return False
    elif veg_type and not diet_ok(dish, veg_type):  # veg / eggetarian / jain
        return False
    if str(args.get("jain_friendly", "")).lower() in ("true", "1", "yes"):
        if dish.get("jain_friendly") is not True:
            return False
    if has_allergen(dish, _allergen_args(args)):
        return False
    if dish.get("prep_minutes", 0) > args.get("max_prep_minutes", math.inf, type=float):
        return False
    max_eta = args.get("max_eta_minutes", type=float)
    if max_eta is not None and dish.get("eta_minutes", 0) > max_eta:
        return False
    return (
        dish["price"] <= args.get("max_price", math.inf, type=float)
        and dish.get("spice_level", 0) <= args.get("max_spice", math.inf, type=float)
        and dish.get("spice_level", 0) >= args.get("min_spice", 0, type=float)
        and dish.get("rating", 0) >= args.get("min_rating", 0, type=float)
    )


def _restaurant_public(restaurant, *, with_description=False):
    keys = [
        "id", "name", "city", "cuisine", "rating", "lat", "lng",
        "open_hours", "is_open", "price_band",
    ]
    if with_description:
        keys.append("description")
    return {key: restaurant.get(key) for key in keys if key in restaurant}


# ---------------------------------------------------------------------------
# Search / menu / catalog / geocoding
# ---------------------------------------------------------------------------


@commerce_bp.get("/restaurants")
@token_required
def search():
    args = request.args
    words = [w for w in args.get("q", "").lower().split() if w not in FILLER]
    cuisine = (args.get("cuisine") or "").strip().lower()
    budget = g.current_user.get("budget")
    point = _delivery_point(g.current_user)
    try:
        limit = max(1, min(700, int(args.get("limit", 10))))
    except (TypeError, ValueError):
        limit = 10

    dishes = []
    for dish_id in DISHES:
        d = _dish(dish_id, point)
        rid = d["restaurant_id"]
        if not d["is_open"]:
            continue
        if cuisine and cuisine not in str(d.get("cuisine") or "").lower():
            continue
        if args.get("restaurant_id") not in (None, rid):
            continue
        if _blocked(d) or (budget and d["price"] > budget):
            continue
        if not _matches(
            words,
            d["name"],
            d.get("restaurant_name"),
            d.get("restaurant_city"),
            d.get("cuisine"),
        ):
            continue
        if not _wanted(d, args):
            continue
        dishes.append(d)

    sort_by = args.get("sort_by", "rating")
    if sort_by == "price":
        dishes.sort(key=lambda d: d.get("price", 0))
    elif sort_by in ("prep_minutes", "eta_minutes"):
        dishes.sort(key=lambda d: d.get(sort_by, 0))
    else:
        dishes.sort(key=lambda d: d.get("rating", 0), reverse=True)

    found = []
    for rid, restaurant in RESTAURANTS.items():
        if restaurant.get("is_open") is not True:
            continue
        if cuisine and cuisine not in str(restaurant.get("cuisine") or "").lower():
            continue
        if words and not _matches(
            words,
            restaurant.get("name"),
            restaurant.get("city"),
            restaurant.get("cuisine"),
        ):
            continue
        if words or cuisine:
            found.append(_restaurant_public(restaurant))

    return jsonify(
        {
            "total_matches": len(dishes),
            "dishes": dishes[:limit],
            "restaurants": found[:5],
            "filters": {
                "cuisine": cuisine or None,
                "max_eta_minutes": args.get("max_eta_minutes", type=float),
                "delivery_point": point,
            },
        }
    )


@commerce_bp.get("/catalog")
def catalog():
    """Full menu catalogue for the web app (browsing is not profile-filtered)."""
    restaurants = [_restaurant_public(r) for r in RESTAURANTS.values()]
    dishes = []
    for dish_id, dish in DISHES.items():
        rid = LINKS.get(dish_id)
        restaurant = RESTAURANTS.get(rid) or {}
        dishes.append(
            {
                "id": dish_id,
                "name": dish.get("name"),
                "veg_type": dish.get("veg_type"),
                "jain_friendly": bool(dish.get("jain_friendly")),
                "spice_level": dish.get("spice_level", 0),
                "allergens": dish.get("allergens") or [],
                "price": dish.get("price"),
                "prep_minutes": dish.get("prep_minutes", 0),
                "rating": dish.get("rating", 0),
                "restaurant_id": rid,
                "restaurant_name": restaurant.get("name"),
                "city": restaurant.get("city"),
                "cuisine": restaurant.get("cuisine"),
                "is_open": restaurant.get("is_open") is True,
            }
        )
    return jsonify({"restaurants": restaurants, "dishes": dishes})


NOMINATIM_URL = "https://nominatim.openstreetmap.org"


def _nominatim(path, params):
    url = f"{NOMINATIM_URL}/{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "TwiggyGenie/1.0 (food delivery demo)",
            "Accept": "application/json",
            "Accept-Language": "en",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


@commerce_bp.get("/geo/reverse")
def geo_reverse():
    """Proxy reverse-geocoding so the browser doesn't hit CORS or leak its IP."""
    try:
        lat = float(request.args.get("lat"))
        lng = float(request.args.get("lng"))
    except (TypeError, ValueError):
        return _error("lat and lng are required.", 400)
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return _error("Invalid coordinates.", 400)
    data = _nominatim(
        "reverse",
        {"format": "jsonv2", "addressdetails": 1, "zoom": 18, "lat": lat, "lon": lng},
    )
    if not isinstance(data, dict):
        return _error("Could not look up this location right now.", 502)
    return jsonify({"result": data})


@commerce_bp.get("/geo/search")
def geo_search():
    """Forward-geocode a typed address to map coordinates."""
    query = str(request.args.get("q") or "").strip()[:300]
    if len(query) < 3:
        return _error("Address is too short.", 400)
    data = _nominatim("search", {"format": "jsonv2", "limit": 1, "q": query})
    if not isinstance(data, list):
        return _error("Could not look up this address right now.", 502)
    return jsonify({"results": data[:1]})


@commerce_bp.get("/restaurants/<restaurant_id>/menu")
@token_required
def menu(restaurant_id):
    restaurant = RESTAURANTS.get(restaurant_id)
    if restaurant is None:
        return _error("Restaurant not found.", 404)
    if restaurant.get("is_open") is not True:
        return _error(
            f"{restaurant.get('name', 'This restaurant')} is currently closed and can't take orders.",
            409,
        )
    point = _delivery_point(g.current_user)
    items = []
    for dish_id, rid in LINKS.items():
        if rid != restaurant_id:
            continue
        dish = _dish(dish_id, point)
        if _blocked(dish) or not _wanted(dish, request.args):
            continue
        items.append(dish)
    items.sort(key=lambda d: d.get("rating", 0), reverse=True)
    return jsonify(
        {
            "restaurant": _restaurant_public(restaurant),
            "items": items[:40],
        }
    )


# ---------------------------------------------------------------------------
# Cart
# ---------------------------------------------------------------------------


def _cart_items():
    cart = get_db().carts.find_one({"_id": g.current_user["_id"]})
    return list(cart["items"]) if cart else []


def _save_cart(items):
    user_id = g.current_user["_id"]
    if items:
        get_db().carts.replace_one(
            {"_id": user_id}, {"_id": user_id, "items": items}, upsert=True
        )
    else:
        get_db().carts.delete_one({"_id": user_id})
    # Any cart change invalidates outstanding previews.
    get_db().confirmations.delete_many({"user_id": user_id})


def _priced(items):
    lines = []
    for item in items:
        dish = DISHES.get(item["id"])
        if dish is None:
            continue
        rid = LINKS.get(item["id"])
        restaurant = RESTAURANTS.get(rid) or {}
        lines.append(
            {
                "item_id": item["id"],
                "name": dish["name"],
                "price": int(dish["price"]),
                "qty": item["qty"],
                "line_total": int(dish["price"]) * item["qty"],
                "veg_type": dish.get("veg_type"),
                "jain_friendly": bool(dish.get("jain_friendly")),
                "allergens": dish.get("allergens") or [],
                "prep_minutes": dish.get("prep_minutes", 0),
                "restaurant_id": rid,
                "restaurant_name": restaurant.get("name"),
                "cuisine": restaurant.get("cuisine"),
                "is_open": restaurant.get("is_open") is True,
            }
        )
    subtotal = sum(line["line_total"] for line in lines)
    fee = 0 if subtotal >= FREE_DELIVERY_THRESHOLD or not lines else DELIVERY_FEE
    taxes = math.floor(subtotal * TAX_RATE + 0.5)
    return {
        "items": lines,
        "subtotal": subtotal,
        "delivery_fee": fee,
        "taxes": taxes,
        "total": subtotal + fee + taxes,
    }


def _normalize_item_list(raw):
    """Turn [{id/item_id, qty/quantity}] into merged [{id, qty}], with validation."""
    if not isinstance(raw, list) or not raw:
        return None, "Your cart is empty."
    if len(raw) > MAX_ITEMS:
        return None, "Too many different items in one order."
    merged = {}
    order = []
    for entry in raw:
        if not isinstance(entry, dict):
            return None, "Invalid item in cart."
        dish_id = str(entry.get("id") or entry.get("item_id") or "").strip()
        if not dish_id:
            return None, "Invalid item in cart."
        qty_raw = entry.get("qty", entry.get("quantity", 1))
        if isinstance(qty_raw, bool):
            return None, "Invalid quantity in cart."
        try:
            qty = int(qty_raw)
        except (TypeError, ValueError):
            return None, "Invalid quantity in cart."
        if qty != qty_raw and not isinstance(qty_raw, str):
            return None, "Invalid quantity in cart."
        if qty < 1:
            return None, f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}."
        if dish_id not in merged:
            merged[dish_id] = 0
            order.append(dish_id)
        merged[dish_id] += qty
        if merged[dish_id] > MAX_QTY_PER_ITEM:
            return None, f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}."
    return [{"id": dish_id, "qty": merged[dish_id]} for dish_id in order], None


def _check_items(items, user):
    """Check stock/open state and profile guardrails. Returns (message, status) or None."""
    for item in items:
        dish_id = item["id"]
        dish = DISHES.get(dish_id)
        if dish is None:
            return f"Dish {dish_id} is no longer available.", 404
        rid = LINKS.get(dish_id)
        restaurant = RESTAURANTS.get(rid) or {}
        if restaurant.get("is_open") is not True:
            return (
                f"{restaurant.get('name', 'This restaurant')} is currently closed and can't take orders.",
                409,
            )
        reason = blocked_reason(_dish(dish_id), user)
        if reason:
            return reason, 409
    return None


@commerce_bp.get("/cart")
@token_required
def view_cart():
    return jsonify(_priced(_cart_items()))


@commerce_bp.post("/cart/items")
@token_required
def add_item():
    data = request.get_json(silent=True) or {}
    dish_id = str(data.get("item_id", "")).strip()
    qty = data.get("quantity", 1)
    if dish_id not in DISHES:
        return _error("Dish not found.", 404)
    if isinstance(qty, bool) or not isinstance(qty, int) or qty < 1:
        return _error(f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}.")

    rid = LINKS.get(dish_id)
    if not _is_open(rid):
        name = (RESTAURANTS.get(rid) or {}).get("name", "This restaurant")
        return _error(f"{name} is currently closed and can't take orders.", 409)

    items = _cart_items()
    existing = next((i for i in items if i["id"] == dish_id), None)
    total_qty = (existing["qty"] if existing else 0) + qty
    if total_qty > MAX_QTY_PER_ITEM:
        return _error(f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}.")

    if existing:
        existing["qty"] = total_qty
    else:
        items.append({"id": dish_id, "qty": qty})

    reason = blocked_reason(_dish(dish_id), g.current_user)
    if reason:
        return _error(reason, 409)
    if _over_budget(_priced(items)["total"]):
        return _error(f"That would exceed your budget of {g.current_user['budget']}.", 409)

    _save_cart(items)
    return jsonify(_priced(items))


@commerce_bp.post("/cart/remove")
@token_required
def remove_item():
    data = request.get_json(silent=True) or {}
    dish_id = str(data.get("item_id", "")).strip()
    quantity = data.get("quantity")
    items = _cart_items()
    existing = next((i for i in items if i["id"] == dish_id), None)
    if existing is None:
        return _error("That dish isn't in your cart.", 404)
    if quantity is None:
        items = [i for i in items if i["id"] != dish_id]
    else:
        if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
            return _error("Quantity must be a positive whole number.")
        if existing["qty"] <= quantity:
            items = [i for i in items if i["id"] != dish_id]
        else:
            existing["qty"] -= quantity
    _save_cart(items)
    return jsonify(_priced(items))


# ---------------------------------------------------------------------------
# Preview / confirmations / cancel
# ---------------------------------------------------------------------------


class ConfirmationError(Exception):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.message = message
        self.status = status


@commerce_bp.post("/orders/preview")
@token_required
def preview():
    data = request.get_json(silent=True) or {}
    user = g.current_user

    if "items" in data and data.get("items") is not None:
        items, problem = _normalize_item_list(data.get("items"))
        if problem:
            return _error(problem, 400)
    else:
        raw_items = _cart_items()
        if not raw_items:
            return _error("Your cart is empty.")
        items, problem = _normalize_item_list(raw_items)
        if problem:
            return _error(problem, 400)

    problem = _check_items(items, user)
    if problem:
        return _error(*problem)

    pricing = _priced(items)
    confirm_over_budget = data.get("confirm_over_budget") is True
    if over_budget(pricing["total"], user) and not confirm_over_budget:
        return _error(
            f"That would exceed your budget of {user['budget']}.", 409
        )

    high_value = pricing["total"] > HIGH_VALUE_LIMIT
    confirm_high = data.get("confirm_high_value") is True
    high_value_confirmed = (not high_value) or confirm_high

    now = datetime.now(timezone.utc)
    confirmation_id = uuid.uuid4().hex
    db = get_db()
    # Never delete other live previews for this user. Checkout and the Genie
    # (and React StrictMode's double effects) can request previews at the same
    # time; every confirmation_id stays valid until it is used or expires.
    db.confirmations.delete_many({"user_id": user["_id"], "expires_at": {"$lte": now}})
    db.confirmations.insert_one(
        {
            "_id": confirmation_id,
            "user_id": user["_id"],
            "items": items,
            "total": pricing["total"],
            "high_value": high_value,
            "high_value_confirmed": high_value_confirmed,
            "over_budget_confirmed": confirm_over_budget,
            "expires_at": now + timedelta(minutes=10),
            "created_at": now,
        }
    )

    result = {
        "confirmation_id": confirmation_id,
        **pricing,
        "high_value": high_value,
        "high_value_limit": HIGH_VALUE_LIMIT,
        "requires_reconfirmation": bool(high_value and not confirm_high),
        "high_value_confirmed": bool(high_value_confirmed),
    }
    if result["requires_reconfirmation"]:
        result["message"] = (
            f"Your total is ₹{pricing['total']}, which is above ₹{HIGH_VALUE_LIMIT}. "
            "Please confirm again before placing this order."
        )
    return jsonify(result)


def consume_confirmation(confirmation_id):
    """Validate and consume a confirmation once. Raises ConfirmationError if invalid."""
    user_id = g.current_user["_id"]
    now = datetime.now(timezone.utc)
    query = {
        "_id": str(confirmation_id),
        "user_id": user_id,
        "expires_at": {"$gt": now},
    }
    doc = get_db().confirmations.find_one(query)
    if not doc:
        raise ConfirmationError(
            "Confirmation expired or already used. Preview the order again.", 409
        )
    if doc.get("high_value") and not doc.get("high_value_confirmed"):
        raise ConfirmationError(
            f"This order is above ₹{HIGH_VALUE_LIMIT}. "
            "Preview again with confirm_high_value=true after the user confirms a second time.",
            409,
        )
    consumed = get_db().confirmations.find_one_and_delete(query)
    if not consumed:
        raise ConfirmationError(
            "Confirmation expired or already used. Preview the order again.", 409
        )
    return consumed["items"], bool(consumed.get("over_budget_confirmed"))


@commerce_bp.post("/orders/<order_id>/cancel")
@token_required
def cancel(order_id):
    if not ObjectId.is_valid(order_id):
        return _error("Order not found.", 404)
    user_id = g.current_user["_id"]
    order = get_db().orders.find_one({"_id": ObjectId(order_id), "user_id": user_id})
    if order is None:
        return _error("Order not found.", 404)
    order = sync_order(get_db(), order)
    if order.get("status") not in CANCELLABLE_STATUSES:
        return _error("This order can no longer be cancelled.", 409)
    now = datetime.now(timezone.utc)
    result = get_db().orders.update_one(
        {"_id": order["_id"], "user_id": user_id, "status": {"$in": list(CANCELLABLE_STATUSES)}},
        {
            "$set": {"status": CANCELLED, "status_updated_at": now},
            "$push": {"status_history": {"status": CANCELLED, "at": now}},
        },
    )
    if not result.modified_count:
        return _error("This order can no longer be cancelled.", 409)
    return jsonify({"id": order_id, "status": CANCELLED})


# ---------------------------------------------------------------------------
# Eval helper: fresh profile user for automated tests
# ---------------------------------------------------------------------------


@commerce_bp.post("/eval/token")
def eval_token():
    """Create a fresh user with the given profile (for automated tests)."""
    if os.getenv("ENABLE_EVAL_TOKEN", "1") == "0":
        return _error("The eval token endpoint is disabled.", 404)
    data = request.get_json(silent=True) or {}
    diet = data.get("diet", "nonveg")
    allergens = data.get("allergens", [])
    budget = data.get("budget")
    if diet not in DIETS or not isinstance(allergens, (list, str)):
        return _error("Send diet, allergens (list), city and optional budget (number).")
    if budget is not None:
        if isinstance(budget, bool) or not isinstance(budget, (int, float)):
            return _error("Budget must be a number.")
        if not (50 <= float(budget) <= 1_000_000):
            return _error("Budget must be between 50 and 1000000.")
        budget = int(round(float(budget)))

    city = str(data.get("city") or "").strip()[:80]
    center = _city_center(city)
    address_raw = data.get("address")
    if not isinstance(address_raw, dict):
        address_raw = {
            "label": "Home",
            "line1": "Delivery address",
            "city": city,
        }
        if center:
            address_raw.update(center)
    address = _clean_address(address_raw)
    if address and address.get("city"):
        city = city or address["city"]

    user = {
        "name": "Eval User",
        "email": f"eval-{uuid.uuid4().hex}@example.com",
        "diet": diet,
        "allergens": clean_allergens(allergens),
        "budget": budget,
        "city": city,
        "address": address,
        "created_at": datetime.now(timezone.utc),
    }
    user["_id"] = get_db().users.insert_one(user).inserted_id
    return jsonify({"token": _create_token(user), "user_id": str(user["_id"])}), 201
