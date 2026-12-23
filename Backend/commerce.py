"""Restaurant search, menu, cart, preview and cancel routes used by the MCP server."""
import json
import math
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from flask import Blueprint, after_this_request, g, jsonify, request
from pymongo.errors import PyMongoError

from auth import _create_token, get_db, token_required
from orders import DELIVERY_FEE, FREE_DELIVERY_THRESHOLD, MAX_QTY_PER_ITEM, TAX_RATE

commerce_bp = Blueprint("commerce", __name__, url_prefix="/api")
DATA_DIR = Path(__file__).resolve().parent / "twiggy_genie_v1"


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
print(f"Loaded {len(RESTAURANTS)} restaurants, {len(DISHES)} dishes, "
      f"{sum(1 for v in LINKS.values() if v)} dishes linked to a restaurant")


def _error(message, status=400):
    return jsonify({"message": message}), status


@commerce_bp.errorhandler(PyMongoError)
def _db_error(_):
    return _error("Database unavailable. Please try again.", 503)


def _dish(dish_id):
    rid = LINKS[dish_id]
    name = RESTAURANTS[rid].get("name") if rid else None
    return {**DISHES[dish_id], "item_id": dish_id, "restaurant_id": rid, "restaurant_name": name}


def _norm(value):
    return str(value).lower().replace("-", "").replace("_", "").replace(" ", "")


def _diet_ok(dish, diet):
    """Unknown veg_type values count as non-veg, to stay on the safe side."""
    kind = _norm(dish.get("veg_type"))
    veg = kind in ("veg", "vegetarian", "vegan")
    if diet == "veg":
        return veg
    if diet == "jain":
        return veg and dish.get("jain_friendly") is True
    if diet == "eggetarian":
        return veg or kind in ("egg", "eggetarian")
    return True


ALIASES = {"wheat": "gluten", "milk": "dairy", "lactose": "dairy"}
FILLER = {"food", "dish", "dishes", "item", "items", "some", "something", "a", "the"}


def _has_allergen(dish, allergens):
    """'nut' also matches tree_nut and peanut. Accepts a list or 'gluten;tree_nut'."""
    found = dish.get("allergens") or []
    if isinstance(found, str):
        found = found.split(";")
    avoid = [_norm(ALIASES.get(str(a).lower(), a)).rstrip("s") for a in allergens]
    return any(a and a in _norm(f) for a in avoid for f in found)


def _blocked(dish):
    """Why this user's saved profile forbids a dish, or None."""
    user = g.current_user
    if not _diet_ok(dish, user.get("diet")):
        return f"{dish['name']} does not fit your {user['diet']} diet."
    if _has_allergen(dish, user.get("allergens", [])):
        return f"{dish['name']} contains one of your allergens."
    return None


def _over_budget(total):
    budget = g.current_user.get("budget")
    return bool(budget) and total > budget


def _matches(words, *values):
    text = " ".join(str(v) for v in values).lower()
    return all(word in text for word in words)


def _wanted(dish, args):
    """Does the dish match what the user asked for in this chat?"""
    veg_type = args.get("veg_type")
    if veg_type == "nonveg":
        if _norm(dish.get("veg_type")) != "nonveg":
            return False
    elif not _diet_ok(dish, veg_type):  # veg_type: veg or eggetarian
        return False
    if args.get("jain_friendly") == "true" and dish.get("jain_friendly") is not True:
        return False
    if _has_allergen(dish, args.getlist("exclude_allergens")):  # allergens
        return False
    if dish.get("prep_minutes", 0) > args.get("max_prep_minutes", math.inf, type=float):
        return False
    return (dish["price"] <= args.get("max_price", math.inf, type=float)
            and dish.get("spice_level", 0) <= args.get("max_spice", math.inf, type=float)
            and dish.get("rating", 0) >= args.get("min_rating", 0, type=float))


@commerce_bp.get("/restaurants")
@token_required
def search():
    args = request.args
    words = [w for w in args.get("q", "").lower().split() if w not in FILLER]
    budget = g.current_user.get("budget")
    dishes = []
    for dish_id in DISHES:
        d = _dish(dish_id)
        restaurant = RESTAURANTS.get(d["restaurant_id"], {})
        if (_blocked(d) or (budget and d["price"] > budget)
                or not _matches(words, d["name"], *restaurant.values())
                or not _wanted(d, args)
                or args.get("restaurant_id") not in (None, d["restaurant_id"])):
            continue
        dishes.append(d)
    sort_by = args.get("sort_by", "rating")
    if sort_by in ("price", "prep_minutes"):
        dishes.sort(key=lambda d: d.get(sort_by, 0))
    else:
        dishes.sort(key=lambda d: d.get("rating", 0), reverse=True)
    found = [r for r in RESTAURANTS.values() if words and _matches(words, *r.values())]
    return jsonify({"total_matches": len(dishes), "dishes": dishes[:10], "restaurants": found[:5]})


