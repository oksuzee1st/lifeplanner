// Kolase foto Journey, halaman Album, dan detail foto + caption.
// Pola: p=foto, w=foto lebar, b=foto besar; s, k, d=petak warna.
const MOSAIC = 'wpskppppbddppppkspw'.split('');
const isShot = (c) => 'pwb'.includes(c);

function mosaic(list) {
  if (!list.length) return empty('Belum ada foto. Tambahkan lewat Journey.');
  let html = '', used = 0;
  // Berhenti di akhir baris setelah foto terakhir (tiap baris = 4 petak; petak besar mengisi dua baris).
  let cells = 0;
  for (let i = 0; used < list.length || cells % 4; i++) {
    const c = MOSAIC[i % MOSAIC.length];
    cells += c === 'b' ? 4 : c === 'w' ? 2 : 1;
    const j = isShot(c) ? list[used] : null;
    if (j) {
      used++;
      html += `<button type="button" class="tile ${c}" onclick="openStory('${escapeHtml(j.id)}')"><img data-photo="${escapeHtml(j.id)}" alt="${escapeHtml(j.title)}"></button>`;
    } else html += `<i class="tile ${isShot(c) ? `${c} k` : c}" aria-hidden="true"></i>`;
  }
  return `<div class="mosaic-wrap"><div class="mosaic">${html}</div></div>`;
}
const shots = () => state.journal.filter((j) => j.hasPhoto).sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.updatedAt || 0) - (a.updatedAt || 0));

VIEWS.album = () => {
  setTimeout(hydratePhotos);
  return panel('Album Journey', `${mosaic(shots())}<button class="btn full" type="button" onclick="switchView('goals')">Tambah foto di Journey</button>`);
};

function openStory(id) {
  const j = state.journal.find((x) => x.id === id);
  if (!j) return;
  let d = document.getElementById('story-dialog');
  if (!d) { d = document.body.appendChild(document.createElement('dialog')); d.id = 'story-dialog'; }
  const src = document.querySelector(`img[data-photo="${id}"]`)?.getAttribute('src') || '';
  d.innerHTML = `<div class="form-stack"><img src="${escapeHtml(src)}" alt="${escapeHtml(j.title)}">
    <h2>${escapeHtml(j.title)}</h2><div class="item-meta">${escapeHtml(j.date)}</div>
    <label>Caption<textarea id="story-caption" rows="3" placeholder="Ceritakan momen ini">${escapeHtml(j.caption || '')}</textarea></label>
    <div class="actions end"><button class="btn ghost danger" type="button" onclick="deleteStory('${id}')">Hapus</button>
    <button class="btn" type="button" onclick="this.closest('dialog').close()">Tutup</button>
    <button class="btn primary" type="button" onclick="saveCaption('${id}')">Simpan</button></div></div>`;
  d.showModal();
}
function saveCaption(id) {
  const j = state.journal.find((x) => x.id === id);
  if (!j) return;
  j.caption = document.getElementById('story-caption').value.trim();
  j.updatedAt = Date.now();
  saveState();
  document.getElementById('story-dialog').close();
  showToast('Caption tersimpan');
}
function deleteStory(id) {
  removeJournal(id);
  if (!state.journal.some((x) => x.id === id)) document.getElementById('story-dialog').close();
}
