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
      <b>${d.getDate()}</b><span>${d.toLocaleDateString('id-ID', { weekday: 'short' })}</span><i class="${busy ? 'busy' : ''}"></i></button>`;
  }).join('');
  const list = state.tasks.filter((t) => getTaskDate(t) === calDate)
    .sort((a, b) => getTaskTime(a).localeCompare(getTaskTime(b)));
  return `<div class="month"><button class="btn" type="button" aria-label="Minggu sebelumnya" onclick="pickDay('${shiftDay(calDate, -7)}')">‹</button>
      <h2>${day.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h2>
      <button class="btn" type="button" aria-label="Minggu berikutnya" onclick="pickDay('${shiftDay(calDate, 7)}')">›</button></div>
    <div class="days">${strip}</div>
    <div class="agenda">${list.map((t) => `<div class="slot"><time>${escapeHtml(getTaskTime(t) || 'Seharian')}</time>${taskRow(t, true)}</div>`).join('') || empty('Belum ada agenda di hari ini.')}</div>
    ${quickAdd().replace(`value="${localDate()}"`, `value="${calDate}"`)}`;
};

function afterRender() {
  document.querySelectorAll('.tab[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === currentView));
  migrateLook();
  applyTheme();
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
setInterval(pullFromOtherDevices, 45000);
window.addEventListener('focus', pullFromOtherDevices);
