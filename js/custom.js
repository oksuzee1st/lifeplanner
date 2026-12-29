// Tampilan (disimpan per perangkat) dan halaman Target & Journey.
const UI_KEY = 'lp_ui_v1';
const BG_KEY = 'lp_bg_v1';
const COLOR_KEYS = ['accent', 'side', 'page'];
const readLocalLook = () => { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch { return {}; } };
const readLook = () => {
  const local = readLocalLook();
  COLOR_KEYS.forEach((k) => delete local[k]);
  return { ...local, ...(typeof state === 'object' ? state.look : null) };
};
function setColor(key, value) {
  state.look = { ...state.look, updatedAt: Date.now() };
  if (value) state.look[key] = value; else delete state.look[key];
  saveState();
}
function migrateLook() {
  const local = readLocalLook();
  if (!activeSession.mode || state.look || !COLOR_KEYS.some((k) => local[k])) return;
  COLOR_KEYS.filter((k) => local[k]).forEach((k) => setColor(k, local[k]));
  COLOR_KEYS.forEach((k) => delete local[k]);
  localStorage.setItem(UI_KEY, JSON.stringify(local));
}
// Warna teks dipilih dari kontras (WCAG): hitam di warna terang, putih di warna gelap.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const isLight = (hex) => luminance(hex) > 0.179;
const ink = (hex) => (isLight(hex) ? '#000000' : '#ffffff');
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

function syncColors(look) {
  const root = document.documentElement;
  const names = ['--text', '--muted', '--surface', '--sunken', '--line'];
  const p = look.page;
  const values = p ? [ink(p), mix(ink(p), p, 0.2), mix(p, ink(p), 0.06), mix(p, ink(p), 0.11), mix(p, ink(p), 0.18)] : [];
  names.forEach((n, i) => (p ? root.style.setProperty(n, values[i]) : root.style.removeProperty(n)));

  root.style.removeProperty('--accent');
  const css = getComputedStyle(root);
  const accent = look.accent || css.getPropertyValue('--accent').trim();
  const bg = p || (root.classList.contains('dark') ? '#101113' : '#f5f4f8');
  if (look.accent) root.style.setProperty('--accent', accent);
  root.style.setProperty('--on-accent', ink(accent));
  let readable = accent; // aksen yang dipakai sebagai warna teks
  for (let t = 0.15; contrast(readable, bg) < 4.5 && t <= 1; t += 0.15) readable = mix(accent, ink(bg), t);
  root.style.setProperty('--accent-text', readable);
  root.style.setProperty('--soft', `${accent}33`);
  [accent, mix(accent, '#ffffff', 0.45), mix(accent, '#ffffff', 0.72)].forEach((tone, i) => {
    root.style.setProperty(`--tone${i + 1}`, tone);
    root.style.setProperty(`--ink${i + 1}`, ink(tone));
  });
}

function applyLook() {
  const look = readLook();
  const root = document.documentElement;
  const set = (name, value) => value ? root.style.setProperty(name, value) : root.style.removeProperty(name);
  if (look.page) root.classList.toggle('dark', !isLight(look.page)); // teks mengikuti terang/gelap latar
  const luma = localStorage.getItem('lp_bg_luma');
  if (!look.page && luma && localStorage.getItem(BG_KEY)) root.classList.toggle('dark', Number(luma) < 0.45);
  set('--bg', look.page);
  syncColors(look);
  set('--sidebar-w', look.sidebarW && `${look.sidebarW}px`);
  set('--page-w', look.pageW && `${look.pageW}px`);
  set('--font', look.font && `${look.font}px`);
  const side = document.getElementById('sidebar');
  const light = look.side && isLight(look.side);
  Object.entries({
    '--side-bg': look.side,
    '--text': look.side && ink(look.side),
    '--muted': look.side && mix(ink(look.side), look.side, 0.2),
    '--sunken': look.side && (light ? '#00000014' : '#ffffff1a'),
    '--surface': look.side && (light ? '#ffffffb3' : '#ffffff0f'),
    '--line': look.side && (light ? '#00000022' : '#ffffff22')
  }).forEach(([k, v]) => v ? side.style.setProperty(k, v) : side.style.removeProperty(k));
  side.style.color = look.side ? 'var(--text)' : '';
  const image = localStorage.getItem(BG_KEY);
  set('--bg-image', image && `url("${image}")`);
  set('--dim', `${look.dim ?? 55}%`);
  document.body.classList.toggle('has-bg', Boolean(image));
}

