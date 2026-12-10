# LeafFree

Leaf collection and counting app for field work. Take or upload leaf photos,
and LeafFree counts each photo under its crop and disease class in real time.
It also exports a journal-style folder tree with a CSV annotation file.

- Live counts while you shoot
- Crop lock: scan the plant once, then every photo counts under that crop
- Batch upload (hundreds to thousands of photos) with progress, ETA, and a
  per-photo reason when a photo cannot be used
- Duplicate skip for the exact same photo, never for look-alike leaves
- Blur, exposure and resolution checks; journal-readiness flags
- CSV and ZIP export, folders `<crop>/<disease>/`
- Runs with its own models. No paid API.

## Models

Two models work together:

1. **Trained classifier (first choice)** — MobileNetV3-Small fine-tuned on
   labelled leaf images (PlantVillage), exported to ONNX. It runs on the
   server CPU in about 30 ms per photo and is bundled in `models/`.
2. **CLIP ViT-B/32 zero-shot (fallback)** — for crops and diseases outside the
   trained set. Its text embeddings are pre-computed in
   `data/text-embeddings.json`.

A photo is counted as `auto` only when the model is confident. A weak result is
saved as `review`, and the user confirms or corrects it in the Collection tab.
The app never invents a disease for an image with no leaf.

### Honest accuracy

Measured with the full app pipeline on a held-out PlantVillage test split
(90 images, 30 classes). Same script: `node scripts/eval-pipeline.mjs .eval/pv`.

| Metric | Result |
| --- | --- |
| Crop accuracy | 94.4% |
| Disease accuracy | 90.0% |
| Crop and disease both correct | 86.7% |
| Photos that needed review | 23.3% |
| Zero-shot CLIP crop accuracy (baseline, before training) | 15.6% |
| Field photos | not measured; no labelled field set yet |

PlantVillage photos are clean single leaves on a plain background. Real field
photos are harder. The app therefore marks low-confidence photos for review
instead of claiming a correct diagnosis.

The 33 crops and 229 classes are defined in `src/taxonomy.js`. Only the classes
listed in `models/leaf-classifier/labels.json` are covered by the trained
classifier today. The others use zero-shot CLIP and are marked for review.

## Run locally

```bash
npm install
npm start
# http://127.0.0.1:3000
```

Environment variables:

| Name | Default | Purpose |
| --- | --- | --- |
| `PORT` | 3000 | HTTP port |
| `DATA_DIR` | `./data` | Photos and `state.json` |
| `ACCESS_CODE` | empty | Optional shared code to protect the app |
| `MODEL_ID` | `Xenova/clip-vit-base-patch32` | CLIP model for the fallback |
| `TRAINED_MODEL_DIR` | `./models/leaf-classifier` | ONNX head |
| `ALLOW_REMOTE_MODEL` | true | Allow CLIP download if not bundled |

## Deploy on Render

1. Push this folder to `https://github.com/iparthanth/leaffree`.
2. In Render: **New → Blueprint**, pick the repo. `render.yaml` is read
   automatically.
3. Set `ACCESS_CODE` when Render asks (or leave blank).
4. Deploy. Health check: `/api/health`.

Use the **Starter** plan with the 5 GB disk from `render.yaml` if the
collection must survive restarts and the service must not sleep. The free plan
sleeps after 15 minutes and has no persistent disk.

The two models need about 400–500 MB of RAM. If the free 512 MB instance runs
out of memory, set `ALLOW_REMOTE_MODEL=false` (bundled weights are used for
CLIP) and use the Starter plan.

## Train the classifier on more data

```bash
pip install torch torchvision pyarrow pillow scikit-learn onnx
python scripts/train_classifier.py --per-class 300 --epochs 4
```

The script writes `models/leaf-classifier/model.onnx` and `labels.json`, then
`npm start` picks it up. Add more labelled folders by extending the label map
in the script. Exported LeafFree folders are already in the right
`<crop>/<disease>/` shape for training.

## Checks

```bash
node scripts/smoke-test.mjs
node scripts/eval-local.mjs .eval/pv   # needs the PlantVillage test set
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/classify` | One photo, saved and counted |
| POST | `/api/upload` | Batch, returns a job id |
| GET | `/api/jobs/:id` | Batch progress and results |
| POST | `/api/scan` | Crop only, for the camera |
| GET | `/api/counts` | Live counts |
| GET | `/api/images` | Collection with filters |
| PATCH | `/api/images/:id` | Correct a label |
| DELETE | `/api/images/:id` | Delete a photo |
| GET | `/api/export.csv` | Annotations |
| GET | `/api/export.zip` | Folders + annotations + manifest |
