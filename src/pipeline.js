import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { analyseImage, dHash, hamming } from './quality.js';
import { init, embedImage, leafProbability, predictCrops, predictDiseases, getCrop } from './classifier.js';
import { initTrained, predictTrained, trainedHasCrop } from './trained.js';
import { listImages, addImage, newId, IMAGE_DIR, DATA_DIR } from './store.js';

// Thresholds are deliberately conservative. A weak result is marked
// "needs review" and never silently counted as a correct disease.
export const THRESHOLDS = {
  leaf: Number(process.env.THRESHOLD_LEAF || 0.28),
  cropScore: Number(process.env.THRESHOLD_CROP || 0.48),
  cropMargin: Number(process.env.THRESHOLD_CROP_MARGIN || 0.15),
  diseaseScore: Number(process.env.THRESHOLD_DISEASE || 0.32),
  diseaseMargin: Number(process.env.THRESHOLD_DISEASE_MARGIN || 0.08),
  trainedScore: Number(process.env.THRESHOLD_TRAINED || 0.45),
  trainedAuto: Number(process.env.THRESHOLD_TRAINED_AUTO || 0.75),
  trainedMargin: Number(process.env.THRESHOLD_TRAINED_MARGIN || 0.12),
};

const FAILED_DIR = path.join(DATA_DIR, 'failed');
fs.mkdirSync(FAILED_DIR, { recursive: true });

// Fast index for duplicate checks.
const index = {
  sha: new Set(),
  hashes: [],
};
for (const rec of listImages()) {
  if (rec.sha) index.sha.add(rec.sha);
  if (rec.dhash) index.hashes.push({ id: rec.id, dhash: rec.dhash });
}

