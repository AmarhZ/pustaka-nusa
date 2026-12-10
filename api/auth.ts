import type { VercelRequest, VercelResponse } from '@vercel/node';
import { endSession, startSession } from './_lib/auth';
import { createMember } from './_lib/circ';
import { prisma } from './_lib/db';
import { bodyObj, fail, json, qstr, sameOrigin } from './_lib/http';
import { hashPassword, verifyPassword } from './_lib/password';
import { parseMember } from './_lib/validate';

const GENERIC = 'Email atau kata sandi salah, atau akun terkunci sementara.';
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function login(req: VercelRequest, res: VercelResponse): Promise<void> {
  const body = bodyObj(req);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !password || password.length > 200) {
    json(res, 400, { error: 'Email atau kata sandi tidak valid' });
    return;
  }
  const user = await prisma().user.findUnique({ where: { email } });
  const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? null); // selalu dihitung
  const roleOk = !!user && (user.role === 'ADMIN' || user.role === 'MEMBER');

  if (!user || !passwordOk || !roleOk || locked) {
    if (user && !locked && !passwordOk) {
      const upd = await prisma().user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } } });
      if (upd.failedLogins >= MAX_FAILS) {
        await prisma().user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } });
      }
    }
    await wait(400);
    json(res, 401, { error: GENERIC });
    return;
  }
  if (!user.active) {
    await wait(400);
    // Kata sandi benar tetapi belum diaktifkan petugas
    if (user.role === 'MEMBER') json(res, 403, { error: 'Akun Anda menunggu persetujuan petugas perpustakaan.' });
    else json(res, 401, { error: GENERIC });
    return;
  }
  await prisma().user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await startSession(res, user.id);
  json(res, 200, { ok: true, role: user.role });
}

async function register(req: VercelRequest, res: VercelResponse): Promise<void> {
  const body = bodyObj(req);
  if (typeof body.website === 'string' && body.website) { json(res, 200, { ok: true }); return; } // honeypot
  const p = parseMember(body);
  if (!p.ok) { json(res, 400, { error: p.error }); return; }
  const recent = await prisma().user.count({ where: { role: 'MEMBER', active: false, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= 30) { json(res, 429, { error: 'Terlalu banyak pendaftaran. Coba lagi nanti.' }); return; }
  if (await prisma().user.findUnique({ where: { email: p.value.email }, select: { id: true } })) {
    json(res, 409, { error: 'Email sudah terdaftar' });
    return;
  }
  await createMember({ email: p.value.email, name: p.value.name, passwordHash: await hashPassword(p.value.password), active: false });
  json(res, 201, { ok: true }); // menunggu persetujuan petugas
}

/** ?action=login | logout | register */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (req.method !== 'POST') { json(res, 405, { error: 'Method tidak didukung' }); return; }
    if (!sameOrigin(req)) { json(res, 403, { error: 'Origin tidak diizinkan' }); return; }
    const action = qstr(req.query.action);
    if (action === 'login') await login(req, res);
    else if (action === 'register') await register(req, res);
    else if (action === 'logout') { await endSession(req, res); json(res, 200, { ok: true }); }
    else json(res, 400, { error: 'Aksi tidak dikenal' });
  } catch (err) {
    fail(res, err);
  }
}
