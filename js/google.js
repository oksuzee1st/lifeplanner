var GOOGLE_USERINFO_URL = globalThis.GOOGLE_USERINFO_URL || 'https://www.googleapis.com/oauth2/v3/userinfo';
var GOOGLE_DRIVE_FILES_URL = globalThis.GOOGLE_DRIVE_FILES_URL || 'https://www.googleapis.com/drive/v3/files';
var GOOGLE_DRIVE_UPLOAD_URL = globalThis.GOOGLE_DRIVE_UPLOAD_URL || 'https://www.googleapis.com/upload/drive/v3/files';
var GOOGLE_CALENDAR_EVENTS_URL = globalThis.GOOGLE_CALENDAR_EVENTS_URL || 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const GOOGLE_META_STORAGE_KEY = 'lp_google_session_meta_v1';
const TOKEN_STORAGE_KEY = 'lp_google_token_v1'; // sessionStorage: hilang saat tab ditutup
const TOKEN_SAFETY_MARGIN_MS = 60 * 1000;
const SILENT_AUTH_TIMEOUT_MS = 7000;
const SILENT_COOLDOWN_MS = 10 * 60 * 1000;
const INTERACTIVE_AUTH_TIMEOUT_MS = 90000;

let googleAccessToken = '';
let googleTokenExpiresAt = 0;
let silentAuthPromise = null;
let interactiveAuthPromise = null;
let lifecycleBound = false;
let authEpoch = 0; // naik saat Sign Out agar hasil OAuth yang terlambat dibuang
let driveQueue = Promise.resolve();
let driveTimer = null;
let flushPromise = null;
const calendarLocks = new Map();

function getGoogleClientId() {
  return DEFAULT_GOOGLE_CLIENT_ID;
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
  return Boolean(googleAccessToken) && Date.now() < googleTokenExpiresAt - TOKEN_SAFETY_MARGIN_MS;
}

function setGoogleToken(token, expiresInSec = 3600) {
  googleAccessToken = String(token || '').trim();
  googleTokenExpiresAt = googleAccessToken ? Date.now() + Math.max(60, Number(expiresInSec) || 3600) * 1000 : 0;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify({
      t: googleAccessToken, exp: googleTokenExpiresAt, key: activeSession.accountKey
    }));
  } catch {}
  renderSyncStatus();
}

function restoreGoogleToken() {
  try {
    const x = JSON.parse(sessionStorage.getItem(TOKEN_STORAGE_KEY) || 'null');
    if (x && x.key === activeSession.accountKey && x.exp > Date.now()) {
      googleAccessToken = x.t;
      googleTokenExpiresAt = x.exp;
    }
  } catch {}
}

function clearGoogleToken() {
  googleAccessToken = '';
  googleTokenExpiresAt = 0;
  try { sessionStorage.removeItem(TOKEN_STORAGE_KEY); } catch {}
  renderSyncStatus();
}

function setAuthStatusText(message) {
  const el = document.getElementById('auth-status');
  if (el) el.textContent = message || '';
}

function normalizeOauthError(err) {
  const raw = String(err?.message || err || '').toLowerCase();
  if (raw.includes('popup window closed') || raw.includes('popup_closed')) return 'popup_closed_before_finish';
  if (raw.includes('failed_to_open') || raw.includes('reference is null') || raw.includes('popup_blocked')) return 'popup_blocked_or_coop';
  if (raw.includes('oauth_timeout')) return 'oauth_timeout';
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
            const e = new Error(err?.type || err?.message || 'oauth_popup_error');
            // COOP bisa melaporkan popup tertutup sebelum token tiba: beri jeda.
            if (err?.type === 'popup_closed') setTimeout(() => finishReject(e), 1500);
            else finishReject(e);
          }
        });

        client.requestAccessToken({
          prompt,
          hint: activeSession.mode === 'google' ? state.account?.email || '' : ''
        });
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