function setLook(key, value) {
  if (COLOR_KEYS.includes(key)) setColor(key, value);
  else {
    const local = readLocalLook();
    if (value === '') delete local[key]; else local[key] = value;
    localStorage.setItem(UI_KEY, JSON.stringify(local));
  }
  applyTheme();
}

function resetLook() {
  localStorage.removeItem(UI_KEY);
  localStorage.removeItem(BG_KEY);
  state.look = { updatedAt: Date.now() };
  saveState();
  applyTheme();
  renderContent();
}

function removeBackground() {
  localStorage.removeItem(BG_KEY);
  applyLook();
}

// Gambar diperkecil dulu agar muat di penyimpanan browser.
async function setBackground(file) {
  if (!file) return;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1920 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    localStorage.setItem(BG_KEY, canvas.toDataURL('image/jpeg', 0.75));
    const probe = document.createElement('canvas').getContext('2d');
    probe.drawImage(img, 0, 0, 1, 1); // rata-rata kecerahan gambar
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    localStorage.setItem('lp_bg_luma', String((r * 0.299 + g * 0.587 + b * 0.114) / 255));
    applyLook();
    showToast('Background dipasang');
  } catch {
    showToast('Gambar tidak bisa dipakai atau terlalu besar');
  }
}

VIEWS.look = () => {
  const look = readLook();
  const row = (title, text, control) => `<div class="row"><div class="grow"><div class="title">${title}</div><div class="meta">${text}</div></div>${control}</div>`;
  const color = (key, label, fallback) => row(label, look[key] || 'Bawaan',
    `<input type="color" aria-label="${label}" value="${look[key] || fallback}" oninput="previewColor('${key}', this.value)" onchange="setLook('${key}', this.value); renderContent()" />`);
  const range = (key, label, min, max, fallback, text) => row(label, text,
    `<input type="range" aria-label="${label}" min="${min}" max="${max}" value="${look[key] ?? fallback}" ${key === 'dim' ? 'oninput' : 'onchange'}="setLook('${key}', Number(this.value))" />`);
  return `${panel('Warna', color('accent', 'Tombol dan aksen', '#43c7ab') + color('side', 'Warna kaca menu', '#101113') + color('page', 'Background halaman', '#101113'))}
    ${panel('Gambar latar', row('Foto sendiri', 'Tersimpan di perangkat ini saja',
      `<div class="actions"><label class="btn">Pilih gambar<input class="sr" type="file" accept="image/*" onchange="setBackground(this.files[0])" /></label>
       <button class="btn" type="button" onclick="removeBackground()">Hapus</button></div>`) + range('dim', 'Peredupan gambar', 0, 90, 55, 'Agar teks tetap terbaca'))}
    ${panel('Ukuran', range('pageW', 'Lebar halaman', 720, 1700, 1100, 'Berpengaruh di layar lebar') + range('font', 'Ukuran teks', 13, 19, 14, 'Semua halaman'))}
    <button class="btn" type="button" onclick="resetLook()">Kembalikan ke bawaan</button>`;
};

function addGoal() {
  const el = (id) => document.getElementById(id);
  const title = el('goal-title').value.trim();
  if (!title) return showToast('Nama target belum diisi');
  state.goals.unshift({ id: makeId('goal'), title, progress: 0, target: Math.max(1, Number(el('goal-target').value) || 1),
    deadline: el('goal-date').value, updatedAt: Date.now() });
  el('goal-title').value = el('goal-target').value = el('goal-date').value = '';
  saveState();
  renderContent();
}

