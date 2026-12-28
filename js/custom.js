// Tampilan (disimpan per perangkat) dan halaman Target & Journey.
const UI_KEY = 'lp_ui_v1';
const BG_KEY = 'lp_bg_v1';
const readLook = () => { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch { return {}; } };
const isLight = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
};

function applyLook() {
  const look = readLook();
  const root = document.documentElement;
  const set = (name, value) => value ? root.style.setProperty(name, value) : root.style.removeProperty(name);
  if (look.page) root.classList.toggle('dark', !isLight(look.page)); // teks mengikuti terang/gelap latar
  set('--accent', look.accent);
  set('--on-accent', look.accent && (isLight(look.accent) ? '#101113' : '#fff'));
  set('--bg', look.page);
  set('--sidebar-w', look.sidebarW && `${look.sidebarW}px`);
  set('--page-w', look.pageW && `${look.pageW}px`);
  set('--font', look.font && `${look.font}px`);
  const side = document.getElementById('sidebar');
  const light = look.side && isLight(look.side);
  Object.entries({
    '--side-bg': look.side,
    '--text': look.side && (light ? '#17191c' : '#f2f3f4'),
    '--muted': look.side && (light ? '#4b515a' : '#b4bac2'),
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
  const look = readLook();
  if (value === '') delete look[key]; else look[key] = value;
  localStorage.setItem(UI_KEY, JSON.stringify(look));
  applyTheme();
}

function resetLook() {
  localStorage.removeItem(UI_KEY);
  localStorage.removeItem(BG_KEY);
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
    `<input type="color" aria-label="${label}" value="${look[key] || fallback}" oninput="setLook('${key}', this.value)" />`);
  const range = (key, label, min, max, fallback, text) => row(label, text,
    `<input type="range" aria-label="${label}" min="${min}" max="${max}" value="${look[key] ?? fallback}" oninput="setLook('${key}', Number(this.value))" />`);
  return `${panel('Warna', color('accent', 'Tombol dan aksen', '#43c7ab') + color('side', 'Background sidebar', '#101113') + color('page', 'Background halaman', '#101113'))}
    ${panel('Gambar latar', row('Foto sendiri', 'Tersimpan di perangkat ini saja',
      `<div class="actions"><label class="btn">Pilih gambar<input class="sr" type="file" accept="image/*" onchange="setBackground(this.files[0])" /></label>
       <button class="btn" type="button" onclick="removeBackground()">Hapus</button></div>`) + range('dim', 'Peredupan gambar', 0, 90, 55, 'Agar teks tetap terbaca'))}
    ${panel('Ukuran', range('sidebarW', 'Lebar sidebar', 200, 360, 248, 'Di HP sidebar tetap berupa laci')
      + range('pageW', 'Lebar halaman', 720, 1700, 1100, 'Berpengaruh di layar lebar') + range('font', 'Ukuran teks', 13, 19, 14, 'Semua halaman'))}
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

function addJournal() {
  const input = document.getElementById('journal-title');
  const title = input.value.trim();
  if (!title) return showToast('Cerita journey belum diisi');
  state.journal.unshift({ id: makeId('journal'), title, date: localDate(), updatedAt: Date.now() });
  input.value = '';
  saveState();
  renderContent();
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
  return `<div class="quick-add"><input id="goal-title" type="text" placeholder="Target, misalnya Baca 12 buku" aria-label="Nama target" />
      <input id="goal-target" type="number" min="1" placeholder="Jumlah" aria-label="Jumlah target" />
      <input id="goal-date" type="date" aria-label="Tenggat" />
      <button class="btn primary" type="button" onclick="addGoal()">Tambah target</button></div>
    ${panel('Sedang dikejar', active.map(goalRow).join('') || empty('Belum ada target aktif.'))}
    ${panel('Tercapai', done.map(goalRow).join('') || empty('Target yang selesai akan muncul di sini.'))}
    ${panel('Journey', `<div class="quick-add two"><input id="journal-title" type="text" placeholder="Apa kemajuan hari ini?" aria-label="Catatan journey" />
      <button class="btn" type="button" onclick="addJournal()">Catat</button></div>
      <ol class="timeline">${journey.map((j) => `<li><span class="meta">${escapeHtml(j.date)}</span><span class="grow">${escapeHtml(j.title)}</span>
        <button class="btn ghost danger" type="button" onclick="removeEntry('journal','${escapeHtml(j.id)}')">Hapus</button></li>`).join('')}</ol>`)}`;
};
