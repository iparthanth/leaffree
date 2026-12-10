// Evaluates the bundled model on labelled folders: <folder>/<label>/<image>
// Usage: node scripts/eval-local.mjs .eval/pv
import fs from 'node:fs';
import path from 'node:path';
import { init, embedImage, predictCrops, predictDiseases } from '../src/classifier.js';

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
await init();
const rows = [];
let cropHit = 0, fullHit = 0, oracleHit = 0, review = 0, total = 0;

for (const label of fs.readdirSync(dir)) {
  const truth = MAP[label];
  if (!truth) continue;
  const [cropId, diseaseId] = truth.split('/');
  const files = fs.readdirSync(path.join(dir, label)).filter((f) => /\.(jpe?g|png)$/i.test(f));
  let c = 0, o = 0, f2 = 0;
  for (const file of files) {
    const { vec } = await embedImage(fs.readFileSync(path.join(dir, label, file)));
    const crops = predictCrops(vec, 4);
    const cropOk = crops[0].cropId === cropId;
    const oracle = predictDiseases(vec, cropId, 4)[0];
    const oracleOk = oracle.diseaseId === diseaseId;
    const pipeline = predictDiseases(vec, crops[0].cropId, 4)[0];
    const fullOk = cropOk && pipeline.diseaseId === diseaseId;
    c += cropOk; o += oracleOk; f2 += fullOk; total++;
    cropHit += cropOk; oracleHit += oracleOk; fullHit += fullOk;
    if (crops[0].score < 0.48) review++;
    rows.push({ label, file, truth, predCrop: crops[0].cropId, cropScore: +crops[0].score.toFixed(3), predDisease: pipeline.diseaseId, oracleDisease: oracle.diseaseId, diseaseScore: +oracle.score.toFixed(3) });
  }
  console.log(`${label.padEnd(56)} crop ${c}/${files.length}  disease ${o}/${files.length}  pipeline ${f2}/${files.length}`);
}

const report = {
  dataset: 'PlantVillage test split (90 images, 30 classes)',
  date: new Date().toISOString(),
  model: 'CLIP ViT-B/32 zero-shot, centre crop',
  images: total,
  cropAccuracy: +(cropHit / total).toFixed(3),
  diseaseAccuracyWithTrueCrop: +(oracleHit / total).toFixed(3),
  pipelineAccuracy: +(fullHit / total).toFixed(3),
  lowCropConfidenceRate: +(review / total).toFixed(3),
  rows,
};
fs.writeFileSync('data/eval-report.json', JSON.stringify(report, null, 1));
console.log('\n', { images: total, cropAccuracy: report.cropAccuracy, disease: report.diseaseAccuracyWithTrueCrop, pipeline: report.pipelineAccuracy, lowConfidence: report.lowCropConfidenceRate });
