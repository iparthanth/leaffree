"""Measure top-1 accuracy per crop for the exported ONNX classifier.

Uses the same preprocessing and flip TTA as src/trained.js, and the app's
confidence thresholds, so the numbers match what the app will do.

Usage:
  python scripts/eval_per_crop.py [--data .eval/combined]
"""
import argparse
import io
import json
import os
from collections import defaultdict

import numpy as np
import onnxruntime as ort
import pyarrow.parquet as pq
from PIL import Image

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
TRAINED_SCORE = float(os.environ.get('THRESHOLD_TRAINED', 0.45))
TRAINED_AUTO = float(os.environ.get('THRESHOLD_TRAINED_AUTO', 0.75))
TRAINED_MARGIN = float(os.environ.get('THRESHOLD_TRAINED_MARGIN', 0.12))


def prepare(img, size=224):
    img = img.convert('RGB')
    w, h = img.size
    scale = size * 256 / 224 / min(w, h)
    img = img.resize((max(size, round(w * scale)), max(size, round(h * scale))), Image.BILINEAR)
    w, h = img.size
    left = (w - size) // 2
    top = (h - size) // 2
    img = img.crop((left, top, left + size, top + size))
    arr = np.asarray(img, dtype=np.float32) / 255.0
    arr = (arr - MEAN) / STD
    return np.transpose(arr, (2, 0, 1))


def softmax(x):
    x = x - x.max(axis=-1, keepdims=True)
    e = np.exp(x)
    return e / e.sum(axis=-1, keepdims=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='.eval/combined')
    ap.add_argument('--model', default='models/leaf-classifier')
    ap.add_argument('--batch', type=int, default=32)
    args = ap.parse_args()

    meta = json.load(open(os.path.join(args.model, 'labels.json')))
    labels = meta['labels']
    session = ort.InferenceSession(os.path.join(args.model, 'model.onnx'), providers=['CPUExecutionProvider'])
    input_name = session.get_inputs()[0].name

    table = pq.read_table(os.path.join(args.data, 'test.parquet'))
    images = table.column('image').to_pylist()
    truths = table.column('label').to_pylist()
    sources = table.column('source').to_pylist() if 'source' in table.column_names else ['?'] * len(images)
    print(f'test images {len(images)}  classes {len(labels)}')

    preds = []
    for start in range(0, len(images), args.batch):
        chunk = images[start:start + args.batch]
        batch = []
        flipped = []
        for item in chunk:
            img = Image.open(io.BytesIO(item['bytes']))
            arr = prepare(img)
            batch.append(arr)
            flipped.append(arr[:, :, ::-1].copy())
        x = np.stack(batch)
        xf = np.stack(flipped)
        p = softmax(session.run(None, {input_name: x})[0]) + softmax(session.run(None, {input_name: xf})[0])
        p = p / 2
        for row in p:
            order = np.argsort(-row)
            preds.append((labels[order[0]], float(row[order[0]]), float(row[order[0]] - row[order[1]] if len(order) > 1 else 1.0)))
        if start % 320 == 0:
            print(f'  {start}/{len(images)}', flush=True)

    per_crop = defaultdict(lambda: {'images': 0, 'correct': 0, 'review': 0, 'auto': 0, 'autoCorrect': 0})
    per_class = defaultdict(lambda: {'images': 0, 'correct': 0})
    wrong_pairs = defaultdict(int)
    total = correct = review = auto = auto_correct = 0

    for truth, (pred, score, margin), src in zip(truths, preds, sources):
        crop = truth.split('::')[0]
        c = per_crop[crop]
        c['images'] += 1
        ok = pred == truth
        if ok:
            c['correct'] += 1
            correct += 1
        total += 1
        k = per_class[truth]
        k['images'] += 1
        if ok:
            k['correct'] += 1
        else:
            wrong_pairs[(truth, pred)] += 1
        needs_review = score < TRAINED_SCORE or score < TRAINED_AUTO or margin < TRAINED_MARGIN
        if needs_review:
            c['review'] += 1
            review += 1
        else:
            c['auto'] += 1
            auto += 1
            if ok:
                c['autoCorrect'] += 1
                auto_correct += 1

    crops = {}
    for crop, c in sorted(per_crop.items()):
        crops[crop] = {
            'images': c['images'],
            'accuracy': round(c['correct'] / c['images'], 4),
            'reviewRate': round(c['review'] / c['images'], 4),
            'autoRate': round(c['auto'] / c['images'], 4),
            'autoPrecision': round(c['autoCorrect'] / c['auto'], 4) if c['auto'] else None,
        }
    classes = {
        name: {'images': k['images'], 'accuracy': round(k['correct'] / k['images'], 4)}
        for name, k in sorted(per_class.items())
    }
    confusions = [
        {'truth': t, 'predicted': p, 'count': n}
        for (t, p), n in sorted(wrong_pairs.items(), key=lambda kv: -kv[1])[:20]
    ]
    report = {
        'dataset': 'held-out split of public labelled leaf datasets',
        'images': total,
        'classes': len(labels),
        'crops': len(crops),
        'accuracy': round(correct / max(total, 1), 4),
        'reviewRate': round(review / max(total, 1), 4),
        'autoRate': round(auto / max(total, 1), 4),
        'autoPrecision': round(auto_correct / auto, 4) if auto else None,
        'thresholds': {'trainedScore': TRAINED_SCORE, 'trainedAuto': TRAINED_AUTO, 'trainedMargin': TRAINED_MARGIN},
        'perCrop': crops,
        'perClass': classes,
        'topConfusions': confusions,
        'measuredAt': __import__('datetime').datetime.utcnow().isoformat(),
    }
    with open(os.path.join(args.model, 'per-crop.json'), 'w') as fh:
        json.dump(report, fh, indent=1)

    print(f"\n{'crop':16s} {'imgs':>5s} {'acc':>7s} {'review':>7s} {'autoPrec':>9s}")
    for crop, c in sorted(crops.items(), key=lambda kv: kv[1]['accuracy']):
        ap_ = 'n/a' if c['autoPrecision'] is None else f"{c['autoPrecision']:.2f}"
        print(f"{crop:16s} {c['images']:5d} {c['accuracy']*100:6.1f}% {c['reviewRate']*100:6.1f}% {ap_:>9s}")
    print(f"\noverall {report['accuracy']*100:.1f}%  review {report['reviewRate']*100:.1f}%  "
          f"auto {report['autoRate']*100:.1f}%  auto precision {report['autoPrecision']}")


if __name__ == '__main__':
    main()
