# Offline machine learning pipeline

Phase 5 implements two small research baselines and local ONNX inference in the browser and Android app. No Python server or account is needed by deployed clients. Existing rule detection remains available when models are disabled, unsupported, missing, corrupt or incompatible.

## Reproduce training

To try the models in the web app, run `pnpm dev`, open a supported scanner and enable “Add local ML assessment.” For production offline testing, use `pnpm build` and `pnpm preview`, prepare ML assets in Privacy while connected, then test with networking disabled. Android bundles its models; install the new debug APK and enable the same scanner switch. A separate “Local ML assessment” should appear while the rule score stays unchanged.

The universal debug APK is about 211 MiB because it contains the full ONNX runtime libraries for multiple ABIs as well as existing OCR/QR assets. The two trained model files total only about 230 KiB. ABI-specific release packaging and native-runtime reduction remain production-optimization tasks.

Use Python 3.12 and the project-local virtual environment. The first setup installs the pinned requirements; subsequent setup uses the complete `ai/requirements.lock`.

```powershell
.\scripts\setup-ml.ps1
.\ai\.venv\Scripts\python.exe -m scamshield_training.download
.\ai\.venv\Scripts\python.exe -m scamshield_training.train
node scripts/check-models.mjs ai/runs/baseline-v1
.\ai\.venv\Scripts\python.exe -m scamshield_training.promote
.\ai\.venv\Scripts\python.exe -m pytest ai/tests -q
.\ai\.venv\Scripts\python.exe -m ruff check ai/src ai/tests
```

Downloading is a separate explicit action. Training uses only local archives and the bundled suffix snapshot. ONNX byte-level integrity is checked during promotion; replacing existing weights requires changing the model version. Promotion copies evaluated artifacts into this repository and does not publish or deploy them.

## Feature and model contracts

`resources/ml/features.v1.json` defines input limits, feature order, scaling and token/hash behavior. Equivalent implementations live in Python, the TypeScript engine and the Kotlin engine. Every runtime produces Float32 numeric inputs.

The URL input has 25 lexical features, including capped punctuation/length counts, character ratios, scheme flags, authority/path/query lengths, digit runs and a small keyword count. Normalization uses ASCII lowercasing and explicit ASCII edge whitespace. Lengths count UTF-16 units. No DNS, page fetch, reputation lookup or public-suffix processing runs during inference.

The SMS input has 2,048 hashed counts. ASCII word unigrams and adjacent bigrams use unsigned FNV-1a; ASCII number runs and explicit web links become markers. IDF is fitted on the training partition only, then IDF multiplication and L2 normalization are included inside the exported model. The vocabulary is not stored as raw words. Unsupported languages are not evaluated.

Candidate URL classifiers are logistic regression, a bounded decision tree and a 48-tree bounded random forest. SMS candidates are logistic regression and multinomial Naive Bayes. CPU training uses one thread. Candidate preprocessing is fitted only on training data. Ten stratified group folds produce approximately 70% training, 10% validation and 20% test partitions; actual counts are in the reports.

Candidate and threshold selection use validation F1 under a 3% validation false-positive-rate cap, a 2 MiB ONNX limit and a Python/ONNX output difference of at most `5e-5`. Only after selection is the held-out test evaluated. The predeclared research-baseline check requires test precision at least 0.8, recall at least 0.5, F1 at least 0.55 and false-positive rate at most 3%. Passing these checks is not production certification.

Selected models are exported with numeric inputs and two-class outputs. Logistic-regression graphs use ordinary tensor operations; the URL forest uses ONNX-ML tree operators supported by the selected CPU/WASM runtimes. External tensor data is prohibited. Each bundled manifest entry specifies task, model/feature version, file size, SHA-256, tensor names and alert threshold.

`resources/test-vectors/ml.v1.json` contains 12 synthetic input/feature/output cases. Feature tolerance is `1e-6`; signal tolerance is `5e-5`. These check preprocessing and runtime portability, not detection accuracy. Reports include accuracy, precision, recall, F1, false-positive/negative rates, confusion matrices, ROC-AUC, average precision, model bytes, session load latency, warm inference latency and process RSS snapshots. RSS snapshots are not peak model memory.

## Client behavior and privacy

“Add local ML assessment” starts off on each scanner. The current models cover direct URLs and reviewed content in message context. Email and job-offer contexts retain rules-only behavior. A successful model run adds a separate classification and sets result method to `hybrid`; the existing 0–100 rule score, category, indicators and weights remain unchanged. “Below the model alert threshold” does not mean safe. SMS spam is not synonymous with fraud.

Hybrid result exports include bounded model metadata. Opt-in history stores only the existing summary fields plus method and model version; it excludes model signals, original input and extracted content. Imports remain strict and require model-version metadata to agree with the method. Old rules-only summaries remain valid.

Browser inference runs in a dedicated worker receiving only numeric features. Model and runtime paths are same-origin, model reads are bounded, and model sizes/digests are verified before session creation. The worker is terminated on completion, error, cancellation or a 20-second timeout. The WebAssembly runtime uses one thread, avoiding a cross-origin-isolation hosting requirement. Public assets can be prepared separately in Privacy using “Prepare ML assets offline”; this adds a third versioned offline cache while preserving the existing file-tool cache and query-preserving worker responses.

Android bundles the ONNX runtime and both models in the APK. Model integrity is checked before loading. Sessions use one intra/inter-op thread; input and output tensors close after use. Numeric input arrays are cleared. Request cancellation prevents stale UI results. The 10-second Android timeout is cooperative around a bounded native model call. Runtime failures fall back to the original rule result. The application still has no network permission.

## Measured baseline results

These are single-source, grouped held-out dataset results from the checked-in reports. They are not estimates of current real-world fraud performance.

| Model                   | Held-out records | Precision | Recall |     F1 | False-positive rate | Model bytes |
| ----------------------- | ---------------: | --------: | -----: | -----: | ------------------: | ----------: |
| URL random forest       |           46,936 |    99.88% | 99.09% | 99.48% |              0.089% |     218,439 |
| SMS logistic regression |            1,030 |    90.15% | 92.97% | 91.54% |              1.441% |      17,041 |

The URL test confusion matrix is `[[26946, 24], [181, 19785]]`; the SMS test matrix is `[[889, 13], [9, 119]]`, with rows as actual negative/positive and columns as predicted negative/positive.

![URL grouped test confusion matrix](figures/url-phishing-confusion.png)

![SMS grouped test confusion matrix](figures/sms-spam-confusion.png)

On the development Windows x64 CPU, one-thread warm inference p50/p95 was about 0.021/0.025 ms for the URL model and 0.066/0.106 ms for SMS, excluding extraction and cold startup. Cold session creation was about 9.40 ms and 4.52 ms respectively. These measurements do not describe phone performance. Browser and emulator checks and their practical limits are recorded in [progress](PROGRESS.md).

An API 35 AOSP x86_64 emulator matched all 12 Python output fixtures with networking disabled. First-call times, including feature extraction and lazy setup, were about 469.76 ms for URL and 68.84 ms for SMS. The remaining four URL fixtures averaged 4.28 ms, and the remaining six SMS fixtures averaged 1.60 ms. These small-sample, software-emulator measurements are neither warmed p95 estimates nor physical-phone benchmarks.

Temporal validation, independent datasets, physical low-end phone benchmarks, calibration, full email classification and a provenance-cleared recruitment corpus remain outstanding. The broader application also retains rule/OCR/PDF limitations documented elsewhere.
