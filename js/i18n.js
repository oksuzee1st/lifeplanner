// Bahasa: Inggris (default) / Indonesia. Teks asli aplikasi = Indonesia, diterjemahkan saat tampil.
const LANG = localStorage.getItem('lp_lang2') === 'id' ? 'id' : 'en';
window.LOCALE = LANG === 'id' ? 'id-ID' : 'en-US';
document.documentElement.lang = LANG;
function setLang(l) { localStorage.setItem('lp_lang2', l); location.reload(); }

const EN = Object.fromEntries(`Lewati~Skip
Tema~Theme
Akun Google~Google account
Belum terhubung~Not connected
Halaman~Pages
Beranda~Home
Kalender~Calendar
Tugas & Pengingat~Tasks & Reminders
Habit Harian~Daily Habits
Catatan~Notes
Target & Journey~Goals & Journey
Album Foto~Photo Album
Keuangan~Finance
Tampilan~Appearance
Akun & Sinkronisasi~Account & Sync
Drive & Notif~Drive & Alerts
Belum Aktif~Inactive
Izin Notif~Allow alerts
Simpan Drive~Save to Drive
Bunyi Lonceng~Bell sound
Tes Bunyi & Notifikasi~Test sound & alert
Pasang di layar utama~Add to Home Screen
Keluar akun~Sign out
Masuk & sync~Sign in & sync
Masuk~Sign in
Ekspor~Export
Keluar~Sign out
Sambungkan~Connect
Tugas~Tasks
Target~Goals
Lainnya~More
Edit tugas~Edit task
Judul~Title
Tanggal~Date
Jam~Time
Batal~Cancel
Simpan perubahan~Save changes
Sesi Google berakhir. Data tetap aman di perangkat.~Google session ended. Your data is safe on this device.
Persetujuan penggunaan data~Data use consent
Jika masuk dengan Google, Life Planner akan:~If you sign in with Google, Life Planner will:
membaca nama, email, dan foto profil Anda;~read your name, email and profile photo;
menyimpan file backup dan foto kegiatan Anda lewat aplikasi ini di Google Drive;~store your backup and activity photos in Google Drive;
membuat, mengubah, dan menghapus acara Google Calendar untuk tugas Anda.~create, edit and delete Google Calendar events for your tasks.
Data tersimpan di browser ini dan akun Google Anda. Selengkapnya di~Data is stored in this browser and your Google account. Details in the
Setuju dan lanjutkan~Agree and continue
Kebijakan privasi~Privacy policy
Ganti Tema~Change theme
Tutup menu~Close menu
Tambah foto di Journey~Add photos in Journey
Hapus~Delete
Tutup~Close
Simpan~Save
Ceritakan momen ini~Tell the story of this moment
Belum ada foto. Tambahkan lewat Journey.~No photos yet. Add them in Journey.
Album Journey~Journey album
Buka album foto~Open photo album
Caption tersimpan~Caption saved
Mode Lokal~Local mode
Penyimpanan lokal~Local storage
Pengguna Lokal~Local user
Judul tugas belum diisi~Enter a task title
Pengingat diperbarui~Reminder updated
Pengingat diperbarui & tersinkron ke Calendar~Reminder updated and synced to Calendar
Pengingat dihapus~Reminder deleted
Nama habit belum diisi~Enter a habit name
Catatan masih kosong~The note is empty
Catatan Tanpa Judul~Untitled note
Backup JSON berhasil diimpor~Backup imported
Tambah target~Add goal
Catat~Log
Tambah~Add
Kurangi~Decrease
Target, misalnya Baca 12 buku~Goal, e.g. Read 12 books
Nama target~Goal name
Tenggat~Deadline
Jumlah~Amount
Apa kemajuan hari ini?~What progress did you make today?
Tambah foto~Add photo
Sedang dikejar~In progress
Tercapai~Achieved
Belum ada target aktif.~No active goals yet.
Target yang selesai akan muncul di sini.~Completed goals will appear here.
Bawaan~Default
Warna~Colors
Tombol dan aksen~Buttons and accent
Warna kaca menu~Menu glass color
Background halaman~Page background
Gambar latar~Background image
Foto sendiri~Your own photo
Tersimpan di perangkat ini saja~Stored on this device only
Pilih gambar~Choose image
Peredupan gambar~Image dimming
Agar teks tetap terbaca~Keeps text readable
Ukuran~Size
Lebar halaman~Page width
Berpengaruh di layar lebar~Affects wide screens
Ukuran teks~Text size
Semua halaman~All pages
Kembalikan ke bawaan~Reset to default
Fokus~Focus
Jeda~Pause
Mulai fokus~Start focus
Habit hari ini~Today’s habits
Belum ada habit. Buat di halaman Habit Harian.~No habits yet. Create one in Daily Habits.
Belum ada habit.~No habits yet.
Perlu dikerjakan hari ini~Due today
Tugas berikutnya~Next tasks
Semua beres. Tambahkan tugas di kolom di atas.~All done. Add a task above.
untuk hari ini~for today
Salin ringkasan harian~Copy daily summary
Ringkasan disalin~Summary copied
Semua~All
Hari ini~Today
Terlambat~Overdue
Mendatang~Upcoming
Tanpa tanggal~No date
Aktif~Active
Selesai~Done
Tidak ada tugas di daftar ini.~No tasks in this list.
Tambah tugas~Add task
Apa yang perlu dikerjakan?~What needs doing?
Judul tugas~Task title
Kirim tugas bertanggal ke Google Calendar~Send dated tasks to Google Calendar
Selesai hari ini~Done today
7 hari terakhir~Last 7 days
Habit baru, misalnya Baca 10 halaman~New habit, e.g. Read 10 pages
Tambah habit~Add habit
Judul catatan~Note title
Tulis catatan~Write a note
Simpan catatan~Save note
Cari tugas~Search tasks
Di Calendar~In Calendar
Antre sync~Waiting to sync
Terhubung~Connected
Perlu Sync~Needs sync
Lokal~Local
Tersinkron~Synced
Ketuk untuk sync~Tap to sync
Sinkronisasi~Sync
Belum masuk, data hanya di perangkat ini~Not signed in; data stays on this device
Ganti akun~Switch account
Cadangkan ke Drive~Back up to Drive
Ambil dari Drive~Restore from Drive
Digabungkan dengan data di perangkat ini~Merged with data on this device
Muat~Load
Antrean Calendar~Calendar queue
Sync sekarang~Sync now
Akses Google~Google access
Cabut izin dan keluar~Revoke access and sign out
Cabut akses~Revoke
Data lokal~Local data
Unduh semua data sebagai JSON~Download all data as JSON
Ekspor JSON~Export JSON
Impor~Import
Gabungkan data dari file backup~Merge data from a backup file
Pilih file~Choose file
Saldo keseluruhan~Total balance
Masuk bulan ini~Income this month
Keluar bulan ini~Spent this month
Catat pengeluaran~Log expense
Catat pemasukan~Log income
Unduh CSV~Download CSV
Bulan sebelumnya~Previous month
Bulan berikutnya~Next month
Jumlah (Rp)~Amount (Rp)
Keterangan (opsional)~Note (optional)
Keterangan~Note
Kategori~Category
Makan~Food
Transportasi~Transport
Belanja~Shopping
Tagihan~Bills
Kesehatan~Health
Hiburan~Entertainment
Gaji~Salary
Tabungan~Savings
Isi jumlah uangnya dulu~Enter an amount first
Jenis~Type
Pengeluaran per kategori~Spending by category
Transaksi~Transactions
Belum ada transaksi bulan ini.~No transactions this month.
Seharian~All day
Belum ada agenda di hari ini.~Nothing scheduled for this day.
Minggu sebelumnya~Previous week
Minggu berikutnya~Next week
Tulis cerita atau pilih foto~Write a story or choose a photo
Foto kegiatan~Activity photo
Nama target belum diisi~Enter a goal name
Target tercapai~Goal achieved
Background dipasang~Background set
Gambar tidak bisa dipakai atau terlalu besar~Image unusable or too large
Sudah terpasang~Already installed
Tersambung kembali~Back online
Notifikasi diizinkan~Alerts allowed
Tes pengingat berhasil~Test reminder works
Pengingat~Reminder
Membuka jendela masuk Google...~Opening Google sign-in...
Data Drive digabungkan~Drive data merged
Belum ada backup di Drive~No backup in Drive yet
Login Google dulu untuk backup Drive~Sign in with Google to back up
Offline: data aman di perangkat~Offline: data is safe on this device
Backup tersimpan ke Google Drive~Backup saved to Google Drive
Perlu akun Google dan koneksi internet~Needs a Google account and internet
Tugas tersinkron ke Google Calendar~Task synced to Google Calendar
Sisa tugas~Tasks left
Tidak ada agenda berikutnya~Nothing coming up
Buka aplikasi~Open app
Bahasa~Language
Cabut akses Google? Data di perangkat ini dan di Drive tidak dihapus.~Revoke Google access? Data on this device and in Drive is kept.`.split('\n').map((l) => l.split('~')));

