import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from './_lib/auth';
import { DAY, fineFor, loanSelect, loanView, overdueDays, sweep } from './_lib/circ';
import { prisma } from './_lib/db';
import { fail, json } from './_lib/http';

/** Laporan statistik (admin, read-only). */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (req.method !== 'GET') { json(res, 405, { error: 'Method tidak didukung' }); return; }
    if (!(await requireAdmin(req, res))) return;
    await sweep();
    const db = prisma();
    const now = new Date();
    const since = new Date(now.getTime() - 90 * DAY);
    const monthStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const [titles, copies, active, members, pending, waiting, ready, recorded, overdueLoans, topRaw, monthly, byCat] = await Promise.all([
      db.book.count(),
      db.book.aggregate({ _sum: { stock: true } }),
      db.loan.count({ where: { returnedAt: null } }),
      db.user.count({ where: { role: 'MEMBER', active: true } }),
      db.user.count({ where: { role: 'MEMBER', active: false } }),
      db.reservation.count({ where: { status: 'WAITING' } }),
      db.reservation.count({ where: { status: 'READY' } }),
      db.loan.aggregate({ _sum: { fine: true } }),
      db.loan.findMany({ where: { returnedAt: null, dueAt: { lt: now } }, orderBy: { dueAt: 'asc' }, take: 100, select: loanSelect }),
      db.loan.groupBy({ by: ['bookId'], where: { borrowedAt: { gte: since } }, _count: { _all: true }, orderBy: { _count: { bookId: 'desc' } }, take: 5 }),
      db.$queryRaw<{ m: string; c: number }[]>`SELECT to_char(date_trunc('month', "borrowedAt"), 'YYYY-MM') AS m, count(*)::int AS c FROM "Loan" WHERE "borrowedAt" >= ${monthStart} GROUP BY 1 ORDER BY 1`,
      db.$queryRaw<{ cat: string; c: number }[]>`SELECT b.category::text AS cat, count(*)::int AS c FROM "Loan" l JOIN "Book" b ON b.id = l."bookId" WHERE l."borrowedAt" >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
    ]);
    const bookTitles = new Map((await db.book.findMany({ where: { id: { in: topRaw.map((t) => t.bookId) } }, select: { id: true, title: true } })).map((b) => [b.id, b.title]));
    const months: { month: string; count: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ month: key, count: monthly.find((x) => x.m === key)?.c ?? 0 });
    }
    json(res, 200, {
      totals: {
        titles, copies: copies._sum.stock ?? 0, activeLoans: active, overdue: overdueLoans.length, members, pendingMembers: pending,
        waitingReservations: waiting, readyReservations: ready,
        finesRecorded: recorded._sum.fine ?? 0, finesAccruing: overdueLoans.reduce((s, l) => s + fineFor(overdueDays(l.dueAt, now)), 0),
      },
      top: topRaw.map((t) => ({ bookId: t.bookId, title: bookTitles.get(t.bookId) ?? '(dihapus)', loans: t._count._all })),
      months, byCategory: byCat, overdueLoans: overdueLoans.map(loanView),
    });
  } catch (err) {
    fail(res, err);
  }
}