@commerce_bp.get("/catalog")
def catalog():
    """Full menu catalogue for the web app (browsing is not profile-filtered)."""
    restaurants = [
        {
            key: restaurant.get(key)
            for key in (
                "id", "name", "city", "cuisine", "rating", "lat", "lng",
                "open_hours", "is_open", "price_band",
            )
        }
        for restaurant in RESTAURANTS.values()
    ]
    dishes = []
    for dish_id, dish in DISHES.items():
        rid = LINKS.get(dish_id)
        restaurant = RESTAURANTS.get(rid, {})
        dishes.append({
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
        })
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
    if restaurant_id not in RESTAURANTS:
        return _error("Restaurant not found.", 404)
    items = [_dish(i) for i, rid in LINKS.items()
             if rid == restaurant_id and not _blocked(_dish(i))
             and _wanted(_dish(i), request.args)]
    return jsonify({"restaurant": RESTAURANTS[restaurant_id], "items": items[:40]})


def _cart_items():
    cart = get_db().carts.find_one({"_id": g.current_user["_id"]})
    return cart["items"] if cart else []


def _priced(items):
    lines = [{"item_id": i["id"], "name": DISHES[i["id"]]["name"], "qty": i["qty"],
              "line_total": int(DISHES[i["id"]]["price"]) * i["qty"],
              **{field: DISHES[i["id"]].get(field) for field in
                 ("veg_type", "jain_friendly", "allergens", "prep_minutes")}}
             for i in items if i["id"] in DISHES]
    subtotal = sum(line["line_total"] for line in lines)
    fee = 0 if subtotal >= FREE_DELIVERY_THRESHOLD or not lines else DELIVERY_FEE
    taxes = math.floor(subtotal * TAX_RATE + 0.5)
    return {"items": lines, "subtotal": subtotal, "delivery_fee": fee,
            "taxes": taxes, "total": subtotal + fee + taxes}


@commerce_bp.get("/cart")
@token_required
def view_cart():
    return jsonify(_priced(_cart_items()))


@commerce_bp.post("/cart/items")
@token_required
def add_item():
    data = request.get_json(silent=True) or {}
    dish_id, qty = str(data.get("item_id", "")), data.get("quantity", 1)
    if dish_id not in DISHES:
        return _error("Dish not found.", 404)
    items = _cart_items()
    existing = next((i for i in items if i["id"] == dish_id), None)
    total_qty = (existing["qty"] if existing else 0) + (qty if isinstance(qty, int) else 0)
    if not isinstance(qty, int) or qty < 1 or total_qty > MAX_QTY_PER_ITEM:
        return _error(f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}.")
    if existing:
        existing["qty"] = total_qty
    else:
        items.append({"id": dish_id, "qty": qty})
    reason = _blocked(DISHES[dish_id])
    if reason:
        return _error(reason, 409)
    if _over_budget(_priced(items)["total"]):
        return _error(f"That would exceed your budget of {g.current_user['budget']}.", 409)
    user_id = g.current_user["_id"]
    get_db().carts.replace_one({"_id": user_id}, {"_id": user_id, "items": items}, upsert=True)
    get_db().confirmations.delete_many({"user_id": user_id})  # cart changed
    return jsonify(_priced(items))


@commerce_bp.post("/orders/preview")
@token_required
def preview():
    items = _cart_items()
    if not items:
        return _error("Your cart is empty.")
    if any(i["id"] not in DISHES or _blocked(DISHES[i["id"]]) for i in items):
        return _error("Your cart has a dish that is unavailable or not allowed for you.", 409)
    if _over_budget(_priced(items)["total"]):
        return _error("Your cart is over your budget.", 409)
    confirmation_id = uuid.uuid4().hex
    get_db().confirmations.insert_one({
        "_id": confirmation_id, "user_id": g.current_user["_id"], "items": items,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=10)})
    return jsonify({"confirmation_id": confirmation_id, **_priced(items)})


def use_confirmation(confirmation_id):
    """Consume a confirmation once. Returns its items, or None if invalid."""
    user_id = g.current_user["_id"]
    found = get_db().confirmations.find_one_and_delete({
        "_id": str(confirmation_id), "user_id": user_id,
        "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if not found:
        return None

    @after_this_request
    def clear_cart(response):
        if response.status_code == 201:
            get_db().carts.delete_one({"_id": user_id})
        return response

    return found["items"]


@commerce_bp.post("/orders/<order_id>/cancel")
@token_required
def cancel(order_id):
    if not ObjectId.is_valid(order_id):
        return _error("Order not found.", 404)
    result = get_db().orders.update_one(
        {"_id": ObjectId(order_id), "user_id": g.current_user["_id"], "status": "placed"},
        {"$set": {"status": "cancelled"}})
    if not result.modified_count:
        return _error("This order can't be cancelled.", 409)
    return jsonify({"id": order_id, "status": "cancelled"})


@commerce_bp.post("/eval/token")
def eval_token():
    """Create a fresh user with the given profile (for automated tests)."""
    data = request.get_json(silent=True) or {}
    diet, allergens = data.get("diet"), data.get("allergens", [])
    budget = data.get("budget")
    if (diet not in ("veg", "jain", "eggetarian", "nonveg") or not isinstance(allergens, list)
            or not isinstance(budget, (int, float))):
        return _error("Send diet, allergens (list), city and budget (number).")
    user = {"name": "Eval User", "email": f"eval-{uuid.uuid4().hex}@example.com",
            "diet": diet, "allergens": allergens, "city": str(data.get("city", "")),
            "budget": budget, "created_at": datetime.now(timezone.utc)}
    user["_id"] = get_db().users.insert_one(user).inserted_id
    return jsonify({"token": _create_token(user)}), 201