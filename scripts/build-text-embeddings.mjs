// Pre-computes CLIP text embeddings for every crop and disease prompt.
// Run after any taxonomy change: node scripts/build-text-embeddings.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AutoTokenizer, CLIPTextModelWithProjection, env } from '@huggingface/transformers';
import { buildTaxonomy, NEGATIVE_PROMPTS } from '../src/taxonomy.js';

env.cacheDir = path.resolve('models-cache');
const MODEL_ID = process.env.MODEL_ID || 'Xenova/clip-vit-base-patch32';

const { crops } = buildTaxonomy();
const labels = [];
const texts = [];

function add(label, prompts) { for (const p of prompts) { labels.push(label); texts.push(p); } }

for (const crop of crops) {
  add(`crop:${crop.id}`, [
    `a close-up photo of a ${crop.name} leaf`,
    `a leaf of the ${crop.name} plant`,
    `${crop.name} plant leaf`,
    `a photo of ${crop.name} foliage`,
    `a ${crop.name} leaf, ${crop.look}`,
    `close-up of a ${crop.name} leaf that is ${crop.look}`,
  ]);
  for (const d of crop.diseases) {
    const name = d.name.replace(/ \(HLB\)/, '');
    add(`class:${crop.id}/${d.id}`, d.id === 'healthy'
      ? [
          `a healthy ${crop.name} leaf, even green colour, no spots or damage`,
          `a ${crop.name} leaf with no disease, clean green leaf`,
          `close-up of a healthy ${crop.name} leaf`,
        ]
      : [
          `a ${crop.name} leaf with ${name}, ${d.cues}`,
          `${name} on a ${crop.name} leaf, ${d.cues}`,
          `a diseased ${crop.name} leaf showing ${d.cues}`,
        ]);
  }
}
add('leaf:positive', [
  'a close-up photo of a plant leaf',
  'a single leaf filling the frame',
  'a green leaf',
  'a diseased plant leaf',
]);
add('leaf:negative', NEGATIVE_PROMPTS);

console.log(`Encoding ${texts.length} prompts for ${labels.length} unique labels...`);
const t0 = Date.now();
const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID);
const textModel = await CLIPTextModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8' });

const BATCH = 48;
const sums = new Map();
const counts = new Map();
for (let i = 0; i < texts.length; i += BATCH) {
  const batch = texts.slice(i, i + BATCH);
  const inputs = tokenizer(batch, { padding: true, truncation: true });
  const { text_embeds } = await textModel(inputs);
  const dim = text_embeds.dims[1];
  for (let j = 0; j < batch.length; j++) {
    const label = labels[i + j];
    let sum = sums.get(label);
    if (!sum) { sum = new Float32Array(dim); sums.set(label, sum); counts.set(label, 0); }
    const off = j * dim;
    let norm = 0;
    for (let k = 0; k < dim; k++) norm += text_embeds.data[off + k] ** 2;
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < dim; k++) sum[k] += text_embeds.data[off + k] / norm;
    counts.set(label, counts.get(label) + 1);
  }
}

const out = { model: MODEL_ID, dim: 512, taxonomy: '', crops: {}, classes: {}, leaf: {} };
for (const [label, sum] of sums) {
  const c = counts.get(label);
  let norm = 0;
  for (let k = 0; k < sum.length; k++) norm += (sum[k] / c) ** 2;
  norm = Math.sqrt(norm) || 1;
  const vec = new Array(sum.length);
  for (let k = 0; k < sum.length; k++) vec[k] = Math.round((sum[k] / c / norm) * 1e6) / 1e6;
  if (label.startsWith('crop:')) out.crops[label.slice(5)] = vec;
  else if (label === 'leaf:positive') out.leaf.positive = vec;
  else if (label === 'leaf:negative') out.leaf.negative = vec;
  else out.classes[label.slice(6)] = vec;
}
out.taxonomy = crypto.createHash('sha1').update(JSON.stringify(crops)).digest('hex');
out.dim = 512;

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/text-embeddings.json', JSON.stringify(out));
console.log(`Wrote data/text-embeddings.json in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
