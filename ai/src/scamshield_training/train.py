"""Train small baselines, select on validation only, export and measure ONNX."""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import platform
import time
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import psutil
from onnx import TensorProto, helper, numpy_helper
from scipy.sparse import csr_matrix
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier
from skl2onnx import to_onnx
from threadpoolctl import threadpool_limits

from .data import load, split
from .download import CATALOG
from .features import ROOT, SPEC, extract, text_features_sparse

VERSION = "0.5.0"
MAX_MODEL_BYTES = 2 * 1024 * 1024
MAX_FPR = 0.03
SEED = 20261211


def matrix(records, task):
    if task == "url-phishing":
        return np.stack([extract(task, item.text) for item in records])
    data, indices, pointers = [], [], [0]
    for item in records:
        row = text_features_sparse(item.text)
        for index, value in sorted(row.items()):
            indices.append(index)
            data.append(value)
        pointers.append(len(data))
    return csr_matrix(
        (
            np.asarray(data, dtype=np.float32),
            np.asarray(indices, dtype=np.int32),
            np.asarray(pointers, dtype=np.int32),
        ),
        shape=(len(records), SPEC["textDimensions"]),
    )


def metrics(labels, signals, threshold):
    predictions = signals >= threshold
    tn, fp, fn, tp = (
        int(value)
        for value in confusion_matrix(labels, predictions, labels=[0, 1]).ravel()
    )
    return {
        "samples": int(len(labels)),
        "accuracy": float(accuracy_score(labels, predictions)),
        "precision": float(precision_score(labels, predictions, zero_division=0)),
        "recall": float(recall_score(labels, predictions, zero_division=0)),
        "f1": float(f1_score(labels, predictions, zero_division=0)),
        "falsePositiveRate": fp / max(tn + fp, 1),
        "falseNegativeRate": fn / max(tp + fn, 1),
        "confusionMatrix": [[tn, fp], [fn, tp]],
        "rocAuc": float(roc_auc_score(labels, signals)),
        "averagePrecision": float(average_precision_score(labels, signals)),
    }


def choose_threshold(labels, signals):
    options = []
    for threshold in [*np.arange(0.05, 1.0, 0.025), 0.99, 0.995, 0.999]:
        result = metrics(labels, signals, float(threshold))
        if result["falsePositiveRate"] <= MAX_FPR:
            options.append(
                (result["f1"], result["precision"], float(threshold), result)
            )
    if not options:
        raise ValueError("No validation threshold satisfies the false-positive cap.")
    _, _, threshold, result = max(options, key=lambda item: item[:3])
    return threshold, result


def export_linear(pipeline, dimensions):
    """Tensor-only LR export avoids string tokenizers and ONNX-ML dependencies."""
    transform, classifier = pipeline.steps[0][1], pipeline.steps[-1][1]
    initializers, nodes = [], []

    def constant(name, values):
        initializers.append(
            numpy_helper.from_array(np.asarray(values, dtype=np.float32), name=name)
        )
        return name

    if isinstance(transform, StandardScaler):
        nodes += [
            helper.make_node(
                "Sub", ["features", constant("mean", transform.mean_)], ["centered"]
            ),
            helper.make_node(
                "Div", ["centered", constant("scale", transform.scale_)], ["prepared"]
            ),
        ]
    else:
        initializers.append(
            numpy_helper.from_array(np.asarray([1], dtype=np.int64), name="axes")
        )
        nodes += [
            helper.make_node(
                "Mul", ["features", constant("idf", transform.idf_)], ["weighted"]
            ),
            helper.make_node("Mul", ["weighted", "weighted"], ["squared"]),
            helper.make_node("ReduceSum", ["squared", "axes"], ["sum"], keepdims=1),
            helper.make_node("Sqrt", ["sum"], ["norm"]),
            helper.make_node(
                "Max", ["norm", constant("epsilon", [1e-12])], ["denominator"]
            ),
            helper.make_node("Div", ["weighted", "denominator"], ["prepared"]),
        ]
    nodes += [
        helper.make_node(
            "MatMul",
            ["prepared", constant("coefficients", classifier.coef_.T)],
            ["linear"],
        ),
        helper.make_node(
            "Add", ["linear", constant("intercept", classifier.intercept_)], ["logits"]
        ),
        helper.make_node("Sigmoid", ["logits"], ["positive"]),
        helper.make_node("Sub", [constant("one", [1.0]), "positive"], ["negative"]),
        helper.make_node("Concat", ["negative", "positive"], ["probabilities"], axis=1),
    ]
    graph = helper.make_graph(
        nodes,
        "ScamShield-" + VERSION,
        [
            helper.make_tensor_value_info(
                "features", TensorProto.FLOAT, [None, dimensions]
            )
        ],
        [helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, [None, 2])],
        initializers,
    )
    return helper.make_model(
        graph,
        opset_imports=[helper.make_opsetid("", 17)],
        ir_version=9,
        producer_name="ScamShield offline training",
        producer_version=VERSION,
    )


