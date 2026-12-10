import { ApiError, getBook, reserve } from './api';
import { initChrome } from './chrome';
import { $, coverHtml, esc, initTheme, toast } from './shared';
import type { Book } from './shared';

const root = $('#detail');

function related(list: Book[]): string {
  if (!list.length) return '';
  return `<section><h2 class="sec-title">Buku terkait</h2><ul class="books mini">${list
    .map((b) => `<li class="book">${coverHtml(b)}<h3><a href="/buku?id=${b.id}" data-prefetch>${esc(b.t)}</a></h3><div class="by">${esc(b.a)}</div></li>`)
    .join('')}</ul></section>`;
}

function render(b: Book, waiting: number, rel: Book[]): void {
  document.title = `${b.t} | ${document.title.split('|')[1]?.trim() ?? 'Perpustakaan'}`;
  document.querySelector('meta[name="description"]')?.setAttribute('content', (b.syn || `${b.t} oleh ${b.a}`).slice(0, 160));
  const unavailable = b.av === 0 || waiting > 0;
  const facts: [string, string][] = [['Kategori', b.c], ['Tahun terbit', String(b.y)], ['Penerbit', b.pub || '-'], ['Halaman', b.pages ? String(b.pages) : '-'], ['ISBN', b.i]];
  root.innerHTML = `
  <div class="detail-grid">
    <div class="detail-cover">${coverHtml(b)}</div>
    <div class="detail-info">
      <p class="eyebrow"><a href="/#katalog">Kembali ke katalog</a></p>
      <h1>${esc(b.t)}</h1>
      <p class="lead">${esc(b.a)}</p>
      <p><span class="avail ${b.av ? 'ok' : 'no'}">${b.av ? `${b.av} dari ${b.s} eksemplar tersedia` : `Semua ${b.s} eksemplar sedang dipinjam`}</span>
         ${waiting ? `<span class="tag">${waiting} orang mengantre</span>` : ''}</p>
      <div class="actions">
        ${unavailable
          ? '<button class="btn" id="reserve">Reservasi buku ini</button>'
          : '<span class="note">Buku tersedia. Silakan datang ke perpustakaan untuk meminjam.</span>'}
      </div>
      <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <h2>Sinopsis</h2>
      <p class="synopsis">${b.syn ? esc(b.syn) : 'Sinopsis belum tersedia.'}</p>
    </div>
  </div>${related(rel)}`;
  document.getElementById('reserve')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      const r = await reserve(b.id);
      toast(r.status === 'READY' ? 'Buku siap diambil! Cek halaman Akun Saya.' : 'Reservasi berhasil. Anda masuk antrean.');
      btn.textContent = 'Sudah direservasi';
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Gagal mereservasi');
      btn.disabled = false;
    }
  });
}

async function main(): Promise<void> {
  initTheme();
void initChrome();
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (!Number.isInteger(id) || id < 1) { root.innerHTML = '<p>Buku tidak ditemukan. <a href="/">Kembali ke katalog</a></p>'; return; }
  try {
    const { book, waiting, related: rel } = await getBook(id);
    render(book, waiting, rel);
  } catch (err) {
    root.innerHTML = `<p>${err instanceof ApiError && err.status === 404 ? 'Buku tidak ditemukan.' : 'Gagal memuat buku.'} <a href="/">Kembali ke katalog</a></p>`;
  }
}
void main();
