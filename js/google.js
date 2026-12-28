var GOOGLE_USERINFO_URL = globalThis.GOOGLE_USERINFO_URL || 'https://www.googleapis.com/oauth2/v3/userinfo';
var GOOGLE_DRIVE_FILES_URL = globalThis.GOOGLE_DRIVE_FILES_URL || 'https://www.googleapis.com/drive/v3/files';
var GOOGLE_DRIVE_UPLOAD_URL = globalThis.GOOGLE_DRIVE_UPLOAD_URL || 'https://www.googleapis.com/upload/drive/v3/files';
var GOOGLE_CALENDAR_EVENTS_URL = globalThis.GOOGLE_CALENDAR_EVENTS_URL || 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

var GOOGLE_META_STORAGE_KEY = globalThis.GOOGLE_META_STORAGE_KEY || 'lp_google_session_meta_v1';
var TOKEN_SAFETY_MARGIN_MS = globalThis.TOKEN_SAFETY_MARGIN_MS || 5 * 60 * 1000;
var SILENT_AUTH_TIMEOUT_MS = globalThis.SILENT_AUTH_TIMEOUT_MS || 7000;
var INTERACTIVE_AUTH_TIMEOUT_MS = globalThis.INTERACTIVE_AUTH_TIMEOUT_MS || 30000;

globalThis.googleAccessToken = globalThis.googleAccessToken || '';
var googleAccessToken = globalThis.googleAccessToken;
var googleTokenExpiresAt = globalThis.googleTokenExpiresAt || 0;
var silentAuthPromise = globalThis.silentAuthPromise || null;
var interactiveAuthPromise = globalThis.interactiveAuthPromise || null;
var lifecycleBound = globalThis.lifecycleBound || false;

function getGoogleClientId() {
  const overrideId = state?.settings?.googleClientId;
  if (typeof overrideId === 'string' && overrideId.trim()) {
    return overrideId.trim();
  }
  return String(DEFAULT_GOOGLE_CLIENT_ID || '').trim();
}

function readGoogleSessionMeta() {
  try {
    const raw = localStorage.getItem(GOOGLE_META_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeGoogleSessionMeta(meta) {
  try {
    if (!meta) {
      localStorage.removeItem(GOOGLE_META_STORAGE_KEY);
      return;
    }
    localStorage.setItem(GOOGLE_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {}
}

function isGoogleTokenValid() {
  const token = googleAccessToken || globalThis.googleAccessToken || '';
  return Boolean(token) && Date.now() < googleTokenExpiresAt - TOKEN_SAFETY_MARGIN_MS;
}

function setGoogleToken(token, expiresInSec = 3600) {
  const clean = String(token || '').trim();
  googleAccessToken = clean;
  globalThis.googleAccessToken = clean;

  const ttlSec = Math.max(60, Number(expiresInSec) || 3600);
  googleTokenExpiresAt = clean ? Date.now() + ttlSec * 1000 : 0;
  globalThis.googleTokenExpiresAt = googleTokenExpiresAt;

  const prevMeta = readGoogleSessionMeta() || {};
  if (clean) {
    writeGoogleSessionMeta({
      ...prevMeta,
      accountKey: activeSession?.accountKey || prevMeta.accountKey || '',
      email: state?.account?.email || prevMeta.email || '',
      name: state?.account?.name || prevMeta.name || '',
      picture: state?.account?.picture || prevMeta.picture || '',
      lastTokenAt: Date.now()
    });
  }

  if (typeof renderSyncStatus === 'function') renderSyncStatus();
}

function clearGoogleToken() {
  googleAccessToken = '';
  globalThis.googleAccessToken = '';
  googleTokenExpiresAt = 0;
  globalThis.googleTokenExpiresAt = 0;
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
}

function setAuthStatusText(message) {
  const el = document.getElementById('auth-status');
  if (el) el.textContent = message || '';
}

function normalizeOauthError(err) {
  const raw = String(err?.message || err || '').toLowerCase();
  if (raw.includes('popup window closed') || raw.includes('popup_closed')) {
    return 'popup_closed_before_finish';
  }
  if (raw.includes('popup window reference is null') || raw.includes('popup_blocked')) {
    return 'popup_blocked_or_coop';
  }
  if (raw.includes('oauth_timeout')) {
    return 'oauth_timeout';
  }
  return raw || 'oauth_error';
}

function waitForGisSdk(timeoutMs = 5000) {
  return new Promise((resolve) => {
    if (window.google?.accounts?.oauth2?.initTokenClient) {
      resolve(true);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      if (window.google?.accounts?.oauth2?.initTokenClient) {
        clearInterval(timer);
        resolve(true);
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        resolve(false);
      }
    }, 200);
  });
}

function requestOauthToken({ prompt = '', timeoutMs = 20000 } = {}) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return Promise.reject(new Error('missing_client_id'));
  }

  return waitForGisSdk(Math.min(timeoutMs, 5000)).then((ready) => {
    if (!ready) throw new Error('gis_sdk_not_ready');

    return new Promise((resolve, reject) => {
      let settled = false;
      const finishResolve = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err || 'oauth_error')));
      };

      const timer = setTimeout(() => {
        finishReject(new Error('oauth_timeout'));
      }, timeoutMs);

      try {
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPES,
          callback: (resp) => {
            if (!resp || resp.error) {
              finishReject(new Error(resp?.error || 'oauth_denied'));
              return;
            }
            if (!resp.access_token) {
              finishReject(new Error('empty_access_token'));
              return;
            }
            finishResolve(resp);
          },
          error_callback: (err) => {
            finishReject(new Error(err?.type || err?.message || 'oauth_popup_error'));
          }
        });

        client.requestAccessToken({ prompt });
      } catch (err) {
        finishReject(err);
      }
    });
  });
}

