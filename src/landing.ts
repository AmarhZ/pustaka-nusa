import { getCatalog, searchBooks } from './api';
import type { BookQuery } from './api';
import { initSlider } from './slider';
import { $, $$, CATS, ICON, coverHtml, esc, fillCats, initTheme, renderSlides, vt } from './shared';
import type { Book } from './shared';

const qEl = $<HTMLInputElement>('#q');
const catEl = $<HTMLSelectElement>('#cat');
const sortEl = $<HTMLSelectElement>('#sort');
const availEl = $<HTMLInputElement>('#avail');
const booksEl = $<HTMLUListElement>('#books');
const moreEl = $<HTMLButtonElement>('#more');
const statusEl = $('#status');
const st = { page: 1, pages: 1, total: 0 };

const card = (b: Book): string => `<li class="book">
  ${coverHtml(b)}
  <h3><a href="/buku?id=${b.id}" data-prefetch>${esc(b.t)}</a></h3><div class="by">${esc(b.a)} · ${b.y}</div>
  <div class="meta"><span class="tag">${esc(b.c)}</span>
  <span class="${b.av ? 'ok' : 'no'}">${b.av ? `${b.av} tersedia` : 'Dipinjam'}</span></div></li>`;

function paint(list: Book[], append: boolean): void {
  const html = list.map(card).join('');
  if (append) booksEl.insertAdjacentHTML('beforeend', html);
  else booksEl.innerHTML = html || '<li>Tidak ada hasil.</li>';
  statusEl.textContent = `${st.total} buku ditemukan`;
  moreEl.hidden = st.page >= st.pages;
}

const query = (): BookQuery => ({ q: qEl.value, category: catEl.value, sort: sortEl.value, avail: availEl.checked, page: st.page });

/** Pencarian ke server dengan fetch priority tinggi; request lama dibatalkan. append=true -> muat halaman berikutnya. */
let ctrl: AbortController | undefined;
async function runSearch(append = false): Promise<void> {
  ctrl?.abort();
  ctrl = new AbortController();
  const { signal } = ctrl;
  const prev = st.page;
  st.page = append ? st.page + 1 : 1;
  if (!append) statusEl.textContent = 'Mencari…';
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
    statusEl.textContent = 'Gagal memuat data. Coba lagi.';
  }
}

let timer: number | undefined;
qEl.addEventListener('input', () => { window.clearTimeout(timer); timer = window.setTimeout(() => void runSearch(), 200); });
catEl.addEventListener('change', () => { syncChips(); void runSearch(); });
sortEl.addEventListener('change', () => void runSearch());
availEl.addEventListener('change', () => void runSearch());
moreEl.addEventListener('click', () => void runSearch(true));
$('#layout').addEventListener('click', () => vt(() => booksEl.classList.toggle('wide')));

/* Chip kategori populer */
const chips = $('#chips');
chips.innerHTML = CATS.map((c) => `<button type="button" class="chip" data-cat="${c}" aria-pressed="false">${ICON[c]} ${c}</button>`).join('');
function syncChips(): void {
  $$('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === catEl.value)));
}
chips.addEventListener('click', (e) => {
  const cat = (e.target as HTMLElement).closest<HTMLElement>('.chip')?.dataset.cat;
  if (!cat) return;
  catEl.value = catEl.value === cat ? '' : cat;
  syncChips();
  void runSearch();
  $('#cari').scrollIntoView({ behavior: 'smooth' });
});
$('#sform').addEventListener('submit', (e) => {
  e.preventDefault();
  void runSearch();
  $('#cari').scrollIntoView({ behavior: 'smooth' });
});

/* Status buka/tutup (zona waktu Papua) */
const HOURS: Record<string, [number, number]> = { Sat: [9, 16], Sun: [9, 16] };
function paintOpen(): void {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jayapura', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())) p[x.type] = x.value;
  const now = Number(p.hour) + Number(p.minute) / 60;
  const [open, close] = HOURS[p.weekday ?? ''] ?? [8, 20];
  const isOpen = now >= open && now < close;
  $$('.js-open').forEach((el) => {
    el.dataset.open = String(isOpen);
    el.textContent = isOpen ? `● Buka sekarang · tutup pukul ${close}.00` : '● Tutup sekarang';
  });
}

async function main(): Promise<void> {
  initTheme();
  paintOpen();
  fillCats(catEl, true);
  statusEl.textContent = 'Memuat katalog…';
  const hero = document.querySelector<HTMLElement>('#beranda');
  try {
    const { books, slides, total, pages } = await getCatalog('high'); // data kritis untuk render awal
    st.total = total;
    st.pages = pages;
    paint(books, false);
    const track = hero?.querySelector<HTMLElement>('.track');
    if (track && slides.length) renderSlides(track, slides);
  } catch {
    statusEl.textContent = 'Gagal memuat katalog. Muat ulang halaman.';
  }
  if (hero) initSlider(hero);
}
void main();
