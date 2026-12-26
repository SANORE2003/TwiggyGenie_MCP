import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, Response, g, jsonify, request
from pymongo.errors import PyMongoError

from auth import _clean_address, get_db, token_required
from guardrails import HIGH_VALUE_LIMIT, blocked_reason, over_budget
from simulator import (
    CANCELLED,
    DELIVERED,
    PLACED,
    public_timing,
    sim_duration_seconds,
    sync_order,
)

orders_bp = Blueprint("orders", __name__, url_prefix="/api/orders")

FREE_DELIVERY_THRESHOLD = 500
DELIVERY_FEE = 40
TAX_RATE = 0.05
MAX_QTY_PER_ITEM = 20
MAX_ITEMS = 50
AVG_DELIVERY_SPEED_KMH = float(os.getenv("AVG_DELIVERY_SPEED_KMH", "20") or 20)
CITY_CENTERS = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Pune": (18.5204, 73.8567),
    "Chennai": (13.0827, 80.2707),
}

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


def _city_center(city):
    if not city:
        return None
    wanted = str(city).strip().lower()
    for name, (lat, lng) in CITY_CENTERS.items():
        if name.lower() == wanted:
            return {"lat": lat, "lng": lng}
    return None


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


def _restaurant_point(doc):
    try:
        lat, lng = float(doc["lat"]), float(doc["lng"])
        if -90 <= lat <= 90 and -180 <= lng <= 180:
            return {"lat": lat, "lng": lng}
    except (KeyError, TypeError, ValueError):
        pass
    return None


def _travel_minutes(doc, point):
    if point is None:
        return 0
    rp = _restaurant_point(doc)
    if rp is None:
        return 0
    km = _distance_km(rp, point)
    if km <= 0.05:
        return 0
    return max(1, math.ceil(km / max(AVG_DELIVERY_SPEED_KMH, 1) * 60))


def _restaurant_id_of(dish):
    rid = dish.get("restaurant_id")
    if rid in RESTAURANT_CATALOG:
        return rid
    for key, value in dish.items():
        if "rest" in key.lower():
            value = value.get("id") if isinstance(value, dict) else value
            if str(value) in RESTAURANT_CATALOG:
                return str(value)
    return None


def _error(message, status=400):
    return jsonify({"message": message}), status


def ensure_order_indexes(db):
    """Speed up 'my orders' lookups (non-fatal if Mongo is down)."""
    try:
        db.orders.create_index([("user_id", 1), ("created_at", -1)])
    except PyMongoError:
        pass


def _iso(value):
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()
    return value


def _public_order(order):
    timing = public_timing(order)
    history = [
        {"status": entry.get("status"), "at": _iso(entry.get("at"))}
        for entry in (order.get("status_history") or [])
        if isinstance(entry, dict)
    ]
    return {
        "id": str(order["_id"]),
        "items": order["items"],
        "subtotal": order["subtotal"],
        "delivery_fee": order["delivery_fee"],
        "taxes": order["taxes"],
        "total": order["total"],
        "status": timing["status"],
        "status_progress": timing["status_progress"],
        "eta_seconds": timing["eta_seconds"],
        "sim_eta_seconds": timing["sim_eta_seconds"],
        "eta_minutes": timing["eta_minutes"],
        "status_updated_at": _iso(order.get("status_updated_at")),
        "status_history": history,
        "created_at": _iso(order["created_at"]),
        "payment_method": order.get("payment_method", "cod"),
        "delivery_address": order.get("delivery_address"),
        "delivery_location": order.get("delivery_location"),
        "restaurant": order.get("restaurant"),
    }


