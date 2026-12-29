// Catatan keuangan pribadi.
let financeMonth = localDate().slice(0, 7);
const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const CATEGORIES = ['Makan', 'Transportasi', 'Belanja', 'Tagihan', 'Kesehatan', 'Hiburan', 'Gaji', 'Tabungan', 'Lainnya'];
const sum = (list, type) => list.filter((x) => x.type === type).reduce((n, x) => n + (Number(x.amount) || 0), 0);

function formatAmount(input) {
  const digits = input.value.replace(/\D/g, '').slice(0, 13);
  input.value = digits ? Number(digits).toLocaleString('id-ID') : '';
}

function addFinance(type) {
  const el = (id) => document.getElementById(`fin-${id}`);
  const amount = Number(el('amount').value.replace(/\D/g, ''));
  if (!amount) return showToast('Isi jumlah uangnya dulu');
  const category = el('category').value;
  const date = el('date').value || localDate();
  state.finance.unshift({ id: makeId('fin'), type, amount, category, date, title: el('title').value.trim() || category, updatedAt: Date.now() });
  el('amount').value = el('title').value = '';
  financeMonth = date.slice(0, 7);
  saveState();
  renderContent();
}

function shiftMonth(step) {
  const [y, m] = financeMonth.split('-').map(Number);
  financeMonth = localDate(new Date(y, m - 1 + step, 1)).slice(0, 7);
  renderContent();
}

function exportFinanceCSV() {
  // Awalan =,+,-,@ dinetralkan agar tidak dibaca sebagai rumus.
  const cell = (v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const rows = [['Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Jumlah'],
    ...[...state.finance].sort((a, b) => a.date.localeCompare(b.date))
      .map((x) => [x.date, x.type === 'in' ? 'Masuk' : 'Keluar', x.category, x.title, Number(x.amount) || 0])];
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `keuangan-${localDate()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

VIEWS.finance = () => {
  const list = state.finance.filter((x) => String(x.date).startsWith(financeMonth)).sort((a, b) => b.date.localeCompare(a.date));
  const income = sum(list, 'in');
  const expense = sum(list, 'out');
  const total = sum(state.finance, 'in') - sum(state.finance, 'out');
  const byCategory = CATEGORIES.map((c) => [c, sum(list.filter((x) => x.category === c), 'out')])
    .filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const month = new Date(`${financeMonth}-01T00:00`).toLocaleDateString(window.LOCALE, { month: 'long', year: 'numeric' });
  return `<div class="month"><button class="btn" type="button" aria-label="Bulan sebelumnya" onclick="shiftMonth(-1)">‹</button><h2>${month}</h2>
      <button class="btn" type="button" aria-label="Bulan berikutnya" onclick="shiftMonth(1)">›</button></div>
    <div class="money"><div class="wide"><span>Saldo keseluruhan</span><b>${rupiah(total)}</b></div>
      <div><span>Masuk bulan ini</span><b>${rupiah(income)}</b></div><div><span>Keluar bulan ini</span><b>${rupiah(expense)}</b></div></div>
    <section class="panel form-stack">
      <input id="fin-amount" type="text" inputmode="numeric" placeholder="Jumlah (Rp)" aria-label="Jumlah" oninput="formatAmount(this)" />
      <input id="fin-title" type="text" placeholder="Keterangan (opsional)" aria-label="Keterangan" />
      <div class="pair"><select id="fin-category" aria-label="Kategori">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select>
        <input id="fin-date" type="date" value="${localDate()}" aria-label="Tanggal" /></div>
      <div class="pair"><button class="btn primary" type="button" onclick="addFinance('out')">Catat pengeluaran</button>
        <button class="btn" type="button" onclick="addFinance('in')">Catat pemasukan</button></div></section>
    ${byCategory.length ? panel('Pengeluaran per kategori', byCategory.map(([c, n]) =>
      `<div class="row"><div class="grow"><div class="meta">${c}, ${rupiah(n)}</div><progress max="${expense}" value="${n}"></progress></div></div>`).join('')) : ''}
    ${panel('Transaksi', list.map((x) => `<div class="row"><div class="grow"><div class="title">${escapeHtml(x.title)}</div>
        <div class="meta">${escapeHtml(x.category)}, ${escapeHtml(x.date)}</div></div>
      <b class="${x.type === 'in' ? 'plus' : 'late'}">${x.type === 'in' ? '+' : '−'}${rupiah(Number(x.amount) || 0)}</b>
      <button class="btn ghost danger" type="button" aria-label="Hapus" onclick="removeEntry('finance','${x.id}')">✕</button></div>`).join('') || empty('Belum ada transaksi bulan ini.'),
      '<button class="btn ghost" type="button" onclick="exportFinanceCSV()">Unduh CSV</button>')}`;
};
