async function fetchGoogleUserInfo(accessToken) {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error(`Userinfo HTTP ${res.status}`);
  return res.json();
}

async function findDriveBackupFileId() {
  const q = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=1`,
    { headers: { Authorization: `Bearer ${googleAccessToken}` } }
  );
  if (!res.ok) throw new Error(`Drive HTTP ${res.status}`);
  const data = await res.json();
  return data.files?.[0]?.id || '';
}

async function loadStateFromGoogleDrive() {
  if (!googleAccessToken) return false;
  const fileId = state.settings.driveFileId || (await findDriveBackupFileId());
  if (!fileId) return false;

  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${googleAccessToken}` }
  });
  if (!res.ok) throw new Error(`Drive read HTTP ${res.status}`);
  const remote = await res.json();
  const base = makeEmptyState(state.account);
  state = {
    ...base,
    ...remote,
    account: { ...base.account, ...(remote.account || {}), googleSignedIn: true },
    settings: { ...base.settings, ...(remote.settings || {}), driveFileId: fileId, lastSync: new Date().toLocaleString('id-ID') }
  };
  saveState();
  return true;
}

function loginGoogle(afterLoginCallback) {
  const clientId = (state.settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID).trim();
  if (!window.google?.accounts?.oauth2) return showToast('SDK Google belum siap');

  const statusEl = document.getElementById('auth-status');
  if (statusEl) statusEl.textContent = 'Membuka jendela masuk Google...';

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: async (resp) => {
      if (resp.error) {
        if (statusEl) statusEl.textContent = `Login gagal: ${resp.error}`;
        return showToast(`Login gagal: ${resp.error}`);
      }
      googleAccessToken = resp.access_token;
      try {
        const info = await fetchGoogleUserInfo(googleAccessToken);
        const accountKey = (info.email || info.sub || 'google_user').toLowerCase();
        activeSession = { mode: 'google', accountKey };
        saveSession(activeSession);

        state = loadStateForAccount(accountKey);
        state.account = {
          ...state.account,
          sub: info.sub || '',
          name: info.name || info.email || 'Akun Google',
          email: info.email || '',
          picture: info.picture || '',
          googleSignedIn: true
        };
        saveState();
        syncGateVisibility();
        renderContent();

        const restored = await loadStateFromGoogleDrive();
        if (!restored) await saveToGoogleDrive();
        renderContent();
        await flushPendingCalendarSync();
        showToast(`Masuk sebagai ${state.account.email || state.account.name}`);
        if (typeof afterLoginCallback === 'function') afterLoginCallback();
      } catch (e) {
        showToast(`Gagal memuat akun: ${e.message}`);
      }
    }
  });
  tokenClient.requestAccessToken({ prompt: 'consent' });
}

async function saveToGoogleDrive() {
  if (activeSession.mode !== 'google' || !googleAccessToken) return loginGoogle(() => saveToGoogleDrive());

  const metadata = { name: DRIVE_FILE_NAME, mimeType: 'application/json' };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));

  const method = state.settings.driveFileId ? 'PATCH' : 'POST';
  const url = state.settings.driveFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${state.settings.driveFileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  try {
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${googleAccessToken}` }, body: form });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.id) state.settings.driveFileId = data.id;
    state.settings.lastSync = new Date().toLocaleString('id-ID');
    saveState();
    showToast('Backup tersimpan ke Google Drive');
  } catch (e) {
    showToast(`Gagal simpan Drive: ${e.message}`);
  }
}

async function syncTaskToCalendar(taskId, interactiveLogin = false) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || !task.dueDate) return showToast('Pilih tanggal dulu');
  if (!googleAccessToken) {
    task.pendingCalendarSync = true;
    saveState();
    return interactiveLogin ? loginGoogle(() => flushPendingCalendarSync()) : showToast('Antre sync Calendar');
  }

  const startLocal = new Date(`${task.dueDate}T${task.dueTime || '09:00'}:00`);
  if (Number.isNaN(startLocal.getTime())) return;
  const endLocal = new Date(startLocal.getTime() + 30 * 60 * 1000);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;

  const method = task.calendarEventId ? 'PATCH' : 'POST';
  const url = task.calendarEventId
    ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(task.calendarEventId)}`
    : 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  try {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${googleAccessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: task.title, start: { dateTime: iso(startLocal), timeZone }, end: { dateTime: iso(endLocal), timeZone } })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    task.calendarEventId = data.id || task.calendarEventId || '';
    task.pendingCalendarSync = false;
    saveState();
    if (currentView === 'tasks') renderContent();
    showToast('Masuk ke Google Calendar');
  } catch (e) {
    task.pendingCalendarSync = true;
    saveState();
    showToast(`Gagal sync Calendar: ${e.message}`);
  }
}

async function flushPendingCalendarSync() {
  if (!googleAccessToken) return;
  for (const t of state.tasks.filter((x) => x.pendingCalendarSync && x.dueDate)) {
    await syncTaskToCalendar(t.id, false);
  }
}