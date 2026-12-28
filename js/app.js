function toggleSidebar(forceState) {
  const sidebar = document.getElementById('sidebar');
  const mobile = window.matchMedia('(max-width: 820px)').matches;
  if (!mobile) {
    // Desktop: tombol menciutkan; ☰ membuka kembali.
    sidebar.classList.toggle('collapsed', typeof forceState === 'boolean' ? !forceState : !sidebar.classList.contains('collapsed'));
    return;
  }
  const open = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', open);
  document.getElementById('backdrop').classList.toggle('open', open);
}

function switchView(viewName) {
  if (!viewName) return;
  currentView = viewName;
  state.activeView = viewName;
  saveState({ backup: false });
  renderContent();
  if (window.matchMedia('(max-width: 820px)').matches) toggleSidebar(false);
}


function enterLocalMode() {
  authEpoch++;
  clearGoogleToken();
  const localKey = activeSession?.mode === 'local' && activeSession?.accountKey
    ? activeSession.accountKey
    : 'local_default';

  activeSession = { mode: 'local', accountKey: localKey };
  saveSession(activeSession);
  if (typeof writeGoogleSessionMeta === 'function') writeGoogleSessionMeta(null);

  state = normalizeState(loadStateForAccount(localKey));
  state.account = {
    ...(state.account || {}),
    name: state.account?.name || 'Mode Lokal',
    googleSignedIn: false
  };
  saveState();

  syncGateVisibility();
  if (typeof renderSidebarAccount === 'function') renderSidebarAccount();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
  if (typeof renderContent === 'function') renderContent();
}

function logoutAccount() {
  authEpoch++;
  clearTimeout(driveTimer);
  clearGoogleToken();
  writeGoogleSessionMeta(null);
  activeSession = { mode: '', accountKey: '' };
  saveSession(activeSession);
  state = makeEmptyState();
  currentView = 'home';
  setAuthStatusText('');
  const btn = document.getElementById('auth-google-btn');
  if (btn) btn.disabled = false;
  interactiveAuthPromise = null;
  syncGateVisibility();
  renderContent();
  renderSyncStatus();
  showToast('Keluar dari sesi akun');
}

function updateNetPill() {
  const el = document.getElementById('net-pill');
  if (!el) return;
  const online = navigator.onLine;
  el.textContent = online ? 'Online' : 'Offline';
  el.classList.toggle('offline', !online);
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function addTask() {
  const titleEl = document.getElementById('task-title');
  const dateEl = document.getElementById('task-date');
  const timeEl = document.getElementById('task-time');
  const title = (titleEl?.value || '').trim();
  if (!title) return showToast('Judul tugas belum diisi');

  const date = (dateEl?.value || '').trim();
  const time = (timeEl?.value || '').trim();

  const task = {
    id: makeId('task'),
    title,
    date,
    dueDate: date,
    time,
    dueTime: time,
    notes: '',
    done: false,
    calendarEventId: '',
    pendingCalendarSync: false,
    updatedAt: Date.now()
  };

  state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
  state.tasks.unshift(task);
  saveState();

  if (titleEl) titleEl.value = '';
  if (typeof renderContent === 'function') renderContent();

  if (state.settings?.autoSyncCalendar && activeSession?.mode === 'google' && (date || time)) {
    await syncTaskToCalendar(task.id, true);
  }
}

function toggleTask(taskId) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  task.done = !task.done;
  task.updatedAt = Date.now();
  saveState();
  if (typeof renderContent === 'function') renderContent();
}

function toggleAutoCalendar(checked) {
  state.settings = state.settings || {};
  state.settings.autoSyncCalendar = Boolean(checked);
  saveState();
}

function getReminderCollection(id) {
  return state.reminders.some((r) => r.id === id) ? state.reminders : state.tasks;
}

async function saveEditedReminder(reminderId, updates = {}) {
  const item = getReminderCollection(reminderId).find((r) => r.id === reminderId);
  if (!item) return false;
  Object.assign(item, updates, { updatedAt: Date.now() });
  const needsCalendar = activeSession.mode === 'google' && (item.calendarEventId || item.pendingCalendarSync ||
    (state.settings.autoSyncCalendar && (item.date || item.time)));
  saveState();
  renderContent();
  if (!needsCalendar) {
    showToast('Pengingat diperbarui');
    return true;
  }
  const ok = await upsertCalendarEventForItem(item, true);
  if (ok) showToast('Pengingat diperbarui & tersinkron ke Calendar');
  return ok;
}

