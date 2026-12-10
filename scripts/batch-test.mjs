// Usage: node scripts/batch-test.mjs <server> <folder> [crop]
import fs from 'node:fs';
import path from 'node:path';

const [server = 'http://127.0.0.1:3100', folder, crop = ''] = process.argv.slice(2);
const files = fs.readdirSync(folder).filter((f) => /\.(jpe?g|png)$/i.test(f)).map((f) => path.join(folder, f));
console.log('files', files.length);
const fd = new FormData();
for (const f of files) fd.append('images', new Blob([fs.readFileSync(f)], { type: 'image/jpeg' }), path.basename(f));
if (crop) fd.append('crop', crop);
const started = Date.now();
const res = await fetch(`${server}/api/upload`, { method: 'POST', body: fd });
const { jobId, error } = await res.json();
if (!jobId) { console.log('upload failed', error); process.exit(1); }
let after = 0;
let last;
for (;;) {
  const r = await fetch(`${server}/api/jobs/${jobId}?after=${after}`);
  const job = await r.json();
  for (const item of job.results) {
    if (item.ok) console.log(`OK ${item.cropName}/${item.diseaseName} ${(item.diseaseScore * 100).toFixed(0)}% ${item.status} ${item.originalName}`);
    else console.log(`${item.duplicate ? 'DUP' : 'FAIL'} ${item.originalName}: ${item.reason}`);
  }
  after = job.nextIndex;
  last = job;
  if (job.status === 'done' || job.status === 'error') break;
  await new Promise((r) => setTimeout(r, 600));
}
const elapsed = (Date.now() - started) / 1000;
console.log(`\n${last.total} files in ${elapsed.toFixed(1)}s = ${(last.total / elapsed).toFixed(2)}/s; ok=${last.ok} dup=${last.duplicate} fail=${last.unprocessable} status=${last.status}`);
