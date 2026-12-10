import { getReports } from './api';
import { $, esc, fmtDate, rupiah, toast } from './shared';

const bars = (items: { label: string; n: number }[]): string => {
  const max = Math.max(1, ...items.map((i) => i.n));
  return items.map((i) => `<div class="row"><span>${esc(i.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${(i.n / max) * 100}%"></div></div><b>${i.n}</b></div>`).join('') || '<small>Belum ada data.</small>';
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export async function renderReports(): Promise<void> {
  try {
    const r = await getReports();
    const t = r.totals;
    const cards: [string, string][] = [
      ['Judul / eksemplar', `${t.titles} / ${t.copies}`], ['Sedang dipinjam', String(t.activeLoans)], ['Terlambat', String(t.overdue)],
      ['Anggota aktif', String(t.members)], ['Menunggu persetujuan', String(t.pendingMembers)], ['Antre / siap diambil', `${t.waitingReservations} / ${t.readyReservations}`],
      ['Denda tercatat', rupiah(t.finesRecorded)], ['Denda berjalan', rupiah(t.finesAccruing)],
    ];
    $('#rstats').innerHTML = cards.map(([l, v]) => `<div class="card stat"><b>${esc(v)}</b>${l}</div>`).join('');
    $('#rmonths').innerHTML = bars(r.months.map((m) => ({ label: `${MONTHS[Number(m.month.slice(5)) - 1] ?? ''} ${m.month.slice(2, 4)}`, n: m.count })));
    $('#rcat').innerHTML = bars(r.byCategory.map((c) => ({ label: c.cat, n: c.c })));
    $('#rtop').innerHTML = r.top.map((b) => `<li>${esc(b.title)} <b>${b.loans}×</b></li>`).join('') || '<li><small>Belum ada peminjaman.</small></li>';
    $('#rover').innerHTML = r.overdueLoans
      .map((l) => `<tr><td>${esc(l.member?.name ?? '')}<br><small>${esc(l.member?.memberNo ?? '')}</small></td><td>${esc(l.book.title)}</td><td>${fmtDate(l.dueAt)}</td><td><b class="no">${l.overdueDays} hari</b></td><td>${rupiah(l.fine)}</td></tr>`)
      .join('') || '<tr><td colspan="5">Tidak ada pinjaman terlambat</td></tr>';
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Gagal memuat laporan');
  }
}
