"""Shrink the training parquet images once, so every training epoch decodes
small JPEGs instead of full phone photos.

The classifier crops to 224 px after scaling the short side to 256, so a
400 px long side keeps the whole model input. Accuracy is unchanged; epochs
get much faster on field photos.

Usage:
  python scripts/shrink_dataset.py [--dir .eval/combined] [--long 400]
"""
import argparse
import io
import os
from concurrent.futures import ThreadPoolExecutor

import pyarrow as pa
import pyarrow.parquet as pq
from PIL import Image

SCHEMA = pa.schema([
    ('image', pa.struct([('bytes', pa.binary()), ('path', pa.string())])),
    ('label', pa.string()),
    ('source', pa.string()),
])


def shrink(data, long_side):
    img = Image.open(io.BytesIO(data)).convert('RGB')
    if max(img.size) > long_side:
        img.thumbnail((long_side, long_side), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=92)
    return out.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', default='.eval/combined')
    ap.add_argument('--long', type=int, default=400)
    ap.add_argument('--workers', type=int, default=6)
    args = ap.parse_args()

    for split in ('train', 'test'):
        path = os.path.join(args.dir, f'{split}.parquet')
        table = pq.read_table(path)
        rows = table.to_pylist()
        before = sum(len(r['image']['bytes']) for r in rows)
        print(f'{split}: {len(rows)} images, {before / 1e6:.0f} MB', flush=True)
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futures = [pool.submit(shrink, r['image']['bytes'], args.long) for r in rows]
            for i, (row, fut) in enumerate(zip(rows, futures)):
                row['image']['bytes'] = fut.result()
                if i % 1000 == 0:
                    print(f'  {i}/{len(rows)}', flush=True)
        out_table = pa.Table.from_pylist(rows, schema=SCHEMA)
        pq.write_table(out_table, path, compression='zstd')
        after = sum(len(r['image']['bytes']) for r in rows)
        print(f'{split}: now {after / 1e6:.0f} MB', flush=True)


if __name__ == '__main__':
    main()
