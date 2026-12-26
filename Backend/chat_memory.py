"""The chatbot's long-term memory, stored in Weaviate Cloud.

Things a user tells the Genie ("I love very spicy food") are saved, and the ones
closest in meaning to a new message are given to the planner. Memory is optional:
if Weaviate is not configured or is down, the chat simply works without it.
"""
import logging
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone

import weaviate
from weaviate.classes.config import Configure, DataType, Property
from weaviate.classes.init import AdditionalConfig, Auth, Timeout
from weaviate.classes.query import Filter

log = logging.getLogger(__name__)

COLLECTION = os.getenv("WEAVIATE_COLLECTION", "TwiggyChatMemory")
RECALL_LIMIT = 5
MAX_TEXT = 300
RETRY_SECONDS = 60

ABOUT_USER_RE = re.compile(
    r"\b(?:i['’]?m|i\s+am|i\s+(?:really\s+|also\s+)?(?:love|like|hate|prefer|enjoy|avoid|always|never|"
    r"don['’]?t|can['’]?t)|my\s+\w+(?:\s+\w+)?\s+(?:is|are|loves?|likes?|hates?))\b",
    re.I,
)

_lock = threading.Lock()
_client = None
_retry_at = 0.0


def _memories():
    """The Weaviate collection, or None while memory is off or unreachable."""
    global _client, _retry_at
    url, key = os.getenv("WEAVIATE_URL"), os.getenv("WEAVIATE_API_KEY")
    if not url or not key:
        return None
    with _lock:
        if _client is None:
            if time.monotonic() < _retry_at:
                return None
            client = None
            try:
                client = weaviate.connect_to_weaviate_cloud(
                    cluster_url=url,
                    auth_credentials=Auth.api_key(key),
                    additional_config=AdditionalConfig(timeout=Timeout(init=8, query=6, insert=15)),
                )
                if not client.collections.exists(COLLECTION):
                    client.collections.create(
                        COLLECTION,
                        vector_config=Configure.Vectors.text2vec_weaviate(
                            source_properties=["text"]
                        ),
                        properties=[
                            Property(name="text", data_type=DataType.TEXT),
                            Property(name="user_id", data_type=DataType.UUID),
                            Property(name="created_at", data_type=DataType.DATE),
                        ],
                    )
                _client = client
            except Exception as exc:
                log.warning("Chat memory is unavailable: %s", exc)
                if client is not None:
                    client.close()
                _retry_at = time.monotonic() + RETRY_SECONDS
                return None
        return _client.collections.get(COLLECTION)


def _user_uuid(user_id):
    return uuid.uuid5(uuid.NAMESPACE_OID, str(user_id))


def worth_remembering(text, is_question):
    """Keep statements and requests; keep questions only if they say something about the user."""
    return len(text.split()) >= 3 and (not is_question or bool(ABOUT_USER_RE.search(text)))


def recall(user_id, message):
    """What this user said before that is closest in meaning to `message`."""
    try:
        memories = _memories()
        if memories is None:
            return []
        found = memories.query.near_text(
            query=message[:MAX_TEXT],
            filters=Filter.by_property("user_id").equal(_user_uuid(user_id)),
            limit=RECALL_LIMIT,
        )
        return [str(o.properties["text"]) for o in found.objects]
    except Exception as exc:
        log.warning("Could not read chat memory: %s", exc)
        return []


def _save(user_id, text):
    try:
        memories = _memories()
        if memories is None:
            return
        owner = _user_uuid(user_id)
        # The same sentence always gets the same id, so repeats are not stored twice.
        memory_id = uuid.uuid5(owner, text.lower())
        if not memories.data.exists(memory_id):
            memories.data.insert(
                {"text": text, "user_id": owner, "created_at": datetime.now(timezone.utc)},
                uuid=memory_id,
            )
    except Exception as exc:
        log.warning("Could not save chat memory: %s", exc)


def remember(user_id, message):
    """Save in the background so the reply is not delayed."""
    text = " ".join(message.split())[:MAX_TEXT]
    threading.Thread(target=_save, args=(user_id, text), daemon=True).start()


def forget(user_id):
    """Delete everything remembered about this user. True when it worked."""
    try:
        memories = _memories()
        if memories is None:
            return False
        memories.data.delete_many(
            where=Filter.by_property("user_id").equal(_user_uuid(user_id))
        )
        return True
    except Exception as exc:
        log.warning("Could not clear chat memory: %s", exc)
        return False
