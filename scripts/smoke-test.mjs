// End-to-end check: boots a temporary server, classifies a photo, checks the
// duplicate rule, batch upload, counts and export.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = process.env.TEST_PORT || 3456;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leaffree-test-'));
const sample = process.argv[2] || 'testimg/banana_sigatoka1.jpg';

if (!fs.existsSync(sample)) {
  console.error(`Sample image not found: ${sample}`);
  process.exit(1);
}

const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ACCESS_CODE: '' },
  stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
}

try {
  let health;
  for (let i = 0; i < 60; i++) {
    try { health = await (await fetch(`${base}/api/health`)).json(); break; } catch { await sleep(500); }
  }
  check('health', Boolean(health?.ok));
  for (let i = 0; i < 60 && !health?.model?.ready; i++) {
    await sleep(500);
    health = await (await fetch(`${base}/api/health`)).json();
  }
  check('model ready', Boolean(health?.model?.ready), `${health?.model?.classes} classes`);

  const form = () => {
    const fd = new FormData();
    fd.append('image', new Blob([fs.readFileSync(sample)], { type: 'image/jpeg' }), path.basename(sample));
    return fd;
  };
  const first = await (await fetch(`${base}/api/classify`, { method: 'POST', body: form() })).json();
  check('classify saves a photo', Boolean(first.ok), first.ok ? `${first.record.cropName}/${first.record.diseaseName}` : first.reason);
  check('count is 1', first.counts?.total === 1, String(first.counts?.total));

  const second = await (await fetch(`${base}/api/classify`, { method: 'POST', body: form() })).json();
  check('same photo is skipped', Boolean(second.duplicate));
  const counts2 = await (await fetch(`${base}/api/counts`)).json();
  check('duplicate not counted', counts2.total === 1, String(counts2.total));

  const fd = new FormData();
  fd.append('images', new Blob([fs.readFileSync(sample)], { type: 'image/jpeg' }), 'batch.jpg');
  const up = await (await fetch(`${base}/api/upload`, { method: 'POST', body: fd })).json();
  check('batch job created', Boolean(up.jobId));
  let job;
  for (let i = 0; i < 80; i++) {
    job = await (await fetch(`${base}/api/jobs/${up.jobId}`)).json();
    if (job.status === 'done') break;
    await sleep(300);
  }
  check('batch finished', job?.status === 'done', `${job?.ok} ok / ${job?.duplicate} dup / ${job?.unprocessable} fail`);
  check('batch duplicate skipped', job?.duplicate === 1);

  const list = await (await fetch(`${base}/api/images?limit=10`)).json();
  check('image list', list.total === 1 && Boolean(list.items[0].thumb));

  const csv = await fetch(`${base}/api/export.csv`);
  const csvText = await csv.text();
  check('csv export', csv.ok && csvText.includes('crop_name') && csvText.split('\n').length >= 2);

  const zip = await fetch(`${base}/api/export.zip`);
  const zipBuf = Buffer.from(await zip.arrayBuffer());
  check('zip export', zip.ok && zipBuf.length > 1000 && zipBuf.subarray(0, 2).toString() === 'PK', `${zipBuf.length} bytes`);

  const patch = await (await fetch(`${base}/api/images/${first.record.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ crop: 'rice', disease: 'blast' }) })).json();
  check('label correction', patch.ok && patch.record.crop === 'rice' && patch.record.status === 'verified');
} catch (err) {
  console.error('Smoke test error:', err);
  failures++;
} finally {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
