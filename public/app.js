'use strict';

// ---------- state ----------
const state = {
  code: localStorage.getItem('leaffree-code') || '',
  taxonomy: null,
  counts: null,
  lockedCrop: localStorage.getItem('leaffree-crop') || '',
  autoScan: localStorage.getItem('leaffree-autoscan') !== 'off',
  stream: null,
  scanTimer: null,
  scanning: false,
  scanHits: 0,
  busy: false,
  files: [],
  jobRunning: false,
  galleryOffset: 0,
  galleryTotal: 0,
  filters: { crop: '', disease: '', status: '', journal: false },
  countsTimer: null,
  lastResult: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function asset(url) {
  if (!state.code || !url) return url;
  return url + (url.includes('?') ? '&' : '?') + 'code=' + encodeURIComponent(state.code);
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function pct(n) { return Math.round((n || 0) * 100); }

function toast(message, ms = 2600) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), ms);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.code) headers['x-access-code'] = state.code;
  if (options.body && !(options.body instanceof FormData)) headers['content-type'] = 'application/json';
  const res = await fetch(path, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch { data = {}; }
  if (res.status === 401 && path !== '/api/login') {
    showLogin();
    throw new Error('Access code needed');
  }
  return { status: res.status, ok: res.ok, data };
}

// ---------- login ----------
function showLogin() {
  $('#login').classList.remove('hidden');
  setTimeout(() => $('#loginCode')?.focus(), 60);
}
function hideLogin() { $('#login').classList.add('hidden'); }

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('#loginCode').value.trim();
  const { ok } = await api('/api/login', { method: 'POST', body: JSON.stringify({ code }) });
  if (ok) {
    state.code = code;
    localStorage.setItem('leaffree-code', code);
    hideLogin();
    boot();
  } else {
    toast('Wrong access code');
  }
});

// ---------- tabs ----------
$$('.tab').forEach((tab) => tab.addEventListener('click', () => switchView(tab.dataset.view)));
function switchView(name) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  localStorage.setItem('leaffree-view', name);
  if (name === 'camera') refreshCounts();
  if (name === 'collection') { refreshCounts(); loadGallery(true); }
  if (name === 'guide') renderGuide();
}

// ---------- boot ----------
async function boot() {
  const health = await api('/api/health').catch(() => null);
  if (health?.data?.accessCodeRequired && !state.code) { showLogin(); return; }
  hideLogin();
  setModelPill(health?.data?.model);
  updateExportLinks();
  await loadTaxonomy();
  await refreshCounts();
  syncCropUi();
  setInterval(pollModel, 15000);
  state.countsTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && !state.busy) refreshCounts();
  }, 8000);
  const savedView = localStorage.getItem('leaffree-view');
  if (savedView && savedView !== 'camera') switchView(savedView);
}

$('#wakeBtn').addEventListener('click', async () => {
  toast('Waking the server…');
  await api('/api/health').catch(() => {});
  pollModel();
});

function setModelPill(model) {
  const pill = $('#modelPill');
  if (!model) { pill.textContent = 'Model: offline'; pill.className = 'pill'; return; }
  if (model.ready) {
    pill.textContent = `Model ready · ${model.classes} classes`;
    pill.className = 'pill';
  } else if (model.error) {
    pill.textContent = 'Model error';
    pill.className = 'pill bad';
  } else {
    pill.textContent = 'Model loading…';
    pill.className = 'pill warn';
  }
}

