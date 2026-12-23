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

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MIN_PASSWORD_LENGTH = 6
MAX_PASSWORD_BYTES = 72  # bcrypt ignores anything longer than 72 bytes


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


def _create_token(user):
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["_id"]),
        "email": user["email"],
        "iat": now,
        "exp": now + timedelta(hours=_jwt_expiry_hours()),
    }
    return jwt.encode(payload, _jwt_secret(), algorithm="HS256")


def _public_user(user):
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
    }


def _error(message, status=400):
    return jsonify({"message": message}), status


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

    db = get_db()
    try:
        if db.users.find_one({"email": email}):
            return _error("An account with this email already exists.", 409)

        password_hash = bcrypt.hashpw(
            password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

        user = {
            "name": name,
            "email": email,
            "password_hash": password_hash,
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


@auth_bp.get("/me")
@token_required
def me():
    return jsonify({"user": _public_user(g.current_user)})
