import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from '@huggingface/transformers';
import { buildTaxonomy } from './taxonomy.js';

// Zero-shot CLIP classifier. It compares one image embedding with
// pre-computed text embeddings for every crop, every disease and a set of
// non-leaf scenes. A low score is reported as "not sure", never as a guess.

// The vision weights are bundled in ./models so a deploy or restart does not
// depend on a large download. If they are missing, the Hugging Face download
// is the fallback.
env.cacheDir = process.env.MODEL_CACHE || path.resolve('models-cache');
env.localModelPath = process.env.LOCAL_MODEL_PATH || path.resolve('models');
env.allowLocalModels = true;
env.allowRemoteModels = process.env.ALLOW_REMOTE_MODEL !== 'false';

const MODEL_ID = process.env.MODEL_ID || 'Xenova/clip-vit-base-patch32';
const EMBEDDINGS_FILE = process.env.EMBEDDINGS_FILE || path.resolve('data/text-embeddings.json');

const { crops, classMap } = buildTaxonomy();
const cropById = new Map(crops.map((c) => [c.id, c]));

const state = {
  ready: false,
  loading: null,
  error: null,
  model: MODEL_ID,
  crops: crops.length,
  classes: classMap.size,
  embeddings: null,
  processor: null,
  vision: null,
};

function cosine(a, b, dim) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < dim; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

function softmax(sims, scale = 100) {
  const max = Math.max(...sims);
  const exps = sims.map((s) => Math.exp((s - max) * scale));
  const sum = exps.reduce((x, y) => x + y, 0);
  return exps.map((e) => e / sum);
}

function ranked(labels, sims) {
  const probs = softmax(sims);
  return labels
    .map((label, i) => ({ label, score: probs[i], similarity: sims[i] }))
    .sort((a, b) => b.score - a.score);
}

export async function init() {
  if (state.ready) return state;
  if (state.loading) return state.loading;
  state.loading = (async () => {
    const t0 = Date.now();
    const raw = JSON.parse(fs.readFileSync(EMBEDDINGS_FILE, 'utf8'));
    const emb = {
      dim: raw.dim,
      crops: new Map(Object.entries(raw.crops).map(([k, v]) => [k, Float32Array.from(v)])),
      classes: new Map(Object.entries(raw.classes).map(([k, v]) => [k, Float32Array.from(v)])),
      positive: Float32Array.from(raw.leaf.positive),
      negative: Float32Array.from(raw.leaf.negative),
    };
    state.embeddings = emb;
    state.processor = await AutoProcessor.from_pretrained(MODEL_ID);
    state.vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8' });
    state.ready = true;
    state.loadMs = Date.now() - t0;
    console.log(`Classifier ready in ${((Date.now() - t0) / 1000).toFixed(1)}s (${emb.crops.size} crops, ${emb.classes.size} classes)`);
    return state;
  })().catch((err) => {
    state.loading = null;
    state.error = err.message;
    console.error('Classifier failed to load:', err);
    throw err;
  });
  return state.loading;
}

export function status() {
  return {
    ready: state.ready,
    loading: Boolean(state.loading) && !state.ready,
    error: state.error,
    model: state.model,
    crops: state.crops,
    classes: state.classes,
    loadMs: state.loadMs || null,
  };
}

export async function embedImage(imageBuffer) {
  await init();
  // Centre crop: the user points the camera at one leaf, so the middle of the
  // frame carries the subject. This also reduces background leaves that sit
  // at the edges of the photo.
  const jpeg = await sharp(imageBuffer)
    .rotate()
    .resize(224, 224, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 92 })
    .toBuffer();
  const raw = await RawImage.fromBlob(new Blob([jpeg], { type: 'image/jpeg' }));
  const inputs = await state.processor(raw);
  const { image_embeds } = await state.vision(inputs);
  const dim = image_embeds.dims[1];
  const vec = Float32Array.from(image_embeds.data);
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  return { vec, dim };
}

export function leafProbability(emb) {
  const e = state.embeddings;
  const pos = cosine(emb, e.positive, e.dim);
  const neg = cosine(emb, e.negative, e.dim);
  const [p] = softmax([pos, neg]);
  return { probability: p, positive: pos, negative: neg };
}

export function predictCrops(emb, topK = 4) {
  const e = state.embeddings;
  const ids = crops.map((c) => c.id);
  const sims = ids.map((id) => cosine(emb, e.crops.get(id), e.dim));
  return ranked(ids, sims).slice(0, topK).map((r) => ({
    cropId: r.label,
    cropName: cropById.get(r.label).name,
    score: r.score,
  }));
}

export function predictDiseases(emb, cropId, topK = 4) {
  const e = state.embeddings;
  const crop = cropById.get(cropId);
  if (!crop) throw new Error(`Unknown crop: ${cropId}`);
  const ids = crop.diseases.map((d) => d.id);
  const keys = ids.map((id) => `${cropId}/${id}`);
  const sims = keys.map((key) => cosine(emb, e.classes.get(key), e.dim));
  return ranked(ids, sims).slice(0, topK).map((r) => {
    const disease = crop.diseases.find((d) => d.id === r.label);
    return { diseaseId: r.label, diseaseName: disease.name, score: r.score };
  });
}

export function getCrop(cropId) { return cropById.get(cropId) || null; }
export function allCrops() { return crops; }

export function similarityMatrix(emb) {
  const e = state.embeddings;
  return crops.map((c) => ({ cropId: c.id, sim: cosine(emb, e.crops.get(c.id), e.dim) }));
}

export { cosine, softmax };