async function deleteReminder(reminderId) {
  const list = getReminderCollection(reminderId);
  const idx = list.findIndex((r) => r.id === reminderId);
  if (idx === -1 || !confirm(`Hapus "${list[idx].title}"?`)) return false;
  const [removed] = list.splice(idx, 1);
  state.deletedIds[removed.id] = Date.now();
  const eventId = removed.calendarEventId || (removed.pendingCalendarSync ? calendarIdFor(removed) : '');
  // Antre dulu (tahan refresh/offline), baru coba kirim.
  if (eventId) queueCalendarDelete(eventId);
  saveState();
  renderContent();
  if (eventId && activeSession.mode === 'google' && navigator.onLine) {
    if (await ensureGoogleAccessToken({ interactive: true })) await flushPendingCalendarSync();
  }
  showToast(state.pendingCalendarDeletes.includes(eventId) ? 'Dihapus lokal; hapus Calendar antre' : 'Pengingat dihapus');
  return true;
}

function addHabit() {
  const el = document.getElementById('habit-title');
  const title = (el?.value || '').trim();
  if (!title) return showToast('Nama habit belum diisi');

  state.habits = Array.isArray(state.habits) ? state.habits : [];
  state.habits.unshift({
    id: makeId('habit'),
    title,
    doneToday: false,
    streak: 0,
    updatedAt: Date.now()
  });
  saveState();
  if (el) el.value = '';
  if (typeof renderContent === 'function') renderContent();
}

function toggleHabit(habitId) {
  const habit = (state.habits || []).find((h) => h.id === habitId);
  if (!habit) return;
  normalizeState(state);
  habit.doneToday = !habit.doneToday;
  habit.lastDone = habit.doneToday ? localDate() : (habit.streak > 1 ? localDate(new Date(Date.now() - 864e5)) : '');
  habit.history = (habit.history || []).filter((d) => d !== localDate()).slice(-30);
  if (habit.doneToday) habit.history.push(localDate());
  habit.updatedAt = Date.now();
  habit.streak = Math.max(0, (habit.streak || 0) + (habit.doneToday ? 1 : -1));
  saveState();
  if (typeof renderContent === 'function') renderContent();
}

function addNote() {
  const titleEl = document.getElementById('note-title');
  const bodyEl = document.getElementById('note-body');
  const title = (titleEl?.value || '').trim();
  const body = (bodyEl?.value || '').trim();
  if (!title && !body) return showToast('Catatan masih kosong');

  state.notes = Array.isArray(state.notes) ? state.notes : [];
  state.notes.unshift({
    id: makeId('note'),
    title: title || 'Catatan Tanpa Judul',
    body,
    updatedAt: Date.now()
  });
  saveState();
  if (titleEl) titleEl.value = '';
  if (bodyEl) bodyEl.value = '';
  if (typeof renderContent === 'function') renderContent();
}

function saveClientIdOverride() {
  const input = document.getElementById('inp-client-id');
  const val = (input?.value || '').trim();
  if (!val) return showToast('Client ID tidak boleh kosong');

  state.settings = state.settings || {};
  state.settings.googleClientId = val;
  saveState();
  showToast('Client ID override tersimpan');
}

function importJSON(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || !COLLECTIONS.some((k) => Array.isArray(data[k]))) throw new Error('bukan backup Life Planner');
      // Gabungkan: akun dan pengaturan aktif tidak ditimpa; item di file dihidupkan lagi.
      COLLECTIONS.flatMap((k) => data[k] || []).forEach((x) => {
        delete state.deletedIds[x.id];
        x.updatedAt = Date.now();
      });
      mergeRemoteState({ ...data, deletedIds: {}, pendingCalendarDeletes: [] });
      saveState();
      renderContent();
      showToast('Backup JSON berhasil diimpor');
    } catch (err) {
      showToast(`Impor gagal: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function safeBoot() {
  try {
    applyTheme();
    activeSession = loadSession();
    const meta = readGoogleSessionMeta();
    if (!activeSession.mode && meta?.accountKey) {
      activeSession = { mode: 'google', accountKey: meta.accountKey };
      saveSession(activeSession);
    }
    state = activeSession.mode ? normalizeState(loadStateForAccount(activeSession.accountKey || 'local_default')) : createDefaultState();
    if (activeSession.mode === 'google') {
      hydrateGoogleAccountFromCache();
      restoreGoogleToken();
    }
    currentView = state.activeView || 'home';
    syncGateVisibility();
    renderSidebarAccount();
    renderSyncStatus();
    updateNetPill();
    renderContent();
  } catch (err) {
    console.error('Boot error:', err);
    syncGateVisibility();
  }

  bindGoogleSessionLifecycle();
  if (activeSession.mode === 'google') {
    if (isGoogleTokenValid()) saveToGoogleDrive({ silent: true }).then(() => flushPendingCalendarSync());
    else trySilentGoogleAuth();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'task-title') addTask();
    if (e.target.id === 'habit-title') addHabit();
  });
  // Sign Out atau ganti akun di tab lain: muat ulang agar tidak menimpa data.
  window.addEventListener('storage', (e) => { if (e.key === SESSION_KEY) location.reload(); });
  tick();
  setInterval(tick, 1000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW:', e));
}

window.addEventListener('online', updateNetPill);
window.addEventListener('offline', updateNetPill);
window.addEventListener('DOMContentLoaded', safeBoot);