async function pollModel() {
  const { data } = await api('/api/model').catch(() => ({ data: null }));
  if (!data) return;
  setModelPill(data);
  state.model = data;
  if (data.ready) {
    $('#wakeBtn').classList.add('hidden');
    const info = $('#modelInfo');
    if (info) {
      const trained = data.trained || {};
      info.innerHTML = `
        <div><b>${data.crops}</b><span>crops in taxonomy</span></div>
        <div><b>${data.classes}</b><span>zero-shot classes</span></div>
        <div><b>${trained.available ? trained.classes : 0}</b><span>trained classes</span></div>
        <div><b>${trained.available ? trained.crops : 0}</b><span>trained crops</span></div>`;
      const note = $('#accuracyNote');
      if (note) {
        const m = trained.metrics;
        let line = `The trained classifier covers <b>${trained.crops} crops and ${trained.classes} classes</b>.`;
        if (m) line += ` On held-out PlantVillage test photos it reached <b>${pct(m.cropAccuracy)}% crop</b> and <b>${pct(m.diseaseAccuracy)}% class</b> accuracy.`;
        else if (trained.valAccuracy != null) line += ` Its validation accuracy was <b>${pct(trained.valAccuracy)}%</b>.`;
        line += ' All other classes use zero-shot CLIP and are marked for review. Field photos are harder than test photos, so always check a low-confidence result.';
        note.innerHTML = trained.available ? line : 'The trained classifier is not installed. All classes use zero-shot CLIP and are marked for review.';
      }
    }
  }
}

// ---------- taxonomy ----------
async function loadTaxonomy() {
  const { data } = await api('/api/taxonomy');
  state.taxonomy = data;
  const cropOptions = data.crops.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const locked = $('#lockedCropSelect');
  locked.innerHTML = `<option value="">Crop: Auto</option>${cropOptions}`;
  $('#uploadCrop').innerHTML = `<option value="">Auto-detect crop</option>${cropOptions}`;
  $('#filterCrop').innerHTML = `<option value="">All crops</option>${cropOptions}`;
  $('#classIntro').textContent = `${data.totals.crops} crops and ${data.totals.classes} classes, including a healthy class for every crop.`;
  $('#classList').innerHTML = data.crops.map((c) => `<p><b>${escapeHtml(c.name)}</b> — ${c.diseases.map((d) => escapeHtml(d.name)).join(', ')}</p>`).join('');
}

function syncCropUi() {
  $('#lockedCropSelect').value = state.lockedCrop || '';
  const chip = $('#cropChip');
  if (state.lockedCrop) {
    const crop = state.taxonomy?.crops.find((c) => c.id === state.lockedCrop);
    chip.textContent = `🔒 ${crop?.name || state.lockedCrop}`;
    chip.className = 'crop-chip locked';
    $('#countScope').textContent = crop?.name || state.lockedCrop;
  } else {
    chip.textContent = 'Scan crop';
    chip.className = 'crop-chip idle';
    $('#countScope').textContent = 'All crops';
  }
}

async function setCropLock(cropId) {
  state.lockedCrop = cropId || '';
  localStorage.setItem('leaffree-crop', state.lockedCrop);
  syncCropUi();
  await api('/api/lock', { method: 'POST', body: JSON.stringify({ crop: cropId || null }) });
  refreshCounts();
  toast(state.lockedCrop ? 'Crop locked. New photos count here.' : 'Crop lock removed.');
}

$('#lockedCropSelect').addEventListener('change', (e) => setCropLock(e.target.value));
$('#cropChip').addEventListener('click', openCropPicker);

function openCropPicker() {
  const crops = state.taxonomy?.crops || [];
  openModal(`
    <h3>Which crop are you photographing?</h3>
    <p class="muted small">Locking the crop makes detection quicker and stops a similar-looking leaf from being confused.</p>
    <input id="cropSearch" placeholder="Search crops" style="width:100%;padding:11px;border:1px solid var(--line);border-radius:10px;margin:10px 0" />
    <div id="cropPicker" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:50vh;overflow:auto">
      <button class="btn ghost" data-crop="">Auto-detect</button>
      ${crops.map((c) => `<button class="btn ghost" data-crop="${c.id}">${escapeHtml(c.name)}</button>`).join('')}
    </div>`);
  $('#cropPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-crop]');
    if (!btn) return;
    setCropLock(btn.dataset.crop);
    closeModal();
  });
  const search = $('#cropSearch');
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    $$('#cropPicker [data-crop]').forEach((b) => {
      b.style.display = !q || b.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  });
  search.focus();
}

// ---------- counts ----------
async function refreshCounts() {
  const { data } = await api('/api/counts').catch(() => ({ data: null }));
  if (!data) return;
  state.counts = data;
  $('#sideTotal').textContent = data.total;
  $('#sideReady').textContent = data.journalReady;
  $('#sideReview').textContent = data.review;
  $('#camTotal').textContent = data.total;
  $('#camReview').textContent = data.review;
  $('#collectionSummary').textContent = data.total
    ? `${data.total} photos · ${data.journalReady} journal ready · ${data.review} need review`
    : 'No photos yet. Upload a batch or use the camera.';
  renderLiveCounts();
  renderCountTable();
}