export function registerRecord(rec) {
  if (rec.sha) index.sha.add(rec.sha);
  if (rec.dhash) index.hashes.push({ id: rec.id, dhash: rec.dhash });
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function findDuplicate(sha, hash) {
  if (index.sha.has(sha)) return { kind: 'exact' };
  // Only near-identical images (hamming <= 2 of 64 bits) are duplicates.
  // Two different photos of the same disease stay separate.
  for (const entry of index.hashes) {
    if (hamming(hash, entry.dhash) <= 2) return { kind: 'near', id: entry.id };
  }
  return null;
}

async function saveFailurePreview(filePath, id) {
  try {
    const name = `failed-${id}.jpg`;
    await sharp(filePath, { failOn: 'none' })
      .rotate()
      .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(path.join(FAILED_DIR, name));
    return `/api/failed/${name}`;
  } catch {
    return null;
  }
}

function safeName(text) {
  return String(text).replace(/[^a-zA-Z0-9-_ ]/g, '').replace(/\s+/g, '_').slice(0, 60);
}

export async function processFile({ filePath, originalName = 'photo.jpg', lockedCrop = null }) {
  await Promise.all([init(), initTrained()]);
  const id = newId();
  const buffer = fs.readFileSync(filePath);
  const bytes = buffer.length;

  const quality = await analyseImage(filePath);
  if (!quality.ok) {
    const preview = await saveFailurePreview(filePath, id);
    return { ok: false, unprocessable: true, id, originalName, reason: quality.reason, preview, width: quality.width, height: quality.height };
  }

  const sha = sha256(buffer);
  const hash = await dHash(filePath);
  const duplicate = findDuplicate(sha, hash);
  if (duplicate) {
    return {
      ok: false,
      duplicate: true,
      id,
      originalName,
      reason: 'This photo is the same as one already counted. It was not counted again.',
      matchedId: duplicate.id || null,
      kind: duplicate.kind,
    };
  }

  // 1) Trained classifier first. It is small, fast and accurate for the
  // classes it was trained on. 2) CLIP zero-shot for the rest, marked for
  // review because it is a weaker model.
  let decision = null;
  let source = 'zero-shot';
  let leafScore = null;
  const trainedFilter = lockedCrop && trainedHasCrop(lockedCrop) ? lockedCrop : null;
  const trained = await predictTrained(quality.workBuffer, trainedFilter);
  if (trained && trained.score >= THRESHOLDS.trainedScore) {
    const crop = getCrop(trained.crop);
    const disease = crop?.diseases.find((d) => d.id === trained.disease);
    if (crop && disease && (!lockedCrop || crop.id === lockedCrop)) {
      const strong = trained.score >= THRESHOLDS.trainedAuto && trained.margin >= THRESHOLDS.trainedMargin;
      decision = {
        cropId: crop.id,
        diseaseId: disease.id,
        cropScore: trained.score,
        diseaseScore: trained.score,
        status: strong ? 'auto' : 'review',
        cropCandidates: trained.candidates.map((c) => ({ cropId: c.crop, cropName: getCrop(c.crop)?.name || c.crop, score: c.score })),
        diseaseCandidates: trained.candidates.map((c) => ({ diseaseId: c.disease, diseaseName: getCrop(c.crop)?.diseases.find((d) => d.id === c.disease)?.name || c.disease, score: c.score })),
        source: 'trained',
      };
      source = 'trained';
    }
  }

  if (!decision) {
    let embedding;
    try {
      embedding = await embedImage(quality.workBuffer);
    } catch (err) {
      return { ok: false, unprocessable: true, id, originalName, reason: 'The model could not read this image. Try a different photo.', preview: await saveFailurePreview(filePath, id) };
    }

    const leaf = leafProbability(embedding.vec);
    leafScore = leaf.probability;
    if (leaf.probability < THRESHOLDS.leaf) {
      return {
        ok: false,
        unprocessable: true,
        id,
        originalName,
        reason: 'No clear leaf is visible in the centre of this photo. Point the camera at one leaf and fill the frame, then retake it.',
        preview: await saveFailurePreview(filePath, id),
        leafScore: leaf.probability,
      };
    }

    const cropCandidates = predictCrops(embedding.vec, 4);
    let cropId = lockedCrop && getCrop(lockedCrop) ? lockedCrop : null;
    let cropStatus = 'locked';
    if (!cropId) {
      const [first, second] = cropCandidates;
      const margin = second ? first.score - second.score : 1;
      if (first.score >= THRESHOLDS.cropScore && margin >= THRESHOLDS.cropMargin) {
        cropId = first.cropId;
        cropStatus = 'auto';
      } else {
        cropId = first.cropId;
        cropStatus = 'review';
      }
    }

    const diseaseCandidates = predictDiseases(embedding.vec, cropId, 4);
    const [d0, d1] = diseaseCandidates;
    const dMargin = d1 ? d0.score - d1.score : 1;
    const diseaseStrong = d0.score >= THRESHOLDS.diseaseScore && dMargin >= THRESHOLDS.diseaseMargin;
    decision = {
      cropId,
      diseaseId: d0.diseaseId,
      cropScore: cropCandidates[0].score,
      diseaseScore: d0.score,
      status: cropStatus === 'review' || !diseaseStrong ? 'review' : 'auto',
      cropCandidates,
      diseaseCandidates,
      source: 'zero-shot',
    };
  }

  const { cropId, diseaseId, status } = decision;
  const crop = getCrop(cropId);
  const disease = crop.diseases.find((d) => d.id === diseaseId);

  // Store a clean, rotation-fixed copy.
  const filename = `${id}.jpg`;
  await sharp(quality.workBuffer).rotate().jpeg({ quality: 92 }).toFile(path.join(IMAGE_DIR, filename));

  const createdAt = new Date().toISOString();
  const record = {
    id,
    file: filename,
    originalName,
    crop: cropId,
    cropName: crop.name,
    disease: disease.id,
    diseaseName: disease.name,
    cropScore: Number(decision.cropScore.toFixed(4)),
    diseaseScore: Number(decision.diseaseScore.toFixed(4)),
    cropCandidates: decision.cropCandidates,
    diseaseCandidates: decision.diseaseCandidates,
    status,
    cropStatus: lockedCrop ? 'locked' : status === 'auto' ? 'auto' : 'review',
    source: decision.source,
    leafScore: leafScore == null ? null : Number(leafScore.toFixed(3)),
    flags: quality.flags,
    journalIssues: quality.journalIssues,
    width: quality.width,
    height: quality.height,
    blur: quality.blur,
    bytes,
    sha,
    dhash: hash,
    createdAt,
  };
  addImage(record);
  registerRecord(record);
  return { ok: true, record };
}

// Live counts grouped by crop and disease.
export function buildCounts() {
  const images = listImages();
  const byCrop = new Map();
  let journalReady = 0;
  let review = 0;
  for (const rec of images) {
    if (!byCrop.has(rec.crop)) byCrop.set(rec.crop, { cropId: rec.crop, cropName: rec.cropName, total: 0, verified: 0, review: 0, journalReady: 0, diseases: new Map() });
    const c = byCrop.get(rec.crop);
    c.total++;
    if (rec.status === 'verified') c.verified++;
    else if (rec.status === 'review') { c.review++; review++; }
    const ready = (rec.journalIssues || []).length === 0;
    if (ready) { c.journalReady++; journalReady++; }
    if (!c.diseases.has(rec.disease)) c.diseases.set(rec.disease, { diseaseId: rec.disease, diseaseName: rec.diseaseName, total: 0, verified: 0, review: 0 });
    const d = c.diseases.get(rec.disease);
    d.total++;
    if (rec.status === 'verified') d.verified++;
    else if (rec.status === 'review') d.review++;
  }
  return {
    total: images.length,
    journalReady,
    review,
    crops: [...byCrop.values()]
      .map((c) => ({ ...c, diseases: [...c.diseases.values()].sort((a, b) => b.total - a.total) }))
      .sort((a, b) => b.total - a.total),
  };
}
