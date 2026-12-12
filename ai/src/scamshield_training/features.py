"""Versioned numeric inputs shared with TypeScript and Kotlin (no network)."""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
SPEC = json.loads((ROOT / "resources/ml/features.v1.json").read_text(encoding="utf-8"))
ASCII_SPACE = " \t\n\r\f\v"


def utf16_length(value: str) -> int:
    return len(value.encode("utf-16-le", errors="surrogatepass")) // 2


def ascii_lower(value: str) -> str:
    return value.translate(
        str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")
    )


def checked(value: str, limit: int) -> str:
    if not isinstance(value, str) or not value.strip() or utf16_length(value) > limit:
        raise ValueError("Model input is empty or exceeds its character limit.")
    return ascii_lower(value.strip(ASCII_SPACE))


def url_features(value: str) -> np.ndarray:
    raw = checked(value, SPEC["maxUrlCharacters"])
    length = utf16_length(raw)
    rest = re.sub(r"^https?://", "", raw, flags=re.ASCII)
    authority = re.split(r"[/?#]", rest, maxsplit=1)[0]
    remainder = rest[len(authority) :].split("#", 1)[0]
    path = remainder.split("?", 1)[0]
    query = remainder.split("?", 1)[1] if "?" in remainder else ""
    host = authority.rsplit("@", 1)[-1].split(":", 1)[0]
    values = [
        length / SPEC["maxUrlCharacters"],
        sum("0" <= c <= "9" for c in raw) / length,
        sum("a" <= c <= "z" for c in raw) / length,
        (length - sum(ord(c) < 128 for c in raw)) / length,
    ]
    values += [
        min(raw.count(item["character"]), item["cap"]) / item["cap"]
        for item in SPEC["urlCounts"]
    ]
    values += [
        float(raw.startswith("http://")),
        float(raw.startswith("https://")),
        min(utf16_length(authority), 256) / 256,
        min(authority.count("."), 16) / 16,
        min(utf16_length(path), 8192) / 8192,
        min(utf16_length(query), 8192) / 8192,
        min(max((len(m.group()) for m in re.finditer(r"[0-9]+", raw)), default=0), 64)
        / 64,
        sum(word in raw for word in SPEC["urlKeywords"]) / len(SPEC["urlKeywords"]),
        float(bool(re.fullmatch(r"[0-9]+(?:\.[0-9]+){3}", host))),
        float("xn--" in authority),
    ]
    assert len(values) == len(SPEC["urlFeatureOrder"])
    return np.asarray(values, dtype=np.float32)


def tokens(value: str) -> list[str]:
    raw = checked(value, SPEC["maxTextCharacters"])
    raw = re.sub(r"(?:https?://|www\.)[^\x09-\x0d\x20<>]+", " <url> ", raw)
    raw = re.sub(r"[0-9]+", " <num> ", raw)
    raw = raw.replace("’", "'").replace("‘", "'")
    parts = re.findall(r"<url>|<num>|[a-z]+(?:'[a-z]+)?", raw, flags=re.ASCII)
    if len(parts) > SPEC["maxTokens"]:
        raise ValueError("Model input exceeds its token limit.")
    return parts


def fnv1a(value: str) -> int:
    result = 2166136261
    for byte in value.encode("ascii"):
        result = ((result ^ byte) * 16777619) & 0xFFFFFFFF
    return result


def text_features_sparse(value: str) -> dict[int, float]:
    parts = tokens(value)
    if not parts:
        raise ValueError("Model input has no supported English tokens.")
    keys = ["u:" + token for token in parts]
    keys += ["b:" + left + " " + right for left, right in zip(parts, parts[1:])]
    return dict(Counter(fnv1a(key) % SPEC["textDimensions"] for key in keys))


def text_features(value: str) -> np.ndarray:
    vector = np.zeros(SPEC["textDimensions"], dtype=np.float32)
    for index, count in text_features_sparse(value).items():
        vector[index] = count
    return vector


def extract(task: str, value: str) -> np.ndarray:
    if task == "url-phishing":
        return url_features(value)
    if task == "sms-spam":
        return text_features(value)
    raise ValueError("Unsupported model task.")
