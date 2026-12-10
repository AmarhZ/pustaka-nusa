import qrcode from 'qrcode-generator';
import { ApiError, cancelReservation, getMe, logout, renewMine } from './api';
import type { LoanView, ReservationView } from './api';
import { initChrome } from './chrome';
import { $, esc, fmtDate, initTheme, rupiah, toast } from './shared';

const root = $('#akun');

function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="Kode QR kartu anggota ${esc(text)}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#241d3b"/></svg>`;
}

function loanRow(l: LoanView): string {
  const late = l.overdueDays > 0;
  return `<li class="row-card ${late ? 'late' : ''}">
    <div><b><a href="/buku?id=${l.book.id}">${esc(l.book.title)}</a></b><small>${esc(l.book.author)}</small>
    <small>Jatuh tempo ${fmtDate(l.dueAt)}${late ? ` · <b class="no">terlambat ${l.overdueDays} hari · denda ${rupiah(l.fine)}</b>` : ''}${l.renewals ? ` · diperpanjang ${l.renewals}x` : ''}</small></div>
    <button class="btn sm" data-renew="${l.id}" ${l.canRenew ? '' : 'disabled'} title="${l.canRenew ? '' : 'Tidak dapat diperpanjang (terlambat, antrean, atau batas tercapai)'}">Perpanjang</button></li>`;
}
function resRow(r: ReservationView): string {
  const ready = r.status === 'READY';
  return `<li class="row-card ${ready ? 'ready' : ''}">
    <div><b><a href="/buku?id=${r.book.id}">${esc(r.book.title)}</a></b>
    <small>${ready ? `<b class="ok">Siap diambil!</b> Ditahan sampai ${fmtDate(r.holdUntil)}` : `Antrean nomor ${r.position}`}</small></div>
    <button class="btn sm ghost" data-cancel="${r.id}">Batalkan</button></li>`;
}

async function load(): Promise<void> {
  const { profile, loans, reservations } = await getMe();
  const active = loans.filter((l) => !l.returnedAt);
  const history = loans.filter((l) => l.returnedAt);
  root.innerHTML = `
  <div class="akun-grid">
    <div class="member-card" id="card">
      <div><p class="eyebrow">Kartu Anggota</p><h2>${esc(profile.name)}</h2><p class="mno">${esc(profile.memberNo ?? '-')}</p><small>${esc(profile.email)}</small></div>
      <div class="qr">${profile.memberNo ? qrSvg(profile.memberNo) : ''}</div>
    </div>
    <div class="akun-actions"><button class="btn ghost" id="print">Cetak kartu</button><button class="btn ghost" id="out">Keluar</button></div>
  </div>
  <section><h2 class="sec-title">Pinjaman Saya (${active.length})</h2><ul class="rows">${active.map(loanRow).join('') || '<li class="empty">Belum ada pinjaman aktif.</li>'}</ul></section>
  <section><h2 class="sec-title">Reservasi (${reservations.length})</h2><ul class="rows">${reservations.map(resRow).join('') || '<li class="empty">Tidak ada reservasi.</li>'}</ul></section>
  <section><h2 class="sec-title">Riwayat</h2><ul class="rows">${history.map((l) => `<li class="row-card"><div><b>${esc(l.book.title)}</b><small>${fmtDate(l.borrowedAt)} → ${fmtDate(l.returnedAt)}${l.fine ? ` · denda ${rupiah(l.fine)}` : ''}</small></div></li>`).join('') || '<li class="empty">Belum ada riwayat.</li>'}</ul></section>`;
}

root.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  try {
    if (t.dataset.renew) { await renewMine(t.dataset.renew); toast('Pinjaman diperpanjang 14 hari'); await load(); }
    else if (t.dataset.cancel) { if (confirm('Batalkan reservasi ini?')) { await cancelReservation(t.dataset.cancel); toast('Reservasi dibatalkan'); await load(); } }
    else if (t.id === 'print') window.print();
    else if (t.id === 'out') { await logout().catch(() => undefined); location.replace('/login'); }
  } catch (err) {
    toast(err instanceof ApiError ? err.message : 'Terjadi kesalahan');
  }
});

initTheme();
void initChrome();
load().catch((err) => { if (!(err instanceof ApiError && err.status === 401)) root.innerHTML = '<p>Gagal memuat data akun.</p>'; });
