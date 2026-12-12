# Experimental model bundle 0.5.0

These models were trained locally by the ScamShield AI project. Weights and evaluation reports are supplied under **CC BY 4.0** with the dataset attribution below. See <https://creativecommons.org/licenses/by/4.0/>. Training code retains the repository's applicable code terms; this notice does not assign a license to unrelated project code.

- URL model source — Arvind Prasad and Shalini Chandra (2024), _PhiUSIIL Phishing URL (Website)_, UCI Machine Learning Repository, <https://doi.org/10.1016/j.cose.2023.103545>. UCI lists CC BY 4.0 at <https://archive.ics.uci.edu/dataset/967/phiusil-phishing-url-dataset>.
- SMS model source — Tiago Almeida and Jos Hidalgo (2011), _SMS Spam Collection_, UCI Machine Learning Repository, <https://doi.org/10.24432/C5CC84>. UCI lists CC BY 4.0 at <https://archive.ics.uci.edu/dataset/228/sms+spam+collection>.

Changes include bounded parsing, duplicate/conflict removal, grouped evaluation splits, new lexical/hashed feature extraction, classifier training and ONNX export. Raw data is not redistributed. Archive checksums and attribution are recorded in `datasets.lock.json` and `ai/datasets.json`.

This bundle is an experimental historical-data baseline. It does not verify current websites, sender identity, recruitment authenticity or payment recipients. SMS labels are spam/ham, not fraud/not-fraud. Numeric signals are uncalibrated. Rule scores remain unchanged. Job offers, full email analysis and multilingual inference have no trained classifier in this release.

ONNX Runtime is separately licensed under MIT. Its upstream notice is included at `resources/licenses/onnxruntime-MIT.txt` and copied with browser runtime assets. The runtime version is 1.31.1 across Python, browser WASM and Android.
