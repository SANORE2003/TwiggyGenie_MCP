import json
import math
from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, g, jsonify, request
from pymongo.errors import PyMongoError

from auth import get_db, token_required

orders_bp = Blueprint("orders", __name__, url_prefix="/api/orders")

FREE_DELIVERY_THRESHOLD = 500
DELIVERY_FEE = 40
TAX_RATE = 0.05
MAX_QTY_PER_ITEM = 20
MAX_ITEMS = 50

# Prices are always taken from the dataset on the server, never from the client.
DATA_DIR = Path(__file__).resolve().parent / "twiggy_genie_v1"
DATASET_PATH = DATA_DIR / "dishes.json"
RESTAURANT_PATH = DATA_DIR / "restaurants.json"


def _load_json(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError, KeyError, TypeError):
        return []


DISH_CATALOG = {dish["id"]: dish for dish in _load_json(DATASET_PATH)}
RESTAURANT_CATALOG = {r["id"]: r for r in _load_json(RESTAURANT_PATH)}


ADDRESS_FIELDS = (
    "label", "line1", "line2", "landmark", "city", "state", "pincode",
    "phone", "formatted",
)


def _clean_address(raw):
    if not isinstance(raw, dict):
        return None
    cleaned = {}
    for key in ADDRESS_FIELDS:
        value = raw.get(key)
        if value is None:
            continue
        text = str(value).strip()[:200]
        if text:
            cleaned[key] = text
    return cleaned or None


def _clean_location(raw):
    if not isinstance(raw, dict):
        return None
    try:
        lat = float(raw.get("lat"))
        lng = float(raw.get("lng"))
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return None
    return {"lat": lat, "lng": lng}


def _distance_km(a, b):
    """Great-circle distance between two {lat, lng} points."""
    import math as _math
    lat1, lng1 = _math.radians(a["lat"]), _math.radians(a["lng"])
    lat2, lng2 = _math.radians(b["lat"]), _math.radians(b["lng"])
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = _math.sin(dlat / 2) ** 2 + _math.cos(lat1) * _math.cos(lat2) * _math.sin(dlng / 2) ** 2
    return 6371 * 2 * _math.asin(_math.sqrt(h))


def _error(message, status=400):
    return jsonify({"message": message}), status


def ensure_order_indexes(db):
    """Speed up 'my orders' lookups (non-fatal if Mongo is down)."""
    try:
        db.orders.create_index([("user_id", 1), ("created_at", -1)])
    except PyMongoError:
        pass


def _public_order(order):
    created_at = order["created_at"]
    # PyMongo returns naive datetimes by default; stored values are UTC, so
    # attach the timezone before serialising or browsers treat them as local.
    if isinstance(created_at, datetime) and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return {
        "id": str(order["_id"]),
        "items": order["items"],
        "subtotal": order["subtotal"],
        "delivery_fee": order["delivery_fee"],
        "taxes": order["taxes"],
        "total": order["total"],
        "status": order["status"],
        "created_at": created_at.isoformat(),
        "payment_method": order.get("payment_method", "cod"),
        "delivery_address": order.get("delivery_address"),
        "delivery_location": order.get("delivery_location"),
        "restaurant": order.get("restaurant"),
    }


