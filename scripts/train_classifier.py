"""Train a small leaf crop/disease classifier on PlantVillage and export ONNX.

Usage:
  python scripts/train_classifier.py --per-class 300 --epochs 4

The trained model covers the classes that PlantVillage provides (12 crops).
Other crops fall back to the CLIP zero-shot model and are marked for review.
"""
import argparse, io, json, os, random
import numpy as np
import pyarrow.parquet as pq
from PIL import Image
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from torchvision import transforms, models

MAP = {
    'Apple___Apple_scab': 'apple/apple_scab',
    'Apple___Black_rot': 'apple/black_rot',
    'Apple___Cedar_apple_rust': 'apple/cedar_apple_rust',
    'Apple___healthy': 'apple/healthy',
    'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot': 'maize/gray_leaf_spot',
    'Corn_(maize)___Common_rust_': 'maize/common_rust',
    'Corn_(maize)___Northern_Leaf_Blight': 'maize/northern_leaf_blight',
    'Corn_(maize)___healthy': 'maize/healthy',
    'Grape___Black_rot': 'grape/black_rot',
    'Grape___Esca_(Black_Measles)': 'grape/esca',
    'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': 'grape/leaf_spot',
    'Grape___healthy': 'grape/healthy',
    'Orange___Haunglongbing_(Citrus_greening)': 'citrus/greening',
    'Pepper,_bell___Bacterial_spot': 'chilli/bacterial_leaf_spot',
    'Pepper,_bell___healthy': 'chilli/healthy',
    'Potato___Early_blight': 'potato/early_blight',
    'Potato___Late_blight': 'potato/late_blight',
    'Potato___healthy': 'potato/healthy',
    'Soybean___healthy': 'soybean/healthy',
    'Squash___Powdery_mildew': 'pumpkin/powdery_mildew',
    'Tomato___Bacterial_spot': 'tomato/bacterial_spot',
    'Tomato___Early_blight': 'tomato/early_blight',
    'Tomato___Late_blight': 'tomato/late_blight',
    'Tomato___Leaf_Mold': 'tomato/leaf_mold',
    'Tomato___Septoria_leaf_spot': 'tomato/septoria_leaf_spot',
    'Tomato___Spider_mites Two-spotted_spider_mite': 'tomato/spider_mite_damage',
    'Tomato___Target_Spot': 'tomato/target_spot',
    'Tomato___Tomato_Yellow_Leaf_Curl_Virus': 'tomato/yellow_leaf_curl',
    'Tomato___Tomato_mosaic_virus': 'tomato/mosaic_virus',
    'Tomato___healthy': 'tomato/healthy',
}

class LeafData(Dataset):
    def __init__(self, images, labels, train):
        self.images = images
        self.labels = labels
        self.train = train
        self.tf = transforms.Compose([
            transforms.RandomResizedCrop(224, scale=(0.45, 1.0), ratio=(0.8, 1.25), antialias=True),
            transforms.RandomHorizontalFlip(),
            transforms.RandomVerticalFlip(p=0.2),
            transforms.RandomRotation(25),
            transforms.ColorJitter(0.3, 0.3, 0.25, 0.05),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ]) if train else transforms.Compose([
            transforms.Resize(256), transforms.CenterCrop(224),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])

    def __len__(self):
        return len(self.images)

    def __getitem__(self, i):
        img = Image.open(io.BytesIO(self.images[i])).convert('RGB')
        return self.tf(img), self.labels[i]


def load_split(files, names, per_class, seed=7):
    by_label = {}
    for path in files:
        table = pq.read_table(path, columns=['image', 'label'])
        imgs = table.column('image').to_pylist()
        labels = table.column('label').to_pylist()
        for img, lab in zip(imgs, labels):
            name = names[lab]
            if name not in MAP:
                continue
            bucket = by_label.setdefault(name, [])
            if len(bucket) < per_class:
                bucket.append(img['bytes'])
    random.Random(seed).shuffle(list(by_label.keys()))
    images, labels = [], []
    # Store the LeafFree crop/disease ids, not the PlantVillage label names.
    classes = sorted(MAP[c] for c in by_label.keys())
    idx = {c: i for i, c in enumerate(classes)}
    for c in by_label:
        for b in by_label[c]:
            images.append(b)
            labels.append(idx[MAP[c]])
    return images, labels, classes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--per-class', type=int, default=300)
    ap.add_argument('--epochs', type=int, default=4)
    ap.add_argument('--batch', type=int, default=32)
    ap.add_argument('--val-per-class', type=int, default=40)
    ap.add_argument('--out', default='models/leaf-classifier')
    args = ap.parse_args()

    names = json.load(open('.eval/pv_names.json'))
    print('loading train parquet...')
    images, labels, classes = load_split(['.eval/train1.parquet', '.eval/train2.parquet'], names, args.per_class)
    print('train images', len(images), 'classes', len(classes))

    val_imgs, val_lbls, val_classes = load_split(['.eval/pv-test.parquet'], names, args.val_per_class)
    assert val_classes == classes, 'class mismatch'
    print('val images', len(val_imgs))

    train_ds = LeafData(images, labels, True)
    val_ds = LeafData(val_imgs, val_lbls, False)
    train_dl = DataLoader(train_ds, batch_size=args.batch, shuffle=True, num_workers=0)
    val_dl = DataLoader(val_ds, batch_size=64, shuffle=False)

    model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.IMAGENET1K_V1)
    model.classifier[3] = nn.Linear(model.classifier[3].in_features, len(classes))
    device = torch.device('cpu')
    model.to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-4, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=args.epochs)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    best = 0.0
    os.makedirs(args.out, exist_ok=True)
    for epoch in range(args.epochs):
        model.train()
        total = 0
        for i, (x, y) in enumerate(train_dl):
            opt.zero_grad()
            loss = loss_fn(model(x), y)
            loss.backward()
            opt.step()
            total += x.size(0)
            if i % 20 == 0:
                print(f'epoch {epoch+1} {total}/{len(train_ds)} loss {loss.item():.3f}', flush=True)
        sched.step()
        model.eval()
        correct = 0
        with torch.no_grad():
            for x, y in val_dl:
                correct += (model(x).argmax(1) == y).sum().item()
        acc = correct / len(val_ds)
        print(f'epoch {epoch+1} val acc {acc:.3f}', flush=True)
        if acc >= best:
            best = acc
            torch.save(model.state_dict(), os.path.join(args.out, 'model.pt'))

    model.load_state_dict(torch.load(os.path.join(args.out, 'model.pt')))
    model.eval()
    dummy = torch.randn(1, 3, 224, 224)
    torch.onnx.export(model, dummy, os.path.join(args.out, 'model.onnx'), input_names=['pixel_values'],
                      output_names=['logits'], opset_version=17, dynamo=False)
    json.dump({'labels': [c.replace('/', '::') for c in classes], 'source': 'PlantVillage train split',
               'valAccuracy': best, 'perClass': args.per_class, 'trainedAt': __import__('datetime').datetime.utcnow().isoformat()},
              open(os.path.join(args.out, 'labels.json'), 'w'), indent=1)
    print('best val acc', best, 'saved to', args.out)

if __name__ == '__main__':
    main()
