// Kalender harian, navigasi bawah, dan sinkronisasi antar perangkat.
let calDate = localDate();

function pickDay(date) {
  calDate = date;
  document.getElementById('content').dataset.view = ''; // jangan pulihkan tanggal form lama
  renderContent();
}

const shiftDay = (date, days) => {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
};

VIEWS.calendar = () => {
  const day = new Date(`${calDate}T00:00`);
  const monday = shiftDay(calDate, -((day.getDay() + 6) % 7));
  const strip = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(monday, i);
    const d = new Date(`${date}T00:00`);
    const busy = state.tasks.some((t) => !t.done && getTaskDate(t) === date);
    return `<button type="button" class="${date === calDate ? 'selected' : ''}" aria-pressed="${date === calDate}" onclick="pickDay('${date}')">
      <b>${d.getDate()}</b><span>${d.toLocaleDateString(window.LOCALE, { weekday: 'short' })}</span><i class="${busy ? 'busy' : ''}"></i></button>`;
  }).join('');
  const list = state.tasks.filter((t) => getTaskDate(t) === calDate)
    .sort((a, b) => getTaskTime(a).localeCompare(getTaskTime(b)));
  return `<div class="month"><button class="btn" type="button" aria-label="Minggu sebelumnya" onclick="pickDay('${shiftDay(calDate, -7)}')">‹</button>
      <h2>${day.toLocaleDateString(window.LOCALE, { month: 'long', year: 'numeric' })}</h2>
      <button class="btn" type="button" aria-label="Minggu berikutnya" onclick="pickDay('${shiftDay(calDate, 7)}')">›</button></div>
    <div class="days">${strip}</div>
    <div class="agenda">${list.map((t) => `<div class="slot"><time>${escapeHtml(getTaskTime(t) || 'Seharian')}</time>${taskRow(t, true)}</div>`).join('') || empty('Belum ada agenda di hari ini.')}</div>
    ${quickAdd().replace(`value="${localDate()}"`, `value="${calDate}"`)}`;
};

function afterRender() {
  document.querySelectorAll('.tab[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === currentView));
  const inDock = ['home', 'calendar', 'tasks', 'goals'].includes(currentView);
  document.querySelector('.tab:not([data-tab])').classList.toggle('active', !inDock);
  migrateLook();
  applyTheme();
  updateReconnect();
  animateView();
}

// Animasi masuk hanya saat pindah halaman, bukan setiap render ulang.
let shownView = '';
function animateView() {
  if (shownView === currentView) return;
  shownView = currentView;
  const box = document.getElementById('content');
  box.classList.remove('enter');
  void box.offsetWidth;
  box.classList.add('enter');
  setTimeout(() => box.classList.remove('enter'), 900);
  window.scrollTo(0, 0);
}

async function syncNow() {
  if (activeSession.mode !== 'google') return loginGoogle();
  if (await saveToGoogleDrive()) await flushPendingCalendarSync();
}

// Ambil perubahan perangkat lain selama aplikasi terbuka.
function pullFromOtherDevices() {
  if (document.visibilityState !== 'visible' || activeSession.mode !== 'google' || !navigator.onLine || !isGoogleTokenValid()) return;
  driveQueue = driveQueue.then(pullDrive).catch(() => {});
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleSidebar(false); });
setInterval(pullFromOtherDevices, 45000);
window.addEventListener('focus', pullFromOtherDevices);

// Tombol "Lainnya". Berdiri sendiri agar tetap jalan walau app.js lama masih ter-cache.
function openMenu() {
  const sheet = document.getElementById('sidebar');
  sheet.classList.remove('collapsed');
  const open = sheet.classList.toggle('open');
  document.getElementById('backdrop').classList.toggle('open', open);
}

// ---- Sesi: tanpa popup otomatis, sambung ulang dengan satu ketukan ----
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

async function installApp() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return showToast('Sudah terpasang');
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    return;
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  alert(ios ? 'Di Safari: tekan tombol Bagikan, lalu pilih "Tambah ke Layar Utama".'
    : 'Buka menu browser (⋮), lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".');
}

function updateReconnect() {
  const bar = document.getElementById('reconnect');
  if (bar) bar.classList.toggle('hidden', !(activeSession.mode === 'google' && !isGoogleTokenValid() && navigator.onLine));
}

async function reconnect() {
  if (!await loginGoogle(null, { renewOnly: true })) return;
  updateReconnect();
  if (await saveToGoogleDrive({ silent: true })) await flushPendingCalendarSync();
  showToast('Tersambung kembali');
}

setInterval(() => { updateReconnect(); renderSyncStatus(); }, 15000);
window.addEventListener('online', updateReconnect);
// Token diperbarui di tab lain.
window.addEventListener('storage', (e) => {
  if (e.key !== TOKEN_STORAGE_KEY) return;
  if (e.newValue) restoreGoogleToken(); else { googleAccessToken = ''; googleTokenExpiresAt = 0; }
  renderSyncStatus();
  updateReconnect();
});
// Setelah boot: pintasan ikon (?view=...) dan minta penyimpanan permanen.
window.addEventListener('load', () => {
  navigator.storage?.persist?.().catch(() => {});
  const view = new URLSearchParams(location.search).get('view');
  if (activeSession.mode && VIEWS[view]) switchView(view);
  updateReconnect();
});
