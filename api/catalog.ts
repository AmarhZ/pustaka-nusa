import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Prisma } from './_lib/generated/prisma/client';
import { prisma } from './_lib/db';
import { fail, json, qstr } from './_lib/http';
import { isCategory } from './_lib/validate';

const PAGE_SIZE = 24;
const SORTS: Record<string, Prisma.BookOrderByWithRelationInput[]> = {
  title: [{ title: 'asc' }], new: [{ createdAt: 'desc' }, { id: 'desc' }], year: [{ year: 'desc' }, { title: 'asc' }],
};
const select = {
  id: true, title: true, author: true, category: true, year: true, stock: true, isbn: true,
  publisher: true, pages: true, synopsis: true, coverUrl: true,
  _count: { select: { loans: { where: { returnedAt: null } }, reservations: { where: { status: 'READY' } } } },
} satisfies Prisma.BookSelect;
type Row = Prisma.BookGetPayload<{ select: typeof select }>;

function out(r: Row, withSynopsis: boolean): Record<string, unknown> {
  const { _count, synopsis, ...rest } = r;
  return { ...rest, ...(withSynopsis ? { synopsis } : {}), available: Math.max(0, r.stock - _count.loans - _count.reservations) };
}

/** Publik (read-only): ?id= detail buku; selain itu daftar dengan q, category, avail=1, sort, page. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (req.method !== 'GET') { json(res, 405, { error: 'Method tidak didukung' }); return; }
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');

    const id = Number(qstr(req.query.id));
    if (qstr(req.query.id)) {
      if (!Number.isInteger(id) || id < 1) { res.status(404).json({ error: 'Buku tidak ditemukan' }); return; }
      const book = await prisma().book.findUnique({ where: { id }, select });
      if (!book) { res.status(404).json({ error: 'Buku tidak ditemukan' }); return; }
      const [waiting, related] = await Promise.all([
        prisma().reservation.count({ where: { bookId: id, status: 'WAITING' } }),
        prisma().book.findMany({ where: { category: book.category, id: { not: id } }, orderBy: { createdAt: 'desc' }, take: 4, select }),
      ]);
      res.status(200).json({ book: { ...out(book, true), waiting }, related: related.map((r) => out(r, false)) });
      return;
    }

    const q = qstr(req.query.q).replace(/[^\p{L}\p{N}\s.'-]/gu, '').trim().slice(0, 60);
    const category = qstr(req.query.category);
    const page = Math.min(1000, Math.max(1, Number(qstr(req.query.page)) || 1));
    const sort = SORTS[qstr(req.query.sort)] ?? SORTS.title!;

    const where: Prisma.BookWhereInput = {};
    if (isCategory(category)) where.category = category;
    if (q) {
      const m = (f: string): Prisma.BookWhereInput => ({ [f]: { contains: q, mode: 'insensitive' } });
      where.OR = [m('title'), m('author'), m('publisher'), { isbn: { contains: q } }];
    }
    if (qstr(req.query.avail) === '1') {
      const rows = await prisma().$queryRaw<{ id: number }[]>`
        SELECT b.id FROM "Book" b WHERE b.stock
          - (SELECT count(*) FROM "Loan" l WHERE l."bookId" = b.id AND l."returnedAt" IS NULL)::int
          - (SELECT count(*) FROM "Reservation" r WHERE r."bookId" = b.id AND r.status = 'READY')::int > 0`;
      where.id = { in: rows.map((r) => r.id) };
    }

    const wantSlides = qstr(req.query.only) !== 'books' && page === 1;
    const [total, books, slides] = await Promise.all([
      prisma().book.count({ where }),
      prisma().book.findMany({ where, orderBy: sort, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select }),
      wantSlides
        ? prisma().slide.findMany({ orderBy: { position: 'asc' }, select: { id: true, imageUrl: true, eyebrow: true, title: true, body: true, buttonLabel: true, buttonLink: true } })
        : Promise.resolve([]),
    ]);
    res.status(200).json({ books: books.map((b) => out(b, false)), slides, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
  } catch (err) {
    fail(res, err);
  }
}