async function applyGoogleAccountSession(token, { restoreDrive = false, epoch = authEpoch } = {}) {
  const info = await fetchGoogleUserInfo(token);
  if (epoch !== authEpoch) throw new Error('dibatalkan');
  const accountKey = String(info.email || info.sub || activeSession?.accountKey || 'google_user')
    .trim()
    .toLowerCase();

  activeSession = { mode: 'google', accountKey };
  saveSession(activeSession);

  const baseState = normalizeState(loadStateForAccount(accountKey));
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
  saveState({ backup: false });
  setGoogleToken(token, (googleTokenExpiresAt - Date.now()) / 1000);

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

  // Sengaja tanpa await: app-shell tampil dulu, sinkronisasi di latar belakang.
  if (restoreDrive && navigator.onLine) {
    saveToGoogleDrive({ silent: true }).then(() => flushPendingCalendarSync()).catch(() => {});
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
  if (!hasConsent() || activeSession?.mode !== 'google' || !navigator.onLine) return false;
  if (isGoogleTokenValid()) return true;
  if (silentAuthPromise) return silentAuthPromise;
  if (interactiveAuthPromise) return false;
  const meta = readGoogleSessionMeta() || {};
  if (Date.now() - (meta.lastSilentAt || 0) < SILENT_COOLDOWN_MS) return false;
  writeGoogleSessionMeta({ ...meta, lastSilentAt: Date.now() });

  const epoch = authEpoch;
  silentAuthPromise = requestOauthToken({ prompt: '', timeoutMs: SILENT_AUTH_TIMEOUT_MS })
    .then((resp) => {
      if (epoch !== authEpoch) return false;
      setGoogleToken(resp.access_token, resp.expires_in);
      flushPendingCalendarSync().catch(() => {});
      return true;
    })
    .catch(() => false) // sesi akun tetap; status menjadi "Perlu Sync"
    .finally(() => { silentAuthPromise = null; });
  return silentAuthPromise;
}

async function loginGoogle(afterLoginCallback, { forceConsent = false, renewOnly = false } = {}) {
  if (!hasConsent()) {
    const dialog = document.getElementById('consent-dialog');
    if (!dialog.open) dialog.showModal();
    return false;
  }
  if (interactiveAuthPromise) return interactiveAuthPromise;
  const loginBtn = document.getElementById('auth-google-btn');
  if (loginBtn) loginBtn.disabled = true;
  const epoch = authEpoch;

  interactiveAuthPromise = (async () => {
    setAuthStatusText('Membuka jendela masuk Google...');
    try {
      const resp = await requestOauthToken({ prompt: forceConsent ? 'consent' : '', timeoutMs: INTERACTIVE_AUTH_TIMEOUT_MS });
      if (epoch !== authEpoch) return false;
      if (renewOnly) {
        // Perbarui token tanpa mengganti objek state yang sedang dipakai.
        const info = await fetchGoogleUserInfo(resp.access_token);
        if (String(info.email || info.sub).toLowerCase() !== activeSession.accountKey) throw new Error('akun berbeda dari sesi aktif');
        if (epoch !== authEpoch) return false;
        setGoogleToken(resp.access_token, resp.expires_in);
      } else {
        googleAccessToken = resp.access_token;
        googleTokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
        const info = await applyGoogleAccountSession(resp.access_token, { restoreDrive: true, epoch });
        showToast(`Masuk sebagai ${info.email || info.name || 'Akun Google'}`);
      }
      setAuthStatusText('');
      if (typeof afterLoginCallback === 'function') await afterLoginCallback();
      return true;
    } catch (err) {
      if (epoch !== authEpoch) return false;
      const msg = {
        popup_closed_before_finish: 'Popup Google ditutup sebelum login selesai',
        popup_blocked_or_coop: 'Popup diblokir atau terhalang COOP. Izinkan popup untuk situs ini.',
        oauth_timeout: 'Login Google timeout. Periksa pemblokir popup atau cookie.'
      }[normalizeOauthError(err)] || `Login Google gagal: ${err.message}`;
      setAuthStatusText(msg);
      showToast(msg);
      return false;
    } finally {
      if (loginBtn) loginBtn.disabled = false;
      interactiveAuthPromise = null;
    }
  })();
  return interactiveAuthPromise;
}

async function ensureGoogleAccessToken({ interactive = false } = {}) {
  if (isGoogleTokenValid()) return googleAccessToken;
  if (activeSession.mode !== 'google') return '';
  // Jalur interaktif langsung membuka popup: mencoba silent dulu menghanguskan klik pengguna.
  if (interactive) await loginGoogle(null, { renewOnly: true });
  else await trySilentGoogleAuth();
  return isGoogleTokenValid() ? googleAccessToken : '';
}

function bindGoogleSessionLifecycle() {
  if (lifecycleBound) return;
  lifecycleBound = true;
  const resume = async () => {
    renderSyncStatus();
    if (activeSession.mode !== 'google' || !navigator.onLine) return;
    if (await trySilentGoogleAuth()) {
      await saveToGoogleDrive({ silent: true });
      await flushPendingCalendarSync();
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resume(); });
  window.addEventListener('online', resume);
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
  const res = await googleFetchWithAuth(
    `${GOOGLE_DRIVE_FILES_URL}?spaces=drive&orderBy=modifiedTime%20desc&fields=files(id)&q=${q}`,
    {}, { interactive: false });
  if (!res.ok) throw new Error(`HTTP ${res.status}`); // jangan anggap "tidak ada" lalu menimpa
  return (await res.json())?.files?.[0]?.id || '';
}

function mergeRemoteState(remote) {
  const deletedIds = { ...(remote.deletedIds || {}), ...state.deletedIds };
  COLLECTIONS.forEach((key) => {
    const byId = new Map();
    [...(remote[key] || []), ...state[key]].forEach((item) => {
      const old = byId.get(item.id);
      if (!old || (item.updatedAt || 0) >= (old.updatedAt || 0)) byId.set(item.id, item);
    });
    state[key] = [...byId.values()].filter((x) => !deletedIds[x.id]);
  });
  state.deletedIds = deletedIds;
  if ((remote.look?.updatedAt || 0) > (state.look?.updatedAt || 0)) state.look = remote.look;
  state.pendingCalendarDeletes = [...state.pendingCalendarDeletes, ...(remote.pendingCalendarDeletes || [])];
  normalizeState(state);
}

// Ambil + gabungkan. Hasil: 'ok' atau 'none'; melempar error bila gagal.
async function pullDrive() {
  const owner = state;
  let fileId = state.settings.driveFileId || await findDriveBackupFileId();
  if (!fileId) return 'none';
  const res = await googleFetchWithAuth(`${GOOGLE_DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`, {}, { interactive: false });
  if (res.status === 404) {
    state.settings.driveFileId = '';
    return 'none';
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const remote = await res.json();
  if (owner !== state) throw new Error('sesi berubah');
  state.settings.driveFileId = fileId;
  mergeRemoteState(remote || {});
  saveState({ backup: false });
  renderContent();
  return 'ok';
}

function scheduleDriveBackup() {
  clearTimeout(driveTimer);
  if (activeSession.mode !== 'google' || !isGoogleTokenValid()) return;
  driveTimer = setTimeout(() => saveToGoogleDrive({ silent: true }), 4000);
}

async function loadStateFromGoogleDrive({ silent = false } = {}) {
  if (activeSession.mode !== 'google' || !navigator.onLine) {
    if (!silent) showToast('Perlu akun Google dan koneksi internet');
    return false;
  }
  try {
    if (!silent && !await ensureGoogleAccessToken({ interactive: true })) return false;
    const result = await pullDrive();
    if (!silent) showToast(result === 'ok' ? 'Data Drive digabungkan' : 'Belum ada backup di Drive');
    return result === 'ok';
  } catch (err) {
    if (!silent) showToast(`Gagal memuat Drive: ${err.message}`);
    return false;
  }
}

function saveToGoogleDrive({ silent = false } = {}) {
  if (activeSession.mode !== 'google' || !navigator.onLine) {
    if (!silent) showToast(navigator.onLine ? 'Login Google dulu untuk backup Drive' : 'Offline: data aman di perangkat');
    return Promise.resolve(false);
  }
  // Token diminta di luar antrean supaya popup masih terhitung dari klik pengguna.
  const ready = silent ? Promise.resolve() : ensureGoogleAccessToken({ interactive: true });
  const run = async () => {
    try {
      await ready;
      if (!isGoogleTokenValid()) return false;
      await pullDrive(); // gagal membaca = batal menulis
      await syncPhotos().catch((e) => { if (!silent) showToast(e.message); }); // data teks tetap dicadangkan
      const owner = state;
      const upload = (fileId) => {
        const form = new FormData();
        form.append('metadata', new Blob([JSON.stringify({ name: DRIVE_FILE_NAME, mimeType: 'application/json' })], { type: 'application/json' }));
        form.append('file', new Blob([JSON.stringify(owner, null, 2)], { type: 'application/json' }));
        return googleFetchWithAuth(
          `${GOOGLE_DRIVE_UPLOAD_URL}${fileId ? `/${encodeURIComponent(fileId)}` : ''}?uploadType=multipart`,
          { method: fileId ? 'PATCH' : 'POST', body: form }, { interactive: false });
      };
      let res = await upload(owner.settings.driveFileId);
      if (res.status === 404 && owner.settings.driveFileId) res = await upload('');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (owner !== state) return false;
      state.settings.driveFileId = data.id || state.settings.driveFileId;
      state.settings.lastSync = new Date().toLocaleString('id-ID');
      saveState({ backup: false });
      if (!silent) showToast('Backup tersimpan ke Google Drive');
      return true;
    } catch (err) {
      if (!silent) showToast(`Gagal simpan Drive: ${err.message}`);
      return false;
    }
  };
  driveQueue = driveQueue.then(run, run);
  return driveQueue;
}

function formatOffsetDateTime(dateStr, timeStr) {
  const start = new Date(`${dateStr}T${timeStr}:00`);
  const fmt = (x) => `${localDate(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}:00`;
  return { start: fmt(start), end: fmt(new Date(start.getTime() + 3600000)) };
}

// ID event turunan dari ID item: POST ulang menghasilkan 409, bukan event ganda.
function calendarIdFor(item) {
  return `lp${Array.from(String(item.id), (c) => c.charCodeAt(0).toString(16)).join('')}`;
}

function buildCalendarPayload(item) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  const date = item.date || item.dueDate || localDate();
  const time = item.time || item.dueTime || '';
  const base = {
    summary: item.title || 'Pengingat Life Planner',
    description: item.notes || 'Disinkronkan dari Life Planner PWA',
    status: 'confirmed'
  };
  // null menghapus field lama saat PATCH mengubah jenis acara.
  if (time) {
    const { start, end } = formatOffsetDateTime(date, time);
    return { ...base, start: { dateTime: start, timeZone, date: null }, end: { dateTime: end, timeZone, date: null } };
  }
  const [y, m, d] = date.split('-').map(Number);
  // end.date bersifat eksklusif: harus hari berikutnya.
  return { ...base, start: { date, dateTime: null, timeZone: null }, end: { date: localDate(new Date(y, m - 1, d + 1)), dateTime: null, timeZone: null } };
}

function upsertCalendarEventForItem(item, interactive = true) {
  if (!item || activeSession.mode !== 'google') return Promise.resolve(false);
  item.pendingCalendarSync = true;
  saveState();
  if (!navigator.onLine) {
    if (interactive) showToast('Offline: perubahan Calendar masuk antrean');
    renderContent();
    return Promise.resolve(false);
  }
  const ready = interactive ? ensureGoogleAccessToken({ interactive: true }) : Promise.resolve();
  const owner = state;
  const run = async () => {
    try {
      await ready;
      const current = () => COLLECTIONS.slice(0, 2).flatMap((k) => state[k]).find((x) => x.id === item.id);
      const target = current();
      if (!target || activeSession.mode !== 'google') return false;
      const payload = buildCalendarPayload(target);
      const sent = JSON.stringify(payload);
      const send = (eventId, body) => googleFetchWithAuth(
        eventId ? `${GOOGLE_CALENDAR_EVENTS_URL}/${encodeURIComponent(eventId)}` : GOOGLE_CALENDAR_EVENTS_URL,
        { method: eventId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        { interactive: false });
      const create = async () => {
        // Field bernilai null hanya untuk PATCH.
        const clean = JSON.parse(sent, (k, v) => (v === null ? undefined : v));
        const res = await send('', { ...clean, id: calendarIdFor(target) });
        return res.status === 409 ? send(calendarIdFor(target), payload) : res;
      };
      let res = target.calendarEventId ? await send(target.calendarEventId, payload) : await create();
      if ([404, 410].includes(res.status) && target.calendarEventId) res = await create();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const saved = await res.json();
      if (owner.account.email !== state.account.email) return false;
      const latest = current();
      if (!latest) { queueCalendarDelete(saved.id); return false; } // dihapus saat masih dikirim
      latest.calendarEventId = saved.id;
      latest.pendingCalendarSync = JSON.stringify(buildCalendarPayload(latest)) !== sent;
      latest.updatedAt = Date.now();
      saveState();
      return true;
    } catch (err) {
      if (interactive) showToast(`Sync Calendar antre: ${err.message}`);
      return false;
    } finally {
      renderContent();
    }
  };
  const next = (calendarLocks.get(item.id) || Promise.resolve()).then(run);
  calendarLocks.set(item.id, next);
  return next;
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

function flushPendingCalendarSync() {
  if (flushPromise) return flushPromise;
  if (activeSession.mode !== 'google' || !navigator.onLine || !isGoogleTokenValid()) return Promise.resolve();
  flushPromise = (async () => {
    for (const eventId of [...new Set(state.pendingCalendarDeletes)]) {
      try {
        if (await deleteCalendarEventById(eventId, false)) {
          state.pendingCalendarDeletes = state.pendingCalendarDeletes.filter((id) => id !== eventId);
          saveState();
        }
      } catch {}
    }
    for (const item of [...state.tasks, ...state.reminders].filter((x) => x.pendingCalendarSync)) {
      await upsertCalendarEventForItem(item, false);
    }
    renderContent();
  })().finally(() => { flushPromise = null; });
  return flushPromise;
}
