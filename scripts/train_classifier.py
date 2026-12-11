"""Train the LeafFree crop/disease classifier on the combined public datasets.

Input: .eval/combined/train.parquet and .eval/combined/test.parquet, built by
scripts/build_dataset.py. Labels are 'crop::disease' strings from src/taxonomy.js.

Usage:
  python scripts/train_classifier.py --per-class 220 --epochs 3
"""
import argparse
import io
import json
import os
import time

import numpy as np
import pyarrow.parquet as pq
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torchvision import transforms, models

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


def read_split(path, per_class, seed=7):
    table = pq.read_table(path)
    images = table.column('image').to_pylist()
    labels = table.column('label').to_pylist()
    buckets = {}
    for img, label in zip(images, labels):
        b = buckets.setdefault(label, [])
        if len(b) < per_class:
            b.append(img['bytes'])
    rng = np.random.default_rng(seed)
    classes = sorted(buckets)
    index = {c: i for i, c in enumerate(classes)}
    xs, ys = [], []
    for c in classes:
        for b in buckets[c]:
            xs.append(b)
            ys.append(index[c])
    order = rng.permutation(len(xs))
    return [xs[i] for i in order], [ys[i] for i in order], classes


def read_test(path, per_class, classes):
    table = pq.read_table(path)
    images = table.column('image').to_pylist()
    labels = table.column('label').to_pylist()
    index = {c: i for i, c in enumerate(classes)}
    buckets = {}
    xs, ys = [], []
    for img, label in zip(images, labels):
        if label not in index:
            continue
        b = buckets.setdefault(label, 0)
        if b >= per_class:
            continue
        buckets[label] += 1
        xs.append(img['bytes'])
        ys.append(index[label])
    return xs, ys


class LeafData(Dataset):
    def __init__(self, images, labels, train, size=224):
        self.images = images
        self.labels = labels
        self.train = train
        self.size = size
        if train:
            self.tf = transforms.Compose([
                transforms.RandomResizedCrop(size, scale=(0.5, 1.0), ratio=(0.85, 1.18), antialias=True),
                transforms.RandomHorizontalFlip(),
                transforms.RandomVerticalFlip(p=0.15),
                transforms.RandomRotation(20),
                transforms.ColorJitter(0.25, 0.25, 0.2, 0.04),
                transforms.ToTensor(),
                transforms.Normalize(MEAN, STD),
            ])
        else:
            self.tf = transforms.Compose([
                transforms.Resize(int(size * 256 / 224)),
                transforms.CenterCrop(size),
                transforms.ToTensor(),
                transforms.Normalize(MEAN, STD),
            ])

    def __len__(self):
        return len(self.images)

    def __getitem__(self, i):
        img = Image.open(io.BytesIO(self.images[i])).convert('RGB')
        return self.tf(img), self.labels[i]


def build_model(num_classes, arch):
    if arch == 'mobilenet_v3_small':
        model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.IMAGENET1K_V1)
        model.classifier[3] = nn.Linear(model.classifier[3].in_features, num_classes)
    elif arch == 'mobilenet_v3_large':
        model = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.IMAGENET1K_V2)
        model.classifier[3] = nn.Linear(model.classifier[3].in_features, num_classes)
    else:
        raise SystemExit(f'unknown arch {arch}')
    return model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='.eval/combined')
    ap.add_argument('--per-class', type=int, default=220)
    ap.add_argument('--test-per-class', type=int, default=40)
    ap.add_argument('--epochs', type=int, default=3)
    ap.add_argument('--batch', type=int, default=48)
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--size', type=int, default=224)
    ap.add_argument('--lr', type=float, default=3e-4)
    ap.add_argument('--arch', default='mobilenet_v3_small')
    ap.add_argument('--out', default='models/leaf-classifier')
    args = ap.parse_args()

    torch.set_num_threads(os.cpu_count() or 4)
    print('threads', torch.get_num_threads(), flush=True)

    print('loading train...', flush=True)
    xs, ys, classes = read_split(os.path.join(args.data, 'train.parquet'), args.per_class)
    print(f'train images {len(xs)}  classes {len(classes)}', flush=True)
    tx, ty = read_test(os.path.join(args.data, 'test.parquet'), args.test_per_class, classes)
    print(f'test images {len(tx)}', flush=True)

    train_ds = LeafData(xs, ys, True, args.size)
    test_ds = LeafData(tx, ty, False, args.size)
    counts = np.bincount(ys, minlength=len(classes))
    weights = 1.0 / np.maximum(counts, 1)
    sample_w = weights[np.array(ys)]
    sampler = WeightedRandomSampler(torch.DoubleTensor(sample_w), num_samples=len(ys), replacement=True)
    train_dl = DataLoader(train_ds, batch_size=args.batch, sampler=sampler, num_workers=args.workers, drop_last=True)
    test_dl = DataLoader(test_ds, batch_size=64, shuffle=False, num_workers=args.workers)

    model = build_model(len(classes), args.arch)
    optim = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    steps = max(1, len(train_dl))
    sched = torch.optim.lr_scheduler.OneCycleLR(optim, max_lr=args.lr, total_steps=args.epochs * steps, pct_start=0.25)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    os.makedirs(args.out, exist_ok=True)
    best = 0.0
    for epoch in range(args.epochs):
        model.train()
        t0 = time.time()
        seen = 0
        run_loss = 0.0
        for i, (x, y) in enumerate(train_dl):
            optim.zero_grad()
            out = model(x)
            loss = loss_fn(out, y)
            loss.backward()
            optim.step()
            sched.step()
            run_loss += loss.item()
            seen += x.size(0)
            if i % 50 == 0:
                rate = seen / max(time.time() - t0, 1e-6)
                print(f'epoch {epoch+1} {seen}/{len(train_ds)} loss {run_loss/(i+1):.3f} {rate:.0f} img/s', flush=True)
        model.eval()
        correct = 0
        with torch.no_grad():
            for x, y in test_dl:
                correct += (model(x).argmax(1) == y).sum().item()
        acc = correct / max(len(test_ds), 1)
        print(f'epoch {epoch+1} val acc {acc:.3f} ({time.time()-t0:.0f}s)', flush=True)
        if acc >= best:
            best = acc
            torch.save(model.state_dict(), os.path.join(args.out, 'model.pt'))

    model.load_state_dict(torch.load(os.path.join(args.out, 'model.pt')))
    model.eval()
    dummy = torch.randn(1, 3, args.size, args.size)
    torch.onnx.export(model, dummy, os.path.join(args.out, 'model.onnx'), input_names=['pixel_values'],
                      output_names=['logits'], opset_version=17, dynamo=False)
    crops = sorted({c.split('::')[0] for c in classes})
    meta = {
        'labels': classes,
        'crops': crops,
        'source': 'PlantVillage + public labelled leaf datasets (see scripts/fetch_datasets.py)',
        'valAccuracy': round(best, 4),
        'perClass': args.per_class,
        'testImages': len(tx),
        'arch': args.arch,
        'trainedAt': __import__('datetime').datetime.utcnow().isoformat(),
    }
    with open(os.path.join(args.out, 'labels.json'), 'w') as fh:
        json.dump(meta, fh, indent=1)
    print(f'best val acc {best:.3f}  classes {len(classes)}  crops {len(crops)}  -> {args.out}', flush=True)


if __name__ == '__main__':
    main()