def export_model(classifier, dimensions):
    if isinstance(classifier.steps[-1][1], LogisticRegression):
        model = export_linear(classifier, dimensions)
    else:
        model = to_onnx(
            classifier,
            np.zeros((1, dimensions), dtype=np.float32),
            target_opset=17,
            options={id(classifier.steps[-1][1]): {"zipmap": False}},
        )
        model.ir_version = min(model.ir_version, 9)
    onnx.checker.check_model(model, full_check=True)
    if any(tensor.external_data for tensor in model.graph.initializer):
        raise ValueError("External ONNX tensor data is prohibited.")
    payload = model.SerializeToString()
    if len(payload) > MAX_MODEL_BYTES:
        raise ValueError("Model exceeds the two-MiB client budget.")
    return payload


def session(payload):
    ort.disable_telemetry_events()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    return ort.InferenceSession(
        payload, sess_options=options, providers=["CPUExecutionProvider"]
    )


def probabilities(runtime, values):
    output = next(
        item.name
        for item in runtime.get_outputs()
        if item.type == "tensor(float)" and len(item.shape) == 2
    )
    signals = []
    for start in range(0, values.shape[0], 512):
        chunk = values[start : start + 512]
        if hasattr(chunk, "toarray"):
            chunk = chunk.toarray()
        result = runtime.run(
            [output],
            {runtime.get_inputs()[0].name: np.asarray(chunk, dtype=np.float32)},
        )[0]
        if result.shape != (len(chunk), 2) or not np.isfinite(result).all():
            raise ValueError("Invalid exported classifier output.")
        signals.append(result[:, 1])
    return np.concatenate(signals), output


def chart(task, result, output):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    matrix_values = np.asarray(result["confusionMatrix"])
    figure, axis = plt.subplots(figsize=(5.4, 4.6), constrained_layout=True)
    axis.imshow(matrix_values, cmap="Blues")
    for (row, column), value in np.ndenumerate(matrix_values):
        axis.text(
            column,
            row,
            f"{value:,}",
            ha="center",
            va="center",
            color="white" if value > matrix_values.max() / 2 else "black",
            fontsize=14,
        )
    axis.set(
        xticks=[0, 1],
        yticks=[0, 1],
        xticklabels=["Negative", "Positive"],
        yticklabels=["Negative", "Positive"],
        xlabel="Predicted class",
        ylabel="Dataset label",
        title=task + " · grouped held-out test",
    )
    figure.savefig(output, dpi=160)
    plt.close(figure)


