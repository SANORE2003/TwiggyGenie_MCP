"""Suggestions that fit the time of day and the weather in the user's city.

Everything is decided in code: the clock (India time) picks the meal, the live
weather picks the mood, and the saved diet, allergens and budget filter the
dishes. If the weather service can't be reached, only the time is used.
"""
import logging
import re
import time
from datetime import datetime, timedelta, timezone

import httpx

from guardrails import blocked_reason

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))  # every city in the dataset is in India
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"  # free, no API key
WEATHER_TIMEOUT = 3
WEATHER_TTL = 30 * 60
WEATHER_RETRY = 5 * 60  # after a failure, don't slow down every message
HOT_FROM, COLD_UP_TO = 32, 18  # degrees Celsius

SLOTS = {
    "breakfast": ("🌅", [
        "Masala Dosa", "Mysore Masala Dosa", "Idli Sambar", "Medu Vada", "Rava Upma", "Aloo Paratha",
    ]),
    "lunch": ("🍱", [
        "Veg Thali", "Hyderabadi Chicken Biryani", "Veg Dum Biryani", "Paneer Biryani", "Egg Biryani",
        "Lemon Rice", "Jeera Rice", "Dal Makhani", "Chole Bhature", "Fish Fry", "Quinoa Salad",
        "Paneer Tikka Salad", "Grilled Chicken Bowl", "Millet Khichdi",
    ]),
    "evening snack": ("☕", [
        "Vada Pav", "Pav Bhaji", "Bhel Puri", "Pani Puri", "Dabeli", "Sprouts Chaat", "Medu Vada",
        "Chicken Kathi Roll", "Peanut Chikki", "Fruit Custard",
    ]),
    "dinner": ("🌙", [
        "Butter Chicken", "Paneer Butter Masala", "Kadai Paneer", "Dal Makhani", "Rogan Josh",
        "Mutton Biryani", "Veg Dum Biryani", "Chettinad Chicken", "Prawn Curry", "Veg Hakka Noodles",
        "Lemon Rice", "Quinoa Salad", "Paneer Tikka Salad", "Grilled Chicken Bowl", "Millet Khichdi",
    ]),
    "late-night snack": ("🦉", [
        "Chicken Kathi Roll", "Egg Fried Rice", "Veg Hakka Noodles", "Schezwan Fried Rice", "Vada Pav",
        "Pav Bhaji", "Millet Khichdi", "Chocolate Brownie", "Gulab Jamun", "Fruit Custard",
    ]),
}
MOODS = {
    "rainy": ("🌧️", "something hot and comforting", [
        "Vada Pav", "Pav Bhaji", "Medu Vada", "Masala Dosa", "Idli Sambar", "Aloo Paratha",
        "Chicken Kathi Roll", "Veg Hakka Noodles", "Butter Chicken", "Paneer Butter Masala",
        "Hyderabadi Chicken Biryani", "Veg Dum Biryani", "Dal Makhani", "Millet Khichdi", "Gulab Jamun",
    ]),
    "hot": ("☀️", "something light", [
        "Idli Sambar", "Rava Upma", "Lemon Rice", "Quinoa Salad", "Paneer Tikka Salad",
        "Grilled Chicken Bowl", "Sprouts Chaat", "Bhel Puri", "Fruit Custard", "Millet Khichdi",
    ]),
    "cold": ("🧣", "something warm and hearty", [
        "Aloo Paratha", "Masala Dosa", "Dal Makhani", "Chole Bhature", "Rogan Josh", "Mutton Biryani",
        "Butter Chicken", "Paneer Butter Masala", "Pav Bhaji", "Veg Hakka Noodles", "Millet Khichdi",
        "Gulab Jamun",
    ]),
}
CITY_ALIASES = {"bangalore": "bengaluru", "bombay": "mumbai", "madras": "chennai", "new delhi": "delhi"}

