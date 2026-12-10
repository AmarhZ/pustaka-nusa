import type { VercelRequest, VercelResponse } from '@vercel/node';

export function json(res: VercelResponse, status: number, body: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

/** Tolak request lintas-origin (lapisan tambahan di atas cookie SameSite=Strict). */
export function sameOrigin(req: VercelRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function fail(res: VercelResponse, err: unknown): void {
  const code = typeof err === 'object' && err !== null && 'code' in err ? (err as { code?: string }).code : undefined;
  if (err instanceof HttpError) { json(res, err.status, { error: err.message }); return; }
  if (code === 'P2003') { json(res, 409, { error: 'Data masih dipakai data lain (mis. ada riwayat peminjaman)' }); return; }
  if (code === 'P2002') { json(res, 409, { error: 'Data sudah ada' }); return; }
  if (code === 'P2025') { json(res, 404, { error: 'Data tidak ditemukan' }); return; } // record tidak ada
  console.error(err);
  json(res, 500, { error: 'Terjadi kesalahan pada server' });
}

export function idParam(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const bodyObj = (req: VercelRequest): Record<string, unknown> =>
  typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body) ? (req.body as Record<string, unknown>) : {};
export const qstr = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');
