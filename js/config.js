const SESSION_KEY = 'lp_session_v1';
const STORAGE_PREFIX = 'lp_state_v1_';
const DRIVE_FILE_NAME = 'life-planner-backup.json';
const SCOPES = 'openid profile email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events';
const DEFAULT_GOOGLE_CLIENT_ID = '132248388096-9epm5pr9fils53dkj84dul7q9vrpf9kn.apps.googleusercontent.com';

const FIRED_KEY = 'lp_fired_reminders_v1';
const firedReminderKeys = new Set((() => { try { return JSON.parse(localStorage.getItem(FIRED_KEY)) || []; } catch { return []; } })());
let currentView = 'home';
let showFullClientId = false;

function loadSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
    return {
      mode: raw.mode || '',
      accountKey: raw.accountKey || 'guest'
    };
  } catch {
    return { mode: '', accountKey: 'guest' };
  }
}

function saveSession(session) {
  const clean = {
    mode: session?.mode || '',
    accountKey: session?.accountKey || 'guest'
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(clean));
}

function makeEmptyState(account = {}) {
  return {
    account: {
      sub: account.sub || '',
      name: account.name || 'Pengguna Lokal',
      email: account.email || '',
      picture: account.picture || '',
      googleSignedIn: Boolean(account.email)
    },
    settings: {
      bellEnabled: true,
      autoSyncCalendar: true,
      googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
      driveFileId: '',
      lastSync: ''
    },
    tasks: [],
    reminders: [],
    habits: [],
    notes: [],
    goals: [],
    journal: [],
    finance: [],
    pendingCalendarDeletes: [],
    deletedIds: {}
  };
}

function createDefaultState(account = {}) {
  return makeEmptyState(account);
}

function loadStateForAccount(accountKey) {
  try {
    const raw = JSON.parse(localStorage.getItem(`${STORAGE_PREFIX}${accountKey || 'guest'}`) || 'null');
    if (!raw) return makeEmptyState();
    const base = makeEmptyState(raw.account || {});
    return {
      ...base,
      ...raw,
      deletedIds: raw.deletedIds || {},
      account: { ...base.account, ...(raw.account || {}) },
      settings: {
        ...base.settings,
        ...(raw.settings || {}),
        googleClientId: raw.settings?.googleClientId || DEFAULT_GOOGLE_CLIENT_ID
      },
      tasks: (raw.tasks || []).map((t) => ({
        calendarEventId: '',
        pendingCalendarSync: false,
        ...t
      })),
      reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
      habits: Array.isArray(raw.habits) ? raw.habits : [],
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      pendingCalendarDeletes: Array.isArray(raw.pendingCalendarDeletes)
        ? raw.pendingCalendarDeletes
        : []
    };
  } catch {
    return makeEmptyState();
  }
}

const COLLECTIONS = ['tasks', 'reminders', 'habits', 'notes', 'goals', 'journal', 'finance'];

function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ID disaring karena dipakai di atribut onclick; habit direset tiap ganti hari.
function normalizeState(s) {
  const today = localDate();
  const yesterday = localDate(new Date(Date.now() - 864e5));
  COLLECTIONS.forEach((k) => {
    s[k] = (Array.isArray(s[k]) ? s[k] : []).filter(Boolean);
    s[k].forEach((x, i) => { x.id = String(x.id || `${k}_${i}_${Date.now()}`).replace(/[^\w-]/g, ''); });
  });
  s.habits.forEach((h) => {
    if (h.doneToday && !h.lastDone) h.lastDone = today;
    h.doneToday = h.lastDone === today;
    if (h.lastDone && h.lastDone !== today && h.lastDone !== yesterday) h.streak = 0;
  });
  s.deletedIds = s.deletedIds || {};
  s.pendingCalendarDeletes = Array.from(new Set(s.pendingCalendarDeletes || []));
  return s;
}

let activeSession = loadSession();
let state = normalizeState(loadStateForAccount(activeSession.accountKey));

function saveState({ backup = true } = {}) {
  if (!activeSession.mode) return; // setelah Sign Out tidak ada yang ditulis
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${activeSession.accountKey || 'guest'}`, JSON.stringify(state));
  } catch {
    if (typeof showToast === 'function') showToast('Penyimpanan browser penuh. Ekspor JSON sekarang.');
  }
  if (typeof renderSidebarAccount === 'function') renderSidebarAccount();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
  if (backup && typeof scheduleDriveBackup === 'function') scheduleDriveBackup();
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

function getInitials(name) {
  const p = (name || 'LP').trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || 'LP';
}

function maskClientId(id = '') {
  const c = id.trim();
  if (!c) return 'Belum diatur';
  return c.length < 16 ? '••••••••' : `${c.slice(0, 6)}••••••••${c.slice(-10)}`;
}
