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
  const localKey = activeSession?.accountKey || 'local_default';
  activeSession = { mode: 'local', accountKey: localKey };
  saveSession(activeSession);

  state = loadStateForAccount(localKey);
  state.account = {
    ...state.account,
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
  activeSession = { mode: '', accountKey: '' };
  saveSession(activeSession);
  syncGateVisibility();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
  if (typeof showToast === 'function') showToast('Keluar dari sesi aktif');
}

function updateNetPill() {
  const el = document.getElementById('net-pill');
  if (!el) return;
  const online = navigator.onLine;
  el.textContent = online ? 'Online' : 'Offline';
  el.classList.toggle('offline', !online);
}

function safeBoot() {
  try {
    activeSession = loadSession();
    state = activeSession?.mode
      ? loadStateForAccount(activeSession.accountKey || 'local_default')
      : createDefaultState();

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