function renderLiveCounts() {
  const box = $('#liveCounts');
  const data = state.counts;
  if (!data || !data.total) {
    box.className = 'live-counts empty';
    box.textContent = 'No photos yet.';
    return;
  }
  box.className = 'live-counts';
  let rows = [];
  if (state.lockedCrop) {
    const crop = data.crops.find((c) => c.cropId === state.lockedCrop);
    const tax = state.taxonomy?.crops.find((c) => c.id === state.lockedCrop);
    const counts = new Map((crop?.diseases || []).map((d) => [d.diseaseId, d]));
    rows = (tax?.diseases || []).map((d) => {
      const hit = counts.get(d.id);
      return { name: d.name, total: hit?.total || 0, review: hit?.review || 0 };
    });
  } else {
    rows = data.crops.map((c) => ({ name: c.cropName, total: c.total, review: c.review }));
  }
  const max = Math.max(1, ...rows.map((r) => r.total));
  rows.sort((a, b) => b.total - a.total);
  box.innerHTML = rows.map((r) => `
    <div class="count-row ${r.review && r.review === r.total ? 'review' : ''}">
      <span class="name">${escapeHtml(r.name)}</span>
      <span class="num">${r.total}${r.review ? ` <span class="tag warn" style="font-size:9px">${r.review} review</span>` : ''}</span>
      <span class="bar"><i style="width:${Math.round((r.total / max) * 100)}%"></i></span>
    </div>`).join('');
}

function renderCountTable() {
  const box = $('#countTable');
  if (!state.counts || !state.counts.total) { box.innerHTML = ''; return; }
  box.innerHTML = state.counts.crops.map((c) => `
    <div class="crop-block">
      <h4>${escapeHtml(c.cropName)} <span>${c.total}</span></h4>
      <ul>${c.diseases.map((d) => `<li><span>${escapeHtml(d.diseaseName)}</span><b>${d.total}</b></li>`).join('')}</ul>
    </div>`).join('');
}

// ---------- camera ----------
$('#startCam').addEventListener('click', startCamera);
$('#shutter').addEventListener('click', () => { if (state.stream) capturePhoto(); else $('#camFile').click(); });

async function startCamera() {
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    $('#video').srcObject = state.stream;
    $('#camPlaceholder').classList.add('hidden');
    $('#scanState').textContent = state.autoScan ? 'Scanning crop…' : 'Auto-scan off';
    if (state.autoScan) startScanLoop();
  } catch (err) {
    toast('Camera unavailable. Use "Use a photo" instead.');
    $('#scanState').textContent = 'Camera blocked';
  }
}

function stopCamera() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  $('#camPlaceholder').classList.remove('hidden');
  $('#scanState').textContent = 'Camera off';
}

function startScanLoop() {
  clearInterval(state.scanTimer);
  if (!state.autoScan) return;
  state.scanTimer = setInterval(scanFrame, 3000);
  scanFrame();
}

$('#scanToggle').addEventListener('click', () => {
  state.autoScan = !state.autoScan;
  localStorage.setItem('leaffree-autoscan', state.autoScan ? 'on' : 'off');
  $('#scanToggle').textContent = `Auto-scan crop: ${state.autoScan ? 'on' : 'off'}`;
  if (state.autoScan) startScanLoop(); else clearInterval(state.scanTimer);
  $('#scanState').textContent = state.autoScan ? 'Scanning crop…' : 'Auto-scan off';
});