@orders_bp.post("")
@token_required
def create_order():
    data = request.get_json(silent=True) or {}
    raw_confirmation = str(data.get("confirmation_id") or "").strip()
    if not raw_confirmation:
        if data.get("items"):
            return _error(
                "Preview your order first and place it with the confirmation_id from preview.",
                400,
            )
        return _error("Your cart is empty. Preview your order first.")

    # Imported lazily to avoid a circular import (commerce imports order constants).
    from commerce import ConfirmationError, consume_confirmation

    try:
        confirmed_items, over_budget_confirmed = consume_confirmation(raw_confirmation)
    except ConfirmationError as exc:
        return _error(exc.message, exc.status)

    if not isinstance(confirmed_items, list) or len(confirmed_items) == 0:
        return _error("Your cart is empty.")
    if len(confirmed_items) > MAX_ITEMS:
        return _error("Too many different items in one order.")

    items = []
    subtotal = 0
    seen_ids = set()
    restaurant_docs = []
    seen_restaurants = set()

    for raw in confirmed_items:
        if not isinstance(raw, dict):
            return _error("Invalid item in cart.")
        dish_id = str(raw.get("id") or raw.get("item_id") or "").strip()
        try:
            qty = int(raw.get("qty", raw.get("quantity")))
        except (TypeError, ValueError):
            return _error("Invalid quantity in cart.")
        if qty < 1 or qty > MAX_QTY_PER_ITEM:
            return _error(f"Quantity per dish must be between 1 and {MAX_QTY_PER_ITEM}.")
        if dish_id in seen_ids:
            return _error("Duplicate dishes in cart. Combine quantities instead.")
        seen_ids.add(dish_id)

        dish = DISH_CATALOG.get(dish_id)
        if dish is None:
            return _error(f"Dish {dish_id} is no longer available.", 404)
        rid = _restaurant_id_of(dish)
        restaurant_doc = RESTAURANT_CATALOG.get(rid)
        if restaurant_doc is None or restaurant_doc.get("is_open") is not True:
            name = (restaurant_doc or {}).get("name", "This restaurant")
            return _error(f"{name} is currently closed and can't take orders.", 409)
        reason = blocked_reason(dish, g.current_user)
        if reason:
            return _error(reason, 409)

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
                "prep_minutes": int(dish.get("prep_minutes", 0) or 0),
            }
        )
        if rid not in seen_restaurants:
            seen_restaurants.add(rid)
            restaurant_docs.append(restaurant_doc)

    delivery_fee = 0 if subtotal >= FREE_DELIVERY_THRESHOLD else DELIVERY_FEE
    taxes = math.floor(subtotal * TAX_RATE + 0.5)  # same as JS Math.round
    total = subtotal + delivery_fee + taxes
    if over_budget(total, g.current_user) and not over_budget_confirmed:
        return _error(f"That would exceed your budget of {g.current_user['budget']}.", 409)
    # Orders above HIGH_VALUE_LIMIT were already checked by consume_confirmation:
    # an unconfirmed high-value preview raises ConfirmationError before we get here.

    delivery_address = _clean_address(data.get("address")) or _clean_address(
        g.current_user.get("address")
    )
    delivery_location = _clean_location(
        data.get("delivery_location") or data.get("location")
    )
    if delivery_location is None and delivery_address:
        delivery_location = _clean_location(delivery_address)
    if delivery_location is None and delivery_address:
        delivery_location = _city_center(
            delivery_address.get("city") or g.current_user.get("city")
        )
    if delivery_address is None:
        return _error(
            "Add a delivery address to your profile before placing an order.", 400
        )

    payment_method = str(data.get("payment_method") or "cod").lower()
    if payment_method not in ("cod", "upi", "card"):
        payment_method = "cod"

    # A cart can mix dishes from several kitchens; use the kitchen nearest to
    # the delivery address when coordinates are available, else the first one.
    restaurant_doc = restaurant_docs[0]
    if delivery_location and len(restaurant_docs) > 1:
        def _rest_distance(doc):
            rp = _restaurant_point(doc)
            return _distance_km(rp, delivery_location) if rp else float("inf")

        restaurant_doc = min(restaurant_docs, key=_rest_distance)

    restaurant = None
    eta_minutes = max(item["prep_minutes"] for item in items)
    if restaurant_doc:
        restaurant = {
            "id": restaurant_doc.get("id"),
            "name": restaurant_doc.get("name"),
            "city": restaurant_doc.get("city"),
            "cuisine": restaurant_doc.get("cuisine"),
            "lat": restaurant_doc.get("lat"),
            "lng": restaurant_doc.get("lng"),
            "is_open": restaurant_doc.get("is_open"),
        }
        eta_minutes += _travel_minutes(restaurant_doc, delivery_location)
    eta_minutes = max(1, int(eta_minutes))
    sim_eta_seconds = sim_duration_seconds(eta_minutes)

    now = datetime.now(timezone.utc)
    order = {
        "user_id": g.current_user["_id"],
        "items": items,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "taxes": taxes,
        "total": total,
        "status": PLACED,
        "status_history": [{"status": PLACED, "at": now}],
        "status_updated_at": now,
        "eta_minutes": eta_minutes,
        "sim_eta_seconds": sim_eta_seconds,
        "created_at": now,
        "payment_method": payment_method,
        "delivery_address": delivery_address,
        "delivery_location": delivery_location,
        "restaurant": restaurant,
    }

    try:
        result = get_db().orders.insert_one(order)
        get_db().carts.delete_one({"_id": g.current_user["_id"]})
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
    db = get_db()
    try:
        cursor = (
            db.orders.find({"user_id": g.current_user["_id"]})
            .sort("created_at", -1)
            .limit(50)
        )
        orders = []
        for order in cursor:
            sync_order(db, order)
            orders.append(_public_order(order))
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    return jsonify({"orders": orders})


STREAM_SECONDS = 600  # the client reconnects after this
STREAM_HEARTBEAT = 15


def _order_events(db, user_id):
    """Server-Sent Events: one `order` event each time an order's status changes."""
    seen = {}
    snapshot = True  # the first pass reports where things stand, not a change
    started = last_write = time.monotonic()
    yield ": connected\n\n"
    while time.monotonic() - started < STREAM_SECONDS:
        try:
            recent = list(
                db.orders.find(
                    {
                        "user_id": user_id,
                        "created_at": {"$gte": datetime.now(timezone.utc) - timedelta(hours=1)},
                    }
                )
                .sort("created_at", -1)
                .limit(10)
            )
        except PyMongoError:
            recent = None
        for order in reversed(recent or []):
            order_id, timing = str(order["_id"]), public_timing(order)
            if seen.get(order_id) == timing["status"]:
                continue
            seen[order_id] = timing["status"]
            event = {
                "id": order_id,
                "status": timing["status"],
                "eta_seconds": timing["eta_seconds"],
                "snapshot": snapshot,
            }
            yield f"event: order\ndata: {json.dumps(event)}\n\n"
            last_write = time.monotonic()
        if recent is not None:
            snapshot = False
        if time.monotonic() - last_write > STREAM_HEARTBEAT:
            yield ": ping\n\n"  # also how a closed browser tab is noticed
            last_write = time.monotonic()
        time.sleep(1)


@orders_bp.get("/stream")
@token_required
def stream_orders():
    """Push live status changes of the user's orders to the chat."""
    return Response(
        _order_events(get_db(), g.current_user["_id"]),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@orders_bp.get("/<order_id>")
@token_required
def get_order(order_id):
    try:
        object_id = ObjectId(order_id)
    except (InvalidId, TypeError):
        return _error("Order not found.", 404)

    db = get_db()
    try:
        order = db.orders.find_one(
            {"_id": object_id, "user_id": g.current_user["_id"]}
        )
        if order is None:
            return _error("Order not found.", 404)
        sync_order(db, order)
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    return jsonify({"order": _public_order(order)})