async function fetchGoogleUserInfo(token) {
  const res = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Userinfo HTTP ${res.status}`);
  return res.json();
}

async function applyGoogleAccountSession(token, { restoreDrive = false } = {}) {
  const info = await fetchGoogleUserInfo(token);
  const accountKey = String(info.email || info.sub || activeSession?.accountKey || 'google_user')
    .trim()
    .toLowerCase();

  activeSession = { mode: 'google', accountKey };
  saveSession(activeSession);

  const baseState = loadStateForAccount(accountKey);
  state = {
    ...createDefaultState(),
    ...baseState,
    pendingCalendarDeletes: Array.isArray(baseState.pendingCalendarDeletes)
      ? baseState.pendingCalendarDeletes
      : [],
    account: {
      ...(baseState.account || {}),
      sub: info.sub || baseState.account?.sub || '',
      name: info.name || info.email || baseState.account?.name || 'Akun Google',
      email: info.email || baseState.account?.email || '',
      picture: info.picture || baseState.account?.picture || '',
      googleSignedIn: true
    }
  };
  saveState();

  writeGoogleSessionMeta({
    accountKey,
    email: state.account.email,
    name: state.account.name,
    picture: state.account.picture,
    lastTokenAt: Date.now()
  });

  if (typeof syncGateVisibility === 'function') syncGateVisibility();
  if (typeof renderSidebarAccount === 'function') renderSidebarAccount();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
  if (typeof renderContent === 'function') renderContent();

  if (restoreDrive && navigator.onLine) {
    loadStateFromGoogleDrive({ silent: true })
      .then((restored) => (restored ? true : saveToGoogleDrive({ silent: true })))
      .then(() => flushPendingCalendarSync())
      .then(() => {
        if (typeof renderContent === 'function') renderContent();
      })
      .catch(() => {});
  }

  return info;
}

function hydrateGoogleAccountFromCache() {
  const meta = readGoogleSessionMeta();
  if (activeSession?.mode !== 'google' && meta?.accountKey) {
    activeSession = { mode: 'google', accountKey: meta.accountKey };
    saveSession(activeSession);
  }
  if (activeSession?.mode === 'google' && meta) {
    state.account = {
      ...(state.account || {}),
      name: state.account?.name || meta.name || meta.email || 'Akun Google',
      email: state.account?.email || meta.email || '',
      picture: state.account?.picture || meta.picture || '',
      googleSignedIn: true
    };
  }
}

async function trySilentGoogleAuth() {
  if (activeSession?.mode !== 'google') return false;
  if (!navigator.onLine) return false;
  if (isGoogleTokenValid()) return true;
  if (silentAuthPromise) return silentAuthPromise;

  silentAuthPromise = (async () => {
    try {
      const resp = await requestOauthToken({
        prompt: '',
        timeoutMs: SILENT_AUTH_TIMEOUT_MS
      });
      setGoogleToken(resp.access_token, resp.expires_in);
      flushPendingCalendarSync().catch(() => {});
      return true;
    } catch {
      // Pertahankan sesi akun; token baru diminta saat interaksi sync/login
      clearGoogleToken();
      return false;
    } finally {
      silentAuthPromise = null;
      globalThis.silentAuthPromise = null;
    }
  })();

  globalThis.silentAuthPromise = silentAuthPromise;
  return silentAuthPromise;
}

async function loginGoogle(afterLoginCallback, { forceConsent = false } = {}) {
  if (interactiveAuthPromise) return interactiveAuthPromise;

  const loginBtn = document.querySelector('#login-screen button.primary, #login-screen button');
  if (loginBtn) loginBtn.disabled = true;

  interactiveAuthPromise = (async () => {
    setAuthStatusText('Membuka jendela masuk Google...');
    try {
      const resp = await requestOauthToken({
        prompt: forceConsent ? 'consent' : '',
        timeoutMs: INTERACTIVE_AUTH_TIMEOUT_MS
      });
      setGoogleToken(resp.access_token, resp.expires_in);
      const info = await applyGoogleAccountSession(googleAccessToken, { restoreDrive: true });

      setAuthStatusText('');
      if (typeof showToast === 'function') {
        showToast(`Masuk sebagai ${info.email || info.name || 'Akun Google'}`);
      }
      if (typeof afterLoginCallback === 'function') {
        await afterLoginCallback();
      }
      return true;
    } catch (err) {
      const code = normalizeOauthError(err);
      const msg =
        code === 'popup_closed_before_finish'
          ? 'Popup Google ditutup sebelum login selesai'
          : code === 'popup_blocked_or_coop'
            ? 'Popup diblokir atau terhalang COOP (izinkan popup untuk situs ini)'
            : code === 'oauth_timeout'
              ? 'Login Google timeout (cek popup blocker / cookie)'
              : `Login Google gagal: ${err.message}`;
      setAuthStatusText(msg);
      if (typeof showToast === 'function') showToast(msg);
      return false;
    } finally {
      if (loginBtn) loginBtn.disabled = false;
      interactiveAuthPromise = null;
      globalThis.interactiveAuthPromise = null;
    }
  })();

  globalThis.interactiveAuthPromise = interactiveAuthPromise;
  return interactiveAuthPromise;
}

async function ensureGoogleAccessToken({ interactive = false } = {}) {
  if (isGoogleTokenValid()) return googleAccessToken || globalThis.googleAccessToken;

  const refreshed = await trySilentGoogleAuth();
  if (refreshed && isGoogleTokenValid()) return googleAccessToken || globalThis.googleAccessToken;

  if (!interactive) return '';

  const ok = await loginGoogle(null, { forceConsent: false });
  return ok && isGoogleTokenValid() ? (googleAccessToken || globalThis.googleAccessToken) : '';
}

function bindGoogleSessionLifecycle() {
  if (lifecycleBound) return;
  lifecycleBound = true;
  globalThis.lifecycleBound = true;

  const checkRefresh = () => {
    if (activeSession?.mode === 'google' && navigator.onLine && !isGoogleTokenValid()) {
      trySilentGoogleAuth();
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkRefresh();
  });
  window.addEventListener('online', checkRefresh);
}

async function googleFetchWithAuth(url, options = {}, { interactive = true, allowRetry = true } = {}) {
  const token = await ensureGoogleAccessToken({ interactive });
  if (!token) throw new Error('auth_required');

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  let res = await fetch(url, { ...options, headers });

  if (res.status === 401 && allowRetry) {
    clearGoogleToken();
    const freshToken = await ensureGoogleAccessToken({ interactive });
    if (!freshToken) throw new Error('auth_expired');
    const retryHeaders = new Headers(options.headers || {});
    retryHeaders.set('Authorization', `Bearer ${freshToken}`);
    res = await fetch(url, { ...options, headers: retryHeaders });
  }

  return res;
}

async function findDriveBackupFileId() {
  const q = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
  const url = `${GOOGLE_DRIVE_FILES_URL}?spaces=drive&fields=files(id,name,modifiedTime)&q=${q}`;
  const res = await googleFetchWithAuth(url, { method: 'GET' }, { interactive: false });
  if (!res.ok) return '';
  const data = await res.json();
  return data?.files?.[0]?.id || '';
}

async function loadStateFromGoogleDrive({ silent = false } = {}) {
  if (!navigator.onLine) return false;
  try {
    let fileId = state.settings?.driveFileId || '';
    if (!fileId) {
      fileId = await findDriveBackupFileId();
      if (fileId) {
        state.settings.driveFileId = fileId;
        saveState();
      }
    }
    if (!fileId) return false;

    const res = await googleFetchWithAuth(
      `${GOOGLE_DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`,
      { method: 'GET' },
      { interactive: false }
    );
    if (res.status === 404) {
      state.settings.driveFileId = '';
      saveState();
      return false;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const remoteState = await res.json();
    if (!remoteState || typeof remoteState !== 'object') return false;

    const preservedClientId = getGoogleClientId();
    const mergedDeletes = Array.from(
      new Set([
        ...(state.pendingCalendarDeletes || []),
        ...(remoteState.pendingCalendarDeletes || [])
      ])
    );

    state = {
      ...state,
      ...remoteState,
      pendingCalendarDeletes: mergedDeletes,
      account: {
        ...state.account,
        ...(remoteState.account || {}),
        googleSignedIn: true
      },
      settings: {
        ...state.settings,
        ...(remoteState.settings || {}),
        driveFileId: fileId,
        googleClientId: preservedClientId
      }
    };
    saveState();
    if (!silent && typeof showToast === 'function') {
      showToast('Data dipulihkan dari Google Drive');
    }
    return true;
  } catch (err) {
    if (!silent && typeof showToast === 'function') {
      showToast(`Gagal memuat Drive: ${err.message}`);
    }
    return false;
  }
}

async function saveToGoogleDrive({ silent = false } = {}) {
  if (!navigator.onLine) {
    if (!silent && typeof showToast === 'function') showToast('Offline: backup dijadwalkan');
    return false;
  }

  try {
    const metadata = { name: DRIVE_FILE_NAME, mimeType: 'application/json' };
    const buildForm = () => {
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      form.append('file', new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
      return form;
    };

    const upload = (fileId) => {
      const isUpdate = Boolean(fileId);
      const url = isUpdate
        ? `${GOOGLE_DRIVE_UPLOAD_URL}/${encodeURIComponent(fileId)}?uploadType=multipart`
        : `${GOOGLE_DRIVE_UPLOAD_URL}?uploadType=multipart`;
      return googleFetchWithAuth(
        url,
        { method: isUpdate ? 'PATCH' : 'POST', body: buildForm() },
        { interactive: !silent }
      );
    };

    let fileId = state.settings?.driveFileId || '';
    let res = await upload(fileId);

    if (res.status === 404 && fileId) {
      fileId = '';
      state.settings.driveFileId = '';
      res = await upload('');
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    if (data.id) state.settings.driveFileId = data.id;
    state.settings.lastSync = new Date().toLocaleString('id-ID');
    saveState();
    if (typeof renderSyncStatus === 'function') renderSyncStatus();

    if (!silent && typeof showToast === 'function') {
      showToast('Backup tersimpan ke Google Drive');
    }
    return true;
  } catch (err) {
    if (!silent && typeof showToast === 'function') {
      showToast(`Gagal simpan Drive: ${err.message}`);
    }
    return false;
  }
}

function formatOffsetDateTime(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
  const endDt = new Date(dt.getTime() + 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (x) =>
    `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}:00`;
  return { start: fmt(dt), end: fmt(endDt) };
}

function buildCalendarPayload(item) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  const startDate = item.date || item.dueDate || new Date().toISOString().slice(0, 10);
  const startTime = item.time || item.dueTime || '';

  if (startTime) {
    const { start, end } = formatOffsetDateTime(startDate, startTime);
    return {
      summary: item.title || 'Pengingat Life Planner',
      description: item.notes || 'Disinkronkan dari Life Planner PWA',
      start: { dateTime: start, timeZone: tz },
      end: { dateTime: end, timeZone: tz }
    };
  }

  return {
    summary: item.title || 'Pengingat Life Planner',
    description: item.notes || 'Disinkronkan dari Life Planner PWA',
    start: { date: startDate },
    end: { date: startDate }
  };
}

async function upsertCalendarEventForItem(item, interactive = true) {
  if (!item) return false;

  if (!navigator.onLine) {
    item.pendingCalendarSync = true;
    saveState();
    if (interactive && typeof showToast === 'function') {
      showToast('Offline: perubahan Calendar masuk antrean');
    }
    return false;
  }

  try {
    const payload = buildCalendarPayload(item);
    const sendEvent = (eventId) => {
      const url = eventId
        ? `${GOOGLE_CALENDAR_EVENTS_URL}/${encodeURIComponent(eventId)}`
        : GOOGLE_CALENDAR_EVENTS_URL;
      return googleFetchWithAuth(
        url,
        {
          method: eventId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        },
        { interactive }
      );
    };

    let res = await sendEvent(item.calendarEventId);
    if (res.status === 404 && item.calendarEventId) {
      item.calendarEventId = '';
      res = await sendEvent('');
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const saved = await res.json();
    if (saved.id) item.calendarEventId = saved.id;
    item.pendingCalendarSync = false;
    saveState();
    if (typeof renderContent === 'function') renderContent();
    return true;
  } catch (err) {
    item.pendingCalendarSync = true;
    saveState();
    if (typeof renderContent === 'function') renderContent();
    if (interactive && typeof showToast === 'function') {
      showToast(`Sync Calendar antre: ${err.message}`);
    }
    return false;
  }
}

async function syncTaskToCalendar(taskId, interactive = true) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return false;
  const ok = await upsertCalendarEventForItem(task, interactive);
  if (ok && interactive && typeof showToast === 'function') {
    showToast('Tugas tersinkron ke Google Calendar');
  }
  return ok;
}

async function deleteCalendarEventById(eventId, interactive = false) {
  if (!eventId) return true;
  if (!navigator.onLine) return false;

  const res = await googleFetchWithAuth(
    `${GOOGLE_CALENDAR_EVENTS_URL}/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' },
    { interactive }
  );

  if (res.ok || res.status === 404 || res.status === 410) return true;
  throw new Error(`HTTP ${res.status}`);
}

function queueCalendarDelete(eventId) {
  if (!eventId) return;
  state.pendingCalendarDeletes = Array.from(
    new Set([...(state.pendingCalendarDeletes || []), eventId])
  );
  saveState();
}

async function flushPendingCalendarSync() {
  if (!isGoogleTokenValid() || !navigator.onLine) return;

  const deletes = [...(state.pendingCalendarDeletes || [])];
  for (const eventId of deletes) {
    try {
      const ok = await deleteCalendarEventById(eventId, false);
      if (ok) {
        state.pendingCalendarDeletes = (state.pendingCalendarDeletes || []).filter(
          (id) => id !== eventId
        );
        saveState();
      }
    } catch {}
  }

  const pendingTasks = (state.tasks || []).filter((t) => t.pendingCalendarSync);
  for (const task of pendingTasks) {
    await upsertCalendarEventForItem(task, false);
  }

  if (Array.isArray(state.reminders)) {
    const pendingReminders = state.reminders.filter((r) => r.pendingCalendarSync);
    for (const rem of pendingReminders) {
      await upsertCalendarEventForItem(rem, false);
    }
  }
}
