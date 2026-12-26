"""Order lifecycle simulator.

Orders move through:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED

The status is a pure function of how long ago the order was placed and its
simulated duration, so it also advances correctly on reads (useful under
multiple workers). A small background thread in app.py persists the changes so
`/api/orders` and the database stay in sync even when nobody is polling.
"""
import os
import threading
import time
from datetime import datetime, timezone

from pymongo.errors import PyMongoError

PLACED = "PLACED"
ACCEPTED = "ACCEPTED"
PREPARING = "PREPARING"
OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY"
DELIVERED = "DELIVERED"
CANCELLED = "CANCELLED"

ACTIVE_STATUSES = (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY)
ALL_STATUSES = ACTIVE_STATUSES + (DELIVERED, CANCELLED)
# An order can be cancelled until the rider leaves the kitchen with it.
CANCELLABLE_STATUSES = (PLACED, ACCEPTED, PREPARING)
LEGACY_STATUSES = {
    "placed": PLACED,
    "accepted": ACCEPTED,
    "preparing": PREPARING,
    "out_for_delivery": OUT_FOR_DELIVERY,
    "delivered": DELIVERED,
    "cancelled": CANCELLED,
}

# Fraction of the simulated delivery at which each status begins.
STAGES = (
    (0.08, ACCEPTED),
    (0.20, PREPARING),
    (0.50, OUT_FOR_DELIVERY),
    (1.00, DELIVERED),
)
STAGE_INDEX = {status: index for index, status in enumerate(ALL_STATUSES)}


def _env_float(name, default):
    try:
        return float(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return float(default)


# Real-world ETAs are compressed for the demo: 12x faster, clamped to 24-180s.
SIM_SPEED = max(0.1, _env_float("SIM_SPEED", 12))
MIN_SIM_SECONDS = max(1.0, _env_float("SIM_MIN_SECONDS", 24))
MAX_SIM_SECONDS = max(MIN_SIM_SECONDS, _env_float("SIM_MAX_SECONDS", 180))


def normalize_status(value):
    text = str(value or "").strip().lower()
    if value in ALL_STATUSES:
        return value
    return LEGACY_STATUSES.get(text, PLACED)


def sim_duration_seconds(eta_minutes):
    """How many real seconds the simulated delivery takes."""
    minutes = max(1.0, float(eta_minutes or 30))
    raw = minutes * 60.0 / SIM_SPEED
    return max(MIN_SIM_SECONDS, min(MAX_SIM_SECONDS, raw))


def _as_utc(value):
    if not isinstance(value, datetime):
        return datetime.now(timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def status_at(order, now=None):
    """Return the order's simulated status/timing at `now` without writing."""
    now = now or datetime.now(timezone.utc)
    current = normalize_status(order.get("status"))
    if current == CANCELLED:
        return {
            "status": CANCELLED,
            "progress": 0.0,
            "eta_seconds": 0.0,
            "sim_eta_seconds": 0.0,
        }

    created = _as_utc(order.get("created_at"))
    duration = float(
        order.get("sim_eta_seconds") or sim_duration_seconds(order.get("eta_minutes"))
    )
    elapsed = max(0.0, (now - created).total_seconds())
    progress = 1.0 if duration <= 0 else min(1.0, elapsed / duration)

    target = PLACED
    for threshold, status in STAGES:
        if progress >= threshold:
            target = status

    # If the stored status is already further along, never move backwards.
    if current != CANCELLED and STAGE_INDEX.get(current, 0) > STAGE_INDEX[target]:
        target = current

    eta_seconds = 0.0 if target == DELIVERED else max(0.0, duration * (1.0 - progress))
    return {
        "status": target,
        "progress": progress,
        "eta_seconds": eta_seconds,
        "sim_eta_seconds": duration,
    }


def sync_order(db, order, now=None):
    """Advance one order document in Mongo and in memory if its status changed."""
    now = now or datetime.now(timezone.utc)
    timing = status_at(order, now)
    target = timing["status"]
    current = normalize_status(order.get("status"))
    if target == current and order.get("status") == target:
        return order

    history_entry = {"status": target, "at": now}
    try:
        db.orders.update_one(
            {
                "_id": order["_id"],
                "status": {"$in": [current, current.lower(), order.get("status")]},
            },
            {
                "$set": {"status": target, "status_updated_at": now},
                "$push": {"status_history": history_entry},
            },
        )
    except PyMongoError:
        pass

    order["status"] = target
    order["status_updated_at"] = now
    history = list(order.get("status_history") or [])
    if not history or history[-1].get("status") != target:
        history.append(history_entry)
    order["status_history"] = history
    return order


def sync_all(db, now=None):
    """Advance every active order. Safe to call from any thread or worker."""
    now = now or datetime.now(timezone.utc)
    try:
        active = db.orders.find({"status": {"$in": list(ACTIVE_STATUSES) + list(LEGACY_STATUSES)}})
        for order in active:
            sync_order(db, order, now)
    except PyMongoError:
        pass


def ensure_simulator_indexes(db):
    """Keep the simulator's active-order poll cheap (non-fatal if Mongo is down)."""
    try:
        db.orders.create_index([("status", 1), ("created_at", 1)])
    except PyMongoError:
        pass


def public_timing(order, now=None):
    """Timing/status fields included in order API responses."""
    timing = status_at(order, now)
    return {
        "status": timing["status"],
        "status_progress": round(float(timing["progress"]), 4),
        "eta_seconds": round(float(timing["eta_seconds"]), 1),
        "sim_eta_seconds": round(float(timing["sim_eta_seconds"]), 1),
        "eta_minutes": order.get("eta_minutes"),
    }


_simulator_lock = threading.Lock()
_simulator_thread = None
_simulator_db_id = None


def start_simulator(db, interval=1.0):
    """Start one daemon thread per database that persists lifecycle changes."""
    global _simulator_thread, _simulator_db_id
    key = id(db)
    with _simulator_lock:
        if _simulator_thread is not None and _simulator_thread.is_alive() and _simulator_db_id == key:
            return _simulator_thread

        def loop():
            while True:
                sync_all(db)
                time.sleep(interval)

        _simulator_db_id = key
        _simulator_thread = threading.Thread(target=loop, name="twiggy-order-simulator", daemon=True)
        _simulator_thread.start()
        return _simulator_thread
