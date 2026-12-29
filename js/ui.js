function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function syncGateVisibility() {
  const active = activeSession?.mode === 'google' || activeSession?.mode === 'local';
  document.getElementById('login-screen').classList.toggle('hidden', active);
  document.getElementById('app-shell').classList.toggle('hidden', !active);
  document.body.classList.toggle('signed-in', active);
}

function renderSidebarAccount() {
  const box = document.getElementById('avatar-box');
  const name = state.account?.name || 'Pengguna Lokal';
  if (box) {
    box.innerHTML = state.account?.picture
      ? `<img src="${escapeHtml(state.account.picture)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer" onerror="this.remove()" />`
      : getInitials(name);
  }
  const nameEl = document.getElementById('profile-name');
  const subEl = document.getElementById('profile-sub');
  const bellEl = document.getElementById('bell-toggle');
  if (nameEl) nameEl.textContent = name;
  if (subEl) subEl.textContent = state.account?.email || 'Penyimpanan lokal';
  if (bellEl) bellEl.checked = !!state.settings?.bellEnabled;
}

function renderSyncStatus() {
  const pill = document.getElementById('sync-pill');
  if (!pill) return;
  const [text, cls] = activeSession?.mode === 'google'
    ? (isGoogleTokenValid() ? ['Terhubung', 'on'] : ['Perlu Sync', 'warn'])
    : activeSession?.mode === 'local' ? ['Lokal', 'off'] : ['Belum Aktif', 'off'];
  const top = document.getElementById('top-sync');
  if (top) { top.textContent = activeSession?.mode === 'google' ? (isGoogleTokenValid() ? 'Tersinkron' : 'Ketuk untuk sync') : 'Masuk & sync'; top.classList.toggle('warn', cls === 'warn'); }
  pill.textContent = text;
  pill.className = `pill ${cls}`;
}

function getTaskDate(t) { return t.date || t.dueDate || ''; }
function getTaskTime(t) { return t.time || t.dueTime || ''; }
let taskQuery = '';

function openEditTaskModal(taskId) {
  const task = [...state.tasks, ...state.reminders].find((t) => t.id === taskId);
  if (!task) return;
  const dlg = document.getElementById('edit-dialog');
  const field = (n) => document.getElementById(`edit-${n}`);
  field('title').value = task.title || '';
  field('date').value = getTaskDate(task);
  field('time').value = getTaskTime(task);
  dlg.returnValue = '';
  dlg.onclose = () => {
    const title = field('title').value.trim();
    if (dlg.returnValue !== 'save' || !title) return;
    const date = field('date').value;
    const time = field('time').value;
    saveEditedReminder(taskId, { title, date, dueDate: date, time, dueTime: time });
  };
  dlg.showModal();
}

function removeEntry(kind, id) {
  const item = state[kind].find((x) => x.id === id);
  if (!item || !confirm(`Hapus "${item.title}"?`)) return;
  state[kind] = state[kind].filter((x) => x.id !== id);
  state.deletedIds[id] = Date.now();
  saveState();
  renderContent();
}

function searchTasks(value) {
  taskQuery = value;
  const q = value.trim().toLowerCase();
  document.querySelectorAll('.row[data-title]').forEach((row) => row.classList.toggle('hidden', !row.dataset.title.includes(q)));
}

const empty = (text) => `<p class="empty">${text}</p>`;
const panel = (title, body, extra = '') => `<section class="panel"><header><h2>${title}</h2>${extra}</header>${body}</section>`;

function dueLabel(t) {
  const date = getTaskDate(t);
  const time = getTaskTime(t);
  const day = !date ? '' : date === localDate() ? 'Hari ini'
    : new Date(`${date}T00:00`).toLocaleDateString(window.LOCALE, { day: 'numeric', month: 'short' });
  return [day, time].filter(Boolean).join(', ');
}

function taskRow(t, full) {
  const late = !t.done && getTaskDate(t) && getTaskDate(t) < localDate();
  const sync = t.pendingCalendarSync ? '<span class="tag warn">Antre sync</span>' : t.calendarEventId ? '<span class="tag">Di Calendar</span>' : '';
  return `<div class="row" data-title="${escapeHtml(t.title.toLowerCase())}">
    <input type="checkbox" aria-label="Selesai" ${t.done ? 'checked' : ''} onchange="toggleTask('${t.id}')" />
    <div class="grow"><div class="title ${t.done ? 'done' : ''}">${escapeHtml(t.title)}</div>
      <div class="meta"><span class="${late ? 'late' : ''}">${late ? 'Terlambat, ' : ''}${escapeHtml(dueLabel(t))}</span>${sync}</div></div>
    ${full ? `<div class="actions">
      <button class="btn ghost" type="button" onclick="openEditTaskModal('${t.id}')">Edit</button>
      <button class="btn ghost" type="button" onclick="syncTaskToCalendar('${t.id}', true)">Sync</button>
      <button class="btn ghost danger" type="button" onclick="deleteReminder('${t.id}')">Hapus</button></div>` : ''}
  </div>`;
}

