import math
import os
import re
from datetime import datetime, timedelta, timezone
from functools import wraps

import bcrypt
import jwt
from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, current_app, g, jsonify, request
from pymongo.errors import DuplicateKeyError, PyMongoError

from guardrails import DIETS, clean_allergens

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MIN_PASSWORD_LENGTH = 6
MAX_PASSWORD_BYTES = 72  # bcrypt ignores anything longer than 72 bytes
MIN_BUDGET = 50
MAX_BUDGET = 1_000_000

ADDRESS_TEXT_FIELDS = {
    "label": 30,
    "line1": 200,
    "line2": 200,
    "landmark": 200,
    "city": 80,
    "state": 80,
    "pincode": 12,
    "phone": 20,
    "formatted": 400,
    "source": 20,
}


def get_db():
    return current_app.extensions["mongo_db"]


def ensure_user_indexes(db):
    """Make sure emails are unique at the database level (non-fatal if Mongo is down)."""
    try:
        db.users.create_index("email", unique=True)
    except PyMongoError:
        pass


def _jwt_secret():
    return os.getenv("JWT_SECRET_KEY") or current_app.config["SECRET_KEY"]


def _jwt_expiry_hours():
    try:
        return int(os.getenv("JWT_EXPIRES_HOURS", "24"))
    except ValueError:
        return 24


def _create_token(user, expires_hours=None):
    now = datetime.now(timezone.utc)
    hours = _jwt_expiry_hours() if expires_hours is None else expires_hours
    payload = {
        "sub": str(user["_id"]),
        "email": user["email"],
        "iat": now,
        "exp": now + timedelta(hours=hours),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm="HS256")


def _mcp_token_expiry_days():
    try:
        days = int(os.getenv("MCP_TOKEN_EXPIRES_DAYS", "30"))
    except ValueError:
        days = 30
    return max(1, min(days, 365))


def _clean_address(raw):
    """Validate/normalise a delivery address stored on the profile."""
    if not isinstance(raw, dict):
        return None
    cleaned = {}
    for key, limit in ADDRESS_TEXT_FIELDS.items():
        value = raw.get(key)
        if value is None:
            continue
        text = str(value).strip()[:limit]
        if text:
            cleaned[key] = text
    try:
        lat = float(raw.get("lat"))
        lng = float(raw.get("lng"))
        if (
            math.isfinite(lat)
            and math.isfinite(lng)
            and -90 <= lat <= 90
            and -180 <= lng <= 180
        ):
            cleaned["lat"] = lat
            cleaned["lng"] = lng
    except (TypeError, ValueError):
        pass

    if not any(cleaned.get(key) for key in ("line1", "formatted", "city", "pincode")):
        if "lat" not in cleaned:
            return None
    return cleaned or None


def _profile_missing_fields(user):
    """Fields still missing before a user may place orders (M1 profile completion)."""
    user = user or {}
    missing = []

    address = _clean_address(user.get("address"))
    has_address = bool(
        address
        and (address.get("line1") or address.get("formatted") or "lat" in address)
    )
    if not has_address:
        missing.append("address")

    if user.get("diet") not in DIETS:
        missing.append("diet")
    if "allergens" not in user or user.get("allergens") is None:
        missing.append("allergens")

    budget = user.get("budget")
    try:
        has_budget = (
            budget is not None
            and not isinstance(budget, bool)
            and math.isfinite(float(budget))
            and MIN_BUDGET <= float(budget) <= MAX_BUDGET
        )
    except (TypeError, ValueError):
        has_budget = False
    if not has_budget:
        missing.append("budget")

    return missing


def _public_user(user):
    address = _clean_address(user.get("address"))
    missing = _profile_missing_fields(user)
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
        "diet": user.get("diet") or "nonveg",
        "allergens": clean_allergens(user.get("allergens")),
        "budget": user.get("budget"),
        "city": user.get("city") or (address or {}).get("city") or "",
        "address": address,
        "profile_complete": not missing,
        "missing_profile_fields": missing,
    }


def _error(message, status=400):
    return jsonify({"message": message}), status


def _apply_profile_fields(data, *, creating=False):
    """Validate profile fields from a request. Returns (updates, error)."""
    updates = {}
    if not isinstance(data, dict):
        return updates, None

    if "name" in data or creating:
        name = str(data.get("name", "")).strip()
        if len(name) < 2:
            return None, "Please enter your name (at least 2 characters)."
        if len(name) > 60:
            return None, "Name is too long."
        updates["name"] = name

    if "diet" in data or creating:
        diet = data.get("diet")
        if diet in (None, ""):
            if creating:
                updates["diet"] = "nonveg"
            else:
                return None, "Diet must be one of: veg, jain, eggetarian, nonveg."
        elif diet not in DIETS:
            return None, "Diet must be one of: veg, jain, eggetarian, nonveg."
        else:
            updates["diet"] = diet

    if "allergens" in data or creating:
        raw = data.get("allergens", [])
        if raw is not None and not isinstance(raw, (list, str)):
            return None, "Allergens must be a list of names."
        updates["allergens"] = clean_allergens(raw)

    if "budget" in data or creating:
        raw = data.get("budget")
        if raw in (None, ""):
            updates["budget"] = None
        else:
            if isinstance(raw, bool):
                return None, f"Budget must be a number between {MIN_BUDGET} and {MAX_BUDGET}."
            try:
                budget = float(raw)
            except (TypeError, ValueError):
                return None, f"Budget must be a number between {MIN_BUDGET} and {MAX_BUDGET}."
            if not math.isfinite(budget) or not (MIN_BUDGET <= budget <= MAX_BUDGET):
                return None, f"Budget must be a number between {MIN_BUDGET} and {MAX_BUDGET}."
            updates["budget"] = int(round(budget))

    if "address" in data:
        raw_address = data.get("address")
        if raw_address is None:
            updates["address"] = None
        else:
            address = _clean_address(raw_address)
            if address is None:
                return None, "Please enter a valid address (line 1 or location coordinates)."
            updates["address"] = address
            if address.get("city") and "city" not in data:
                updates["city"] = address["city"]

    if "city" in data:
        city = str(data.get("city") or "").strip()[:80]
        if city:
            updates["city"] = city

    return updates, None


