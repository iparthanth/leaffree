import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';

// Small MobileNetV3 classifier trained on labelled leaf photos (PlantVillage).
// It is the first choice when it is confident. CLIP zero-shot is the fallback
// for crops the trained head does not know.

const DIR = process.env.TRAINED_MODEL_DIR || path.resolve('models/leaf-classifier');
const state = { ready: false, loading: null, error: null, labels: [], meta: null, session: null };

export async function initTrained() {
  if (state.ready) return state;
  if (state.loading) return state.loading;
  state.loading = (async () => {
    const onnxPath = path.join(DIR, 'model.onnx');
    const labelsPath = path.join(DIR, 'labels.json');
    if (!fs.existsSync(onnxPath) || !fs.existsSync(labelsPath)) {
      state.error = 'Trained model not installed';
      state.ready = false;
      return state;
    }
    const meta = JSON.parse(fs.readFileSync(labelsPath, 'utf8'));
    state.meta = meta;
    state.labels = meta.labels.map((entry) => {
      const [crop, disease] = entry.split('::');
      return { crop, disease };
    });
    state.session = await ort.InferenceSession.create(onnxPath, { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });
    state.ready = true;
    state.error = null;
    console.log(`Trained classifier ready: ${state.labels.length} classes`);
    return state;
  })().catch((err) => {
    state.loading = null;
    state.ready = false;
    state.error = err.message;
    console.error('Trained classifier failed:', err.message);
    return state;
  });
  return state.loading;
}

export function trainedHasCrop(cropId) {
  return state.labels.some((l) => l.crop === cropId);
}

export function trainedStatus() {
  const crops = new Set(state.labels.map((l) => l.crop));
  let metrics = null;
  try { metrics = JSON.parse(fs.readFileSync(path.join(DIR, 'metrics.json'), 'utf8')); } catch { /* optional */ }
  return {
    available: state.ready,
    error: state.error,
    classes: state.labels.length,
    crops: crops.size,
    valAccuracy: state.meta?.valAccuracy ?? null,
    perClass: state.meta?.perClass ?? null,
    metrics,
    labels: state.labels,
  };
}

function preparePixels(raw, width, height, flip = false) {
  // Resize shorter side to 256, then centre crop 224 (torchvision parity).
  const scale = 256 / Math.min(width, height);
  const rw = Math.round(width * scale);
  const rh = Math.round(height * scale);
  const left = Math.max(0, Math.floor((rw - 224) / 2));
  const top = Math.max(0, Math.floor((rh - 224) / 2));
  const out = new Float32Array(3 * 224 * 224);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let y = 0; y < 224; y++) {
    for (let x = 0; x < 224; x++) {
      const si = ((top + y) * rw + (left + x)) * 3;
      const di = y * 224 + x;
      for (let c = 0; c < 3; c++) {
        out[c * 224 * 224 + di] = (raw[si + c] / 255 - mean[c]) / std[c];
      }
    }
  }
  return out;
}

export async function predictTrained(imageBuffer, filterCrop = null) {
  if (!state.ready) await initTrained();
  if (!state.ready) return null;
  const meta = await sharp(imageBuffer).metadata();
  const scale = 256 / Math.min(meta.width, meta.height);
  const rw = Math.max(224, Math.round(meta.width * scale));
  const rh = Math.max(224, Math.round(meta.height * scale));
  const { data } = await sharp(imageBuffer)
    .rotate()
    .resize(rw, rh, { fit: 'fill' })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const run = async (flip) => {
    const pixels = preparePixels(data, rw, rh, flip);
    const tensor = new ort.Tensor('float32', pixels, [1, 3, 224, 224]);
    const output = await state.session.run({ pixel_values: tensor });
    const logits = output.logits.data;
    const max = Math.max(...logits);
    const exps = Array.from(logits, (v) => Math.exp(v - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((e) => e / sum);
  };
  // Horizontal-flip test-time augmentation: average two views.
  const [p1, p2] = await Promise.all([run(false), run(true)]);
  let scored = state.labels.map((l, i) => ({ ...l, score: (p1[i] + p2[i]) / 2, index: i }));
  if (filterCrop) {
    const subset = scored.filter((s) => s.crop === filterCrop);
    if (subset.length) {
      const subSum = subset.reduce((a, b) => a + b.score, 0) || 1;
      scored = subset.map((s) => ({ ...s, score: s.score / subSum }));
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];
  return {
    crop: top.crop,
    disease: top.disease,
    score: top.score,
    margin: second ? top.score - second.score : 1,
    candidates: scored.slice(0, 4),
  };
}