function groupTasks(tasks) {
  const today = localDate();
  const groups = [['Terlambat', []], ['Hari ini', []], ['Mendatang', []], ['Tanpa tanggal', []], ['Selesai', []]];
  tasks.forEach((t) => {
    const d = getTaskDate(t);
    groups[t.done ? 4 : !d ? 3 : d < today ? 0 : d === today ? 1 : 2][1].push(t);
  });
  return groups.filter(([, list]) => list.length).map(([name, list]) => {
    list.sort((a, b) => `${getTaskDate(a)} ${getTaskTime(a)}`.localeCompare(`${getTaskDate(b)} ${getTaskTime(b)}`));
    return `<h3>${name}</h3>${list.map((t) => taskRow(t, true)).join('')}`;
  }).join('');
}

function quickAdd() {
  return `<div class="quick-add">
    <input id="task-title" type="text" placeholder="Apa yang perlu dikerjakan?" aria-label="Judul tugas" />
    <input id="task-date" type="date" value="${localDate()}" aria-label="Tanggal" />
    <input id="task-time" type="time" aria-label="Jam" />
    <button class="btn primary" type="button" onclick="addTask()">Tambah tugas</button></div>`;
}

function habitRow(h) {
  const dots = Array.from({ length: 7 }, (_, i) => {
    const d = localDate(new Date(Date.now() - (6 - i) * 864e5));
    return `<i class="${(h.history || []).includes(d) || h.lastDone === d ? 'on' : ''}" title="${d}"></i>`;
  }).join('');
  return `<div class="row">
    <input type="checkbox" aria-label="Selesai hari ini" ${h.doneToday ? 'checked' : ''} onchange="toggleHabit('${h.id}')" />
    <div class="grow"><div class="title">${escapeHtml(h.title)}</div><div class="meta">${Number(h.streak) || 0} hari beruntun</div></div>
    <div class="week" aria-label="7 hari terakhir">${dots}</div>
    <button class="btn ghost danger" type="button" onclick="removeEntry('habits','${h.id}')">Hapus</button></div>`;
}