function stepGoal(id, step) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  goal.progress = Math.min(goal.target, Math.max(0, goal.progress + step));
  goal.achievedAt = goal.progress >= goal.target ? localDate() : '';
  goal.updatedAt = Date.now();
  if (goal.achievedAt) {
    state.journal.unshift({ id: `done_${goal.id}`, title: `Target tercapai: ${goal.title}`, date: goal.achievedAt, updatedAt: Date.now() });
    state.journal = state.journal.filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
    delete state.deletedIds[`done_${goal.id}`];
    showToast('Target tercapai');
  }
  saveState();
  renderContent();
}

// Foto disimpan di IndexedDB (localStorage terlalu kecil) dan disalin ke Drive.
let pickedPhoto = null;
const photoUrls = new Map();

function photoDB(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lp_photos', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('p');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('p', mode);
      const req = action(tx.objectStore('p'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

function pickPhoto(file) {
  pickedPhoto = file || null;
  const label = document.getElementById('photo-label');
  if (label) label.textContent = pickedPhoto ? pickedPhoto.name : 'Tambah foto';
}

async function shrinkPhoto(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('gagal'))), 'image/jpeg', 0.75));
}

async function addJournal() {
  const input = document.getElementById('journal-title');
  const title = input.value.trim();
  const file = pickedPhoto;
  if (!title && !file) return showToast('Tulis cerita atau pilih foto');
  const id = makeId('journal');
  if (file) {
    try {
      const blob = await shrinkPhoto(file);
      await photoDB('readwrite', (store) => store.put(blob, id));
    } catch {
      return showToast('Foto tidak bisa disimpan. Coba gambar JPG atau PNG.');
    }
  }
  state.journal.unshift({ id, title: title || 'Foto kegiatan', date: localDate(), hasPhoto: Boolean(file), updatedAt: Date.now() });
  pickedPhoto = null;
  input.value = '';
  saveState();
  renderContent();
}

async function hydratePhotos() {
  for (const img of document.querySelectorAll('img[data-photo]')) {
    const item = state.journal.find((j) => j.id === img.dataset.photo);
    if (!item) continue;
    try {
      if (!photoUrls.has(item.id)) {
        let blob = await photoDB('readonly', (store) => store.get(item.id));
        if (!blob && item.photoDriveId && isGoogleTokenValid() && navigator.onLine) {
          const res = await googleFetchWithAuth(`${GOOGLE_DRIVE_FILES_URL}/${encodeURIComponent(item.photoDriveId)}?alt=media`, {}, { interactive: false });
          if (res.ok) {
            blob = await res.blob();
            await photoDB('readwrite', (store) => store.put(blob, item.id));
          }
        }
        if (!blob) { img.alt = 'Foto belum ada di perangkat ini. Sync dari Drive.'; continue; }
        photoUrls.set(item.id, URL.createObjectURL(blob));
      }
      img.src = photoUrls.get(item.id);
    } catch { img.alt = 'Foto tidak bisa dibuka'; }
  }
}

// Dipanggil saat backup Drive berjalan, sebelum file JSON ditulis.
async function syncPhotos() {
  for (const item of state.journal.filter((j) => j.hasPhoto && !j.photoDriveId)) {
    const blob = await photoDB('readonly', (store) => store.get(item.id)).catch(() => null);
    if (!blob) continue;
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({ name: `life-planner-photo-${item.id}.jpg` })], { type: 'application/json' }));
    form.append('file', blob);
    const res = await googleFetchWithAuth(`${GOOGLE_DRIVE_UPLOAD_URL}?uploadType=multipart`, { method: 'POST', body: form }, { interactive: false });
    if (!res.ok) throw new Error(`Foto HTTP ${res.status}`);
    item.photoDriveId = (await res.json()).id;
    item.updatedAt = Date.now();
    saveState({ backup: false });
  }
  for (const fileId of [...(state.pendingPhotoDeletes || [])]) {
    const res = await googleFetchWithAuth(`${GOOGLE_DRIVE_FILES_URL}/${encodeURIComponent(fileId)}`, { method: 'DELETE' }, { interactive: false });
    if (res.ok || res.status === 404) {
      state.pendingPhotoDeletes = state.pendingPhotoDeletes.filter((x) => x !== fileId);
      saveState({ backup: false });
    }
  }
}