def train(identifier, run_folder):
    print("Preparing", identifier, flush=True)
    records, cleaning, dataset = load(identifier)
    partitions, splitting = split(records, SEED)
    task = dataset["task"]
    values = matrix(records, task)
    labels = np.asarray([item.label for item in records], dtype=np.int64)
    train_ids, validation_ids, test_ids = (
        partitions[name] for name in ("train", "validation", "test")
    )
    if task == "url-phishing":
        candidates = {
            "logistic-regression": Pipeline(
                [
                    ("scale", StandardScaler()),
                    (
                        "classifier",
                        LogisticRegression(
                            C=1.0,
                            class_weight="balanced",
                            max_iter=1200,
                            random_state=SEED,
                        ),
                    ),
                ]
            ),
            "decision-tree": Pipeline(
                [
                    (
                        "classifier",
                        DecisionTreeClassifier(
                            max_depth=10,
                            max_leaf_nodes=128,
                            min_samples_leaf=8,
                            class_weight="balanced",
                            random_state=SEED,
                        ),
                    )
                ]
            ),
            "random-forest": Pipeline(
                [
                    (
                        "classifier",
                        RandomForestClassifier(
                            n_estimators=48,
                            max_depth=10,
                            max_leaf_nodes=128,
                            min_samples_leaf=4,
                            max_samples=0.8,
                            class_weight="balanced_subsample",
                            random_state=SEED,
                            n_jobs=1,
                        ),
                    )
                ]
            ),
        }
    else:
        candidates = {
            "logistic-regression": Pipeline(
                [
                    ("tfidf", TfidfTransformer()),
                    (
                        "classifier",
                        LogisticRegression(
                            C=4.0,
                            class_weight="balanced",
                            max_iter=1200,
                            random_state=SEED,
                        ),
                    ),
                ]
            ),
            "naive-bayes": Pipeline(
                [
                    ("tfidf", TfidfTransformer()),
                    ("classifier", MultinomialNB(alpha=0.5)),
                ]
            ),
        }
    comparisons, eligible = {}, []
    for name, classifier in candidates.items():
        start = time.perf_counter()
        classifier.fit(values[train_ids], labels[train_ids])
        training_seconds = time.perf_counter() - start
        try:
            payload = export_model(classifier, values.shape[1])
            runtime = session(payload)
            signals, output_name = probabilities(runtime, values[validation_ids])
            reference = classifier.predict_proba(values[validation_ids])[:, 1]
            difference = float(np.max(np.abs(reference - signals)))
            if difference > 5e-5:
                raise ValueError("ONNX probabilities differ from the Python reference.")
            threshold, validation = choose_threshold(labels[validation_ids], signals)
            comparison = {
                "trainingSeconds": training_seconds,
                "onnxBytes": len(payload),
                "maxExportDifference": difference,
                "threshold": threshold,
                "validation": validation,
            }
            comparisons[name] = comparison
            eligible.append(
                (
                    validation["f1"],
                    -len(payload),
                    name,
                    classifier,
                    payload,
                    threshold,
                    runtime,
                    output_name,
                )
            )
            print(
                identifier,
                name,
                "validation F1",
                round(validation["f1"], 4),
                "bytes",
                len(payload),
                flush=True,
            )
        except ValueError:
            comparisons[name] = {
                "trainingSeconds": training_seconds,
                "eligible": False,
                "reason": "Export compatibility, size, parity or validation-FPR gate failed.",
            }
    if not eligible:
        raise ValueError("No candidate satisfies client export and validation gates.")
    _, _, name, classifier, payload, threshold, runtime, output_name = max(
        eligible, key=lambda item: item[:2]
    )
    # Test labels are consulted only after candidate and threshold selection.
    signals, _ = probabilities(runtime, values[test_ids])
    test = metrics(labels[test_ids], signals, threshold)
    if (
        test["f1"] < 0.55
        or test["recall"] < 0.5
        or test["precision"] < 0.8
        or test["falsePositiveRate"] > MAX_FPR
    ):
        raise ValueError(
            "Selected model failed the predeclared held-out research-baseline gate."
        )
    sample = values[test_ids[:1]]
    if hasattr(sample, "toarray"):
        sample = sample.toarray()
    sample = np.asarray(sample, dtype=np.float32)
    before = psutil.Process().memory_info().rss
    start = time.perf_counter()
    cold = session(payload)
    load_ms = (time.perf_counter() - start) * 1000
    after = psutil.Process().memory_info().rss
    for _ in range(5):
        cold.run([output_name], {cold.get_inputs()[0].name: sample})
    timings = []
    for _ in range(50):
        start = time.perf_counter()
        cold.run([output_name], {cold.get_inputs()[0].name: sample})
        timings.append((time.perf_counter() - start) * 1000)
    descriptor = {
        "task": task,
        "version": VERSION,
        "file": task + ".onnx",
        "bytes": len(payload),
        "sha256": hashlib.sha256(payload).hexdigest(),
        "inputSize": values.shape[1],
        "inputName": runtime.get_inputs()[0].name,
        "outputName": output_name,
        "threshold": threshold,
        "positiveLabel": dataset["positiveLabel"],
    }
    report = {
        "dataset": identifier,
        "task": task,
        "modelVersion": VERSION,
        "featureVersion": SPEC["version"],
        "cleaning": cleaning,
        "split": splitting,
        "selected": name,
        "selection": "Highest validation F1 under FPR <= 0.03, two-MiB model budget and Python/ONNX parity. Test was evaluated only after selection.",
        "candidates": comparisons,
        "test": test,
        "dummyAlwaysNegativeAccuracy": float(np.mean(labels[test_ids] == 0)),
        "performance": {
            "runtime": "onnxruntime CPU 1.31.1",
            "environment": platform.system() + " " + platform.machine(),
            "batchSize": 1,
            "coldSessionLoadMs": load_ms,
            "warmSamples": len(timings),
            "warmP50Ms": float(np.median(timings)),
            "warmP95Ms": float(np.percentile(timings, 95)),
            "rssBeforeSessionBytes": before,
            "rssAfterSessionBytes": after,
            "memoryLimitation": "Process RSS snapshots, not peak memory or isolated model memory; Python libraries and other candidates are resident.",
        },
        "limitations": [
            "Historical, single-source benchmark; no temporal or independent-corpus evaluation.",
            "Labels are dataset labels, not independently verified authenticity.",
            "Scores are uncalibrated classifier signals and are not real-world fraud probabilities.",
            "URL grouping uses bundled PSL/private-suffix data; text grouping catches normalized numeric/URL templates, not all paraphrases.",
            "No raw record or live URL is written to the report or opened.",
        ],
        "dependencies": {
            package: importlib.metadata.version(package)
            for package in (
                "numpy",
                "scipy",
                "scikit-learn",
                "onnx",
                "onnxruntime",
                "skl2onnx",
                "tldextract",
            )
        },
    }
    run_folder.mkdir(parents=True, exist_ok=True)
    (run_folder / descriptor["file"]).write_bytes(payload)
    (run_folder / (task + "-report.json")).write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    chart(task, test, run_folder / (task + "-confusion.png"))
    return descriptor, report


