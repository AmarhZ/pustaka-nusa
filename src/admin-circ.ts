import { createLoan, findMembers, listLoans, listReady, renewLoan, returnLoan, searchBooks } from './api';
import type { LoanView } from './api';
import { $, esc, fmtDate, rupiah, toast, vt } from './shared';
import type { Book } from './shared';

let selected: Book | null = null;

const debounce = (fn: () => void, ms = 250): (() => void) => {
  let t: number | undefined;
  return () => { window.clearTimeout(t); t = window.setTimeout(fn, ms); };
};
const msg = (m: string): void => { $('#lmsg').textContent = m; };

function row(l: LoanView): string {
  const late = l.overdueDays > 0 && !l.returnedAt;
  const actions = l.returnedAt
    ? `<small>Kembali ${fmtDate(l.returnedAt)}</small>`
    : `<button class="btn sm" data-ret="${l.id}">Kembalikan</button> <button class="btn sm ghost" data-ren="${l.id}">Perpanjang</button>`;
  return `<tr><td>${esc(l.member?.name ?? '')}<br><small>${esc(l.member?.memberNo ?? '')}</small></td><td>${esc(l.book.title)}</td>
<td>${fmtDate(l.borrowedAt)}</td><td>${fmtDate(l.dueAt)}${late ? `<br><b class="no">terlambat ${l.overdueDays} hari</b>` : ''}</td>
<td>${l.fine ? rupiah(l.fine) : '-'}</td><td>${actions}</td></tr>`;
}

export async function renderCirc(): Promise<void> {
  try {
    const [loans, ready] = await Promise.all([listLoans($<HTMLSelectElement>('#lstatus').value, $<HTMLInputElement>('#lq').value), listReady()]);
    $('#lbody').innerHTML = loans.map(row).join('') || '<tr><td colspan="6">Tidak ada data.</td></tr>';
    const box = $('#lready');
    box.hidden = ready.length === 0;
    box.innerHTML = `<h3>📦 Siap diambil (${ready.length})</h3><ul class="rows">${ready
      .map((r) => `<li class="row-card ready"><div><b>${esc(r.user.name)}</b> <small>${esc(r.user.memberNo ?? '')}</small><small>${esc(r.book.title)} · ditahan sampai ${fmtDate(r.holdUntil)}</small></div></li>`)
      .join('')}</ul>`;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Gagal memuat sirkulasi');
  }
}

function suggest(box: HTMLElement, items: { key: string; label: string }[]): void {
  box.innerHTML = items.map((i) => `<button type="button" data-k="${esc(i.key)}">${i.label}</button>`).join('');
}

export function initCirc(): void {
  const mem = $<HTMLInputElement>('#lmem');
  const book = $<HTMLInputElement>('#lbook');
  const memS = $('#lmem-s');
  const bookS = $('#lbook-s');
  let books: Book[] = [];

  mem.addEventListener('input', debounce(async () => {
    const q = mem.value.trim();
    if (q.length < 2) { memS.innerHTML = ''; return; }
    const ms = await findMembers(q).catch(() => []);
    suggest(memS, ms.map((m) => ({ key: m.memberNo ?? '', label: `${esc(m.name)} <small>${esc(m.memberNo ?? '')} · ${esc(m.email)}</small>` })));
  }));
  memS.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k) { mem.value = k; memS.innerHTML = ''; }
  });

  book.addEventListener('input', () => { selected = null; });
  book.addEventListener('input', debounce(async () => {
    const q = book.value.trim();
    if (q.length < 2) { bookS.innerHTML = ''; return; }
    const r = await searchBooks({ q, category: '', sort: 'title', avail: false, page: 1 }).catch(() => ({ books: [] as Book[] }));
    books = r.books.slice(0, 8);
    suggest(bookS, books.map((b) => ({ key: String(b.id), label: `${esc(b.t)} <small>${esc(b.a)} · ${b.av} tersedia</small>` })));
  }));
  bookS.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
    const b = books.find((x) => String(x.id) === k);
    if (b) { selected = b; book.value = b.t; bookS.innerHTML = ''; msg(b.av > 0 ? '' : 'Semua eksemplar sedang dipinjam (kecuali ada reservasi yang siap).'); }
  });

  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const memberNo = mem.value.trim();
    if (!memberNo) { msg('Isi nomor anggota atau pilih anggota.'); return; }
    if (!selected) { msg('Pilih buku dari daftar saran.'); return; }
    try {
      const { loan } = await createLoan(memberNo, selected.id);
      toast(`Dipinjamkan. Jatuh tempo ${fmtDate(loan.dueAt)}`);
      mem.value = ''; book.value = ''; selected = null; msg('');
      await renderCirc();
    } catch (err) {
      msg(err instanceof Error ? err.message : 'Gagal meminjamkan');
    }
  });

  $('#lstatus').addEventListener('change', () => void renderCirc());
  $('#lq').addEventListener('input', debounce(() => void renderCirc()));
  $('#lbody').addEventListener('click', async (e) => {
    const d = (e.target as HTMLElement).dataset;
    try {
      if (d.ret) {
        const { loan } = await returnLoan(d.ret);
        toast(loan.fine ? `Dikembalikan. Denda ${rupiah(loan.fine)}` : 'Dikembalikan');
      } else if (d.ren) {
        await renewLoan(d.ren);
        toast('Diperpanjang 14 hari');
      } else return;
      vt(() => void renderCirc());
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal');
    }
  });
}
