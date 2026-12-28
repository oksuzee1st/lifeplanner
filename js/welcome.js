// Welcome (ID/EN), checkpoint/deep link, merge data tamu, ringkasan widget.
const WL_TEXT = {
  id: { skip: 'Lewati', head: 'Rencanakan hari, jalani dengan tenang.', google: 'Lanjutkan dengan Google', guest: 'Lanjut sebagai Tamu / Offline', terms: 'Ketentuan', privacy: 'Kebijakan Privasi' },
  en: { skip: 'Skip', head: 'Plan your day, live it calmly.', google: 'Continue with Google', guest: 'Continue as Guest / Offline', terms: 'Terms', privacy: 'Privacy Policy' }
};
function wlLang(next) {
  const lang = next || (localStorage.getItem('lp_lang') === 'en' ? 'id' : 'en');
  localStorage.setItem('lp_lang', lang);
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = WL_TEXT[lang][el.dataset.t]; });
  document.getElementById('wl-lang').textContent = lang === 'id' ? 'EN' : 'ID';
}

const RETURN_KEY = 'lp_return_to';
const CHECKPOINTS = { today: 'home', morning: 'habits', tasks: 'tasks', evening: 'goals' };
const viewFor = (name) => CHECKPOINTS[name] || (Object.hasOwn(VIEWS, name) ? name : '');

// Hanya nama view yang dikenal yang disimpan (bukan URL), jadi tidak ada open redirect.
function captureReturnTo() {
  const q = new URLSearchParams(location.search);
  const view = viewFor(q.get('checkpoint') || q.get('view') || location.hash.slice(1));
  if (view) sessionStorage.setItem(RETURN_KEY, view);
}
function resumeCheckpoint() {
  const view = sessionStorage.getItem(RETURN_KEY);
  if (!activeSession.mode || !view) return;
  sessionStorage.removeItem(RETURN_KEY);
  history.replaceState(null, '', location.pathname + (new URLSearchParams(location.search).get('mode') === 'widget' ? '?mode=widget' : ''));
  switchView(view);
}

function dailySummary() {
  normalizeState(state);
  const today = localDate();
  const open = state.tasks.filter((t) => !t.done && getTaskDate(t) && getTaskDate(t) <= today);
  const habitsDone = state.habits.filter((h) => h.doneToday).length;
  // Tugas tidak menyimpan waktu selesai, jadi progres harian = tugas bertanggal hari ini + habit.
  const todays = state.tasks.filter((t) => getTaskDate(t) === today);
  const total = todays.length + state.habits.length;
  const done = todays.filter((t) => t.done).length + habitsDone;
  const next = state.tasks.filter((t) => !t.done && getTaskDate(t) >= today)
    .sort((a, b) => (getTaskDate(a) + getTaskTime(a)).localeCompare(getTaskDate(b) + getTaskTime(b)))[0];
  return {
    v: 1, date: today, mode: activeSession.mode || 'none',
    remaining: open.length, done, total, progress: total ? Math.round((done / total) * 100) : 0,
    next: next ? { title: next.title, date: getTaskDate(next), time: getTaskTime(next) } : null,
    streak: Math.max(0, ...state.habits.map((h) => h.streak || 0))
  };
}
function publishSummary() {
  const s = dailySummary();
  window.Capacitor?.Plugins?.WidgetBridge?.save({ json: JSON.stringify(s) }).catch(() => {});
  if (new URLSearchParams(location.search).get('mode') !== 'widget') return;
  let box = document.getElementById('lp-widget');
  if (!activeSession.mode) return box?.remove();
  if (!box) { box = document.body.appendChild(document.createElement('div')); box.id = 'lp-widget'; }
  box.innerHTML = `<div>Sisa tugas</div><b>${s.remaining}</b><div>Progres ${s.progress}% · Streak ${s.streak}</div><p>${escapeHtml(s.next?.title || 'Tidak ada agenda berikutnya')}</p><a href="./#today">Buka aplikasi</a>`;
  box.querySelector('a').onclick = () => { box.remove(); history.replaceState(null, '', location.pathname); };
}

// Data tamu disalin (tidak dipindah), jadi aslinya tetap ada di local_default.
function offerGuestMerge() {
  const key = activeSession.accountKey;
  const flag = `lp_guest_merged_${key}`;
  const guest = loadStateForAccount('local_default');
  const count = COLLECTIONS.reduce((n, k) => n + (guest[k]?.length || 0), 0);
  if (!count) return;
  const stamp = String(Math.max(...COLLECTIONS.flatMap((k) => guest[k] || []).map((x) => x.updatedAt || 0)));
  if (localStorage.getItem(flag) === `${count}:${stamp}`) return;
  if (!confirm(`Ada ${count} data Mode Tamu di perangkat ini. Gabungkan ke ${key}?\nData akan ikut tersimpan di Drive akun tersebut. Pilih Batal untuk tetap terpisah.`)) return;
  mergeRemoteState({ ...guest, deletedIds: {}, pendingCalendarDeletes: [] });
  localStorage.setItem(flag, `${count}:${stamp}`);
  saveState();
  renderContent();
}

const baseApply = applyGoogleAccountSession;
applyGoogleAccountSession = async function (token, opts = {}) {
  // Gabungkan dulu, baru backup Drive.
  const info = await baseApply(token, { ...opts, restoreDrive: false });
  offerGuestMerge();
  resumeCheckpoint();
  if (opts.restoreDrive && navigator.onLine) saveToGoogleDrive({ silent: true }).then(() => flushPendingCalendarSync()).catch(() => {});
  return info;
};
const baseLocal = enterLocalMode;
enterLocalMode = function () { baseLocal(); resumeCheckpoint(); publishSummary(); };
const baseGate = syncGateVisibility;
syncGateVisibility = function () { document.documentElement.classList.remove('has-session'); baseGate(); };
const baseSave = saveState;
saveState = function (o) { baseSave(o); if (activeSession.mode) publishSummary(); };

captureReturnTo();
window.addEventListener('DOMContentLoaded', () => { wlLang(localStorage.getItem('lp_lang') || 'id'); syncGateVisibility(); resumeCheckpoint(); publishSummary(); });
window.addEventListener('hashchange', () => { captureReturnTo(); resumeCheckpoint(); });
