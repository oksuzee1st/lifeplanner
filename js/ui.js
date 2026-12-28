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
  pill.textContent = text;
  pill.className = `pill ${cls}`;
}

function buildDateOptions(selected = '') {
  const opts = ['<option value="">Tanpa tanggal</option>'];
  const now = new Date();
  for (let i = 0; i < 60; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    opts.push(`<option value="${iso}" ${selected === iso ? 'selected' : ''}>${label}</option>`);
  }
  return opts.join('');
}

function buildTimeOptions(selected = '09:00') {
  const opts = ['<option value="">Tanpa jam</option>'];
  for (let h = 0; h < 24; h++) {
    for (const m of ['00', '30']) {
      const val = `${String(h).padStart(2, '0')}:${m}`;
      opts.push(`<option value="${val}" ${selected === val ? 'selected' : ''}>${val}</option>`);
    }
  }
  return opts.join('');
}

function getTaskDate(t) {
  return t.date || t.dueDate || '';
}

function getTaskTime(t) {
  return t.time || t.dueTime || '';
}

function normalizeDateInput(val) {
  const clean = String(val || '').trim();
  if (!clean) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
}

function normalizeTimeInput(val) {
  const clean = String(val || '').trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function openEditTaskModal(taskId) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;

  const title = prompt('Edit judul tugas / pengingat:', task.title || '');
  if (title === null) return;
  const trimmed = title.trim();
  if (!trimmed) return showToast('Judul tidak boleh kosong');

  const rawDate = prompt('Tanggal (YYYY-MM-DD, kosongkan jika tanpa tanggal):', getTaskDate(task));
  if (rawDate === null) return;
  const cleanDate = normalizeDateInput(rawDate);
  if (cleanDate === null) return showToast('Format tanggal harus YYYY-MM-DD');

  const rawTime = prompt('Jam (HH:MM, kosongkan jika tanpa jam):', getTaskTime(task));
  if (rawTime === null) return;
  const cleanTime = normalizeTimeInput(rawTime);
  if (cleanTime === null) return showToast('Format jam harus HH:MM');

  saveEditedReminder(taskId, {
    title: trimmed,
    date: cleanDate,
    dueDate: cleanDate,
    time: cleanTime,
    dueTime: cleanTime
  });
}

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

  const view = typeof currentView !== 'undefined' ? currentView : (state.activeView || 'home');

  if (view === 'home') {
    const pending = (state.tasks || []).filter((t) => !t.done).length;
    const doneHabits = (state.habits || []).filter((h) => h.doneToday).length;
    box.innerHTML = `
      <div class="stats">
        <div class="card"><div class="item-meta">Tugas Aktif</div><div class="stat-num">${pending}</div></div>
        <div class="card"><div class="item-meta">Habit Selesai</div><div class="stat-num">${doneHabits}/${(state.habits || []).length}</div></div>
        <div class="card"><div class="item-meta">Catatan</div><div class="stat-num">${(state.notes || []).length}</div></div>
      </div>
      <div class="card focus-card">
        <div>
          <div class="item-meta">Focus Timer 25 menit</div>
          <div id="focus-time" class="focus-time" role="timer">${focusText()}</div>
        </div>
        <div class="item-actions">
          <button class="btn primary" type="button" onclick="toggleFocus()">${focus.end ? 'Jeda' : 'Mulai Fokus'}</button>
          <button class="btn" type="button" onclick="resetFocus()">Reset</button>
          <button class="btn" type="button" onclick="copyDailySummary()">Salin Ringkasan</button>
        </div>
      </div>
      <div class="grid-2">
        <div class="card">
          <h3 style="margin:0 0 10px;">Tugas Prioritas</h3>
          <div class="list">
            ${state.tasks.filter((t) => !t.done).sort((a, b) => (getTaskDate(a) || '9999').localeCompare(getTaskDate(b) || '9999')).slice(0, 5).map((t) => `<div class="item"><div class="item-left"><input type="checkbox" ${t.done ? 'checked' : ''} onchange="toggleTask('${t.id}')" /><span class="item-title ${t.done ? 'done' : ''}">${escapeHtml(t.title)}</span></div></div>`).join('') || '<div class="item-meta">Belum ada tugas.</div>'}
          </div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;">Akun &amp; Drive</h3>
          <div class="item-meta">Akun: <strong>${escapeHtml(state.account?.email || state.account?.name || '-')}</strong></div>
          <div class="item-meta">Backup terakhir: ${escapeHtml(state.settings?.lastSync || 'Belum pernah')}</div>
        </div>
      </div>`;
  } else if (view === 'tasks') {
    const pendingDeletes = (state.pendingCalendarDeletes || []).length;
    box.innerHTML = `
      <div class="card">
        <div class="task-form-grid">
          <input id="task-title" type="text" placeholder="Tambah tugas atau pengingat..." />
          <select id="task-date">${buildDateOptions()}</select>
          <select id="task-time">${buildTimeOptions('09:00')}</select>
          <button class="btn primary" type="button" onclick="addTask()">Tambah</button>
        </div>
        <div class="switch-row" style="justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <label style="display:flex;align-items:center;gap:8px;">
            <input id="task-sync-cal" type="checkbox" ${state.settings?.autoSyncCalendar ? 'checked' : ''} onchange="toggleAutoCalendar(this.checked)" />
            Otomatis masukkan ke Google Calendar
          </label>
          ${pendingDeletes ? `<span class="item-meta">Antre hapus Calendar: ${pendingDeletes}</span>` : ''}
        </div>
        <div class="filter-row" role="group" aria-label="Filter tugas">
          ${[['all', 'Semua'], ['active', 'Aktif'], ['done', 'Selesai'], ['queue', 'Antre sync']].map(([k, label]) =>
            `<button class="icon-btn ${taskFilter === k ? 'selected' : ''}" type="button" aria-pressed="${taskFilter === k}" onclick="setTaskFilter('${k}')">${label} (${state.tasks.filter(TASK_FILTERS[k]).length})</button>`).join('')}
        </div>
        <div class="list">
          ${state.tasks.filter(TASK_FILTERS[taskFilter]).map((t) => {
            const d = getTaskDate(t);
            const tm = getTaskTime(t);
            const syncLabel = t.calendarEventId
              ? (t.pendingCalendarSync ? 'Update Antre' : 'Calendar')
              : (t.pendingCalendarSync ? 'Antre' : 'Lokal');
            return `
            <div class="item">
              <div class="item-left">
                <input type="checkbox" ${t.done ? 'checked' : ''} onchange="toggleTask('${t.id}')" />
                <div>
                  <div class="item-title ${t.done ? 'done' : ''}">${escapeHtml(t.title)}</div>
                  <div class="item-meta">${(d || tm) ? `${escapeHtml(d || '-')} • ${escapeHtml(tm || '-')} • ` : ''}${syncLabel}</div>
                </div>
              </div>
              <div class="item-actions">
                <button class="icon-btn" type="button" onclick="openEditTaskModal('${t.id}')">Edit</button>
                <button class="icon-btn" type="button" onclick="syncTaskToCalendar('${t.id}', true)">+ Calendar</button>
                <button class="icon-btn" type="button" onclick="deleteReminder('${t.id}')">Hapus</button>
              </div>
            </div>`;
          }).join('') || '<div class="item-meta">Tidak ada tugas di daftar ini.</div>'}
        </div>
      </div>`;
  } else if (view === 'habits') {
    box.innerHTML = `
      <div class="card">
        <div class="task-form-grid" style="grid-template-columns:1fr auto;">
          <input id="habit-title" type="text" placeholder="Nama habit harian..." />
          <button class="btn primary" type="button" onclick="addHabit()">Tambah</button>
        </div>
        <div class="list">
          ${(state.habits || []).map((h) => `<div class="item"><div class="item-left"><input type="checkbox" ${h.doneToday ? 'checked' : ''} onchange="toggleHabit('${h.id}')" /><div><div class="item-title ${h.doneToday ? 'done' : ''}">${escapeHtml(h.title)}</div><div class="item-meta">Streak: ${h.streak} hari</div></div></div></div>`).join('') || '<div class="item-meta">Belum ada habit.</div>'}
        </div>
      </div>`;
  } else if (view === 'notes') {
    box.innerHTML = `
      <div class="card form-stack">
        <input id="note-title" type="text" placeholder="Judul catatan..." />
        <textarea id="note-body" rows="3" placeholder="Tulis catatan..."></textarea>
        <button class="btn primary" style="align-self:flex-start;" type="button" onclick="addNote()">Simpan Catatan</button>
      </div>
      <div class="grid-2">${(state.notes || []).map((n) => `<div class="card"><h3 style="margin:0 0 6px;">${escapeHtml(n.title)}</h3><div class="item-meta" style="color:var(--text);white-space:pre-wrap;">${escapeHtml(n.body)}</div></div>`).join('')}</div>`;
  } else if (view === 'google') {
    const cid = state.settings?.googleClientId || DEFAULT_GOOGLE_CLIENT_ID;
    box.innerHTML = `
      <div class="grid-2">
        <div class="card form-stack">
          <h3 style="margin:0;">Google OAuth &amp; Drive</h3>
          <div class="masked-box">
            <span>${escapeHtml(showFullClientId ? cid : maskClientId(cid))}</span>
            <button class="icon-btn" type="button" onclick="showFullClientId=!showFullClientId;renderContent();">${showFullClientId ? 'Samarkan' : 'Tampilkan'}</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn primary" type="button" onclick="loginGoogle()">Login / Ganti Akun</button>
            <button class="btn" type="button" onclick="saveToGoogleDrive()">Simpan Drive</button>
            <button class="btn" type="button" onclick="loadStateFromGoogleDrive().then(()=>renderContent())">Muat Drive</button>
            <button class="btn" type="button" onclick="flushPendingCalendarSync()">Sync Antrean</button>
          </div>
          <details class="advanced">
            <summary>Override Client ID</summary>
            <div class="form-stack" style="margin-top:10px;">
              <input id="inp-client-id" type="text" value="${escapeHtml(cid)}" />
              <button class="btn" type="button" onclick="saveClientIdOverride()">Simpan Override</button>
            </div>
          </details>
          <div class="item-meta"><a href="./privacy-policy.html" style="color:var(--accent);">Kebijakan Privasi</a></div>
        </div>
        <div class="card form-stack">
          <h3 style="margin:0;">Backup JSON</h3>
          <button class="btn" type="button" onclick="exportJSON()">Ekspor JSON</button>
          <input type="file" accept="application/json" onchange="importJSON(this.files[0])" />
        </div>
      </div>`;
  }

  keep.forEach(([id, value, focused]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = value;
    if (focused) el.focus();
  });
}