def fixtures(descriptors, folder):
    examples = {
        "url-phishing": [
            "https://example.com",
            "http://192.0.2.1/login?account=42",
            "https://example.com/verify/%40?x=12345",
            "HTTPS://EXAMPLE.COM/😀?q=7",
            "example.com:8080/path",
        ],
        "sms-spam": [
            "Hello, our meeting is tomorrow.",
            "Share your OTP now",
            "Claim your free prize by calling 123456 today",
            "Never share your password.",
            "Review https://example.com now",
            "Call 42. Call 42!",
            "Unicode café 😀 and ’curly’ quotes",
        ],
    }
    vectors = []
    for descriptor in descriptors:
        runtime = session((folder / descriptor["file"]).read_bytes())
        for index, content in enumerate(examples[descriptor["task"]]):
            vector = extract(descriptor["task"], content)
            signal = float(probabilities(runtime, vector.reshape(1, -1))[0][0])
            vectors.append(
                {
                    "id": descriptor["task"] + "-" + str(index),
                    "task": descriptor["task"],
                    "content": content,
                    "nonzeroFeatures": [
                        [int(i), float(vector[i])] for i in np.flatnonzero(vector)
                    ],
                    "signal": signal,
                    "positive": signal >= descriptor["threshold"],
                }
            )
    return {
        "version": 1,
        "featureVersion": SPEC["version"],
        "modelVersion": VERSION,
        "featureTolerance": 1e-6,
        "signalTolerance": 5e-5,
        "description": "Synthetic portability fixtures. Not detection-accuracy examples.",
        "vectors": vectors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "ai/runs/baseline-v1")
    args = parser.parse_args()
    with threadpool_limits(limits=1):
        outputs = [train(item["id"], args.output) for item in CATALOG["datasets"]]
    descriptors = [item[0] for item in outputs]
    manifest = {
        "version": 1,
        "featureVersion": SPEC["version"],
        "modelVersion": VERSION,
        "runtimeVersion": "1.31.1",
        "maxModelBytes": MAX_MODEL_BYTES,
        "models": descriptors,
    }
    (args.output / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    (args.output / "ml.v1.json").write_text(
        json.dumps(fixtures(descriptors, args.output), indent=2) + "\n",
        encoding="utf-8",
    )
    print("Finished measured training/evaluation. Artifacts:", args.output, flush=True)


if __name__ == "__main__":
    main()
