"""Copy evaluated local artifacts into the bundled, versioned model directory."""

import argparse
import json
import shutil
from pathlib import Path

from .download import sha256
from .features import ROOT, SPEC


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, default=ROOT / "ai/runs/baseline-v1")
    args = parser.parse_args()
    manifest = json.loads((args.run / "manifest.json").read_text(encoding="utf-8"))
    if manifest["featureVersion"] != SPEC["version"] or len(manifest["models"]) != 2:
        raise ValueError("Unexpected model bundle contract.")
    output = ROOT / "resources/models"
    output.mkdir(parents=True, exist_ok=True)
    figures = ROOT / "docs/figures"
    figures.mkdir(parents=True, exist_ok=True)
    for descriptor in manifest["models"]:
        filename = descriptor["file"]
        if (
            filename != descriptor["task"] + ".onnx"
            or descriptor["task"] not in SPEC["tasks"]
        ):
            raise ValueError("Invalid artifact path.")
        source = args.run / filename
        if (
            source.stat().st_size != descriptor["bytes"]
            or sha256(source) != descriptor["sha256"]
        ):
            raise ValueError("Evaluated model integrity check failed.")
        target = output / filename
        if target.exists() and sha256(target) != descriptor["sha256"]:
            raise ValueError(
                "Change the model version before replacing an existing bundle."
            )
        shutil.copyfile(source, target)
        shutil.copyfile(
            args.run / (descriptor["task"] + "-report.json"),
            output / (descriptor["task"] + "-report.json"),
        )
        shutil.copyfile(
            args.run / (descriptor["task"] + "-confusion.png"),
            figures / (descriptor["task"] + "-confusion.png"),
        )
    shutil.copyfile(args.run / "manifest.json", output / "manifest.json")
    shutil.copyfile(args.run / "ml.v1.json", ROOT / "resources/test-vectors/ml.v1.json")
    shutil.copyfile(ROOT / "ai/datasets.lock.json", output / "datasets.lock.json")
    print("Bundled evaluated artifacts locally. Nothing was published.")


if __name__ == "__main__":
    main()
