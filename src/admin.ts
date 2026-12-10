import {
  addMember, createBook, deleteBook, listBooks, listUsers, logout, lookupIsbn, setUserActive, updateBook, uploadImage,
} from './api';
import { initCirc, renderCirc } from './admin-circ';
import { initSite, renderSite } from './admin-site';
import { initChrome } from './chrome';
import { initCsv } from './admin-csv';
import { renderReports } from './admin-reports';
import { compress, initSlideAdmin, renderSlideList } from './admin-slides';
import { $, $$, CATS, esc, fillCats, initTheme, toast, vt } from './shared';
import type { Book, Category, User } from './shared';

type SortKey = 't' | 'a' | 'c' | 'y' | 's';
type Field = HTMLInputElement | HTMLSelectElement;

let books: Book[] = [];
let users: User[] = [];
let sortKey: SortKey = 't';
let sortDir: 1 | -1 = 1;

const aq = $<HTMLInputElement>('#aq');
const acat = $<HTMLSelectElement>('#acat');
const form = $<HTMLFormElement>('#bf');
const fid = $<HTMLInputElement>('#fid');
const ft = $<HTMLInputElement>('#ft');
const fa = $<HTMLInputElement>('#fa');
const fc = $<HTMLSelectElement>('#fc');
const fi = $<HTMLInputElement>('#fi');
const fy = $<HTMLInputElement>('#fy');
const fs = $<HTMLInputElement>('#fs');
const ftitle = $('#ftitle');
const fp = $<HTMLInputElement>('#fp');
const fpg = $<HTMLInputElement>('#fpg');
const fsyn = $<HTMLTextAreaElement>('#fsyn');
const fcover = $<HTMLInputElement>('#fcover');
const fcprev = $<HTMLImageElement>('#fcprev');
let coverUrl: string | null = null; // sampul tersimpan / hasil ISBN
let coverBlob: Blob | null = null; // sampul baru yang belum diunggah
let coverPreview = '';

function paintCover(): void {
  const src = coverPreview || coverUrl || '';
  fcprev.src = src;
  fcprev.hidden = !src;
}
function setCoverBlob(b: Blob | null): void {
  if (coverPreview) URL.revokeObjectURL(coverPreview);
  coverBlob = b;
  coverPreview = b ? URL.createObjectURL(b) : '';
  paintCover();
}

/** Jalankan aksi API; tampilkan pesan galat sebagai toast. */
async function guard<T>(p: Promise<T>): Promise<T | undefined> {
  try {
    return await p;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Terjadi kesalahan');
    return undefined;
  }
}

/* ---------- Tab / modul (view transitions) ---------- */
function showTab(name: string): void {
  vt(() => {
    $$<HTMLButtonElement>('.side button').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === name);
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    $$('[data-p]').forEach((p) => { p.hidden = p.dataset.p !== name; });
    if (name === 'dash') renderStats();
    if (name === 'banner') renderSlideList();
    if (name === 'site') void renderSite();
    if (name === 'circ') void renderCirc();
    if (name === 'reports') void renderReports();
  });
}
$$<HTMLButtonElement>('.side button').forEach((b) =>
  b.addEventListener('click', () => {
    const tab = b.dataset.tab ?? 'dash';
    if (tab === 'form') resetForm();
    showTab(tab);
  }),
);
$('#logout').addEventListener('click', async () => {
  await logout().catch(() => undefined);
  location.replace('/login');
});

/* ---------- Dashboard ---------- */
function renderStats(): void {
  const total = books.reduce((sum, b) => sum + b.s, 0);
  const out = books.filter((b) => !b.s).length;
  const cards: [string, number][] = [
    ['Judul', books.length],
    ['Total eksemplar', total],
    ['Judul habis', out],
    ['Anggota aktif', users.filter((u) => u.r === 'Anggota' && u.on).length],
  ];
  $('#stats').innerHTML = cards.map(([label, n]) => `<div class="card stat"><b>${n}</b>${label}</div>`).join('');
  const counts = CATS.map((c) => books.filter((b) => b.c === c).length);
  const max = Math.max(1, ...counts);
  $('#chart').innerHTML = CATS.map(
    (c, i) =>
      `<div class="row"><span>${c}</span><div class="bar-track"><div class="bar-fill" style="width:${((counts[i] ?? 0) / max) * 100}%"></div></div><b>${counts[i]}</b></div>`,
  ).join('');
}

