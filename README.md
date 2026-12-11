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
   labelled leaf images (PlantVillage plus public field datasets),
   exported to ONNX. It covers 55 classes in 15 crops. It runs on the server
   CPU in about 30 ms per photo and is bundled in `models/`.
2. **CLIP ViT-B/32 zero-shot (fallback)** — for crops and diseases outside the
   trained set. Its text embeddings are pre-computed in
   `data/text-embeddings.json`.

A photo is counted as `auto` only when the model is confident. A weak result is
saved as `review`, and the user confirms or corrects it in the Collection tab.
The app never invents a disease for an image with no leaf.

### Honest accuracy

Two measurements are kept. Both scripts are in `scripts/`.

**A. Full app pipeline on a held-out PlantVillage split** (90 images, 30 classes):
`node scripts/eval-pipeline.mjs .eval/pv`

| Metric | Result |
| --- | --- |
| Crop accuracy | 94.4% |
| Disease accuracy | 91.1% |
| Crop and disease both correct | 90.0% |
| Photos that needed review | 10.0% |
| Photos handled by the trained model | 95.6% |
| Failures (photo not readable) | 0 |

**B. Trained model only, all datasets** (2,102 held-out images, 55 classes):
`python scripts/eval_per_crop.py --batch 1`

Overall top-1 accuracy 95.4%. Photos marked for review 13.2%. Auto-labelled
photos were correct 99.3% of the time. Full table: `models/leaf-classifier/per-crop.json`.

| Crop | Test images | Accuracy | Review | Auto precision |
| --- | --- | --- | --- | --- |
| rice | 153 | 85.6% | 28.8% | 97.3% |
| groundnut | 160 | 87.5% | 22.5% | 99.0% |
| tomato | 400 | 92.2% | 23.0% | 99.0% |
| sugarcane | 160 | 95.6% | 13.1% | 100% |
| maize | 160 | 96.2% | 8.1% | 97.0% |
| chilli | 80 | 97.5% | 7.5% | 100% |
| apple | 160 | 98.1% | 8.8% | 100% |
| cotton | 120 | 98.3% | 9.2% | 100% |
| banana | 79 | 98.7% | 3.8% | 100% |
| potato | 110 | 99.1% | 12.7% | 99.0% |
| grape | 160 | 99.4% | 5.6% | 100% |
| citrus | 40 | 100% | 2.5% | 100% |
| mango | 240 | 100% | 4.6% | 100% |
| pumpkin | 40 | 100% | 2.5% | 100% |
| soybean | 40 | 100% | 5.0% | 100% |

Rice now has five classes in the model, measured on 153 held-out photos:

| Rice class | Test images | Accuracy |
| --- | --- | --- |
| bacterial leaf blight | 40 | 82.5% |
| brown spot | 40 | 80.0% |
| tungro | 40 | 85.0% |
| healthy | 26 | 100% |
| leaf smut | 7 | 85.7% |

The rice field photos come from the user's Google Drive folder. 85% of them
were used for training and 15% were held back for these numbers. On the whole
folder of 1,560 photos (counting every copy, nothing removed), the model names
the right rice class 91.8% of the time when the crop is locked to rice, but
most of those photos were in the training set, so 85.6% is the number to
trust.

PlantVillage photos are clean single leaves on a plain background. The new
mango, banana, groundnut, cotton and sugarcane photos come from fields, so
these numbers include harder photos. Field photos from your own farm are still
unmeasured, because there is no labelled set from them.

### Crop coverage

The 33 crops and 229 classes are defined in `src/taxonomy.js`. The trained
classifier covers 15 crops: apple, banana, chilli, citrus, cotton, grape,
groundnut, maize, mango, potato, pumpkin, rice, soybean, sugarcane, tomato.

The other 18 crops still use zero-shot CLIP and are marked for review:
common bean, okra, papaya, bottle gourd, ridge gourd, snake gourd, cucumber,
yardlong bean, eggplant, radish, turnip, cabbage, cauliflower, wheat, tea,
coffee, onion, garlic.

Why: the public datasets that cover these crops are either 19 to 21 GB (too
large to download here), contain only augmented copies of the same leaves, or
have no labels. No public leaf dataset was found for radish, yardlong bean and
garlic that matches this taxonomy.

### Data sources

| Source | Crops used | Licence |
| --- | --- | --- |
| PlantVillage | apple, maize, grape, citrus, chilli, potato, soybean, pumpkin, tomato | CC BY-SA 4.0 |
| RiceLeafs (`vbookshelf/rice-leaf-diseases`) | rice | CC0 |
| Field rice photos (user's Google Drive folder, `Original Images`) | rice | ask the owner before commercial use |
| Groundnut leaf dataset (`warcoder/groundnut-plant-leaf-data`) | groundnut | CC BY 4.0 |
| BananaLSD (`shifatearman/bananalsd`) | banana | CC BY-NC-SA 4.0 |
| MangoLeafBD (`aryashah2k/mango-leaf-disease-dataset`) | mango | CC BY 4.0 |
| Cotton leaf dataset (`seroshkarim/cotton-leaf-disease-dataset`) | cotton | check before commercial use |
| Sugarcane leaf dataset (`nirmalsankalana/sugarcane-leaf-disease-dataset`) | sugarcane | check before commercial use |

Some of these sets are research or non-commercial only. Check each licence
before you sell the app or its output.

One label choice to know: BananaLSD calls its class `sigatoka` without a
colour. The photos are from Bangladesh, where yellow sigatoka is the common
form, so the map uses `yellow_sigatoka`. See `scripts/label_maps.py`.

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

1. Push this folder to `https://github.com/iparthanth/leaffree`. The model is
   a file in the repo (`models/leaf-classifier/model.onnx`), so a commit and a
   push send the new model to Render. Nothing is downloaded at start.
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
pip install torch torchvision pyarrow pillow onnx onnxruntime kaggle
node scripts/export-taxonomy.mjs          # writes .eval/taxonomy.json
python scripts/fetch_datasets.py          # downloads into .eval/ds/
python scripts/build_dataset.py --per-class 240
python scripts/shrink_dataset.py            # resizes to 400 px so epochs are fast
python scripts/train_classifier.py --epochs 4 --per-class 240
python scripts/eval_per_crop.py --batch 1 # writes per-crop.json
```

The training script writes `models/leaf-classifier/model.onnx` and
`labels.json`, then `npm start` picks it up.

Add a new dataset in three places: `SOURCES` in `scripts/fetch_datasets.py`,
`SOURCE_MAPS` in `scripts/label_maps.py`, then rebuild. A folder that is not
in the map is skipped and printed in `.eval/combined/coverage.json`, so a
missing map is visible and never guessed. Exported LeafFree folders are already
in the right `<crop>/<disease>/` shape: put them under `.eval/ds/<name>/` and
map them the same way.

## Checks

```bash
node scripts/smoke-test.mjs
node scripts/eval-pipeline.mjs .eval/pv      # needs the PlantVillage test set
python scripts/eval_per_crop.py --batch 1    # needs .eval/combined/test.parquet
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
