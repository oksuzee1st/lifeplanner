const SESSION_KEY = 'lp_session_v1';
const STORAGE_PREFIX = 'lp_state_v1_';
const DRIVE_FILE_NAME = 'life-planner-backup.json';
const SCOPES = 'openid profile email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events';
const DEFAULT_GOOGLE_CLIENT_ID = '132248388096-9epm5pr9fils53dkj84dul7q9vrpf9kn.apps.googleusercontent.com';

const firedReminderKeys = new Set();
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
    pendingCalendarDeletes: []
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

let activeSession = loadSession();
let state = loadStateForAccount(activeSession.accountKey);

function saveState() {
  localStorage.setItem(`${STORAGE_PREFIX}${activeSession.accountKey || 'guest'}`, JSON.stringify(state));
  if (typeof renderSidebarAccount === 'function') renderSidebarAccount();
  if (typeof renderSyncStatus === 'function') renderSyncStatus();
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