async function scanFrame() {
  if (!state.stream || !state.autoScan || state.scanning || state.busy) return;
  if (!$('#view-camera').classList.contains('active')) return;
  if (state.lockedCrop) { $('#scanState').textContent = 'Crop locked'; return; }
  state.scanning = true;
  try {
    const blob = await grabFrame(448);
    const fd = new FormData();
    fd.append('image', blob, 'scan.jpg');
    const { data } = await api('/api/scan', { method: 'POST', body: fd });
    if (!data?.ok) return;
    const top = data.crops?.[0];
    if (!top) return;
    $('#scanState').textContent = `${top.cropName} ${pct(top.score)}% · hold steady`;
    if (top.score >= 0.6) {
      state.scanHits++;
      if (state.scanHits >= 2) {
        state.scanHits = 0;
        await setCropLock(top.cropId);
        $('#scanState').textContent = `Locked: ${top.cropName}`;
      }
    } else {
      state.scanHits = 0;
    }
  } catch { /* a missed scan is harmless */ }
  finally { state.scanning = false; }
}

async function grabFrame(maxSize = 1920) {
  const video = $('#video');
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const scale = Math.min(1, maxSize / Math.max(vw, vh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92));
}

async function capturePhoto() {
  if (state.busy) return;
  state.busy = true;
  $('#shutter').disabled = true;
  try {
    const blob = await grabFrame(1920);
    await classifyBlob(blob, 'capture.jpg');
  } finally {
    state.busy = false;
    $('#shutter').disabled = false;
  }
}

async function classifyBlob(blob, name) {
  const fd = new FormData();
  fd.append('image', blob, name);
  if (state.lockedCrop) fd.append('crop', state.lockedCrop);
  const { status, data } = await api('/api/classify', { method: 'POST', body: fd }).catch(() => ({ status: 0, data: null }));
  if (status === 0) { toast('Network error. Try again.'); return; }
  if (data?.counts) {
    state.counts = data.counts;
    $('#sideTotal').textContent = data.counts.total;
    $('#sideReady').textContent = data.counts.journalReady;
    $('#sideReview').textContent = data.counts.review;
    $('#camTotal').textContent = data.counts.total;
    $('#camReview').textContent = data.counts.review;
    renderLiveCounts();
    renderCountTable();
  }
  if (data?.ok) {
    state.lastResult = data.record;
    showCamResult(data.record);
  } else if (data?.duplicate) {
    toast('Same photo already counted. Not added twice.', 3200);
  } else {
    showCamError(data?.reason || 'This photo could not be processed.', data?.preview);
  }
}

$('#camFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await classifyBlob(file, file.name);
  e.target.value = '';
});

function showCamResult(record) {
  const card = $('#camResult');
  card.classList.remove('hidden');
  const needsReview = record.status === 'review';
  card.innerHTML = `
    <div class="result-top">
      <img src="${asset(record.thumb)}" alt="" />
      <div style="min-width:0;flex:1">
        <div class="result-crop">${escapeHtml(record.cropName)}</div>
        <div class="result-disease">${escapeHtml(record.diseaseName)}</div>
        <div class="result-meta">
          <span class="tag ${needsReview ? 'warn' : 'ok'}">${needsReview ? 'Check this label' : 'Counted'}</span>
          <span class="tag">${record.source === 'trained' ? 'trained model' : 'zero-shot'}</span>
          <span class="tag">${pct(record.diseaseScore)}% match</span>
          <span class="tag">crop ${pct(record.cropScore)}%</span>
          ${record.journalIssues?.length ? `<span class="tag warn">journal: ${record.journalIssues.join(', ')}</span>` : `<span class="tag ok">journal ready</span>`}
        </div>
      </div>
    </div>
    <div class="result-alt">Second choice: ${record.diseaseCandidates?.[1] ? `${escapeHtml(record.diseaseCandidates[1].diseaseName)} (${pct(record.diseaseCandidates[1].score)}%)` : '—'}</div>
    <div class="result-actions">
      ${needsReview ? `<button class="btn primary small" data-act="verify">Looks correct</button>` : ''}
      <button class="btn ghost small" data-act="correct">Correct label</button>
      <button class="btn ghost small" data-act="retake">Retake</button>
    </div>`;
  card.querySelector('[data-act="verify"]')?.addEventListener('click', async () => {
    const { data } = await api(`/api/images/${record.id}`, { method: 'PATCH', body: '{}' });
    if (data?.counts) { state.counts = data.counts; renderLiveCounts(); renderCountTable(); }
    toast('Label confirmed.');
    card.classList.add('hidden');
  });
  card.querySelector('[data-act="correct"]').addEventListener('click', () => openImageEditor(record));
  card.querySelector('[data-act="retake"]').addEventListener('click', () => card.classList.add('hidden'));
}

