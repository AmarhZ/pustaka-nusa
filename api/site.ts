import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from './_lib/auth';
import { FINE_PER_DAY, HOLD_DAYS, LOAN_DAYS, MAX_ACTIVE_LOANS, MAX_RENEWALS, MAX_RESERVATIONS } from './_lib/circ';
import { prisma } from './_lib/db';
import { bodyObj, fail, json } from './_lib/http';

export const TIMEZONES = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] as const;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const select = { name: true, address: true, phone: true, email: true, instagram: true, timezone: true, weekdayOpen: true, weekdayClose: true, weekendOpen: true, weekendClose: true } as const;
const DEFAULTS = { name: 'Perpustakaan', address: '', phone: '', email: '', instagram: '', timezone: 'Asia/Jayapura', weekdayOpen: '', weekdayClose: '', weekendOpen: '', weekendClose: '' };

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length <= max ? v.trim() : null);

function parse(b: Record<string, unknown>): { ok: true; value: typeof DEFAULTS } | { ok: false; error: string } {
  const name = str(b.name, 80);
  const address = str(b.address, 200);
  const phone = str(b.phone, 40);
  const email = str(b.email, 120);
  const instagram = str(b.instagram, 200);
  const timezone = typeof b.timezone === 'string' && (TIMEZONES as readonly string[]).includes(b.timezone) ? b.timezone : null;
  if (!name) return { ok: false, error: 'Nama perpustakaan wajib diisi (maks 80 karakter)' };
  if (address === null) return { ok: false, error: 'Alamat maksimal 200 karakter' };
  if (phone === null || !/^[0-9+\-()\s]*$/.test(phone)) return { ok: false, error: 'Telepon hanya boleh berisi angka, spasi, + - ( )' };
  if (email === null || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { ok: false, error: 'Email tidak valid' };
  if (instagram === null || (instagram && !/^https:\/\/\S+$/.test(instagram))) return { ok: false, error: 'Tautan Instagram harus diawali https://' };
  if (!timezone) return { ok: false, error: 'Zona waktu tidak valid' };
  const times: Record<string, string> = {};
  for (const k of ['weekdayOpen', 'weekdayClose', 'weekendOpen', 'weekendClose']) {
    const v = str(b[k], 5);
    if (v === null || (v && !TIME.test(v))) return { ok: false, error: 'Jam harus berformat HH:MM (contoh 08:00)' };
    times[k] = v;
  }
  for (const [o, c, label] of [['weekdayOpen', 'weekdayClose', 'hari kerja'], ['weekendOpen', 'weekendClose', 'akhir pekan']] as const) {
    if (!!times[o] !== !!times[c]) return { ok: false, error: `Jam buka dan tutup ${label} harus diisi keduanya, atau dikosongkan jika tutup` };
    if (times[o] && (times[c] as string) <= (times[o] as string)) return { ok: false, error: `Jam tutup ${label} harus setelah jam buka` };
  }
  return { ok: true, value: { name, address, phone, email, instagram, timezone, weekdayOpen: times.weekdayOpen ?? '', weekdayClose: times.weekdayClose ?? '', weekendOpen: times.weekendOpen ?? '', weekendClose: times.weekendClose ?? '' } };
}

/** GET publik: informasi perpustakaan + aturan peminjaman (dari konfigurasi sistem). PUT (admin): simpan informasi. */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (req.method === 'GET') {
      const site = (await prisma().site.findUnique({ where: { id: 1 }, select })) ?? DEFAULTS;
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
      res.status(200).json({
        site,
        rules: { loanDays: LOAN_DAYS, maxActiveLoans: MAX_ACTIVE_LOANS, maxRenewals: MAX_RENEWALS, finePerDay: FINE_PER_DAY, holdDays: HOLD_DAYS, maxReservations: MAX_RESERVATIONS },
      });
      return;
    }
    if (req.method === 'PUT') {
      if (!(await requireAdmin(req, res, { write: true }))) return;
      const p = parse(bodyObj(req));
      if (!p.ok) { json(res, 400, { error: p.error }); return; }
      const site = await prisma().site.upsert({ where: { id: 1 }, create: { id: 1, ...p.value }, update: p.value, select });
      json(res, 200, { site });
      return;
    }
    json(res, 405, { error: 'Method tidak didukung' });
  } catch (err) {
    fail(res, err);
  }
}
