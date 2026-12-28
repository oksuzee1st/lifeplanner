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
  state.activeView = viewName;
  saveState();

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (typeof renderContent === 'function') renderContent();
  toggleSidebar(false);
}

function syncGateVisibility() {
  const gate = document.getElementById('login-screen');
  const appShell = document.getElementById('app-shell');
  const hasSession = Boolean(activeSession?.mode);

  if (gate) {
    gate.classList.toggle('hidden', hasSession);
    gate.style.display = hasSession ? 'none' : '';
    gate.style.pointerEvents = hasSession ? 'none' : '';
  }
  if (appShell) {
    appShell.classList.toggle('hidden', !hasSession);
  }
}

function enterLocalMode() {
  const localKey = activeSession?.mode === 'local' && activeSession?.accountKey
    ? activeSession.accountKey
    : 'local_default';

  activeSession = { mode: 'local', accountKey: localKey };
  saveSession(activeSession);
  writeGoogleSessionMeta(null);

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
  clearGoogleToken();
  writeGoogleSessionMeta(null);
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

function getReminderCollection() {
  if (Array.isArray(state.reminders)) return state.reminders;
  return state.tasks || [];
}

async function saveEditedReminder(reminderId, updates = {}) {
  const list = getReminderCollection();
  const item = list.find((r) => r.id === reminderId);
  if (!item) return false;

  Object.assign(item, updates, { pendingCalendarSync: true });
  saveState();
  if (typeof renderContent === 'function') renderContent();

  const ok = await upsertCalendarEventForItem(item, true);
  if (ok) {
    await saveToGoogleDrive({ silent: true });
    if (typeof showToast === 'function') showToast('Pengingat diperbarui & tersinkron ke Calendar');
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
  if (!eventId) {
    await saveToGoogleDrive({ silent: true });
    if (typeof showToast === 'function') showToast('Pengingat dihapus');
    return true;
  }

  try {
    const ok = await deleteCalendarEventById(eventId, true);
    if (!ok) {
      queueCalendarDelete(eventId);
      if (typeof showToast === 'function') showToast('Dihapus lokal; hapus Calendar antre');
      return false;
    }
    await saveToGoogleDrive({ silent: true });
    if (typeof showToast === 'function') showToast('Pengingat & event Calendar dihapus');
    return true;
  } catch (err) {
    queueCalendarDelete(eventId);
    if (typeof showToast === 'function') showToast(`Hapus Calendar antre: ${err.message}`);
    return false;
  }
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
