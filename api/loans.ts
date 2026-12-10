import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Prisma } from './_lib/generated/prisma/client';
import { requireAdmin } from './_lib/auth';
import {
  DAY, LOAN_DAYS, MAX_ACTIVE_LOANS, fineFor, freeCopies, loanSelect, loanView, lockBook, overdueDays, promote, renewLoan, sweep,
} from './_lib/circ';
import { prisma } from './_lib/db';
import { HttpError, bodyObj, fail, json, qstr } from './_lib/http';

const CID = /^[a-z0-9]{20,40}$/;
const cell = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const day = (d: unknown): string => (d instanceof Date ? d.toISOString().slice(0, 10) : '');

/** Sirkulasi (admin). GET: daftar pinjaman / ?view=ready / ?lookup=member / ?action=export. POST: pinjamkan. PATCH ?id&action=return|renew. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (!(await requireAdmin(req, res, { write: req.method !== 'GET' }))) return;

    if (req.method === 'GET') {
      const q = qstr(req.query.q).trim().slice(0, 60);
      if (qstr(req.query.lookup) === 'member') {
        const members = await prisma().user.findMany({
          where: { role: 'MEMBER', active: true, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { memberNo: { contains: q, mode: 'insensitive' } }] } : {}) },
          orderBy: { name: 'asc' }, take: 8, select: { id: true, name: true, email: true, memberNo: true },
        });
        json(res, 200, { members });
        return;
      }
      if (qstr(req.query.view) === 'ready') {
        await sweep();
        const ready = await prisma().reservation.findMany({
          where: { status: 'READY' }, orderBy: { holdUntil: 'asc' },
          select: { id: true, holdUntil: true, book: { select: { id: true, title: true } }, user: { select: { name: true, memberNo: true } } },
        });
        json(res, 200, { ready });
        return;
      }
      const status = qstr(req.query.status) || 'active';
      const where: Prisma.LoanWhereInput =
        status === 'history' ? { returnedAt: { not: null } } : status === 'overdue' ? { returnedAt: null, dueAt: { lt: new Date() } } : { returnedAt: null };
      if (q) where.OR = [{ user: { name: { contains: q, mode: 'insensitive' } } }, { user: { memberNo: { contains: q, mode: 'insensitive' } } }, { book: { title: { contains: q, mode: 'insensitive' } } }];

      if (qstr(req.query.action) === 'export') {
        const all = await prisma().loan.findMany({ orderBy: { borrowedAt: 'desc' }, take: 50000, select: loanSelect });
        const head = ['anggota', 'no_anggota', 'judul', 'dipinjam', 'jatuh_tempo', 'dikembalikan', 'denda_rp'];
        const lines = [head.map(cell).join(',')].concat(all.map((l) => {
          const v = loanView(l) as { fine: number };
          return [l.user.name, l.user.memberNo, l.book.title, day(l.borrowedAt), day(l.dueAt), day(l.returnedAt), v.fine].map(cell).join(',');
        }));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="riwayat-peminjaman.csv"');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send('\uFEFF' + lines.join('\r\n'));
        return;
      }
      const loans = await prisma().loan.findMany({
        where, orderBy: status === 'history' ? { returnedAt: 'desc' } : { dueAt: 'asc' }, take: 200, select: loanSelect,
      });
      json(res, 200, { loans: loans.map(loanView) });
      return;
    }

    if (req.method === 'POST') { // pinjamkan buku
      const b = bodyObj(req);
      const memberNo = typeof b.memberNo === 'string' ? b.memberNo.trim().toUpperCase() : '';
      const bookId = typeof b.bookId === 'number' && Number.isInteger(b.bookId) ? b.bookId : 0;
      if (!memberNo || bookId < 1) { json(res, 400, { error: 'Nomor anggota dan buku wajib diisi' }); return; }
      const loan = await prisma().$transaction(async (tx) => {
        const member = await tx.user.findUnique({ where: { memberNo }, select: { id: true, role: true, active: true } });
        if (!member || member.role !== 'MEMBER') throw new HttpError(404, 'Nomor anggota tidak ditemukan');
        if (!member.active) throw new HttpError(400, 'Akun anggota belum aktif');
        await lockBook(tx, bookId);
        const active = await tx.loan.findMany({ where: { userId: member.id, returnedAt: null }, select: { bookId: true, dueAt: true } });
        const now = new Date();
        if (active.length >= MAX_ACTIVE_LOANS) throw new HttpError(400, `Batas ${MAX_ACTIVE_LOANS} pinjaman aktif tercapai`);
        if (active.some((a) => a.dueAt < now)) throw new HttpError(400, 'Anggota masih memiliki pinjaman terlambat');
        if (active.some((a) => a.bookId === bookId)) throw new HttpError(400, 'Anggota sudah meminjam buku ini');
        const hold = await tx.reservation.findFirst({ where: { bookId, userId: member.id, status: 'READY' } });
        if (hold) await tx.reservation.update({ where: { id: hold.id }, data: { status: 'FULFILLED' } });
        else if ((await freeCopies(tx, bookId)) <= 0) throw new HttpError(400, 'Tidak ada eksemplar yang tersedia');
        return tx.loan.create({ data: { bookId, userId: member.id, dueAt: new Date(now.getTime() + LOAN_DAYS * DAY) }, select: loanSelect });
      });
      json(res, 201, { loan: loanView(loan) });
      return;
    }

    if (req.method === 'PATCH') {
      const id = qstr(req.query.id);
      const action = qstr(req.query.action);
      if (!CID.test(id)) { json(res, 400, { error: 'ID tidak valid' }); return; }
      if (action === 'renew') {
        json(res, 200, { loan: loanView(await prisma().$transaction((tx) => renewLoan(tx, id))) });
        return;
      }
      if (action === 'return') {
        const loan = await prisma().$transaction(async (tx) => {
          const l = await tx.loan.findUnique({ where: { id } });
          if (!l) throw new HttpError(404, 'Pinjaman tidak ditemukan');
          if (l.returnedAt) throw new HttpError(400, 'Buku ini sudah dikembalikan');
          await lockBook(tx, l.bookId);
          const now = new Date();
          const updated = await tx.loan.update({ where: { id }, data: { returnedAt: now, fine: fineFor(overdueDays(l.dueAt, now)) }, select: loanSelect });
          await promote(tx, l.bookId); // antrean reservasi berikutnya naik jadi READY
          return updated;
        });
        json(res, 200, { loan: loanView(loan) });
        return;
      }
      json(res, 400, { error: 'Aksi tidak dikenal' });
      return;
    }
    json(res, 405, { error: 'Method tidak didukung' });
  } catch (err) {
    fail(res, err);
  }
}
