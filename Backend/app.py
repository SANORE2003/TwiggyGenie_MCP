import atexit
import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from pymongo import MongoClient
from pymongo.errors import PyMongoError

from agent import agent_bp
from auth import auth_bp, ensure_user_indexes
from commerce import commerce_bp
from orders import ensure_order_indexes, orders_bp
from simulator import ensure_simulator_indexes, start_simulator

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "twiggy_genie")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

# MongoClient connects lazily, so the app can still start if MongoDB is down;
# /api/health will report whether the connection actually works.
client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
db = client[MONGO_DB_NAME]

atexit.register(client.close)


def create_app():
    app = Flask(__name__)
    app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "dev-secret-change-me")
    app.config["MONGO_URI"] = MONGO_URI
    app.config["MONGO_DB_NAME"] = MONGO_DB_NAME
    app.json.sort_keys = False

    # Expose the database so other modules can do:
    # from app import db, client
    app.extensions["mongo_client"] = client
    app.extensions["mongo_db"] = db

    CORS(app, resources={r"/api/*": {"origins": CORS_ORIGINS}})

    app.register_blueprint(auth_bp)
    app.register_blueprint(orders_bp)
    app.register_blueprint(commerce_bp)
    app.register_blueprint(agent_bp)
    ensure_user_indexes(db)
    ensure_order_indexes(db)
    ensure_simulator_indexes(db)
    # Drives PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED.
    start_simulator(db)

    @app.get("/api/health")
    def health():
        try:
            client.admin.command("ping")
            return jsonify(
                {
                    "status": "ok",
                    "mongo": "connected",
                    "database": MONGO_DB_NAME,
                }
            )
        except PyMongoError as exc:
            return (
                jsonify(
                    {
                        "status": "error",
                        "mongo": "disconnected",
                        "database": MONGO_DB_NAME,
                        "detail": str(exc),
                    }
                ),
                503,
            )

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "1") == "1",
    )