# --- Understanding the message ----------------------------------------------
# Only plain requests ("what should I eat now?") are handled here. A message with
# any other word (a dish, a cuisine, an allergy) goes to the planner instead.
_WORDS = set(
    "a an the i me my we us you do can could should shall would will please pls hey hi genie "
    "what whats which is are s it its there and so very really quite feeling some any something anything "
    "suggest suggestion suggestions recommend recommendation recommendations idea ideas give tell show "
    "want need good best nice great to eat have order get try food foods dish dishes meal meals "
    "for in on at of this that with like current currently right now today tonight time day outside out here "
    "weather climate rain rains raining rainy monsoon hot cold chilly warm sunny summer winter "
    "breakfast lunch dinner supper snack snacks morning afternoon evening night late midnight "
    "rs inr rupees".split()
)
_ASK = re.compile(
    r"\b(?:suggest\w*|recommend\w*|ideas?)\b|"
    r"\bwhat\s+(?:should|can|shall|could)\s+(?:i|we)\s+(?:eat|have|order|get|try)\b|"
    r"\bwhat(?:\s+i|s|['’]s)\s+(?:good|best|nice)\b",
    re.I,
)
_TIME = re.compile(
    r"\b(?:now|today|tonight|breakfast|lunch|dinner|supper|snacks?|morning|afternoon|evening|night|midnight)\b",
    re.I,
)
_EAT_NOW = re.compile(r"\bwhat\s+(?:should|shall)\s+(?:i|we)\s+(?:eat|have|order)\b", re.I)
_WEATHER = re.compile(r"\b(?:weather|climate)\b", re.I)
_RAINY = re.compile(r"\b(?:rain(?:s|ing|y)?|monsoon)\b", re.I)
_FEELS = (
    r"\b(?:{0})\s+(?:day|weather|climate|morning|afternoon|evening|night|outside|out|today|tonight|now)\b|"
    r"\b(?:it\s+is|it['’]?s|weather\s+is|so|very|really|feeling)\s+(?:so\s+|very\s+|really\s+)?(?:{0})\b"
)
_HOT = re.compile(_FEELS.format("hot|sunny|warm|summer"), re.I)
_COLD = re.compile(_FEELS.format("cold|chilly|winter"), re.I)
_SLOT_WORDS = (
    ("late-night snack", r"\b(?:late\s+night|midnight)\b"),
    ("breakfast", r"\b(?:breakfast|morning)\b"),
    ("lunch", r"\b(?:lunch|afternoon)\b"),
    ("dinner", r"\b(?:dinner|supper|tonight|night)\b"),
    ("evening snack", r"\b(?:snacks?|evening)\b"),
)


def parse_request(text):
    """{"slot", "mood"} (None = use the clock / live weather), or None if not such a request."""
    text = str(text or "")
    if not set(re.findall(r"[a-z0-9₹]+", text.lower())) <= _WORDS:
        return None
    mood = next(
        (name for name, regex in (("rainy", _RAINY), ("hot", _HOT), ("cold", _COLD)) if regex.search(text)),
        None,
    )
    if mood is None and re.search(r"\b(?:hot|cold|warm)\b", text, re.I):
        return None  # "suggest something hot" is about the food, not the weather
    if not (mood or _WEATHER.search(text) or _EAT_NOW.search(text) or (_ASK.search(text) and _TIME.search(text))):
        return None
    slot = next((name for name, regex in _SLOT_WORDS if re.search(regex, text, re.I)), None)
    return {"slot": slot, "mood": mood}


# --- Time and weather ---------------------------------------------------------
def slot_at(now=None):
    hour = (now or datetime.now(IST)).astimezone(IST).hour
    if 5 <= hour < 11:
        return "breakfast"
    if 11 <= hour < 16:
        return "lunch"
    if 16 <= hour < 19:
        return "evening snack"
    return "dinner" if 19 <= hour < 23 else "late-night snack"


def mood_of(temperature, code):
    """WMO weather codes: 51-67 drizzle and rain, 80-82 showers, 95-99 thunderstorm."""
    if 51 <= code <= 67 or 80 <= code <= 82 or 95 <= code <= 99:
        return "rainy"
    if temperature >= HOT_FROM:
        return "hot"
    return "cold" if temperature <= COLD_UP_TO else None