function showCamError(reason, preview) {
  const card = $('#camResult');
  card.classList.remove('hidden');
  card.innerHTML = `
    <div class="result-top">
      ${preview ? `<img src="${asset(preview)}" alt="" />` : ''}
      <div style="flex:1">
        <div class="result-crop">Not counted</div>
        <div class="result-disease" style="font-size:16px">${escapeHtml(reason)}</div>
        <div class="result-actions"><button class="btn ghost small" data-act="retake">Retake</button></div>
      </div>
    </div>`;
  card.querySelector('[data-act="retake"]').addEventListener('click', () => card.classList.add('hidden'));
}

// ---------- upload ----------
const dropzone = $('#dropzone');
$('#files').addEventListener('change', (e) => setFiles([...(e.target.files || [])]));
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag');
  setFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')));
});

function setFiles(files) {
  state.files = files;
  const label = $('#fileCount');
  if (files.length) {
    label.textContent = `${files.length} photo${files.length > 1 ? 's' : ''} selected`;
    label.classList.remove('hidden');
  } else {
    label.classList.add('hidden');
  }
  $('#startUpload').disabled = !files.length || state.jobRunning;
  $('#clearFiles').disabled = !files.length || state.jobRunning;
}

$('#clearFiles').addEventListener('click', () => { setFiles([]); $('#files').value = ''; });

$('#startUpload').addEventListener('click', async () => {
  if (!state.files.length || state.jobRunning) return;
  state.jobRunning = true;
  state.busy = true;
  $('#startUpload').disabled = true;
  $('#clearFiles').disabled = true;
  $('#jobPanel').classList.remove('hidden');
  $('#jobFeed').innerHTML = '';
  const total = state.files.length;
  const chunkSize = 20;
  const started = Date.now();
  let processed = 0, ok = 0, dup = 0, fail = 0;
  const setStats = () => {
    $('#statDone').textContent = processed;
    $('#statOk').textContent = ok;
    $('#statDup').textContent = dup;
    $('#statFail').textContent = fail;
    $('#jobBar').style.width = `${Math.round((processed / total) * 100)}%`;
    $('#jobTitle').textContent = processed < total ? `Processing ${processed} of ${total}…` : 'Batch finished';
    const perPhoto = processed ? (Date.now() - started) / processed : 0;
    const remaining = total - processed;
    $('#jobEta').textContent = processed < total && perPhoto
      ? `about ${formatDuration(perPhoto * remaining)} left`
      : processed ? `done in ${formatDuration(Date.now() - started)}` : '';
  };
  setStats();

  for (let i = 0; i < total; i += chunkSize) {
    const chunk = state.files.slice(i, i + chunkSize);
    const fd = new FormData();
    chunk.forEach((f) => fd.append('images', f, f.name));
    if (state.lockedCrop) fd.append('crop', state.lockedCrop);
    let jobId = null;
    try {
      const { data } = await api('/api/upload', { method: 'POST', body: fd });
      jobId = data?.jobId;
      if (!jobId) throw new Error(data?.error || 'Upload failed');
    } catch (err) {
      toast(err.message);
      processed += chunk.length; fail += chunk.length; setStats();
      continue;
    }
    let after = 0;
    let attempts = 0;
    await new Promise((resolve) => {
      const poll = async () => {
        const { data } = await api(`/api/jobs/${jobId}?after=${after}`).catch(() => ({ data: null }));
        if (!data) { setTimeout(poll, 1600); return; }
        after = data.nextIndex;
        for (const result of (data.results || [])) {
          appendFeed(result);
          if (result.ok) ok++;
          else if (result.duplicate) dup++;
          else fail++;
          processed++;
        }
        setStats();
        if (data.status === 'done' || data.status === 'error') { resolve(); return; }
        attempts++;
        if (attempts > 600) { toast('This chunk stopped responding. Moving on.', 4000); resolve(); return; }
        setTimeout(poll, 1200);
      };
      setTimeout(poll, 800);
    });
    // Counts are saved as each photo finishes; refresh after each chunk.
    await refreshCounts();
  }
  state.jobRunning = false;
  state.busy = false;
  setFiles(state.files);
  $('#jobTitle').textContent = 'Batch finished';
  $('#jobEta').textContent = `${ok} counted · ${dup} duplicates · ${fail} to retake`;
  toast(`Batch done: ${ok} counted, ${dup} duplicates, ${fail} need retake.`, 4200);
  if (!fail && !dup) switchView('collection');
});

