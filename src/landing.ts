import { getCatalog, searchBooks } from './api';
import type { BookQuery, Rules, Site } from './api';
import { initChrome } from './chrome';
import { initSlider } from './slider';
import { $, $$, CATS, coverHtml, esc, fillCats, initTheme, renderSlides, rupiah, vt } from './shared';
import type { Book } from './shared';

const qEl = $<HTMLInputElement>('#q');
const catEl = $<HTMLSelectElement>('#cat');
const sortEl = $<HTMLSelectElement>('#sort');
const availEl = $<HTMLInputElement>('#avail');
const booksEl = $<HTMLUListElement>('#books');
const moreEl = $<HTMLButtonElement>('#more');
const statusEl = $('#status');
const st = { page: 1, pages: 1, total: 0 };

/* ---------- Katalog ---------- */
const card = (b: Book): string => `<li class="book">
  ${coverHtml(b)}
  <h3><a href="/buku?id=${b.id}" data-prefetch>${esc(b.t)}</a></h3><div class="by">${esc(b.a)}, ${b.y}</div>
  <div class="meta"><span class="tag">${esc(b.c)}</span>
  <span class="${b.av ? 'ok' : 'no'}">${b.av ? `${b.av} tersedia` : 'Sedang dipinjam'}</span></div></li>`;

function filtersActive(): boolean {
  return !!(qEl.value.trim() || catEl.value || availEl.checked);
}
function resetFilters(): void {
  qEl.value = '';
  catEl.value = '';
  availEl.checked = false;
  syncRadios();
  void runSearch();
}

function paint(list: Book[], append: boolean): void {
  if (append) booksEl.insertAdjacentHTML('beforeend', list.map(card).join(''));
  else if (list.length) booksEl.innerHTML = list.map(card).join('');
  else {
    booksEl.innerHTML = `<li class="empty-state"><span>${filtersActive() ? 'Tidak ada buku yang cocok dengan pencarian ini.' : 'Katalog masih kosong. Pengelola belum menambahkan buku.'}</span>${filtersActive() ? '<button type="button" class="btn ghost sm" id="reset">Hapus semua filter</button>' : ''}</li>`;
    document.getElementById('reset')?.addEventListener('click', resetFilters);
  }
  statusEl.textContent = st.total ? `${st.total} buku ditemukan` : '';
  moreEl.hidden = st.page >= st.pages;
}

function showError(): void {
  statusEl.textContent = '';
  booksEl.innerHTML = '<li class="empty-state"><span>Katalog belum bisa dimuat. Periksa koneksi internet Anda.</span><button type="button" class="btn ghost sm" id="retry">Coba lagi</button></li>';
  document.getElementById('retry')?.addEventListener('click', () => void runSearch());
  moreEl.hidden = true;
}

const query = (): BookQuery => ({ q: qEl.value, category: catEl.value, sort: sortEl.value, avail: availEl.checked, page: st.page });

/** Pencarian ke server dengan fetch priority tinggi; permintaan lama dibatalkan. append=true memuat halaman berikutnya. */
let ctrl: AbortController | undefined;
async function runSearch(append = false): Promise<void> {
  ctrl?.abort();
  ctrl = new AbortController();
  const { signal } = ctrl;
  const prev = st.page;
  st.page = append ? st.page + 1 : 1;
  if (!append) statusEl.textContent = 'Mencari...';
  try {
    const r = await searchBooks(query(), signal);
    if (signal.aborted) return;
    st.pages = r.pages;
    st.total = r.total;
    if (append) paint(r.books, true);
    else vt(() => paint(r.books, false));
  } catch (err) {
    st.page = prev;
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
    if (append) statusEl.textContent = 'Gagal memuat halaman berikutnya. Coba lagi.';
    else showError();
  }
}

/* Kategori sebagai radio: tersinkron dengan pilihan kategori di formulir pencarian */
const catList = $('#catlist');
catList.innerHTML = ['', ...CATS]
  .map((c) => `<label><input type="radio" name="category" value="${c}"${c === '' ? ' checked' : ''}> ${c || 'Semua kategori'}</label>`)
  .join('');
function syncRadios(): void {
  $$<HTMLInputElement>('input[name="category"]').forEach((r) => { r.checked = r.value === catEl.value; });
}
catList.addEventListener('change', (e) => {
  catEl.value = (e.target as HTMLInputElement).value;
  void runSearch();
});

