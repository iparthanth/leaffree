import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { CROPS, buildTaxonomy } from './src/taxonomy.js';
import { init, status as modelStatus, embedImage, leafProbability, predictCrops } from './src/classifier.js';
import { initTrained, trainedStatus } from './src/trained.js';
import { processFile, buildCounts, THRESHOLDS } from './src/pipeline.js';
import { predictTrained } from './src/trained.js';
import { getCrop } from './src/classifier.js';
import { listImages, getImage, updateImage, deleteImage, setLockedCrop, getState, DATA_DIR, IMAGE_DIR, TMP_DIR } from './src/store.js';
import { createJob, getJob, jobView } from './src/jobs.js';

const PORT = process.env.PORT || 3000;
const ACCESS_CODE = process.env.ACCESS_CODE || '';
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(TMP_DIR, { recursive: true });
      cb(null, TMP_DIR);
    },
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname || '').slice(0, 8)}`),
  }),
  limits: { fileSize: 30 * 1024 * 1024, files: 3000 },
});

// Optional shared access code. Set ACCESS_CODE in Render to keep the
// collection private. Leave it empty for an open instance.
function authorized(req) {
  if (!ACCESS_CODE) return true;
  return req.get('x-access-code') === ACCESS_CODE || req.query.code === ACCESS_CODE;
}
app.use('/api', (req, res, next) => {
  if (req.path === '/login' || req.path === '/health') return next();
  if (authorized(req)) return next();
  res.status(401).json({ error: 'Access code needed', codeRequired: true });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()), model: modelStatus(), accessCodeRequired: Boolean(ACCESS_CODE) });
});

app.post('/api/login', (req, res) => {
  if (!ACCESS_CODE) return res.json({ ok: true });
  if (req.body?.code === ACCESS_CODE) return res.json({ ok: true });
  res.status(401).json({ ok: false, error: 'Wrong access code' });
});

app.get('/api/model', (req, res) => res.json({ ...modelStatus(), trained: trainedStatus(), thresholds: THRESHOLDS }));

app.get('/api/taxonomy', (req, res) => {
  const { crops } = buildTaxonomy();
  res.json({
    crops: crops.map((c) => ({
      id: c.id,
      name: c.name,
      aliases: c.aliases,
      diseases: c.diseases.map((d) => ({ id: d.id, name: d.name })),
    })),
    totals: { crops: crops.length, classes: crops.reduce((n, c) => n + c.diseases.length, 0) },
  });
});

app.get('/api/counts', (req, res) => res.json(buildCounts()));

// Live crop scan for the camera. No image is stored.
app.post('/api/scan', upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image received' });
  try {
    const buffer = fs.readFileSync(req.file.path);
    const trained = await predictTrained(buffer);
    let crops = null;
    let leaf = 1;
    if (trained && trained.score >= 0.5) {
      const byCrop = new Map();
      for (const c of trained.candidates) {
        byCrop.set(c.crop, (byCrop.get(c.crop) || 0) + c.score);
      }
      crops = [...byCrop.entries()]
        .map(([cropId, score]) => ({ cropId, cropName: getCrop(cropId)?.name || cropId, score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
      crops.forEach((c) => { c.score = Math.min(0.99, c.score); });
    } else {
      const { vec } = await embedImage(buffer);
      leaf = leafProbability(vec).probability;
      crops = predictCrops(vec, 4);
    }
    res.json({ ok: true, leaf, crops, locked: getState().lockedCrop });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    fs.unlink(req.file.path, () => {});
  }
});

// One photo: classify, save, count.
app.post('/api/classify', upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image received' });
  try {
    const result = await processFile({
      filePath: req.file.path,
      originalName: req.file.originalname,
      lockedCrop: req.body?.crop || null,
    });
    if (result.ok) {
      result.record.thumb = `/api/images/${result.record.id}/thumb`;
      return res.json({ ...result, counts: buildCounts() });
    }
    res.status(422).json({ ...result, counts: buildCounts() });
  } catch (err) {
    console.error('classify failed', err);
    res.status(500).json({ error: err.message });
  } finally {
    fs.unlink(req.file.path, () => {});
  }
});

// Many photos: queue, then poll /api/jobs/:id.
app.post('/api/upload', upload.array('images', 3000), async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'No images received' });
  await init();
  const job = createJob({ files, lockedCrop: req.body?.crop || null });
  res.json({ jobId: job.id, total: job.total });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  const after = Number(req.query.after || 0);
  res.json(jobView(job, Number.isFinite(after) ? after : 0));
});

app.get('/api/images', (req, res) => {
  const { crop, disease, status, journal, limit = '100', offset = '0' } = req.query;
  let items = listImages();
  if (crop) items = items.filter((r) => r.crop === crop);
  if (disease) items = items.filter((r) => r.disease === disease);
  if (status) items = items.filter((r) => r.status === status);
  if (journal === '1') items = items.filter((r) => (r.journalIssues || []).length > 0);
  items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const total = items.length;
  const start = Math.max(0, Number(offset) || 0);
  const end = start + Math.min(500, Math.max(1, Number(limit) || 100));
  res.json({
    total,
    items: items.slice(start, end).map((r) => ({ ...r, thumb: `/api/images/${r.id}/thumb`, full: `/api/images/${r.id}/full` })),
  });
});

app.get('/api/images/:id', (req, res) => {
  const rec = getImage(req.params.id);
  if (!rec) return res.status(404).json({ error: 'Not found' });
  res.json({ record: { ...rec, thumb: `/api/images/${rec.id}/thumb`, full: `/api/images/${rec.id}/full` } });
});

app.patch('/api/images/:id', (req, res) => {
  const { crop, disease } = req.body || {};
  const rec = getImage(req.params.id);
  if (!rec) return res.status(404).json({ error: 'Not found' });
  const patch = {};
  if (crop) {
    const cropDef = CROPS.find((c) => c.id === crop);
    if (!cropDef) return res.status(400).json({ error: 'Unknown crop' });
    patch.crop = cropDef.id;
    patch.cropName = cropDef.name;
    if (disease) {
      const known = cropDef.diseases.find(([id]) => id === disease);
      if (!known) return res.status(400).json({ error: 'Unknown disease for this crop' });
      patch.disease = known[0];
      patch.diseaseName = known[1];
    } else if (rec.crop !== cropDef.id) {
      patch.disease = 'healthy';
      patch.diseaseName = 'Healthy';
    }
  } else if (disease) {
    const cropDef = CROPS.find((c) => c.id === rec.crop);
    const known = cropDef?.diseases.find(([id]) => id === disease);
    if (!known) return res.status(400).json({ error: 'Unknown disease for this crop' });
    patch.disease = known[0];
    patch.diseaseName = known[1];
  }
  patch.status = 'verified';
  const updated = updateImage(req.params.id, patch);
  res.json({ ok: true, record: updated, counts: buildCounts() });
});

app.delete('/api/images/:id', (req, res) => {
  const rec = deleteImage(req.params.id);
  if (!rec) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true, counts: buildCounts() });
});

app.post('/api/lock', (req, res) => {
  const crop = req.body?.crop || null;
  if (crop && !CROPS.some((c) => c.id === crop)) return res.status(400).json({ error: 'Unknown crop' });
  setLockedCrop(crop);
  res.json({ ok: true, locked: crop });
});

const thumbCache = new Map();
app.get('/api/images/:id/thumb', async (req, res) => {
  const rec = getImage(req.params.id);
  if (!rec) return res.status(404).end();
  const key = `${rec.id}-${rec.status}-${rec.disease}`;
  let buf = thumbCache.get(key);
  if (!buf) {
    try {
      buf = await sharp(path.join(IMAGE_DIR, rec.file)).resize(480, 480, { fit: 'inside' }).jpeg({ quality: 78 }).toBuffer();
    } catch { return res.status(404).end(); }
    if (thumbCache.size > 800) thumbCache.clear();
    thumbCache.set(key, buf);
  }
  res.set('Cache-Control', 'public, max-age=86400').type('image/jpeg').send(buf);
});

app.get('/api/images/:id/full', (req, res) => {
  const rec = getImage(req.params.id);
  if (!rec) return res.status(404).end();
  res.sendFile(path.join(IMAGE_DIR, rec.file));
});

app.get('/api/failed/:name', (req, res) => {
  const name = path.basename(req.params.name);
  res.sendFile(path.join(DATA_DIR, 'failed', name));
});

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvFor(items) {
  const head = ['id', 'crop', 'crop_name', 'disease', 'disease_name', 'status', 'crop_confidence', 'disease_confidence', 'leaf_confidence', 'flags', 'journal_issues', 'width', 'height', 'blur', 'created_at', 'original_name', 'sha256'];
  const rows = items.map((r) => [r.id, r.crop, r.cropName, r.disease, r.diseaseName, r.status, r.cropScore, r.diseaseScore, r.leafScore, (r.flags || []).join(' '), (r.journalIssues || []).join(' '), r.width, r.height, r.blur, r.createdAt, r.originalName, r.sha].map(csvEscape).join(','));
  return head.join(',') + '\n' + rows.join('\n') + '\n';
}

app.get('/api/export.csv', (req, res) => {
  const items = listImages().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  res.set('Content-Disposition', 'attachment; filename="leaffree-collection.csv"').type('text/csv').send(csvFor(items));
});

// Journal-style folder export: <crop>/<disease>/<file>.jpg + CSV + manifest.
app.get('/api/export.zip', (req, res) => {
  const items = listImages().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (!items.length) return res.status(400).json({ error: 'The collection is empty' });
  res.set('Content-Disposition', 'attachment; filename="leaffree-export.zip"').type('application/zip');
  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err) => { console.error(err); res.destroy(err); });
  archive.pipe(res);
  let n = 0;
  for (const rec of items) {
    const file = path.join(IMAGE_DIR, rec.file);
    if (!fs.existsSync(file)) continue;
    const folder = `Leaffree/${rec.cropName}/${rec.diseaseName}`;
    const name = `${String(++n).padStart(4, '0')}_${rec.crop}_${rec.disease}_${rec.id.slice(0, 8)}.jpg`;
    archive.file(file, { name: `${folder}/${name}` });
  }
  archive.append(csvFor(items), { name: 'Leaffree/annotations.csv' });
  archive.append(JSON.stringify({ generatedAt: new Date().toISOString(), app: 'LeafFree', total: items.length, model: modelStatus(), images: items }, null, 1), { name: 'Leaffree/manifest.json' });
  archive.append(
    `LeafFree export\n\nFolders: crop / predicted disease.\nannotations.csv lists every photo with confidence and quality flags.\nStatus "auto" means the model was confident. "review" means a human should check it.\n"verified" means a person confirmed or corrected the label.\n`,
    { name: 'Leaffree/README.txt' },
  );
  archive.finalize();
});

app.use(express.static(path.join(process.cwd(), 'public'), { maxAge: '1h' }));
app.get('*', (req, res) => res.sendFile(path.join(process.cwd(), 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'A file is larger than 30 MB.' });
  if (err?.code === 'LIMIT_FILE_COUNT') return res.status(413).json({ error: 'Too many files in one upload.' });
  console.error(err);
  res.status(500).json({ error: err.message || 'Server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`LeafFree listening on ${PORT}`);
  Promise.all([init(), initTrained()])
    .then(() => console.log('Model warm-up complete'))
    .catch((err) => console.error('Model warm-up failed:', err.message));
});
