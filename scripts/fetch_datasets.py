"""Download the public leaf datasets used to extend the trained classifier.

Each source is unpacked into .eval/ds/<key>/ and recorded in .eval/ds/sources.json
with its URL and licence, so the model card can credit it.

Usage:
  python scripts/fetch_datasets.py                # all sources
  python scripts/fetch_datasets.py --only banana okra
  python scripts/fetch_datasets.py --list
"""
import argparse
import json
import os
import shutil
import sys

DS_DIR = '.eval/ds'

# key: (kaggle slug, licence, note)
SOURCES = {
    'rice': ('vbookshelf/rice-leaf-diseases', 'CC0',
             'Rice bacterial leaf blight, brown spot, leaf smut.'),
    'banana': ('shifatearman/bananalsd', 'CC BY-NC-SA 4.0',
               'BananaLSD: sigatoka, cordana, healthy (original photos only).'),
    'cotton': ('seroshkarim/cotton-leaf-disease-dataset', 'unknown',
               'Cotton bacterial blight, alternaria, healthy.'),
    'sugarcane': ('nirmalsankalana/sugarcane-leaf-disease-dataset', 'unknown',
                  'Sugarcane red rot, rust, yellow leaf, healthy.'),
    'groundnut': ('warcoder/groundnut-plant-leaf-data', 'unknown',
                  'Groundnut early/late leaf spot, rust, healthy.'),
    'okra': ('manojgadde/yellow-vein-mosaic-disease', 'unknown',
             'Okra yellow vein mosaic and healthy.'),
    'mango': ('aryashah2k/mango-leaf-disease-dataset', 'CC BY 4.0 (MangoLeafBD)',
              'Mango anthracnose, bacterial canker, powdery mildew, sooty mould, healthy.'),
}


def already(key):
    path = os.path.join(DS_DIR, key)
    if not os.path.isdir(path):
        return False
    for _, _, files in os.walk(path):
        if files:
            return True
    return False


def write_manifest():
    entries = {}
    for key, (slug, licence, note) in SOURCES.items():
        path = os.path.join(DS_DIR, key)
        images = 0
        if os.path.isdir(path):
            for root, _, files in os.walk(path):
                images += sum(1 for f in files if f.lower().endswith(('.jpg', '.jpeg', '.png')))
        entries[key] = {
            'url': f'https://www.kaggle.com/datasets/{slug}',
            'licence': licence,
            'note': note,
            'images': images,
            'downloaded': os.path.isdir(path),
        }
    with open(os.path.join(DS_DIR, 'sources.json'), 'w') as fh:
        json.dump(entries, fh, indent=1)
    return entries


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', nargs='*')
    ap.add_argument('--list', action='store_true')
    args = ap.parse_args()
    if args.list:
        for key, (slug, licence, _) in SOURCES.items():
            print(f'{key:12s} {slug:55s} {licence}')
        return

    from kaggle.api.kaggle_api_extended import KaggleApi
    api = KaggleApi()
    api.authenticate()
    os.makedirs(DS_DIR, exist_ok=True)

    keys = args.only or list(SOURCES)
    for key in keys:
        if key not in SOURCES:
            print(f'skip unknown source {key}')
            continue
        slug = SOURCES[key][0]
        out = os.path.join(DS_DIR, key)
        if already(key):
            print(f'[skip] {key} already present')
            continue
        print(f'[get ] {key} <- {slug}', flush=True)
        tmp = out + '_zip'
        shutil.rmtree(tmp, ignore_errors=True)
        shutil.rmtree(out, ignore_errors=True)
        os.makedirs(out, exist_ok=True)
        try:
            api.dataset_download_files(slug, path=tmp, unzip=False, quiet=True)
            import zipfile
            for name in os.listdir(tmp):
                if name.lower().endswith('.zip'):
                    with zipfile.ZipFile(os.path.join(tmp, name)) as zf:
                        zf.extractall(out)
            shutil.rmtree(tmp, ignore_errors=True)
            write_manifest()
            print(f'[ ok ] {key}', flush=True)
        except Exception as err:  # noqa: BLE001
            print(f'[FAIL] {key}: {str(err)[:160]}', flush=True)
            with open(os.path.join(DS_DIR, 'fetch-failures.log'), 'a') as fh:
                fh.write(f'{key}\t{slug}\t{err}\n')

    entries = write_manifest()
    total = sum(e['images'] for e in entries.values())
    print(f'done: {total} images in {DS_DIR}')


if __name__ == '__main__':
    sys.exit(main())