const VIEWS = {
  home() {
    const open = state.tasks.filter((t) => !t.done);
    const now = open.filter((t) => getTaskDate(t) && getTaskDate(t) <= localDate());
    const list = now.length ? now.sort((a, b) => `${getTaskDate(a)} ${getTaskTime(a)}`.localeCompare(`${getTaskDate(b)} ${getTaskTime(b)}`)) : open.slice(0, 5);
    const done = state.habits.filter((h) => h.doneToday).length;
    return `<div class="hero"><span class="hello">Halo, ${escapeHtml(state.account?.name || 'kamu')}</span><h2 class="big">Ada <b>${now.length} tugas</b><br>untuk hari ini</h2><h1>${new Date().toLocaleDateString(window.LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
        <p>${open.length} tugas aktif, ${done} dari ${state.habits.length} habit selesai</p></div>
      ${quickAdd()}
      <div class="columns">
        ${panel(now.length ? 'Perlu dikerjakan hari ini' : 'Tugas berikutnya', list.map((t) => taskRow(t)).join('') || empty('Semua beres. Tambahkan tugas di kolom di atas.'))}
        <div class="stack">
          ${panel('Fokus', `<div id="focus-time" class="timer" role="timer">${focusText()}</div>
            <div class="actions"><button class="btn primary" type="button" onclick="toggleFocus()">${focus.end ? 'Jeda' : 'Mulai fokus'}</button>
            <button class="btn" type="button" onclick="resetFocus()">Reset</button></div>`)}
          ${panel('Habit hari ini', state.habits.map(habitRow).join('') || empty('Belum ada habit. Buat di halaman Habit Harian.'))}
          <button class="btn" type="button" onclick="copyDailySummary()">Salin ringkasan harian</button>
        </div></div>`;
  },
  tasks() {
    const chips = [['all', 'Semua'], ['active', 'Aktif'], ['done', 'Selesai'], ['queue', 'Antre sync']].map(([k, label]) =>
      `<button class="${taskFilter === k ? 'selected' : ''}" type="button" aria-pressed="${taskFilter === k}" onclick="setTaskFilter('${k}')">${label} <b>${state.tasks.filter(TASK_FILTERS[k]).length}</b></button>`).join('');
    const queued = state.pendingCalendarDeletes.length;
    return `${quickAdd()}
      <div class="toolbar"><div class="segmented">${chips}</div>
        <input id="task-search" type="search" placeholder="Cari tugas" value="${escapeHtml(taskQuery)}" oninput="searchTasks(this.value)" /></div>
      <label class="check"><input type="checkbox" ${state.settings.autoSyncCalendar ? 'checked' : ''} onchange="toggleAutoCalendar(this.checked)" /> Kirim tugas bertanggal ke Google Calendar</label>
      ${queued ? `<p class="meta">${queued} penghapusan Calendar menunggu sinkronisasi.</p>` : ''}
      <section class="panel">${groupTasks(state.tasks.filter(TASK_FILTERS[taskFilter])) || empty('Tidak ada tugas di daftar ini.')}</section>`;
  },
  habits() {
    return `<div class="quick-add two"><input id="habit-title" type="text" placeholder="Habit baru, misalnya Baca 10 halaman" />
        <button class="btn primary" type="button" onclick="addHabit()">Tambah habit</button></div>
      <section class="panel">${state.habits.map(habitRow).join('') || empty('Belum ada habit.')}</section>`;
  },
  notes() {
    return `<section class="panel form-stack"><input id="note-title" type="text" placeholder="Judul catatan" />
        <textarea id="note-body" rows="4" placeholder="Tulis catatan"></textarea>
        <div class="actions end"><button class="btn primary" type="button" onclick="addNote()">Simpan catatan</button></div></section>
      <div class="notes">${state.notes.map((n) => `<article class="panel"><header><h2>${escapeHtml(n.title)}</h2>
        <button class="btn ghost danger" type="button" onclick="removeEntry('notes','${n.id}')">Hapus</button></header><p>${escapeHtml(n.body)}</p></article>`).join('')}</div>`;
  },
  google() {
    const isGoogle = activeSession.mode === 'google';
    const row = (title, text, button) => `<div class="row"><div class="grow"><div class="title">${title}</div><div class="meta">${text}</div></div>${button}</div>`;
    const btn = (label, action) => `<button class="btn" type="button" onclick="${action}">${label}</button>`;
    return `${panel('Sinkronisasi', [
        row('Akun Google', escapeHtml(isGoogle ? state.account.email : 'Belum masuk, data hanya di perangkat ini'), btn(isGoogle ? 'Ganti akun' : 'Masuk', 'loginGoogle()')),
        row('Cadangkan ke Drive', `Terakhir: ${escapeHtml(state.settings.lastSync || 'belum pernah')}`, btn('Simpan', 'saveToGoogleDrive()')),
        row('Ambil dari Drive', 'Digabungkan dengan data di perangkat ini', btn('Muat', 'loadStateFromGoogleDrive()')),
        row('Antrean Calendar', `${[...state.tasks, ...state.reminders].filter((t) => t.pendingCalendarSync).length + state.pendingCalendarDeletes.length} perubahan menunggu`, btn('Sync sekarang', 'flushPendingCalendarSync()'))
      ].join('') + (isGoogle ? row('Akses Google', 'Cabut izin dan keluar', btn('Cabut akses', 'revokeConsent()')) : ''))}
      ${panel('Data lokal', row('Ekspor', 'Unduh semua data sebagai JSON', btn('Ekspor JSON', 'exportJSON()'))
        + row('Impor', 'Gabungkan data dari file backup', '<label class="btn">Pilih file<input class="sr" type="file" accept="application/json" onchange="importJSON(this.files[0])" /></label>'))}
      <a class="meta" href="./privacy-policy.html">Kebijakan privasi</a>`;
  }
};

function renderContent() {
  const box = document.getElementById('content');
  if (!box) return;
  // Render ulang dari sync latar tidak boleh menghapus ketikan.
  const keep = box.dataset.view === currentView
    ? [...box.querySelectorAll('input[id]:not([type=checkbox]), textarea[id], select[id]')].map((e) => [e.id, e.value, e === document.activeElement])
    : [];
  box.dataset.view = currentView;
  document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
    const on = b.dataset.view === currentView;
    b.classList.toggle('active', on);
    if (on) document.getElementById('page-title').textContent = b.querySelector('.label').textContent;
  });

  box.innerHTML = (VIEWS[currentView] || VIEWS.home)();
  if (currentView === 'tasks') searchTasks(taskQuery);
  afterRender();
  keep.forEach(([id, value, focused]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = value;
    if (focused) el.focus();
  });
}
