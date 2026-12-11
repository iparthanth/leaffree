"""Build the combined train/test parquet for the leaf classifier.

Reads the downloaded public datasets in .eval/ds/<key>/ plus the PlantVillage
parquet files in .eval/, maps every class folder to a taxonomy id from
src/taxonomy.js, drops duplicates, and writes:

  .eval/combined/train.parquet   (image bytes, label, source)
  .eval/combined/test.parquet
  .eval/combined/coverage.json

Unmapped folders are printed and skipped, never guessed.

Usage:
  python scripts/build_dataset.py [--per-class 240] [--test-per-class 40]
"""
import argparse
import hashlib
import io
import json
import os
import random

import sys

import pyarrow as pa
import pyarrow.parquet as pq

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from label_maps import PV_MAP, SOURCE_MAPS  # noqa: E402

PV_NAMES = '.eval/pv_names.json'
OUT_DIR = '.eval/combined'
IMG_EXT = ('.jpg', '.jpeg', '.png', '.webp', '.bmp')
SKIP_TOKENS = ('augment', 'segmented', 'mask', 'background', 'bg_removed')


def load_taxonomy():
    tax = json.load(open('.eval/taxonomy.json'))
    return set(tax['classes'])


def rel_parts(root, path):
    rel = os.path.relpath(path, root).replace('\\', '/')
    return rel.split('/')


def lookup(spec, parts):
    """Find a mapping by folder path: deepest folder path first, then folder name."""
    dirs = parts[:-1]
    for i in range(len(dirs)):
        key = '/'.join(dirs[i:])
        if key in spec:
            return spec[key]
    for name in (dirs[-1] if dirs else '', dirs[0] if dirs else ''):
        if name in spec:
            return spec[name]
    return None


def iter_source(key, root, spec, tax, report):
    rows = []
    skipped = {}
    for dirpath, _, files in os.walk(root):
        for name in files:
            if not name.lower().endswith(IMG_EXT):
                continue
            full = os.path.join(dirpath, name)
            parts = rel_parts(root, full)
            low = '/'.join(parts).lower()
            if any(tok in low for tok in SKIP_TOKENS):
                continue
            label = lookup(spec, parts)
            if label is None:
                folder = parts[-2] if len(parts) > 1 else parts[0]
                skipped[folder] = skipped.get(folder, 0) + 1
                continue
            key_id = label.replace('::', '/')
            if key_id not in tax:
                skipped[f'{key_id} (not in taxonomy)'] = skipped.get(f'{key_id} (not in taxonomy)', 0) + 1
                continue
            rows.append((full, key_id.replace('/', '::')))
    report[key] = {'mapped': len(rows), 'skippedFolders': dict(sorted(skipped.items(), key=lambda kv: -kv[1])[:40])}
    return rows


def pv_rows(report):
    names = json.load(open(PV_NAMES))
    out = {'train': [], 'test': []}
    for split, paths in (('train', ['.eval/train1.parquet', '.eval/train2.parquet']),
                         ('test', ['.eval/pv-test.parquet'])):
        for path in paths:
            table = pq.read_table(path, columns=['image', 'label'])
            imgs = table.column('image').to_pylist()
            labs = table.column('label').to_pylist()
            for img, lab in zip(imgs, labs):
                name = names[lab]
                label = PV_MAP.get(name)
                if not label:
                    continue
                out[split].append((img['bytes'], label, 'plantvillage'))
    report['plantvillage'] = {'train': len(out['train']), 'test': len(out['test'])}
    return out


def hash_split(path, train_share=0.85):
    h = hashlib.sha256(path.encode('utf-8')).digest()
    return 'train' if h[0] / 255.0 < train_share else 'test'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--per-class', type=int, default=240)
    ap.add_argument('--test-per-class', type=int, default=40)
    args = ap.parse_args()

    tax = load_taxonomy()
    random.seed(11)
    report = {}

    per_class_train = {}
    per_class_test = {}
    seen_sha = set()
    train_rows, test_rows = [], []

    def add(split, label, data, source, path):
        label = label.replace('/', '::')
        sha = hashlib.sha256(data).hexdigest()
        if sha in seen_sha:
            return False
        seen_sha.add(sha)
        bucket_t, bucket_e = per_class_train, per_class_test
        if split == 'train':
            if bucket_t.get(label, 0) >= args.per_class:
                return False
            bucket_t[label] = bucket_t.get(label, 0) + 1
        else:
            if bucket_e.get(label, 0) >= args.test_per_class:
                return False
            bucket_e[label] = bucket_e.get(label, 0) + 1
        (train_rows if split == 'train' else test_rows).append({'bytes': data, 'path': path, 'label': label, 'source': source})
        return True

    # PlantVillage first: it keeps its own train/test split.
    pv = pv_rows(report)
    for split in ('train', 'test'):
        for data, label, source in pv[split]:
            add(split, label, data, source, f'pv/{label}')

    for key, spec in SOURCE_MAPS.items():
        root = os.path.join('.eval/ds', key)
        if not os.path.isdir(root):
            report[key] = {'mapped': 0, 'skippedFolders': {}, 'note': 'not downloaded'}
            continue
        print(f'scan {key}...', flush=True)
        rows = iter_source(key, root, spec, tax, report)
        random.shuffle(rows)
        for full, label in rows:
            with open(full, 'rb') as fh:
                data = fh.read()
            low_parts = [p.lower() for p in rel_parts(root, full)[:-1]]
            if 'test' in low_parts:
                # the dataset already defines a held-out split
                split = 'test'
            elif 'train' in low_parts:
                split = 'train'
            else:
                split = hash_split(full)
            # keep the ratio near 85/15 even when a class is capped
            if per_class_test.get(label, 0) >= args.test_per_class and per_class_train.get(label, 0) < args.per_class:
                split = 'train'
            add(split, label, data, key, full)

    os.makedirs(OUT_DIR, exist_ok=True)
    schema = pa.schema([
        ('image', pa.struct([('bytes', pa.binary()), ('path', pa.string())])),
        ('label', pa.string()),
        ('source', pa.string()),
    ])
    for name, rows in (('train', train_rows), ('test', test_rows)):
        table = pa.Table.from_pylist([
            {'image': {'bytes': r['bytes'], 'path': r['path']}, 'label': r['label'], 'source': r['source']}
            for r in rows
        ], schema=schema)
        pq.write_table(table, os.path.join(OUT_DIR, f'{name}.parquet'), compression='zstd')
        print(f'{name}: {len(rows)} images')

    crops = {}
    for rows, split in ((train_rows, 'train'), (test_rows, 'test')):
        for r in rows:
            crop, disease = r['label'].split('::')
            c = crops.setdefault(crop, {'train': 0, 'test': 0, 'classes': set()})
            c[split] += 1
            c['classes'].add(disease)

    coverage = {
        'generatedAt': __import__('datetime').datetime.utcnow().isoformat(),
        'perClassCap': args.per_class,
        'countries': 'public datasets (see .eval/ds/sources.json)',
        'sources': report,
        'crops': {
            crop: {'train': v['train'], 'test': v['test'], 'classes': len(v['classes'])}
            for crop, v in sorted(crops.items())
        },
    }
    with open(os.path.join(OUT_DIR, 'coverage.json'), 'w') as fh:
        json.dump(coverage, fh, indent=1)

    print(f"\n{len(coverage['crops'])} crops, {len(per_class_train)} classes")
    for crop, v in sorted(coverage['crops'].items()):
        print(f"  {crop:16s} train {v['train']:6d}  test {v['test']:5d}  classes {v['classes']}")


if __name__ == '__main__':
    main()
