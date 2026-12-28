function toggleSidebar(forceState) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('backdrop');
  if (!sidebar) return;

  const nextOpen = typeof forceState === 'boolean'
    ? forceState
    : !sidebar.classList.contains('open');

  sidebar.classList.toggle('open', nextOpen);
  if (backdrop) backdrop.classList.toggle('open', nextOpen);
}

function switchView(viewName) {
  if (!viewName) return;
  currentView = viewName;
  state.activeView = viewName;
  saveState();

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (typeof renderContent === 'function') renderContent();
  toggleSidebar(false);
}

function syncGateVisibility() {
  const active = activeSession?.mode === 'google' || activeSession?.mode === 'local';
  const loginScreen = document.getElementById('login-screen');
  const appShell = document.getElementById('app-shell');
  if (loginScreen) {
    loginScreen.classList.toggle('hidden', active);
    loginScreen.style.display = active ? 'none' : '';
    loginScreen.style.pointerEvents = active ? 'none' : '';
  }
  if (appShell) appShell.classList.toggle('hidden', !active);
}

function enterLocalMode() {
  const localKey = activeSession?.mode === 'local' && activeSession?.accountKey
    ? activeSession.accountKey
    : 'local_default';

  activeSession = { mode: 'local', accountKey: localKey };
  saveSession(activeSession);
  if (typeof writeGoogleSessionMeta === 'function') writeGoogleSessionMeta(null);

  state = loadStateForAccount(localKey);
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
  if (typeof clearGoogleToken === 'function') clearGoogleToken();
  if (typeof writeGoogleSessionMeta === 'function') writeGoogleSessionMeta(null);
  activeSession = { mode: '', accountKey: '' };
  saveSession(activeSession);
  syncGateVisibility();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
  if (typeof showToast === 'function') showToast('Keluar dari sesi akun');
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
    pendingCalendarSync: false
  };

  state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
  state.tasks.unshift(task);
  saveState();

  if (titleEl) titleEl.value = '';
  if (typeof renderContent === 'function') renderContent();

  if (state.settings?.autoSyncCalendar && activeSession?.mode === 'google') {
    await syncTaskToCalendar(task.id, true);
  }
}

function toggleTask(taskId) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  task.done = !task.done;
  saveState();
  if (typeof renderContent === 'function') renderContent();
}

function toggleAutoCalendar(checked) {
  state.settings = state.settings || {};
  state.settings.autoSyncCalendar = Boolean(checked);
  saveState();
}

function getReminderCollection() {
  if (Array.isArray(state.reminders) && state.reminders.length) return state.reminders;
  return state.tasks || [];
}

async function saveEditedReminder(reminderId, updates = {}) {
  const list = getReminderCollection();
  const item = list.find((r) => r.id === reminderId);
  if (!item) return false;

  Object.assign(item, updates, { pendingCalendarSync: true });
  saveState();
  if (typeof renderContent === 'function') renderContent();

  if (activeSession?.mode !== 'google') {
    item.pendingCalendarSync = false;
    saveState();
    showToast('Pengingat diperbarui (lokal)');
    return true;
  }

  const ok = await upsertCalendarEventForItem(item, true);
  if (ok) {
    await saveToGoogleDrive({ silent: true });
    showToast('Pengingat diperbarui & tersinkron ke Calendar');
  }
  return ok;
}

async function deleteReminder(reminderId) {
  const list = getReminderCollection();
  const idx = list.findIndex((r) => r.id === reminderId);
  if (idx === -1) return false;

  const [removed] = list.splice(idx, 1);
  saveState();
  if (typeof renderContent === 'function') renderContent();

  const eventId = removed?.calendarEventId;
  if (!eventId || activeSession?.mode !== 'google') {
    showToast('Pengingat dihapus');
    return true;
  }

  try {
    const ok = await deleteCalendarEventById(eventId, true);
    if (!ok) {
      queueCalendarDelete(eventId);
      showToast('Dihapus lokal; hapus Calendar antre');
      return false;
    }
    await saveToGoogleDrive({ silent: true });
    showToast('Pengingat & event Calendar dihapus');
    return true;
  } catch (err) {
    queueCalendarDelete(eventId);
    showToast(`Hapus Calendar antre: ${err.message}`);
    return false;
  }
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
    streak: 0
  });
  saveState();
  if (el) el.value = '';
  if (typeof renderContent === 'function') renderContent();
}

function toggleHabit(habitId) {
  const habit = (state.habits || []).find((h) => h.id === habitId);
  if (!habit) return;
  habit.doneToday = !habit.doneToday;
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
    body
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
      const imported = JSON.parse(String(reader.result || '{}'));
      if (!imported || typeof imported !== 'object') throw new Error('Format JSON tidak valid');

      const preservedId = state.settings?.googleClientId || DEFAULT_GOOGLE_CLIENT_ID;
      state = {
        ...createDefaultState(),
        ...imported,
        account: { ...(state.account || {}), ...(imported.account || {}) },
        settings: {
          ...(state.settings || {}),
          ...(imported.settings || {}),
          googleClientId: imported.settings?.googleClientId || preservedId
        }
      };
      saveState();
      if (typeof renderContent === 'function') renderContent();
      showToast('Backup JSON berhasil diimpor');
    } catch (err) {
      showToast(`Impor gagal: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function safeBoot() {
  try {
    activeSession = loadSession();
    const meta = typeof readGoogleSessionMeta === 'function' ? readGoogleSessionMeta() : null;

    if (!activeSession?.mode && meta?.accountKey) {
      activeSession = { mode: 'google', accountKey: meta.accountKey };
      saveSession(activeSession);
    }

    state = activeSession?.mode
      ? loadStateForAccount(activeSession.accountKey || 'local_default')
      : createDefaultState();

    state.pendingCalendarDeletes = Array.isArray(state.pendingCalendarDeletes)
      ? state.pendingCalendarDeletes
      : [];

    if (activeSession?.mode === 'google' && typeof hydrateGoogleAccountFromCache === 'function') {
      hydrateGoogleAccountFromCache();
    }

    currentView = state.activeView || currentView || 'home';
    syncGateVisibility();
    if (typeof renderSidebarAccount === 'function') renderSidebarAccount();
    if (typeof renderSyncStatus === 'function') renderSyncStatus();
    updateNetPill();
    if (typeof renderContent === 'function') renderContent();
  } catch (err) {
    console.error('Boot error:', err);
    syncGateVisibility();
  }

  if (typeof bindGoogleSessionLifecycle === 'function') {
    bindGoogleSessionLifecycle();
  }

  if (activeSession?.mode === 'google' && typeof trySilentGoogleAuth === 'function') {
    trySilentGoogleAuth();
  }
}

window.addEventListener('online', updateNetPill);
window.addEventListener('offline', updateNetPill);
window.addEventListener('DOMContentLoaded', safeBoot);
