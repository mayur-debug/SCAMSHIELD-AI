"""Bounded readers, conflict removal and leakage-aware grouped splits."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import unicodedata
import zipfile
from collections import Counter
from dataclasses import dataclass
from urllib.parse import urlsplit

import numpy as np
import tldextract
from sklearn.model_selection import StratifiedGroupKFold

from .download import CATALOG, checked_member, sha256
from .features import ROOT, SPEC, tokens, utf16_length

MAX_ROWS = 300000
csv.field_size_limit(65536)
suffixes = tldextract.TLDExtract(
    suffix_list_urls=(), cache_dir=None, include_psl_private_domains=True
)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8", errors="strict")).hexdigest()


@dataclass(frozen=True)
class Record:
    identifier: str
    group: str
    text: str
    label: int


def url_identity(value: str) -> tuple[str, str]:
    parsed = urlsplit(value)
    if (
        parsed.scheme.lower() not in ("http", "https")
        or not parsed.hostname
        or parsed.username
        or parsed.password
    ):
        raise ValueError("Unsupported training URL syntax.")
    host = parsed.hostname.lower().rstrip(".").encode("idna").decode("ascii")
    port = parsed.port
    canonical = (
        parsed.scheme.lower()
        + "://"
        + host
        + (":" + str(port) if port else "")
        + (parsed.path or "/")
        + ("?" + parsed.query if parsed.query else "")
    )
    registered = suffixes(host).top_domain_under_public_suffix or host
    return canonical, registered


def text_identity(value: str) -> tuple[str, str]:
    canonical = re.sub(
        r"\s+", " ", unicodedata.normalize("NFKC", value).lower()
    ).strip()
    template = " ".join(tokens(canonical))
    if not template:
        raise ValueError("Training text has no supported English tokens.")
    return canonical, template


def deduplicate(rows: list[tuple[str, int]], task: str) -> tuple[list[Record], dict]:
    stats: Counter[str] = Counter()
    unique: dict[str, Record] = {}
    conflicts: set[str] = set()
    for text, label in rows:
        stats["sourceRows"] += 1
        try:
            limit = (
                SPEC["maxUrlCharacters"]
                if task == "url-phishing"
                else SPEC["maxTextCharacters"]
            )
            if not text.strip() or utf16_length(text) > limit or label not in (0, 1):
                raise ValueError("Invalid training record.")
            identity, group = (
                url_identity(text) if task == "url-phishing" else text_identity(text)
            )
            identifier = digest(identity)
            record = Record(identifier, digest(group), text, label)
        except (ValueError, UnicodeError):
            stats["rejectedRows"] += 1
            continue
        if identifier in unique:
            stats["duplicateRows"] += 1
            if unique[identifier].label != label:
                conflicts.add(identifier)
        else:
            unique[identifier] = record
    records = [record for key, record in unique.items() if key not in conflicts]
    stats["conflictingIdentitiesRemoved"] = len(conflicts)
    stats["retainedRows"] = len(records)
    return records, dict(stats)


def load(identifier: str) -> tuple[list[Record], dict, dict]:
    dataset = next(item for item in CATALOG["datasets"] if item["id"] == identifier)
    archive = ROOT / "ai/data/raw" / (identifier + ".zip")
    lock = json.loads((ROOT / "ai/datasets.lock.json").read_text(encoding="utf-8"))[
        "datasets"
    ][identifier]
    if sha256(archive) != lock["sha256"]:
        raise ValueError("Dataset does not match its provenance lock.")
    checked_member(archive, dataset["member"])
    rows = []
    with (
        zipfile.ZipFile(archive) as source,
        source.open(dataset["member"]) as member,
        io.TextIOWrapper(
            member, encoding="utf-8-sig", errors="strict", newline=""
        ) as stream,
    ):
        if identifier == "phiusiil":
            reader = csv.DictReader(stream)
            if not reader.fieldnames or not {"URL", "label"} <= set(reader.fieldnames):
                raise ValueError("Unexpected public dataset columns.")
            iterator = ((row["URL"], row["label"]) for row in reader)
        else:
            iterator = (line.rstrip("\r\n").split("\t", 1)[::-1] for line in stream)
        for index, fields in enumerate(iterator):
            if index >= MAX_ROWS or len(fields) != 2:
                raise ValueError(
                    "Dataset exceeds its row policy or has malformed rows."
                )
            text, source_label = fields
            if source_label not in dataset["labelMapping"]:
                raise ValueError("Unexpected public dataset class label.")
            rows.append((text, dataset["labelMapping"][source_label]))
    records, cleaning = deduplicate(rows, dataset["task"])
    return records, cleaning, dataset


def split(
    records: list[Record], seed: int = 20261211
) -> tuple[dict[str, np.ndarray], dict]:
    labels = np.asarray([item.label for item in records], dtype=np.int64)
    counts = Counter(labels.tolist())
    if len(records) < 100 or min(counts.get(0, 0), counts.get(1, 0)) < 20:
        raise ValueError("Dataset has insufficient class support for evaluation.")
    groups = np.asarray([item.group for item in records])
    folds = np.zeros(len(records), dtype=np.int32)
    splitter = StratifiedGroupKFold(n_splits=10, shuffle=True, random_state=seed)
    for fold, (_, indices) in enumerate(
        splitter.split(np.zeros(len(records)), labels, groups)
    ):
        folds[indices] = fold
    partitions = {
        "train": np.flatnonzero(folds < 7),
        "validation": np.flatnonzero(folds == 7),
        "test": np.flatnonzero(folds >= 8),
    }
    memberships = {
        name: {records[int(index)].group for index in indices}
        for name, indices in partitions.items()
    }
    if any(
        memberships[left] & memberships[right]
        for left, right in (
            ("train", "validation"),
            ("train", "test"),
            ("validation", "test"),
        )
    ):
        raise AssertionError("Group leakage detected.")
    report = {}
    for name, indices in partitions.items():
        counts = Counter(int(labels[index]) for index in indices)
        if min(counts.get(0, 0), counts.get(1, 0)) < 10:
            raise ValueError("A grouped split has insufficient class support.")
        report[name] = {
            "rows": len(indices),
            "negative": counts[0],
            "positive": counts[1],
            "groups": len(memberships[name]),
            "membershipSha256": digest(
                "\n".join(sorted(records[int(index)].identifier for index in indices))
            ),
        }
    return partitions, {
        "seed": seed,
        "method": "10 stratified group folds, 7 train / 1 validation / 2 test",
        "groupOverlap": 0,
        "partitions": report,
    }
