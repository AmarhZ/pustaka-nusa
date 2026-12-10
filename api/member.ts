import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireMember } from './_lib/auth';
import { MAX_RESERVATIONS, MAX_RENEWALS, freeCopies, loanSelect, loanView, lockBook, promote, renewLoan, sweep } from './_lib/circ';
import { prisma } from './_lib/db';
import { HttpError, bodyObj, fail, json, qstr } from './_lib/http';

const CID = /^[a-z0-9]{20,40}$/;
const OPEN = ['WAITING', 'READY'] as const;

/** Layanan mandiri anggota. GET: profil+pinjaman+reservasi. POST ?action=renew&id= | reserve. DELETE ?id= batalkan reservasi. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const me = await requireMember(req, res, { write: req.method !== 'GET' });
    if (!me) return;
    const action = qstr(req.query.action);

    if (req.method === 'GET') {
      await sweep();
      const [loans, reservations] = await Promise.all([
        prisma().loan.findMany({ where: { userId: me.id }, orderBy: { borrowedAt: 'desc' }, take: 100, select: loanSelect }),
        prisma().reservation.findMany({
          where: { userId: me.id, status: { in: [...OPEN] } }, orderBy: { createdAt: 'asc' },
          select: { id: true, status: true, holdUntil: true, createdAt: true, bookId: true, book: { select: { id: true, title: true, author: true } } },
        }),
      ]);
      const activeBooks = loans.filter((l) => !l.returnedAt).map((l) => l.book.id);
      const queued = new Set(
        (await prisma().reservation.groupBy({ by: ['bookId'], where: { bookId: { in: activeBooks }, status: { in: [...OPEN] } } })).map((g) => g.bookId),
      );
      const positions = await Promise.all(
        reservations.map((r) => prisma().reservation.count({ where: { bookId: r.bookId, status: 'WAITING', createdAt: { lte: r.createdAt } } })),
      );
      json(res, 200, {
        profile: { name: me.name, email: me.email, memberNo: me.memberNo },
        loans: loans.map((l) => {
          const v = loanView(l) as { overdueDays: number };
          return { ...v, canRenew: !l.returnedAt && l.renewals < MAX_RENEWALS && v.overdueDays === 0 && !queued.has(l.book.id) };
        }),
        reservations: reservations.map((r, i) => ({ id: r.id, status: r.status, holdUntil: r.holdUntil, position: r.status === 'WAITING' ? positions[i] : 0, book: r.book })),
      });
      return;
    }

    if (req.method === 'POST' && action === 'renew') {
      const id = qstr(req.query.id);
      if (!CID.test(id)) { json(res, 400, { error: 'ID tidak valid' }); return; }
      json(res, 200, { loan: loanView(await prisma().$transaction((tx) => renewLoan(tx, id, me.id))) });
      return;
    }

    if (req.method === 'POST' && action === 'reserve') {
      const bookId = bodyObj(req).bookId;
      if (typeof bookId !== 'number' || !Number.isInteger(bookId) || bookId < 1) { json(res, 400, { error: 'Buku tidak valid' }); return; }
      const status = await prisma().$transaction(async (tx) => {
        await lockBook(tx, bookId);
        if ((await tx.reservation.count({ where: { userId: me.id, status: { in: [...OPEN] } } })) >= MAX_RESERVATIONS) {
          throw new HttpError(400, `Maksimal ${MAX_RESERVATIONS} reservasi aktif`);
        }
        if (await tx.reservation.findFirst({ where: { userId: me.id, bookId, status: { in: [...OPEN] } } })) throw new HttpError(409, 'Anda sudah mereservasi buku ini');
        if (await tx.loan.findFirst({ where: { userId: me.id, bookId, returnedAt: null } })) throw new HttpError(400, 'Anda sedang meminjam buku ini');
        const waiting = await tx.reservation.count({ where: { bookId, status: 'WAITING' } });
        if (waiting === 0 && (await freeCopies(tx, bookId)) > 0) throw new HttpError(400, 'Buku sedang tersedia. Silakan datang ke perpustakaan untuk meminjam.');
        const r = await tx.reservation.create({ data: { bookId, userId: me.id }, select: { id: true } });
        await promote(tx, bookId);
        return (await tx.reservation.findUnique({ where: { id: r.id }, select: { status: true } }))?.status ?? 'WAITING';
      });
      json(res, 201, { ok: true, status });
      return;
    }

    if (req.method === 'DELETE') {
      const id = qstr(req.query.id);
      if (!CID.test(id)) { json(res, 400, { error: 'ID tidak valid' }); return; }
      await prisma().$transaction(async (tx) => {
        const r = await tx.reservation.findFirst({ where: { id, userId: me.id, status: { in: [...OPEN] } }, select: { id: true, bookId: true } });
        if (!r) throw new HttpError(404, 'Reservasi tidak ditemukan');
        await lockBook(tx, r.bookId);
        await tx.reservation.update({ where: { id }, data: { status: 'CANCELLED' } });
        await promote(tx, r.bookId); // tahanan yang dibatalkan diteruskan ke antrean berikutnya
      });
      json(res, 200, { ok: true });
      return;
    }
    json(res, 405, { error: 'Method tidak didukung' });
  } catch (err) {
    fail(res, err);
  }
}