@orders_bp.post("")
@token_required
def create_order():
    data = request.get_json(silent=True) or {}
    raw_items = data.get("items")
    
    # NEW: orders placed through the chat agent
    if data.get("confirmation_id"):
        from commerce import use_confirmation
        raw_items = use_confirmation(data["confirmation_id"])
        if raw_items is None:
            return _error("Confirmation expired or already used. Preview the order again.", 409)

    if not isinstance(raw_items, list) or len(raw_items) == 0:
        return _error("Your cart is empty.")
    if len(raw_items) > MAX_ITEMS:
        return _error("Too many different items in one order.")

    items = []
    subtotal = 0
    seen_ids = set()

    for raw in raw_items:
        if not isinstance(raw, dict):
            return _error("Invalid item in cart.")

        dish_id = str(raw.get("id", "")).strip()

        try:
            qty = int(raw.get("qty"))
        except (TypeError, ValueError):
            return _error("Invalid quantity in cart.")

        if qty < 1 or qty > MAX_QTY_PER_ITEM:
            return _error(
                f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}."
            )

        if dish_id in seen_ids:
            return _error("Duplicate dishes in cart. Combine quantities instead.")
        seen_ids.add(dish_id)

        dish = DISH_CATALOG.get(dish_id)
        if dish is None:
            return _error(f"Dish {dish_id} is no longer available.", 404)

        price = int(dish["price"])
        line_total = price * qty
        subtotal += line_total

        items.append(
            {
                "dish_id": dish_id,
                "name": dish["name"],
                "price": price,
                "qty": qty,
                "line_total": line_total,
                "prep_minutes": int(dish.get("prep_minutes", 0)),
            }
        )

    delivery_fee = 0 if subtotal >= FREE_DELIVERY_THRESHOLD else DELIVERY_FEE
    taxes = math.floor(subtotal * TAX_RATE + 0.5)  # same as JS Math.round
    total = subtotal + delivery_fee + taxes

    delivery_address = _clean_address(data.get("address"))
    delivery_location = _clean_location(
        data.get("delivery_location") or data.get("location")
    )
    if delivery_location is None and delivery_address:
        delivery_location = _clean_location(delivery_address)
    payment_method = str(data.get("payment_method") or "cod").lower()
    if payment_method not in ("cod", "upi", "card"):
        payment_method = "cod"

    # A cart can mix dishes from several kitchens; show the kitchen nearest to
    # the delivery address when coordinates are available, else the first one.
    restaurant_docs = []
    seen_restaurants = set()
    for item in items:
        dish_doc = DISH_CATALOG.get(item["dish_id"]) or {}
        rid = dish_doc.get("restaurant_id")
        if rid in seen_restaurants:
            continue
        doc = RESTAURANT_CATALOG.get(rid)
        if doc:
            seen_restaurants.add(rid)
            restaurant_docs.append(doc)

    restaurant_doc = restaurant_docs[0] if restaurant_docs else None
    if delivery_location and len(restaurant_docs) > 1:
        def _rest_distance(doc):
            try:
                return _distance_km(
                    {"lat": float(doc["lat"]), "lng": float(doc["lng"])},
                    delivery_location,
                )
            except (KeyError, TypeError, ValueError):
                return float("inf")

        restaurant_doc = min(restaurant_docs, key=_rest_distance)

    restaurant = None
    if restaurant_doc:
        restaurant = {
            "id": restaurant_doc.get("id"),
            "name": restaurant_doc.get("name"),
            "city": restaurant_doc.get("city"),
            "lat": restaurant_doc.get("lat"),
            "lng": restaurant_doc.get("lng"),
        }

    order = {
        "user_id": g.current_user["_id"],
        "items": items,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "taxes": taxes,
        "total": total,
        "status": "placed",
        "created_at": datetime.now(timezone.utc),
        "payment_method": payment_method,
        "delivery_address": delivery_address,
        "delivery_location": delivery_location,
        "restaurant": restaurant,
    }

    try:
        result = get_db().orders.insert_one(order)
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    order["_id"] = result.inserted_id
    return (
        jsonify(
            {
                "message": "Order placed successfully.",
                "order": _public_order(order),
            }
        ),
        201,
    )


@orders_bp.get("")
@token_required
def list_orders():
    try:
        cursor = (
            get_db()
            .orders.find({"user_id": g.current_user["_id"]})
            .sort("created_at", -1)
            .limit(50)
        )
        orders = [_public_order(order) for order in cursor]
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    return jsonify({"orders": orders})


@orders_bp.get("/<order_id>")
@token_required
def get_order(order_id):
    try:
        object_id = ObjectId(order_id)
    except (InvalidId, TypeError):
        return _error("Order not found.", 404)

    try:
        order = get_db().orders.find_one(
            {"_id": object_id, "user_id": g.current_user["_id"]}
        )
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    if order is None:
        return _error("Order not found.", 404)

    return jsonify({"order": _public_order(order)})
