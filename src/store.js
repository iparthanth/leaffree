import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const IMAGE_DIR = path.join(DATA_DIR, 'images');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const TMP_DIR = path.join(DATA_DIR, 'tmp');

fs.mkdirSync(IMAGE_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

let state = {
  version: 1,
  createdAt: new Date().toISOString(),
  images: {},
  lockedCrop: null,
};

if (fs.existsSync(STATE_FILE)) {
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) };
  } catch (err) {
    console.error('State file unreadable, starting fresh:', err.message);
  }
}

let saveTimer = null;
function saveNow() {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, STATE_FILE);
}
export function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { saveNow(); } catch (err) { console.error('State save failed:', err.message); }
  }, 250);
}

export function getState() { return state; }
export function listImages() { return Object.values(state.images); }

export function getImage(id) { return state.images[id] || null; }

export function addImage(record) {
  state.images[record.id] = record;
  save();
  return record;
}

export function updateImage(id, patch) {
  const rec = state.images[id];
  if (!rec) return null;
  Object.assign(rec, patch, { updatedAt: new Date().toISOString() });
  // An edit by the user is authoritative.
  if (patch.crop || patch.disease || patch.status === 'verified') rec.status = 'verified';
  save();
  return rec;
}

export function deleteImage(id) {
  const rec = state.images[id];
  if (!rec) return null;
  delete state.images[id];
  if (rec.file) {
    try { fs.unlinkSync(path.join(IMAGE_DIR, rec.file)); } catch { /* already gone */ }
  }
  save();
  return rec;
}

export function setLockedCrop(crop) {
  state.lockedCrop = crop || null;
  save();
}

export function newId() {
  return crypto.randomUUID();
}

export { DATA_DIR, IMAGE_DIR, TMP_DIR, STATE_FILE };
