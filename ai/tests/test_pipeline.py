import json
import socket
import zipfile

import numpy as np
import pytest
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from scamshield_training import download
from scamshield_training.data import (
    Record,
    deduplicate,
    digest,
    split,
    text_identity,
    url_identity,
)
from scamshield_training.features import (
    ROOT,
    SPEC,
    extract,
    fnv1a,
    text_features,
    utf16_length,
)
from scamshield_training.train import (
    choose_threshold,
    export_model,
    metrics,
    probabilities,
    session,
)


def test_utf16_limits_and_non_ascii_ratio():
    value = "https://example.com/😀"
    vector = extract("url-phishing", value)
    assert utf16_length("😀") == 2
    assert vector[3] == pytest.approx(2 / utf16_length(value), abs=1e-7)
    with pytest.raises(ValueError):
        extract("url-phishing", "😀" * 4097)


def test_counts_case_and_hashing_are_portable():
    assert fnv1a("hello") == 1335831723
    assert np.array_equal(text_features("CALL 123 now"), text_features("call 456 now"))
    assert np.array_equal(
        text_features("Read https://example.com"),
        text_features("Read https://other.example/path"),
    )
    repeated = text_features("go go")
    assert repeated[fnv1a("u:go") % SPEC["textDimensions"]] == 2


@pytest.mark.parametrize(
    "task,value",
    [
        ("url-phishing", ""),
        ("sms-spam", " \n"),
        ("sms-spam", "x" * 20001),
        ("sms-spam", "x " * 4097),
        ("missing", "hello"),
        ("sms-spam", "你好"),
    ],
)
def test_feature_limits(task, value):
    with pytest.raises(ValueError):
        extract(task, value)


def test_domain_grouping_uses_offline_private_suffixes(monkeypatch):
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *args: pytest.fail("Unexpected network resolution"),
    )
    assert (
        url_identity("https://a.example.com/a")[1]
        == url_identity("https://b.example.com/b")[1]
    )
    assert (
        url_identity("https://a.github.io/a")[1]
        != url_identity("https://b.github.io/a")[1]
    )


def test_conflicts_and_duplicates_are_removed():
    records, stats = deduplicate(
        [
            ("https://example.com", 0),
            ("HTTPS://EXAMPLE.COM/", 0),
            ("https://example.com/", 1),
            ("https://other.example/a", 1),
        ],
        "url-phishing",
    )
    assert len(records) == 1
    assert stats["duplicateRows"] == 2
    assert stats["conflictingIdentitiesRemoved"] == 1


def test_sms_templates_group_urls_and_numbers():
    assert (
        text_identity("Call 123 to claim https://example.com now")[1]
        == text_identity("CALL 456 to claim https://other.example now")[1]
    )


def test_splits_are_repeatable_and_have_no_group_overlap():
    records = [
        Record(digest(str(index)), digest(str(index // 10)), "synthetic", index % 2)
        for index in range(1000)
    ]
    first, report = split(records)
    second, duplicate_report = split(records)
    assert report == duplicate_report
    assert report["groupOverlap"] == 0
    assert sum(len(indices) for indices in first.values()) == 1000
    for name in first:
        assert np.array_equal(first[name], second[name])


def test_archive_size_and_entry_count_limits(tmp_path, monkeypatch):
    path = tmp_path / "data.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("expected", "too long")
    monkeypatch.setattr(download, "MAX_MEMBER", 2)
    with pytest.raises(ValueError):
        download.checked_member(path, "expected")
    with zipfile.ZipFile(path, "w") as archive:
        for index in range(21):
            archive.writestr(str(index), "x")
    with pytest.raises(ValueError):
        download.checked_member(path, "0")


def test_metrics_include_misses_and_false_alarms():
    measured = metrics(
        np.asarray([0, 0, 0, 1, 1, 1]), np.asarray([0.1, 0.2, 0.8, 0.3, 0.7, 0.9]), 0.5
    )
    assert measured["confusionMatrix"] == [[2, 1], [1, 2]]
    assert measured["falsePositiveRate"] == pytest.approx(1 / 3)
    assert measured["falseNegativeRate"] == pytest.approx(1 / 3)
    assert measured["accuracy"] == pytest.approx(2 / 3)


def test_threshold_selection_enforces_validation_false_positive_cap():
    labels = np.asarray([0] * 100 + [1] * 20)
    signals = np.asarray([0.1] * 99 + [0.8] + [0.9] * 20)
    _, result = choose_threshold(labels, signals)
    assert result["falsePositiveRate"] <= 0.03
    with pytest.raises(ValueError):
        choose_threshold(labels, np.ones(len(labels)))


def test_linear_export_matches_python_without_custom_operators():
    random = np.random.default_rng(11)
    values = random.normal(size=(150, 25)).astype(np.float32)
    labels = (values[:, 0] > 0).astype(np.int64)
    classifier = Pipeline(
        [("scale", StandardScaler()), ("classifier", LogisticRegression())]
    ).fit(values, labels)
    exported = export_model(classifier, 25)
    actual, _ = probabilities(session(exported), values)
    assert np.max(np.abs(actual - classifier.predict_proba(values)[:, 1])) < 5e-5


def test_bundled_artifacts_and_synthetic_portability_vectors():
    bundle = ROOT / "resources/models"
    manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
    fixtures = json.loads(
        (ROOT / "resources/test-vectors/ml.v1.json").read_text(encoding="utf-8")
    )
    for descriptor in manifest["models"]:
        payload = (bundle / descriptor["file"]).read_bytes()
        assert len(payload) == descriptor["bytes"] <= manifest["maxModelBytes"]
        assert download.sha256(bundle / descriptor["file"]) == descriptor["sha256"]
        runtime = session(payload)
        for case in fixtures["vectors"]:
            if case["task"] != descriptor["task"]:
                continue
            values = extract(case["task"], case["content"])
            expected = np.zeros(descriptor["inputSize"], dtype=np.float32)
            for index, value in case["nonzeroFeatures"]:
                expected[index] = value
            assert np.max(np.abs(values - expected)) <= fixtures["featureTolerance"]
            score = float(probabilities(runtime, values.reshape(1, -1))[0][0])
            assert abs(score - case["signal"]) <= fixtures["signalTolerance"]
            assert (score >= descriptor["threshold"]) == case["positive"]
