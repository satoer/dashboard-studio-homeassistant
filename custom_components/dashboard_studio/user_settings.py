"""Per-user preferences and private creator identities, outside the asset tree."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

COMMUNITY_URL = "https://satoer.com/dashboardstudio/svg-api.php?action="
ACTIONS = {"check_name", "challenge", "upload", "creator_widgets", "creator_delete"}
_PRIVATE = re.compile("password|credential|secret|token|key$|__proto__|constructor|prototype", re.I)


def preferences(data: dict) -> dict:
    def validate(value):
        if isinstance(value, dict):
            for key, child in value.items():
                if _PRIVATE.search(key):
                    raise ValueError("Invalid field")
                validate(child)
        elif isinstance(value, list):
            for child in value:
                validate(child)

    if not isinstance(data, dict) or len(json.dumps(data, ensure_ascii=False, separators=(",", ":"))) > 16384:
        raise ValueError("Invalid preferences")
    validate(data)
    return data


def _read(file: Path) -> dict:
    try:
        return json.loads(file.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def _write(file: Path, value: dict) -> None:
    with tempfile.NamedTemporaryFile(dir=file.parent, mode="w", encoding="utf-8", delete=False) as tmp:
        json.dump(value, tmp)
    os.replace(tmp.name, file)


def _profile(record: dict) -> dict:
    key = record.get("creatorKey")
    creator_id = "cr_" + hashlib.sha256(("ds-creator-v1|" + key).encode()).hexdigest()[:16] if key else ""
    return {
        "hasCreatorKey": bool(key),
        "displayName": record.get("displayName", ""),
        "creatorId": creator_id,
        "contactHomey": bool(record.get("contactHomey")),
        "contactHomeAssistant": bool(record.get("contactHomeAssistant")),
    }


def operate(root: Path, user, op: str, data: dict) -> dict:
    directory = root / "private" / hashlib.sha256(user.id.encode()).hexdigest()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    file = directory / "user-settings.json"
    if op == "get":
        return preferences(_read(file))
    if op in ("save", "reset"):
        settings = preferences(data) if op == "save" else {}
        _write(file, settings)
        return settings

    secret = directory / "creator.json"
    legacy = root / "smartsvgs" / "_creator_profile.json"
    if user.is_owner and not secret.exists() and legacy.is_file():
        os.replace(legacy, secret)
        secret.chmod(0o600)
    record = _read(secret)
    if op == "profile":
        return _profile(record)
    if data.get("name") != "creatorKey":
        raise ValueError("Unsupported credential")
    if op == "has":
        return {"present": bool(record.get("creatorKey"))}
    if op == "store":
        key = str(data.get("value") or record.get("creatorKey") or "").strip().upper()
        if not re.fullmatch("[A-Z0-9-]{24,128}", key):
            raise ValueError("Invalid key")
        name = str(data.get("displayName") or record.get("displayName") or "").strip()[:50]
        contact_homey = data["contactHomey"] if isinstance(data.get("contactHomey"), bool) else bool(record.get("contactHomey"))
        contact_ha = data["contactHomeAssistant"] if isinstance(data.get("contactHomeAssistant"), bool) else bool(record.get("contactHomeAssistant"))
        record = {
            "creatorKey": key,
            "displayName": name,
            "contactHomey": contact_homey,
            "contactHomeAssistant": contact_ha,
        }
        _write(secret, record)
        return _profile(record)
    if op == "delete":
        _write(secret, {})
        return {}
    raise ValueError("Unsupported operation")


def community_key(root: Path, user) -> str:
    directory = root / "private" / hashlib.sha256(user.id.encode()).hexdigest()
    return _read(directory / "creator.json")["creatorKey"]
