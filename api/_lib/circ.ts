import { randomInt } from 'node:crypto';
import type { Prisma } from './generated/prisma/client';
import { prisma } from './db';
import { HttpError } from './http';

export const LOAN_DAYS = 14;
export const MAX_RENEWALS = 2;
export const FINE_PER_DAY = 500; // Rp per hari keterlambatan
export const HOLD_DAYS = 3;
export const MAX_ACTIVE_LOANS = 5;
export const MAX_RESERVATIONS = 3;
export const DAY = 86_400_000;

export type Tx = Prisma.TransactionClient;

export const overdueDays = (dueAt: Date, end: Date = new Date()): number =>
  Math.max(0, Math.ceil((end.getTime() - dueAt.getTime()) / DAY));
export const fineFor = (days: number): number => days * FINE_PER_DAY;

/** Kunci baris buku selama transaksi agar dua peminjaman bersamaan tidak berebut eksemplar terakhir. */
export async function lockBook(tx: Tx, bookId: number): Promise<void> {
  const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "Book" WHERE id = ${bookId} FOR UPDATE`;
  if (rows.length === 0) throw new HttpError(404, 'Buku tidak ditemukan');
}

/** Eksemplar bebas = stok - pinjaman aktif - reservasi READY (sedang ditahan). */
export async function freeCopies(tx: Tx, bookId: number): Promise<number> {
  const b = await tx.book.findUnique({ where: { id: bookId }, select: { stock: true } });
  if (!b) return 0;
  const [loans, ready] = await Promise.all([
    tx.loan.count({ where: { bookId, returnedAt: null } }),
    tx.reservation.count({ where: { bookId, status: 'READY' } }),
  ]);
  return b.stock - loans - ready;
}

/** Kedaluwarsakan tahanan lama lalu naikkan antrean WAITING menjadi READY sebanyak eksemplar bebas. */
export async function promote(tx: Tx, bookId: number): Promise<void> {
  const now = new Date();
  await tx.reservation.updateMany({ where: { bookId, status: 'READY', holdUntil: { lt: now } }, data: { status: 'EXPIRED' } });
  const free = await freeCopies(tx, bookId);
  if (free <= 0) return;
  const next = await tx.reservation.findMany({ where: { bookId, status: 'WAITING' }, orderBy: { createdAt: 'asc' }, take: free, select: { id: true } });
  if (next.length) {
    await tx.reservation.updateMany({
      where: { id: { in: next.map((n) => n.id) } },
      data: { status: 'READY', readyAt: now, holdUntil: new Date(now.getTime() + HOLD_DAYS * DAY) },
    });
  }
}

/** Bersihkan tahanan kedaluwarsa di seluruh katalog (dipanggil saat admin/anggota membuka datanya). */
export async function sweep(): Promise<void> {
  const expired = await prisma().reservation.findMany({
    where: { status: 'READY', holdUntil: { lt: new Date() } }, select: { bookId: true }, distinct: ['bookId'],
  });
  for (const e of expired) await prisma().$transaction((tx) => promote(tx, e.bookId));
}

interface LoanRow {
  id: string; borrowedAt: Date; dueAt: Date; returnedAt: Date | null; renewals: number; fine: number;
  book: { id: number; title: string; author: string };
  user?: { id: string; name: string; memberNo: string | null };
}
export const loanSelect = {
  id: true, borrowedAt: true, dueAt: true, returnedAt: true, renewals: true, fine: true,
  book: { select: { id: true, title: true, author: true } },
  user: { select: { id: true, name: true, memberNo: true } },
} as const;

export function loanView(l: LoanRow): Record<string, unknown> {
  const days = l.returnedAt ? 0 : overdueDays(l.dueAt);
  return {
    id: l.id, borrowedAt: l.borrowedAt, dueAt: l.dueAt, returnedAt: l.returnedAt, renewals: l.renewals,
    overdueDays: days, fine: l.returnedAt ? l.fine : fineFor(days), book: l.book, member: l.user,
  };
}

export const newMemberNo = (): string => `PN-${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;

/** Buat anggota baru dengan nomor anggota unik (ulangi bila bentrok). */
export async function createMember(data: { email: string; name: string; passwordHash: string; active: boolean }): Promise<{ id: string; memberNo: string | null }> {
  for (let i = 0; ; i++) {
    try {
      return await prisma().user.create({ data: { ...data, role: 'MEMBER', memberNo: newMemberNo() }, select: { id: true, memberNo: true } });
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002' || i >= 5) throw e;
    }
  }
}

/** Perpanjang pinjaman. Aturan: maks 2x, tidak boleh terlambat, dan tidak boleh bila ada antrean reservasi. */
export async function renewLoan(tx: Tx, loanId: string, userId?: string) {
  const l = await tx.loan.findUnique({ where: { id: loanId } });
  if (!l || (userId && l.userId !== userId)) throw new HttpError(404, 'Pinjaman tidak ditemukan');
  if (l.returnedAt) throw new HttpError(400, 'Buku ini sudah dikembalikan');
  await lockBook(tx, l.bookId);
  if (l.renewals >= MAX_RENEWALS) throw new HttpError(400, `Batas perpanjangan (${MAX_RENEWALS}x) sudah tercapai`);
  if (overdueDays(l.dueAt) > 0) throw new HttpError(400, 'Pinjaman yang terlambat tidak dapat diperpanjang');
  if ((await tx.reservation.count({ where: { bookId: l.bookId, status: { in: ['WAITING', 'READY'] } } })) > 0) {
    throw new HttpError(400, 'Buku ini sedang diantre anggota lain');
  }
  return tx.loan.update({ where: { id: loanId }, data: { dueAt: new Date(l.dueAt.getTime() + LOAN_DAYS * DAY), renewals: { increment: 1 } }, select: loanSelect });
}
