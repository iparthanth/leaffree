import fs from 'node:fs';
import { processFile } from './pipeline.js';

// In-memory batch queue. One worker keeps CPU use predictable on small
// servers (Render free has 0.1 CPU). A 1,000 photo batch is reported with a
// live count and an ETA instead of a stalled request.
const jobs = new Map();
let queue = Promise.resolve();

export function createJob({ files, lockedCrop }) {
  const job = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    total: files.length,
    done: 0,
    ok: 0,
    duplicate: 0,
    unprocessable: 0,
    status: 'queued',
    startedAt: null,
    finishedAt: null,
    results: [],
    lockedCrop: lockedCrop || null,
  };
  jobs.set(job.id, job);
  queue = queue.then(() => runJob(job, files)).catch((err) => {
    job.status = 'error';
    job.error = err.message;
    console.error('Job failed:', err);
  });
  return job;
}

async function runJob(job, files) {
  job.status = 'running';
  job.startedAt = Date.now();
  for (const file of files) {
    try {
      const result = await processFile({ filePath: file.path, originalName: file.originalname, lockedCrop: job.lockedCrop });
      if (result.ok) {
        job.ok++;
        job.results.push({ ok: true, ...summarise(result.record) });
      } else if (result.duplicate) {
        job.duplicate++;
        job.results.push({ ok: false, duplicate: true, id: result.id, originalName: result.originalName, reason: result.reason });
      } else {
        job.unprocessable++;
        job.results.push({ ok: false, unprocessable: true, id: result.id, originalName: result.originalName, reason: result.reason, preview: result.preview });
      }
    } catch (err) {
      job.unprocessable++;
      job.results.push({ ok: false, unprocessable: true, id: null, originalName: file.originalname, reason: `Could not process this file: ${err.message}` });
    } finally {
      job.done++;
      try { fs.unlinkSync(file.path); } catch { /* temp file clean-up */ }
    }
  }
  job.status = 'done';
  job.finishedAt = Date.now();
}

function summarise(rec) {
  return {
    ok: true,
    id: rec.id,
    originalName: rec.originalName,
    crop: rec.crop,
    cropName: rec.cropName,
    disease: rec.disease,
    diseaseName: rec.diseaseName,
    cropScore: rec.cropScore,
    diseaseScore: rec.diseaseScore,
    status: rec.status,
    flags: rec.flags,
    journalIssues: rec.journalIssues,
    thumb: `/api/images/${rec.id}/thumb`,
    width: rec.width,
    height: rec.height,
  };
}

export function getJob(id) {
  const job = jobs.get(id);
  if (!job) return null;
  return job;
}

export function jobView(job, after = 0) {
  const elapsed = (job.finishedAt || Date.now()) - (job.startedAt || Date.now());
  const rate = job.done ? job.done / Math.max(elapsed, 1) : 0;
  const remaining = job.total - job.done;
  return {
    id: job.id,
    total: job.total,
    done: job.done,
    ok: job.ok,
    duplicate: job.duplicate,
    unprocessable: job.unprocessable,
    status: job.status,
    error: job.error || null,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    elapsedMs: elapsed,
    etaMs: rate > 0 ? Math.round(remaining / rate) : null,
    results: job.results.slice(after),
    nextIndex: job.results.length,
  };
}