let timer: number | undefined;
qEl.addEventListener('input', () => { window.clearTimeout(timer); timer = window.setTimeout(() => void runSearch(), 250); });
catEl.addEventListener('change', () => { syncRadios(); void runSearch(); });
sortEl.addEventListener('change', () => void runSearch());
availEl.addEventListener('change', () => void runSearch());
moreEl.addEventListener('click', () => void runSearch(true));
$('#layout').addEventListener('click', (e) => {
  const wide = !booksEl.classList.contains('wide');
  vt(() => booksEl.classList.toggle('wide', wide));
  (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(wide));
});
$('#sform').addEventListener('submit', (e) => {
  e.preventDefault();
  void runSearch();
  $('#katalog').scrollIntoView({ behavior: 'smooth' });
});

/* ---------- Jam layanan & informasi (data dari pengelola) ---------- */
function clock(tz: string): { weekend: boolean; mins: number } {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())) p[x.type] = x.value;
  return { weekend: p.weekday === 'Sat' || p.weekday === 'Sun', mins: Number(p.hour) * 60 + Number(p.minute) };
}
const toMin = (t: string): number => { const [h, m] = t.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };

function renderToday(site: Site): void {
  if (!site.weekdayOpen && !site.weekendOpen) return; // jam belum diisi: tidak ada yang ditampilkan
  const { weekend, mins } = clock(site.timezone);
  const open = weekend ? site.weekendOpen : site.weekdayOpen;
  const close = weekend ? site.weekendClose : site.weekdayClose;
  let state = 'Tutup hari ini';
  if (open && close) state = mins < toMin(open) ? `Buka pukul ${open}` : mins < toMin(close) ? `Buka sampai ${close}` : 'Sudah tutup';
  const box = $('#today');
  box.innerHTML = `<h2>Hari ini</h2><p class="today-state">${esc(state)}</p><p>Jam lengkap ada di bagian <a href="#informasi">Informasi</a>.</p>`;
  box.hidden = false;
}

function renderInfo(site: Site, rules: Rules): void {
  const hrs = (o: string, c: string): string => (o && c ? `${o} sampai ${c}` : 'Tutup');
  const hours = site.weekdayOpen || site.weekendOpen
    ? `<div><h3>Jam layanan</h3><dl class="hrs"><dt>Senin sampai Jumat</dt><dd>${hrs(site.weekdayOpen, site.weekdayClose)}</dd><dt>Sabtu dan Minggu</dt><dd>${hrs(site.weekendOpen, site.weekendClose)}</dd></dl></div>` : '';
  const contact: string[] = [];
  if (site.address) contact.push(`<li>${esc(site.address)}</li>`);
  if (site.phone) contact.push(`<li>Telepon: <a href="tel:${esc(site.phone.replace(/[^+\d]/g, ''))}">${esc(site.phone)}</a></li>`);
  if (site.email) contact.push(`<li>Email: <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></li>`);
  const visit = contact.length ? `<div><h3>Alamat dan kontak</h3><ul class="contact">${contact.join('')}</ul></div>` : '';
  const rule = `<div><h3>Aturan peminjaman</h3><dl class="rules">
    <dt>Masa pinjam</dt><dd>${rules.loanDays} hari</dd>
    <dt>Pinjaman sekaligus</dt><dd>${rules.maxActiveLoans} buku</dd>
    <dt>Perpanjangan</dt><dd>Maksimal ${rules.maxRenewals} kali</dd>
    <dt>Denda terlambat</dt><dd>${rupiah(rules.finePerDay)} per hari</dd>
    <dt>Reservasi ditahan</dt><dd>${rules.holdDays} hari</dd></dl>
    <p class="muted" style="margin-top:.6rem">Perpanjangan tidak berlaku untuk pinjaman terlambat atau buku yang sedang diantre anggota lain.</p></div>`;
  $('#info-body').innerHTML = hours + visit + rule;
  $('#informasi').hidden = false;
}

/* ---------- Mulai ---------- */
async function main(): Promise<void> {
  initTheme();
  fillCats(catEl, true);
  statusEl.textContent = 'Memuat katalog...';
  const [chrome] = await Promise.all([
    initChrome(),
    (async () => {
      try {
        const { books, slides, total, pages } = await getCatalog('high'); // data kritis untuk render awal
        st.total = total;
        st.pages = pages;
        paint(books, false);
        const track = $('#beranda').querySelector<HTMLElement>('.track');
        if (track && slides.length) {
          renderSlides(track, slides);
          $('#sorotan').hidden = false; // pita Sorotan hanya tampil bila pengelola punya foto
          initSlider($('#beranda'));
        }
      } catch {
        showError();
      }
    })(),
  ]);
  if (chrome) { renderToday(chrome.site); renderInfo(chrome.site, chrome.rules); }
}
void main();
