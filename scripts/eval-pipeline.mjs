// Runs the real app pipeline (trained model + CLIP fallback) on labelled
// PlantVillage test folders and writes measured accuracy.
// Usage: node scripts/eval-pipeline.mjs .eval/pv
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAP = {
  'Apple___Apple_scab': 'apple/apple_scab',
  'Apple___Black_rot': 'apple/black_rot',
  'Apple___Cedar_apple_rust': 'apple/cedar_apple_rust',
  'Apple___healthy': 'apple/healthy',
  'Corn_(maize)___Cercospora_leaf_spot_Gray_leaf_spot': 'maize/gray_leaf_spot',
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
  'Tomato___Spider_mites_Two-spotted_spider_mite': 'tomato/spider_mite_damage',
  'Tomato___Target_Spot': 'tomato/target_spot',
  'Tomato___Tomato_Yellow_Leaf_Curl_Virus': 'tomato/yellow_leaf_curl',
  'Tomato___Tomato_mosaic_virus': 'tomato/mosaic_virus',
  'Tomato___healthy': 'tomato/healthy',
};

const dir = process.argv[2] || '.eval/pv';
const PORT = 3477;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leaffree-eval-'));
const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ACCESS_CODE: '', ALLOW_REMOTE_MODEL: 'false' },
  stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let health;
for (let i = 0; i < 80; i++) {
  try { health = await (await fetch(`${base}/api/health`)).json(); break; } catch { await sleep(500); }
}
for (let i = 0; i < 80 && !health?.model?.ready; i++) {
  await sleep(500);
  health = await (await fetch(`${base}/api/health`)).json();
}

const latest = await (await fetch(`${base}/api/model`)).json();
console.log('trained model:', latest.trained?.available, latest.trained?.classes, 'classes');

const rows = [];
let total = 0, cropHit = 0, diseaseHit = 0, pipelineHit = 0, review = 0, trainedUsed = 0, failures = 0;

for (const label of fs.readdirSync(dir)) {
  const truth = MAP[label];
  if (!truth) continue;
  const [cropId, diseaseId] = truth.split('/');
  const files = fs.readdirSync(path.join(dir, label)).filter((f) => /\.(jpe?g|png)$/i.test(f)).slice(0, 3);
  let c = 0, d = 0, p = 0, reviewed = 0;
  for (const file of files) {
    const fd = new FormData();
    fd.append('image', new Blob([fs.readFileSync(path.join(dir, label, file))], { type: 'image/jpeg' }), file);
    const res = await fetch(`${base}/api/classify`, { method: 'POST', body: fd });
    const out = await res.json();
    total++;
    if (!out.ok) { failures++; reviewed++; review++; rows.push({ label, file, status: 'unprocessable', reason: out.reason }); continue; }
    const rec = out.record;
    const cropOk = rec.crop === cropId;
    const diseaseOk = rec.disease === diseaseId;
    c += cropOk ? 1 : 0; d += diseaseOk ? 1 : 0; p += cropOk && diseaseOk ? 1 : 0;
    cropHit += cropOk ? 1 : 0; diseaseHit += diseaseOk ? 1 : 0; pipelineHit += cropOk && diseaseOk ? 1 : 0;
    if (rec.status === 'review') { reviewed++; review++; }
    if (rec.source === 'trained') trainedUsed++;
    rows.push({ label, file, truth, crop: rec.crop, disease: rec.disease, source: rec.source, status: rec.status, cropScore: rec.cropScore, diseaseScore: rec.diseaseScore });
  }
  console.log(`${label.padEnd(56)} crop ${c}/${files.length}  class ${d}/${files.length}  both ${p}/${files.length}  review ${reviewed}`);
}

const metrics = {
  dataset: 'PlantVillage held-out test split',
  images: total,
  cropAccuracy: +(cropHit / total).toFixed(3),
  diseaseAccuracy: +(diseaseHit / total).toFixed(3),
  pipelineAccuracy: +(pipelineHit / total).toFixed(3),
  reviewRate: +(review / total).toFixed(3),
  trainedModelShare: +(trainedUsed / total).toFixed(3),
  failures,
  measuredAt: new Date().toISOString(),
  notes: 'PlantVillage test images are clean single leaves on plain backgrounds. Field accuracy will be lower.',
};
console.log('\nMETRICS', metrics);

if (metrics.trainedModelShare > 0) {
  fs.mkdirSync('models/leaf-classifier', { recursive: true });
  fs.writeFileSync('models/leaf-classifier/metrics.json', JSON.stringify({ ...metrics, rows }, null, 1));
}
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/eval-report.json', JSON.stringify({ ...metrics, rows }, null, 1));

server.kill();
fs.rmSync(dataDir, { recursive: true, force: true });