function removeJournal(id) {
  const item = state.journal.find((j) => j.id === id);
  removeEntry('journal', id);
  if (!item || state.journal.some((j) => j.id === id)) return;
  if (item.photoDriveId) state.pendingPhotoDeletes = [...(state.pendingPhotoDeletes || []), item.photoDriveId];
  photoDB('readwrite', (store) => store.delete(id)).catch(() => {});
  saveState();
}

function viewPhoto(img) {
  if (!img.getAttribute('src')) return;
  document.getElementById('photo-full').src = img.src;
  document.getElementById('photo-dialog').showModal();
}

function goalRow(g) {
  const pct = Math.round((g.progress / g.target) * 100) || 0;
  return `<div class="row goal"><div class="grow">
      <div class="title">${escapeHtml(g.title)}</div>
      <div class="meta">${Number(g.progress)} dari ${Number(g.target)} (${pct}%)${g.achievedAt ? `, tercapai ${escapeHtml(g.achievedAt)}` : g.deadline ? `, tenggat ${escapeHtml(g.deadline)}` : ''}</div>
      <progress max="100" value="${pct}">${pct}%</progress></div>
    <div class="actions">
      <button class="btn" type="button" aria-label="Kurangi" onclick="stepGoal('${g.id}',-1)">−</button>
      <button class="btn" type="button" aria-label="Tambah" onclick="stepGoal('${g.id}',1)">+</button>
      <button class="btn ghost danger" type="button" onclick="removeEntry('goals','${g.id}')">Hapus</button></div></div>`;
}

VIEWS.goals = () => {
  const active = state.goals.filter((g) => !g.achievedAt);
  const done = state.goals.filter((g) => g.achievedAt);
  const journey = [...state.journal].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  setTimeout(hydratePhotos);
  return `<div class="quick-add"><input id="goal-title" type="text" placeholder="Target, misalnya Baca 12 buku" aria-label="Nama target" />
      <input id="goal-date" type="date" aria-label="Tenggat" />
      <input id="goal-target" type="number" min="1" placeholder="Jumlah" aria-label="Jumlah target" />
      <button class="btn primary" type="button" onclick="addGoal()">Tambah target</button></div>
    ${panel('Sedang dikejar', active.map(goalRow).join('') || empty('Belum ada target aktif.'))}
    ${panel('Tercapai', done.map(goalRow).join('') || empty('Target yang selesai akan muncul di sini.'))}
    ${panel('Journey', `<div class="quick-add journal"><input id="journal-title" type="text" placeholder="Apa kemajuan hari ini?" aria-label="Catatan journey" />
      <label class="btn"><span id="photo-label">${pickedPhoto ? escapeHtml(pickedPhoto.name) : 'Tambah foto'}</span><input class="sr" type="file" accept="image/*" onchange="pickPhoto(this.files[0])" /></label>
      <button class="btn primary" type="button" onclick="addJournal()">Catat</button></div>
      ${mosaic(journey.filter((j) => j.hasPhoto))}
      <button class="btn full" type="button" onclick="switchView('album')">Buka album foto</button>
      <ol class="timeline">${journey.filter((j) => !j.hasPhoto).map((j) => `<li><span class="meta">${escapeHtml(j.date)}</span><div class="grow">${escapeHtml(j.title)}</div>
        <button class="btn ghost danger" type="button" onclick="removeJournal('${escapeHtml(j.id)}')">Hapus</button></li>`).join('')}</ol>`)}`;
};