/* ---------- Daftar buku: sort & filter ---------- */
const cmp = (x: string | number, y: string | number): number =>
  typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));

function renderList(): void {
  const q = aq.value.toLowerCase();
  const c = acat.value;
  const rows = books
    .filter((b) => (!c || b.c === c) && (b.t + b.a).toLowerCase().includes(q))
    .sort((x, y) => cmp(x[sortKey], y[sortKey]) * sortDir);
  $('#abody').innerHTML =
    rows
      .map(
        (b) => `<tr><td>${esc(b.t)}</td><td>${esc(b.a)}</td><td>${b.c}</td><td>${b.y}</td><td>${b.s}</td>
<td><button class="btn sm" data-e="${b.id}">Edit</button> <button class="btn sm danger" data-d="${b.id}">Hapus</button></td></tr>`,
      )
      .join('') || '<tr><td colspan="6">Tidak ada data.</td></tr>';
}
$$<HTMLTableCellElement>('th[data-s]').forEach((th) =>
  th.addEventListener('click', () => {
    const key = th.dataset.s as SortKey;
    sortDir = sortKey === key ? (sortDir === 1 ? -1 : 1) : 1;
    sortKey = key;
    $$('th[data-s]').forEach((x) => x.setAttribute('aria-sort', x === th ? (sortDir === 1 ? 'ascending' : 'descending') : 'none'));
    vt(renderList);
  }),
);
aq.addEventListener('input', renderList);
acat.addEventListener('change', () => vt(renderList));

$('#abody').addEventListener('click', async (e: MouseEvent) => {
  const { e: editId, d: delId } = (e.target as HTMLElement).dataset;
  if (editId) {
    const b = books.find((x) => x.id === Number(editId));
    if (!b) return;
    fid.value = String(b.id);
    ft.value = b.t; fa.value = b.a; fc.value = b.c; fi.value = b.i;
    fy.value = String(b.y); fs.value = String(b.s);
    fp.value = b.pub; fpg.value = b.pages ? String(b.pages) : ''; fsyn.value = b.syn;
    setCoverBlob(null); coverUrl = b.cover; paintCover();
    ftitle.textContent = 'Edit Buku';
    showTab('form');
  }
  if (delId && confirm('Hapus buku ini?')) {
    if (await guard(deleteBook(Number(delId)))) {
      books = books.filter((x) => x.id !== Number(delId));
      vt(renderList);
      toast('Buku dihapus');
    }
  }
});

/* ---------- Form tambah/edit + validasi ---------- */
function resetForm(): void {
  form.reset();
  fid.value = '';
  ftitle.textContent = 'Tambah Buku';
  coverUrl = null; setCoverBlob(null); $('#fisbn-msg').textContent = '';
  $$('#bf .err').forEach((e) => { e.textContent = ''; });
}
$('#fr').addEventListener('click', resetForm);

function messageFor(f: Field): string {
  const v = f.validity;
  if (v.valid) return '';
  if (v.valueMissing) return 'Wajib diisi';
  if (v.patternMismatch) return 'Format tidak valid (10 atau 13 digit)';
  return 'Nilai di luar batas / terlalu pendek';
}

form.addEventListener('submit', async (e: SubmitEvent) => {
  e.preventDefault();
  let ok = true;
  $$<Field>('#bf input:not([type=hidden]):not([type=file]), #bf select').forEach((f) => {
    const msg = messageFor(f);
    const slot = f.parentElement?.querySelector('.err');
    if (slot) slot.textContent = msg;
    if (msg) ok = false;
  });
  if (!ok) return;

  let cover = coverUrl;
  if (coverBlob) {
    const url = await guard(uploadImage(coverBlob));
    if (!url) return;
    cover = url;
  }
  const data: Omit<Book, 'id' | 'av'> = {
    t: ft.value.trim(), a: fa.value.trim(), c: fc.value as Category,
    i: fi.value, y: Number(fy.value), s: Number(fs.value),
    pub: fp.value.trim(), pages: fpg.value ? Number(fpg.value) : null, syn: fsyn.value.trim(), cover,
  };
  const id = Number(fid.value);
  const saved = await guard(id ? updateBook(id, data) : createBook(data));
  if (!saved) return;
  books = id ? books.map((b) => (b.id === id ? saved : b)) : [...books, saved];
  toast('Buku tersimpan');
  resetForm();
  renderList();
  showTab('buku');
});