function formatDuration(ms) {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 90) return `${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 90) return `${min} min`;
  return `${(min / 60).toFixed(1)} h`;
}

function appendFeed(result) {
  const feed = $('#jobFeed');
  const item = document.createElement('div');
  if (result.ok) {
    item.className = 'feed-item';
    item.innerHTML = `
      <img src="${asset(result.thumb)}" alt="" loading="lazy" />
      <div class="meta"><b>${escapeHtml(result.diseaseName)}</b><span>${escapeHtml(result.cropName)} · ${pct(result.diseaseScore)}% · ${result.status === 'review' ? 'needs review' : 'counted'}</span></div>
      <span class="tag ${result.status === 'review' ? 'warn' : 'ok'}">${result.status === 'review' ? 'review' : 'ok'}</span>`;
  } else if (result.duplicate) {
    item.className = 'feed-item dup';
    item.innerHTML = `<div class="meta"><b>Duplicate skipped</b><span>${escapeHtml(result.originalName || '')} · ${escapeHtml(result.reason)}</span></div><span class="tag warn">duplicate</span>`;
  } else {
    item.className = 'feed-item bad';
    item.innerHTML = `
      ${result.preview ? `<img src="${asset(result.preview)}" alt="" loading="lazy" />` : ''}
      <div class="meta"><b>Needs a retake</b><span>${escapeHtml(result.originalName || '')} · ${escapeHtml(result.reason)}</span></div>
      <span class="tag bad">retake</span>`;
  }
  feed.prepend(item);
  while (feed.children.length > 60) feed.lastChild.remove();
}

// ---------- collection ----------
$('#filterCrop').addEventListener('change', () => {
  state.filters.crop = $('#filterCrop').value;
  const crop = state.taxonomy?.crops.find((c) => c.id === state.filters.crop);
  $('#filterDisease').innerHTML = `<option value="">All classes</option>${(crop?.diseases || []).map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('')}`;
  state.filters.disease = '';
  loadGallery(true);
});
$('#filterDisease').addEventListener('change', () => { state.filters.disease = $('#filterDisease').value; loadGallery(true); });
$('#filterStatus').addEventListener('change', () => { state.filters.status = $('#filterStatus').value; loadGallery(true); });
$('#filterJournal').addEventListener('change', () => { state.filters.journal = $('#filterJournal').checked; loadGallery(true); });
$('#refreshCollection').addEventListener('click', () => { refreshCounts(); loadGallery(true); });
$('#loadMore').addEventListener('click', () => loadGallery(false));

async function loadGallery(reset) {
  if (reset) { state.galleryOffset = 0; $('#gallery').innerHTML = ''; }
  const params = new URLSearchParams({ limit: '60', offset: String(state.galleryOffset) });
  if (state.filters.crop) params.set('crop', state.filters.crop);
  if (state.filters.disease) params.set('disease', state.filters.disease);
  if (state.filters.status) params.set('status', state.filters.status);
  if (state.filters.journal) params.set('journal', '1');
  const { data } = await api('/api/images?' + params.toString()).catch(() => ({ data: null }));
  if (!data) return;
  state.galleryTotal = data.total;
  state.galleryOffset += data.items.length;
  const gallery = $('#gallery');
  if (!data.items.length && reset) {
    gallery.innerHTML = '<p class="muted">No photos match these filters.</p>';
  }
  gallery.insertAdjacentHTML('beforeend', data.items.map((r) => `
    <div class="thumb" data-id="${r.id}">
      <img src="${asset(r.thumb)}" alt="${escapeHtml(r.cropName)} ${escapeHtml(r.diseaseName)}" loading="lazy" />
      <span class="status-dot ${r.status}"></span>
      <span class="label">${escapeHtml(r.diseaseName)}<br />${escapeHtml(r.cropName)}</span>
    </div>`).join(''));
  $('#loadMore').classList.toggle('hidden', state.galleryOffset >= data.total);
  gallery.querySelectorAll('.thumb').forEach((el) => el.addEventListener('click', () => openRecord(el.dataset.id)));
}

async function openRecord(id) {
  const { data } = await api(`/api/images/${id}`).catch(() => ({ data: null }));
  if (data?.record) openImageEditor(data.record);
  else toast('This photo is no longer in the collection.');
}

function openImageEditor(record) {
  const crops = state.taxonomy?.crops || [];
  const crop = crops.find((c) => c.id === record.crop);
  const diseases = crop?.diseases || [{ id: 'healthy', name: 'Healthy' }];
  openModal(`
    <img src="${asset(record.full || record.thumb)}" alt="" />
    <div class="result-crop">${escapeHtml(record.cropName)}</div>
    <h3 style="margin-bottom:4px">${escapeHtml(record.diseaseName)}</h3>
    <div class="result-meta">
      <span class="tag ${record.status === 'review' ? 'warn' : record.status === 'verified' ? 'ok' : ''}">${record.status}</span>
      <span class="tag">${pct(record.diseaseScore)}% match</span>
      <span class="tag">${record.width} × ${record.height}</span>
      ${record.journalIssues?.length ? record.journalIssues.map((i) => `<span class="tag warn">${escapeHtml(i)}</span>`).join('') : '<span class="tag ok">journal ready</span>'}
    </div>
    <div class="field" style="margin-top:14px"><span>Crop</span>
      <select id="editCrop">${crops.map((c) => `<option value="${c.id}" ${c.id === record.crop ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select>
    </div>
    <div class="field" style="margin-top:10px"><span>Class</span>
      <select id="editDisease">${diseases.map((d) => `<option value="${d.id}" ${d.id === record.disease ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}</select>
    </div>
    <div class="result-actions">
      <button class="btn primary small" id="saveEdit">Save label</button>
      <button class="btn ghost small" id="deleteImage" style="color:var(--red)">Delete photo</button>
    </div>
    <p class="tiny muted" style="margin-top:10px">Original file: ${escapeHtml(record.originalName || '')} · ${new Date(record.createdAt).toLocaleString()}</p>
  `);
  $('#editCrop').addEventListener('change', (e) => {
    const nextCrop = crops.find((c) => c.id === e.target.value);
    $('#editDisease').innerHTML = (nextCrop?.diseases || []).map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
  });
  $('#saveEdit').addEventListener('click', async () => {
    const body = JSON.stringify({ crop: $('#editCrop').value, disease: $('#editDisease').value });
    const { data } = await api(`/api/images/${record.id}`, { method: 'PATCH', body });
    if (data?.ok) {
      toast('Label saved.');
      closeModal();
      refreshCounts();
      loadGallery(true);
    } else toast(data?.error || 'Could not save');
  });
  $('#deleteImage').addEventListener('click', async () => {
    if (!confirm('Delete this photo and remove it from the counts?')) return;
    await api(`/api/images/${record.id}`, { method: 'DELETE' });
    closeModal();
    refreshCounts();
    loadGallery(true);
  });
}

// ---------- modal ----------
function openModal(html) {
  $('#modalBody').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// ---------- guide / export ----------
async function renderGuide() {
  $('#classIntro').textContent = state.taxonomy
    ? `${state.taxonomy.totals.crops} crops and ${state.taxonomy.totals.classes} classes, including a healthy class for every crop.`
    : '';
  if (state.taxonomy && !$('#classList').innerHTML) {
    $('#classList').innerHTML = state.taxonomy.crops.map((c) => `<p><b>${escapeHtml(c.name)}</b> — ${c.diseases.map((d) => escapeHtml(d.name)).join(', ')}</p>`).join('');
  }
  pollModel();
}

function updateExportLinks() {
  $('#csvLink').href = asset('/api/export.csv');
  $('#zipLink').href = asset('/api/export.zip');
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !state.code) boot();
});

boot();
