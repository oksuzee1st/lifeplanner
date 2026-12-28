// js/app.js
function toggleTheme() { document.documentElement.classList.toggle('dark'); }
function toggleSidebar(forceOpen) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('backdrop');
  const open = typeof forceOpen === 'boolean' ? forceOpen : sb.classList.contains('collapsed');
  sb.classList.toggle('collapsed', !open);
  bd.classList.toggle('open', open && window.innerWidth <= 820);
}
function switchView(view) {
  currentView = view;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const titles = { home: 'Beranda', tasks: 'Tugas & Pengingat', habits: 'Habit Harian', notes: 'Catatan', google: 'Akun & Sinkronisasi' };
  document.getElementById('page-title').textContent = titles[view] || 'Life Planner';
  renderContent();
  if (window.innerWidth <= 820) toggleSidebar(false);
}
function enterLocalMode() {
  activeSession = { mode: 'local', accountKey: 'guest' };
  saveSession(activeSession);
  state = loadStateForAccount('guest');
  syncGateVisibility(); renderSidebarAccount(); renderSyncStatus(); renderContent();
}
function logoutAccount() {
  googleAccessToken = '';
  state.account.googleSignedIn = false;
  saveState();
  activeSession = { mode: 'none', accountKey: 'guest' };
  saveSession(activeSession);
  syncGateVisibility(); renderSyncStatus();
}
function toggleBell(v) { state.settings.bellEnabled = !!v; saveState(); }
function toggleAutoCalendar(v) { state.settings.autoSyncCalendar = !!v; saveState(); }
function saveClientIdOverride() { state.settings.googleClientId = document.getElementById('inp-client-id').value.trim() || DEFAULT_GOOGLE_CLIENT_ID; saveState(); renderContent(); showToast('Client ID diperbarui'); }
function playChime() {
  if (!state.settings.bellEnabled) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = 880; gain.gain.value = 0.08;
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.52);
  } catch {}
}
async function requestNotifPermission() {
  if (!('Notification' in window)) return showToast('Browser tidak mendukung notifikasi');
  showToast((await Notification.requestPermission()) === 'granted' ? 'Izin notifikasi aktif' : 'Izin ditolak');
}
function testBellAndNotif() {
  playChime();
  if ('Notification' in window && Notification.permission === 'granted') new Notification('Life Planner', { body: 'Tes notifikasi berhasil.' });
  else showToast('Lonceng berbunyi');
}
function exportJSON() {
  const blob = new Blob([JSON.stringify({ ...state, settings: { ...state.settings, driveFileId: '' } }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `life-planner-${new Date().toISOString().slice(0, 10)}.json`; a.click();
}
function importJSON(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const p = JSON.parse(r.result), base = makeEmptyState(state.account);
      state = { ...base, ...p, account: { ...base.account, ...(p.account || {}) }, settings: { ...base.settings, ...(p.settings || {}) } };
      saveState(); renderContent(); showToast('Backup diimpor');
    } catch { showToast('JSON tidak valid'); }
  };
  r.readAsText(file);
}
async function addTask() {
  const title = document.getElementById('task-title').value.trim();
  const dueDate = document.getElementById('task-date').value, dueTime = document.getElementById('task-time').value;
  const syncNow = !!document.getElementById('task-sync-cal')?.checked;
  if (!title) return;
  const t = { id: 't' + Date.now(), title, dueDate, dueTime, done: false, calendarEventId: '', pendingCalendarSync: syncNow && !!dueDate };
  state.tasks.unshift(t); saveState(); renderContent();
  if (syncNow && dueDate) await syncTaskToCalendar(t.id, false);
}
function toggleTask(id) { const t = state.tasks.find((x) => x.id === id); if (t) t.done = !t.done; saveState(); renderContent(); }
function deleteTask(id) { state.tasks = state.tasks.filter((x) => x.id !== id); saveState(); renderContent(); }
function addHabit() { const title = document.getElementById('habit-title').value.trim(); if (!title) return; state.habits.unshift({ id: 'h' + Date.now(), title, streak: 0, doneToday: false }); saveState(); renderContent(); }
function toggleHabit(id) { const h = state.habits.find((x) => x.id === id); if (!h) return; h.doneToday = !h.doneToday; h.streak = h.doneToday ? h.streak + 1 : Math.max(0, h.streak - 1); saveState(); renderContent(); }
function addNote() { const title = document.getElementById('note-title').value.trim() || 'Catatan', body = document.getElementById('note-body').value.trim(); if (!body) return; state.notes.unshift({ id: 'n' + Date.now(), title, body }); saveState(); renderContent(); }
function checkLocalReminders() {
  const now = new Date(), d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  state.tasks.forEach((t) => {
    const k = `${t.id}_${t.dueDate}_${t.dueTime}`;
    if (!t.done && t.dueDate === d && t.dueTime === hm && !firedReminderKeys.has(k)) {
      firedReminderKeys.add(k); playChime();
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Life Planner', { body: t.title });
    }
  });
}
function updateNetPill() {
  const el = document.getElementById('net-pill');
  el.textContent = navigator.onLine ? 'Online' : 'Offline';
  el.className = `pill ${navigator.onLine ? 'on' : 'off'}`;
  if (navigator.onLine) flushPendingCalendarSync();
}
window.addEventListener('online', updateNetPill);
window.addEventListener('offline', updateNetPill);
setInterval(checkLocalReminders, 30000);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}));
syncGateVisibility(); renderSidebarAccount(); renderSyncStatus(); updateNetPill(); renderContent(); checkLocalReminders();
