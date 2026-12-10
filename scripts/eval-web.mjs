// Measures crop and disease accuracy on labelled PlantVillage test images.
// Usage: node scripts/eval-web.mjs [perClass=2] [maxRows=6000]
import fs from 'node:fs';
import sharp from 'sharp';
import { init, embedImage, predictCrops, predictDiseases } from '../src/classifier.js';

const PER_CLASS = Number(process.argv[2] || 2);
const MAX_ROWS = Number(process.argv[3] || 6000);

// PlantVillage label -> LeafFree crop/disease
const MAP = {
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
};

const BASE = 'https://datasets-server.huggingface.co';
const DS = 'BrandonFors/Plant-Diseases-PlantVillage-Dataset';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchRows(offset, length) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${BASE}/rows?dataset=${encodeURIComponent(DS)}&config=default&split=test&offset=${offset}&length=${length}`);
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) { await sleep(4000 * (attempt + 1)); continue; }
    throw new Error(`rows ${res.status}`);
  }
  throw new Error(`rows ${offset} failed after retries`);
}

const seen = new Map();
for (let offset = 0; offset < MAX_ROWS; offset += 100) {
  const data = await fetchRows(offset, 100);
  for (const item of data.rows || []) {
    const labelName = data.features[1].type.names[item.row.label];
    if (!MAP[labelName]) continue;
    const list = seen.get(labelName) || [];
    if (list.length < PER_CLASS) list.push({ src: item.row.image.src, truth: MAP[labelName] });
    seen.set(labelName, list);
  }
  if (seen.size >= Object.keys(MAP).length && [...seen.values()].every((l) => l.length >= PER_CLASS)) break;
  await sleep(900);
}

await init();
const report = { perClass: PER_CLASS, classes: [], images: 0 };
let cropHit = 0, fullHit = 0, oracleHit = 0, lockedReview = 0, cropReview = 0;

for (const [labelName, items] of seen) {
  const [cropId, diseaseId] = items[0].truth.split('/');
  const row = { label: labelName, truth: items[0].truth, tested: 0, cropHit: 0, fullHit: 0, oracleHit: 0, predictions: [] };
  for (const item of items) {
    try {
      const res = await fetch(item.src);
      const buf = Buffer.from(await res.arrayBuffer());
      const jpeg = await sharp(buf).resize(600, 600, { fit: 'inside' }).jpeg().toBuffer();
      const { vec } = await embedImage(jpeg);
      const crops = predictCrops(vec, 4);
      const cropOk = crops[0].cropId === cropId;
      const diseases = predictDiseases(vec, cropId, 4);
      const oracleOk = diseases[0].diseaseId === diseaseId;
      const fullDis = predictDiseases(vec, crops[0].cropId, 4);
      const fullOk = cropOk && fullDis[0].diseaseId === diseaseId;
      row.tested++;
      row.cropHit += cropOk ? 1 : 0;
      row.oracleHit += oracleOk ? 1 : 0;
      row.fullHit += fullOk ? 1 : 0;
      cropHit += cropOk ? 1 : 0;
      oracleHit += oracleOk ? 1 : 0;
      fullHit += fullOk ? 1 : 0;
      if (!cropOk) cropReview++;
      row.predictions.push({ truth: item.truth, crop: crops[0].cropId, cropScore: +crops[0].score.toFixed(3), disease: fullDis[0].diseaseId, diseaseScore: +fullDis[0].score.toFixed(3) });
      report.images++;
    } catch (err) {
      console.log('skip', labelName, err.message);
    }
  }
  report.classes.push(row);
  console.log(`${labelName.padEnd(52)} crop ${row.cropHit}/${row.tested}  disease(oracle) ${row.oracleHit}/${row.tested}  pipeline ${row.fullHit}/${row.tested}`);
}

// Review rate: how often the system would ask a human instead of guessing.
for (const row of report.classes) {
  for (const p of row.predictions) {
    if (p.cropScore < 0.48) lockedReview++;
  }
}
report.metrics = {
  images: report.images,
  cropAccuracy: +(cropHit / report.images).toFixed(3),
  diseaseAccuracyGivenCrop: +(oracleHit / report.images).toFixed(3),
  pipelineAccuracy: +(fullHit / report.images).toFixed(3),
  cropLowConfidenceRate: +(lockedReview / report.images).toFixed(3),
};
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/eval-report.json', JSON.stringify(report, null, 1));
console.log('\n', report.metrics);