def user_city(user):
    """The user's city as the dataset spells it, or None."""
    from commerce import RESTAURANTS

    user = user or {}
    raw = user.get("city") or (user.get("address") or {}).get("city") or ""
    city = " ".join(str(raw).lower().split())
    city = CITY_ALIASES.get(city, city)
    return next((r["city"] for r in RESTAURANTS.values() if str(r["city"]).lower() == city), None)


_weather_cache = {}  # city -> (use until, weather or None)


def city_weather(city):
    """{"temperature", "mood"} now, or None. Only the city's location is sent, never the user's."""
    from commerce import RESTAURANTS

    if not city:
        return None
    until, cached = _weather_cache.get(city, (0, None))
    if time.monotonic() < until:
        return cached
    points = [(r["lat"], r["lng"]) for r in RESTAURANTS.values() if r["city"] == city]
    weather = None
    try:
        response = httpx.get(
            WEATHER_URL,
            params={
                "latitude": round(sum(p[0] for p in points) / len(points), 2),
                "longitude": round(sum(p[1] for p in points) / len(points), 2),
                "current": "temperature_2m,weather_code",
            },
            timeout=WEATHER_TIMEOUT,
        )
        response.raise_for_status()
        current = response.json()["current"]
        temperature = round(float(current["temperature_2m"]))
        weather = {"temperature": temperature, "mood": mood_of(temperature, int(current["weather_code"]))}
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Weather unavailable for %s: %s", city, exc.__class__.__name__)
    _weather_cache[city] = (time.monotonic() + (WEATHER_TTL if weather else WEATHER_RETRY), weather)
    return weather


# --- Choosing dishes ------------------------------------------------------------
def pick_dishes(user, slot, mood, city, fits=lambda dish: True, limit=3):
    """The best open dishes for this meal and weather that the profile allows."""
    from commerce import DISHES, LINKS, RESTAURANTS, _dish

    for_slot = SLOTS[slot][1]
    for_mood = MOODS[mood][2] if mood else []

    best = {}
    for dish_id, dish in DISHES.items():
        restaurant = RESTAURANTS.get(LINKS.get(dish_id)) or {}
        name = str(dish["name"]).split(" (")[0]
        if name not in for_slot or restaurant.get("is_open") is not True:
            continue
        if blocked_reason(dish, user) or not fits(dish):
            continue
        away = bool(city) and restaurant.get("city") != city
        key = (away, name not in for_mood, -float(dish.get("rating") or 0), int(dish.get("price") or 0), dish_id)
        if name not in best or key < best[name]:
            best[name] = key
    return [_dish(key[-1]) for key in sorted(best.values())[:limit]]


def suggest(user, slot=None, mood=None, fits=lambda dish: True):
    """Dishes for now (or for the meal / weather the user named), and why."""
    city = user_city(user)
    weather = city_weather(city) if mood is None else None
    slot = slot or slot_at()
    mood = mood or (weather or {}).get("mood")
    return {
        "slot": slot,
        "mood": mood,
        "city": city,
        "temperature": (weather or {}).get("temperature"),
        "emoji": MOODS[mood][0] if mood else SLOTS[slot][0],
        "title": f"{mood} weather {slot}" if mood else slot,
        "dishes": pick_dishes(user, slot, mood, city, fits),
    }


def intro(suggestion):
    """"It's 24°C and rainy in Pune, so here's something hot and comforting for dinner:" """
    slot, mood, city = suggestion["slot"], suggestion["mood"], suggestion["city"]
    meal = f"a {slot}" if slot.endswith("night snack") else f"an {slot}" if slot.endswith("snack") else slot
    feel = MOODS[mood][1] if mood else "a few good picks"
    if suggestion["temperature"] is not None:
        now = f"{suggestion['emoji']} It's {suggestion['temperature']}°C"
        if mood:
            return f"{now} and {mood} in {city}, so here's {feel} for {meal}:"
        return f"{now} in {city}. Here are {feel} for {meal}:"
    if mood:
        return f"{suggestion['emoji']} For {mood} weather, here's {feel} for {meal}:"
    return f"{suggestion['emoji']} Here are {feel} for {meal}:"