const RULES = [
  [/^Halo, kamu$/, 'Hello there'], [/^Halo, Pengguna Lokal$/, 'Hello there'], [/^Halo, (.*)/, 'Hello, $1'], [/^Ada$/, 'You have'], [/^(\d+) tugas$/, '$1 tasks'],
  [/^(\d+) tugas aktif, (\d+) dari (\d+) habit selesai$/, '$1 active tasks, $2 of $3 habits done'],
  [/^(\d+) hari beruntun$/, '$1-day streak'], [/^Terlambat, (.*)/, 'Overdue, $1'], [/^Terakhir: belum pernah$/, 'Last: never'], [/^Terakhir: (.*)/, 'Last: $1'],
  [/^(\d+) perubahan menunggu$/, '$1 changes waiting'], [/^(\d+) dari (\d+) \((\d+%)\)(.*)/, '$1 of $2 ($3)$4'],
  [/^Hapus "(.*)"\?$/, 'Delete "$1"?'], [/^Progres (.*)/, 'Progress $1'],
  [/^Ada (\d+) data Mode Tamu di perangkat ini\. Gabungkan ke (.*)\?/, 'There are $1 guest items on this device. Merge into $2? They will also be saved to that account’s Drive. Choose Cancel to keep them separate.']
];
function tr(s) {
  const key = s.replace(/\s+/g, ' ').trim();
  let out = EN[key];
  if (!out) { const r = RULES.find(([re]) => re.test(key)); if (r) out = key.replace(r[0], r[1]); }
  return out ? s.replace(s.trim(), () => out) : s;
}
if (LANG === 'en') {
  // Teks buatan pengguna tidak diterjemahkan.
  const USER = 'textarea, input[type=checkbox] ~ .grow > .title, .notes article h2, .notes article p, .timeline .grow, #story-dialog h2';
  const ATTRS = ['placeholder', 'aria-label', 'title'];
  const walk = (n) => {
    if (n.nodeType === 3) {
      if (!n.parentElement?.closest(USER + ', script, style')) { const t = tr(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
    } else if (n.nodeType === 1) {
      ATTRS.forEach((a) => { const v = n.getAttribute(a); if (v && tr(v) !== v) n.setAttribute(a, tr(v)); });
      n.childNodes.forEach(walk);
    }
  };
  new MutationObserver((list) => list.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(walk) : walk(m.target))))
    .observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  walk(document.body);
  const ask = window.confirm.bind(window);
  window.confirm = (msg) => ask(tr(msg));
}

// Saat slider/warna digeser: pratinjau saja, simpan ketika dilepas.
function previewColor(key, value) {
  state.look = { ...state.look, [key]: value };
  document.body.classList.add('adjusting');
  applyTheme();
}
document.addEventListener('change', () => document.body.classList.remove('adjusting'));
const baseLook = VIEWS.look;
VIEWS.look = () => `<section class="panel"><div class="row"><div class="grow"><div class="title">Bahasa</div></div><div class="segmented">
  <button type="button" class="${LANG === 'en' ? 'selected' : ''}" onclick="setLang('en')">English</button>
  <button type="button" class="${LANG === 'id' ? 'selected' : ''}" onclick="setLang('id')">Indonesia</button></div></div></section>${baseLook()}`;