/* ---------- Pengguna ---------- */
function renderUsers(): void {
  $('#ubody').innerHTML = users
    .map((u) => {
      const label = u.on ? 'Aktif' : u.r === 'Anggota' ? 'Setujui' : 'Nonaktif';
      return `<tr><td>${esc(u.n)}</td><td>${esc(u.e)}</td><td>${esc(u.no ?? '-')}</td><td>${u.r}</td>
<td><button class="btn sm ${u.on ? '' : 'ghost'}" data-u="${esc(u.id)}">${label}</button></td></tr>`;
    })
    .join('') || '<tr><td colspan="5">Belum ada pengguna.</td></tr>';
}
$('#mf').addEventListener('submit', async (e: SubmitEvent) => {
  e.preventDefault();
  const v = (id: string): string => $<HTMLInputElement>(id).value;
  const u = await guard(addMember(v('#mname').trim(), v('#memail').trim(), v('#mpass')));
  if (!u) return;
  users = [...users, u];
  $<HTMLFormElement>('#mf').reset();
  toast(`Anggota ditambahkan: ${u.no ?? ''}`);
  renderUsers();
});
$('#ubody').addEventListener('click', async (e: MouseEvent) => {
  const id = (e.target as HTMLElement).dataset.u;
  const user = users.find((u) => u.id === id);
  if (!user) return;
  const saved = await guard(setUserActive(user.id, !user.on));
  if (!saved) return;
  users = users.map((u) => (u.id === saved.id ? saved : u));
  renderUsers();
  renderStats();
});

/* ---------- Isi data lebih cepat: ISBN, sampul, CSV ---------- */
function initBookExtras(): void {
  fcover.addEventListener('change', async () => {
    const f = fcover.files?.[0];
    if (!f) return;
    try { setCoverBlob(await compress(f)); } catch (e) { toast(e instanceof Error ? e.message : 'Gagal memproses gambar'); }
  });
  $('#fisbn').addEventListener('click', async () => {
    const msg = $('#fisbn-msg');
    const isbn = fi.value.replace(/[\s-]/g, '');
    if (!/^(\d{10}|\d{13})$/.test(isbn)) { msg.textContent = 'Isi ISBN 10 atau 13 digit dulu.'; return; }
    msg.textContent = 'Mencari…';
    const info = await guard(lookupIsbn(isbn));
    if (!info) { msg.textContent = 'Tidak ditemukan. Isi manual.'; return; }
    fi.value = isbn;
    if (!ft.value) ft.value = info.title;
    if (!fa.value) fa.value = info.author;
    if (!fy.value && info.year) fy.value = String(info.year);
    if (!fc.value && CATS.includes(info.category as Category)) fc.value = info.category;
    if (!fp.value) fp.value = info.publisher;
    if (!fpg.value && info.pages) fpg.value = String(info.pages);
    if (!fsyn.value) fsyn.value = info.synopsis;
    if (!coverUrl && !coverBlob && info.coverUrl) { coverUrl = info.coverUrl; paintCover(); }
    msg.textContent = `Terisi dari "${info.title}". Periksa kembali sebelum menyimpan.`;
  });
  initCsv(async () => {
    books = (await guard(listBooks())) ?? books;
    renderList();
    renderStats();
  });
}

/* ---------- Boot ---------- */
async function main(): Promise<void> {
  initTheme();
  fillCats(acat, true);
  fillCats(fc, false);
  void initChrome();
  initSite();
  initCirc();
  initBookExtras();
  const [b, u] = await Promise.all([guard(listBooks()), guard(listUsers()), initSlideAdmin()]);
  books = b ?? [];
  users = u ?? [];
  renderStats();
  renderList();
  renderUsers();
}
void main();
