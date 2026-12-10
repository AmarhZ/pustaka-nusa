import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from './_lib/auth';
import { prisma } from './_lib/db';
import { bodyObj, fail, idParam, json, qstr } from './_lib/http';
import { dropImage } from './_lib/images';
import { lookupIsbn } from './_lib/isbn';
import { parseBook } from './_lib/validate';

const select = { id: true, title: true, author: true, category: true, year: true, stock: true, isbn: true, publisher: true, pages: true, synopsis: true, coverUrl: true } as const;
const CSV_HEAD = ['judul', 'penulis', 'kategori', 'tahun', 'eksemplar', 'isbn', 'penerbit', 'halaman', 'sinopsis'];
// Cegah CSV/formula injection di Excel: awali sel berbahaya dengan apostrof.
const cell = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const action = qstr(req.query.action);
    if (!(await requireAdmin(req, res, { write: req.method !== 'GET' }))) return;

    if (req.method === 'GET' && action === 'isbn') {
      const isbn = qstr(req.query.isbn).replace(/[-\s]/g, '');
      if (!/^(\d{10}|\d{13})$/.test(isbn)) { json(res, 400, { error: 'ISBN harus 10 atau 13 digit' }); return; }
      const info = await lookupIsbn(isbn);
      if (!info) { json(res, 404, { error: 'ISBN tidak ditemukan di Google Books maupun Open Library' }); return; }
      json(res, 200, { info });
      return;
    }
    if (req.method === 'GET' && action === 'export') {
      const all = await prisma().book.findMany({ orderBy: { title: 'asc' }, take: 50000, select });
      const lines = [CSV_HEAD.map(cell).join(',')].concat(
        all.map((b) => [b.title, b.author, b.category, b.year, b.stock, b.isbn, b.publisher, b.pages ?? '', b.synopsis].map(cell).join(',')),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="koleksi-buku.csv"');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send('\uFEFF' + lines.join('\r\n'));
      return;
    }
    if (req.method === 'GET') {
      json(res, 200, { books: await prisma().book.findMany({ orderBy: { title: 'asc' }, take: 1000, select }) });
      return;
    }
    if (req.method === 'POST' && action === 'import') {
      const rows = bodyObj(req).rows;
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) { json(res, 400, { error: 'Kirim 1–500 baris per permintaan' }); return; }
      const errors: { row: number; error: string }[] = [];
      const valid: NonNullable<ReturnType<typeof parseBook> & { ok: true }>['value'][] = [];
      rows.forEach((r, i) => {
        const p = parseBook(r);
        if (p.ok) valid.push(p.value);
        else errors.push({ row: i + 1, error: p.error });
      });
      const seen = new Set<string>();
      const unique = valid.filter((v) => (seen.has(v.isbn) ? false : (seen.add(v.isbn), true)));
      const existing = new Set((await prisma().book.findMany({ where: { isbn: { in: unique.map((v) => v.isbn) } }, select: { isbn: true } })).map((b) => b.isbn));
      const fresh = unique.filter((v) => !existing.has(v.isbn));
      if (fresh.length) await prisma().book.createMany({ data: fresh });
      json(res, 200, { created: fresh.length, skipped: valid.length - fresh.length, errors });
      return;
    }
    if (req.method === 'POST') {
      const p = parseBook(req.body);
      if (!p.ok) { json(res, 400, { error: p.error }); return; }
      json(res, 201, { book: await prisma().book.create({ data: p.value, select }) });
      return;
    }
    const id = idParam(req.query.id);
    if (id === null) { json(res, 400, { error: 'ID tidak valid' }); return; }

    if (req.method === 'PUT') {
      const p = parseBook(req.body);
      if (!p.ok) { json(res, 400, { error: p.error }); return; }
      const old = await prisma().book.findUnique({ where: { id }, select: { coverUrl: true } });
      const book = await prisma().book.update({ where: { id }, data: p.value, select });
      if (old?.coverUrl && old.coverUrl !== p.value.coverUrl) await dropImage(old.coverUrl);
      json(res, 200, { book });
      return;
    }
    if (req.method === 'DELETE') {
      const old = await prisma().book.findUnique({ where: { id }, select: { coverUrl: true } });
      await prisma().book.delete({ where: { id } }); // gagal (409) bila punya riwayat peminjaman
      await dropImage(old?.coverUrl);
      json(res, 200, { ok: true });
      return;
    }
    json(res, 405, { error: 'Method tidak didukung' });
  } catch (err) {
    fail(res, err);
  }
}
