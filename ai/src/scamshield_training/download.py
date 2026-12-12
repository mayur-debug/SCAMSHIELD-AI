"""Fetch allowlisted public archives, with byte/ZIP limits and SHA-256 locking."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import urllib.request
import zipfile
from pathlib import Path

from .features import ROOT

MAX_ARCHIVE = 24 * 1024 * 1024
MAX_MEMBER = 96 * 1024 * 1024
CATALOG = json.loads((ROOT / "ai/datasets.json").read_text(encoding="utf-8"))


def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_member(archive: Path, name: str) -> zipfile.ZipInfo:
    with zipfile.ZipFile(archive) as source:
        if len(source.infolist()) > 20:
            raise ValueError("Unexpected archive contents.")
        entry = source.getinfo(name)
        if entry.file_size > MAX_MEMBER or entry.flag_bits & 1 or entry.is_dir():
            raise ValueError("Dataset archive exceeds its file policy.")
        return entry


def fetch(identifier: str) -> dict:
    dataset = next(item for item in CATALOG["datasets"] if item["id"] == identifier)
    folder = ROOT / "ai/data/raw"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / (identifier + ".zip")
    lock_path = ROOT / "ai/datasets.lock.json"
    lock = (
        json.loads(lock_path.read_text(encoding="utf-8"))
        if lock_path.exists()
        else {"version": 1, "datasets": {}}
    )
    previous = lock["datasets"].get(identifier)
    if not target.exists():
        temporary = target.with_suffix(".part")
        try:
            request = urllib.request.Request(
                dataset["download"],
                headers={"User-Agent": "ScamShield-offline-training/0.5"},
            )
            with (
                urllib.request.urlopen(request, timeout=60) as response,
                temporary.open("wb") as output,
            ):
                if response.url.split("/", 3)[2] != "archive.ics.uci.edu":
                    raise ValueError("Unexpected dataset redirect.")
                count = 0
                while chunk := response.read(65536):
                    count += len(chunk)
                    if count > MAX_ARCHIVE:
                        raise ValueError("Dataset exceeds its archive limit.")
                    output.write(chunk)
            digest = sha256(temporary)
            if previous and previous["sha256"] != digest:
                raise ValueError(
                    "Dataset checksum changed. Review the public source before updating the lock."
                )
            checked_member(temporary, dataset["member"])
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)
    if target.stat().st_size > MAX_ARCHIVE:
        raise ValueError("Cached archive exceeds its limit.")
    digest = sha256(target)
    if previous and digest != previous["sha256"]:
        raise ValueError("Dataset checksum differs from the lock.")
    member = checked_member(target, dataset["member"])
    record = {
        "sha256": digest,
        "archiveBytes": target.stat().st_size,
        "member": member.filename,
        "memberBytes": member.file_size,
        "source": dataset["source"],
        "license": dataset["license"],
        "retrievalDate": dataset["retrievalDate"],
    }
    lock["datasets"][identifier] = record
    lock_path.write_text(json.dumps(lock, indent=2) + "\n", encoding="utf-8")
    return record


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dataset",
        choices=[item["id"] for item in CATALOG["datasets"]],
        action="append",
    )
    args = parser.parse_args()
    for identifier in args.dataset or [item["id"] for item in CATALOG["datasets"]]:
        record = fetch(identifier)
        print(identifier, record["archiveBytes"], "bytes; SHA-256", record["sha256"])


if __name__ == "__main__":
    main()