def token_required(view):
    """Decorator that validates the Bearer token and loads the user into g.current_user."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return _error("Authorization token is missing.", 401)

        token = header.split(" ", 1)[1].strip()
        try:
            payload = jwt.decode(token, _jwt_secret(), algorithms=["HS256"])
            user = get_db().users.find_one({"_id": ObjectId(payload["sub"])})
        except jwt.ExpiredSignatureError:
            return _error("Your session has expired. Please log in again.", 401)
        except (jwt.InvalidTokenError, InvalidId, TypeError, KeyError):
            return _error("Invalid or expired token.", 401)
        except PyMongoError:
            return _error("Database unavailable. Please try again.", 503)

        if user is None:
            return _error("User no longer exists.", 401)

        g.current_user = user
        return view(*args, **kwargs)

    return wrapper


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if len(name) < 2:
        return _error("Please enter your name (at least 2 characters).")
    if len(name) > 60:
        return _error("Name is too long.")
    if not EMAIL_RE.match(email):
        return _error("Please enter a valid email address.")
    if len(password) < MIN_PASSWORD_LENGTH:
        return _error(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        return _error("Password is too long.")

    profile, error = _apply_profile_fields(data, creating=True)
    if error:
        return _error(error)

    db = get_db()
    try:
        if db.users.find_one({"email": email}):
            return _error("An account with this email already exists.", 409)

        password_hash = bcrypt.hashpw(
            password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

        user = {
            "name": profile["name"],
            "email": email,
            "password_hash": password_hash,
            "diet": profile["diet"],
            "allergens": profile["allergens"],
            "budget": profile["budget"],
            "address": profile.get("address"),
            "city": profile.get("city") or (profile.get("address") or {}).get("city") or "",
            "created_at": datetime.now(timezone.utc),
        }

        try:
            result = db.users.insert_one(user)
        except DuplicateKeyError:
            return _error("An account with this email already exists.", 409)

        user["_id"] = result.inserted_id
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    return (
        jsonify(
            {
                "message": "Account created successfully.",
                "token": _create_token(user),
                "user": _public_user(user),
            }
        ),
        201,
    )


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not email or not password:
        return _error("Email and password are required.")

    try:
        user = get_db().users.find_one({"email": email})
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    valid_password = False
    if user is not None:
        try:
            valid_password = bcrypt.checkpw(
                password.encode("utf-8"), user["password_hash"].encode("utf-8")
            )
        except (ValueError, KeyError):
            valid_password = False

    if user is None or not valid_password:
        return _error("Invalid email or password.", 401)

    return jsonify(
        {
            "message": "Logged in successfully.",
            "token": _create_token(user),
            "user": _public_user(user),
        }
    )


@auth_bp.post("/mcp-token")
@token_required
def mcp_token():
    """Issue a long-lived bearer token for connecting an external MCP client.

    The MCP server accepts the same JWTs as the website, so the token only
    identifies the user; every tool call still runs as that user with their
    saved diet, allergen, budget and address rules.
    """
    days = _mcp_token_expiry_days()
    expires_at = datetime.now(timezone.utc) + timedelta(days=days)
    token = _create_token(g.current_user, expires_hours=days * 24)
    return jsonify(
        {
            "token": token,
            "token_type": "Bearer",
            "expires_at": expires_at.isoformat(),
            "expires_in_days": days,
        }
    )


@auth_bp.get("/me")
@token_required
def me():
    return jsonify({"user": _public_user(g.current_user)})


@auth_bp.route("/me", methods=["PUT", "PATCH"])
@token_required
def update_me():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _error("Send a JSON object with the profile fields to update.")

    updates, error = _apply_profile_fields(data, creating=False)
    if error:
        return _error(error)
    if not updates:
        return _error("No profile fields to update.")

    try:
        get_db().users.update_one({"_id": g.current_user["_id"]}, {"$set": updates})
        user = get_db().users.find_one({"_id": g.current_user["_id"]})
    except PyMongoError:
        return _error("Database unavailable. Please try again.", 503)

    if user is None:
        return _error("User no longer exists.", 401)
    return jsonify({"message": "Profile updated.", "user": _public_user(user)})
