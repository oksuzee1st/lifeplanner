// Fitur harian: tema, ekspor, ringkasan, filter, Focus Timer, lonceng & pengingat.
const THEME_KEY = 'lp_theme';
const FOCUS_KEY = 'lp_focus_v1';
const FOCUS_MS = 25 * 60 * 1000;
const TASK_FILTERS = {
  all: () => true,
  active: (t) => !t.done,
  done: (t) => t.done,
  queue: (t) => t.pendingCalendarSync
};
let taskFilter = 'all';
const CONSENT_KEY = 'lp_consent_v1';
const hasConsent = () => Boolean(localStorage.getItem(CONSENT_KEY));

function closeConsent() {
  document.getElementById('consent-dialog').close();
}

function acceptConsent() {
  localStorage.setItem(CONSENT_KEY, new Date().toISOString());
  closeConsent();
  loginGoogle(); // masih dalam klik pengguna, jadi popup tidak diblokir
}

function revokeConsent() {
  if (!confirm('Cabut akses Google? Data di perangkat ini dan di Drive tidak dihapus.')) return;
  if (googleAccessToken) window.google?.accounts?.oauth2?.revoke(googleAccessToken, () => {});
  localStorage.removeItem(CONSENT_KEY);
  logoutAccount();
}
let audioCtx = null;
let lastDay = '';
let focus = (() => {
  try { return JSON.parse(localStorage.getItem(FOCUS_KEY)) || { end: 0, left: FOCUS_MS }; }
  catch { return { end: 0, left: FOCUS_MS }; }
})();

function applyTheme() {
  document.documentElement.classList.toggle('dark', localStorage.getItem(THEME_KEY) !== 'light');
  applyLook();
}

function toggleTheme() {
  const look = readLook();
  delete look.page; // tombol Tema mengambil alih warna latar kustom
  localStorage.setItem(UI_KEY, JSON.stringify(look));
  localStorage.setItem(THEME_KEY, document.documentElement.classList.contains('dark') ? 'light' : 'dark');
  applyTheme();
}

function exportJSON() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `life-planner-${localDate()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyDailySummary() {
  const lines = (list) => list.map((x) => `- ${x}`).join('\n') || '- (tidak ada)';
  const text = [
    `Ringkasan ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}`,
    '', 'Tugas aktif:',
    lines(state.tasks.filter((t) => !t.done).map((t) => [t.title, getTaskDate(t), getTaskTime(t)].filter(Boolean).join(' '))),
    '', 'Habit selesai hari ini:',
    lines(state.habits.filter((h) => h.doneToday).map((h) => h.title))
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('Ringkasan disalin');
  } catch {
    prompt('Salin ringkasan ini:', text);
  }
}

function setTaskFilter(name) {
  taskFilter = TASK_FILTERS[name] ? name : 'all';
  renderContent();
}

function focusLeft() {
  return focus.end ? Math.max(0, focus.end - Date.now()) : focus.left;
}

function focusText() {
  const s = Math.ceil(focusLeft() / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function saveFocus() {
  localStorage.setItem(FOCUS_KEY, JSON.stringify(focus));
}

function toggleFocus() {
  unlockAudio();
  focus = focus.end ? { end: 0, left: focusLeft() } : { end: Date.now() + focus.left, left: focus.left };
  saveFocus();
  renderContent();
}

function resetFocus() {
  focus = { end: 0, left: FOCUS_MS };
  saveFocus();
  renderContent();
}

// Browser hanya mengizinkan suara setelah ada interaksi pengguna.
function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioCtx = audioCtx || new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}
document.addEventListener('pointerdown', unlockAudio, { once: true });

function playBellSound() {
  if (state.settings?.bellEnabled === false) return;
  const ctx = unlockAudio();
  if (!ctx) return;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + i * 0.22;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 1.1);
  });
}

function toggleBell(checked) {
  state.settings.bellEnabled = Boolean(checked);
  saveState();
}

async function requestNotifPermission() {
  if (!('Notification' in window)) return showToast('Browser ini tidak mendukung notifikasi'), false;
  const result = await Notification.requestPermission();
  showToast(result === 'granted' ? 'Notifikasi diizinkan' : 'Notifikasi tidak diizinkan; pengingat tampil di aplikasi');
  return result === 'granted';
}

// Selalu tampil sebagai toast; notifikasi sistem hanya bila diizinkan.
async function notify(title, body) {
  showToast(`${title}: ${body}`);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body });
    else new Notification(title, { body });
  } catch {}
}

async function testBellAndNotif() {
  unlockAudio();
  playBellSound();
  if ('Notification' in window && Notification.permission === 'default') await requestNotifPermission();
  await notify('Life Planner', 'Tes pengingat berhasil');
}

// Berbunyi untuk tugas yang jatuh tempo dalam 15 menit terakhir.
function checkReminders() {
  if (!activeSession.mode) return;
  const now = Date.now();
  [...state.tasks, ...state.reminders].forEach((t) => {
    if (t.done || !getTaskDate(t) || !getTaskTime(t)) return;
    const due = new Date(`${getTaskDate(t)}T${getTaskTime(t)}:00`).getTime();
    const key = `${activeSession.accountKey}|${t.id}|${due}`;
    if (!(due <= now && now - due < 15 * 60 * 1000) || firedReminderKeys.has(key)) return;
    firedReminderKeys.add(key);
    localStorage.setItem(FIRED_KEY, JSON.stringify([...firedReminderKeys].slice(-200)));
    playBellSound();
    notify('Pengingat', t.title);
  });
}

function tick() {
  const el = document.getElementById('focus-time');
  if (el) el.textContent = focusText();
  if (focus.end && focusLeft() === 0) {
    resetFocus();
    playBellSound();
    notify('Focus Timer', 'Sesi 25 menit selesai. Istirahat sebentar.');
  }
  if (lastDay !== localDate()) {
    lastDay = localDate();
    normalizeState(state);
    renderContent();
  }
  if (new Date().getSeconds() % 15 === 0) checkReminders();
}
