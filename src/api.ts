import type { Book, Category, Priority, Role, Slide, User } from './shared';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

interface BookRow {
  id: number; title: string; author: string; category: Category; year: number; stock: number; isbn: string;
  publisher?: string; pages?: number | null; synopsis?: string; coverUrl?: string | null; available?: number;
}
interface SlideRow { id: number; imageUrl: string; eyebrow: string; title: string; body: string; buttonLabel: string; buttonLink: string }
interface UserRow { id: string; name: string; email: string; role: 'ADMIN' | 'STAFF' | 'MEMBER'; active: boolean; memberNo: string | null }

export interface LoanView {
  id: string; borrowedAt: string; dueAt: string; returnedAt: string | null; renewals: number; overdueDays: number; fine: number;
  book: { id: number; title: string; author: string };
  member?: { id: string; name: string; memberNo: string | null };
  canRenew?: boolean;
}
export interface ReservationView {
  id: string; status: 'WAITING' | 'READY'; holdUntil: string | null; position: number; book: { id: number; title: string; author: string };
}
export interface ReadyView { id: string; holdUntil: string; book: { id: number; title: string }; user: { name: string; memberNo: string | null } }
export interface Isbn {
  title: string; author: string; publisher: string; year: number | null; pages: number | null; synopsis: string; coverUrl: string | null; category: string;
}
export interface Reports {
  totals: {
    titles: number; copies: number; activeLoans: number; overdue: number; members: number; pendingMembers: number;
    waitingReservations: number; readyReservations: number; finesRecorded: number; finesAccruing: number;
  };
  top: { bookId: number; title: string; loans: number }[];
  months: { month: string; count: number }[];
  byCategory: { cat: string; c: number }[];
  overdueLoans: LoanView[];
}
export interface BookQuery { q: string; category: string; sort: string; avail: boolean; page: number }

export interface Site {
  name: string; address: string; phone: string; email: string; instagram: string; timezone: string;
  weekdayOpen: string; weekdayClose: string; weekendOpen: string; weekendClose: string;
}
export interface Rules { loanDays: number; maxActiveLoans: number; maxRenewals: number; finePerDay: number; holdDays: number; maxReservations: number }

const ROLE: Record<UserRow['role'], Role> = { ADMIN: 'Admin', STAFF: 'Pustakawan', MEMBER: 'Anggota' };
const toBook = (r: BookRow): Book => ({
  id: r.id, t: r.title, a: r.author, c: r.category, y: r.year, s: r.stock, i: r.isbn,
  av: r.available ?? r.stock, pub: r.publisher ?? '', pages: r.pages ?? null, syn: r.synopsis ?? '', cover: r.coverUrl ?? null,
});
const toSlide = (r: SlideRow): Slide => ({ id: r.id, img: r.imageUrl, eyebrow: r.eyebrow, title: r.title, text: r.body, btn: r.buttonLabel, link: r.buttonLink });
const toUser = (r: UserRow): User => ({ id: r.id, n: r.name, e: r.email, r: ROLE[r.role], on: r.active, no: r.memberNo });
const bookBody = (b: Omit<Book, 'id' | 'av'>) => ({
  title: b.t, author: b.a, category: b.c, year: b.y, stock: b.s, isbn: b.i, publisher: b.pub, pages: b.pages, synopsis: b.syn, coverUrl: b.cover,
});
const slideBody = (s: Omit<Slide, 'id'>) => ({ imageUrl: s.img, eyebrow: s.eyebrow, title: s.title, body: s.text, buttonLabel: s.btn, buttonLink: s.link });

type Init = Omit<RequestInit, 'body' | 'headers'> & { priority?: Priority; json?: unknown; raw?: Blob; headers?: Record<string, string> };

async function call<T>(url: string, init: Init = {}): Promise<T> {
  const { json, raw, headers, ...rest } = init;
  const h: Record<string, string> = { ...headers };
  let body: BodyInit | undefined;
  if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (raw) body = raw;
  const res = await fetch(url, { credentials: 'same-origin', ...rest, headers: h, ...(body ? { body } : {}) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401 && !url.startsWith('/api/auth')) {
    location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); // sesi habis / belum login
    throw new ApiError(401, 'Silakan masuk terlebih dahulu');
  }
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Permintaan gagal');
  return data as T;
}
const qs = (o: Record<string, string | number | boolean | undefined>): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '' && v !== false) p.set(k, String(v));
  return p.toString();
};

/* ---------- Publik ---------- */
interface ListRes { books: BookRow[]; slides: SlideRow[]; total: number; page: number; pages: number }
export async function getCatalog(priority: Priority): Promise<{ books: Book[]; slides: Slide[]; total: number; pages: number }> {
  const d = await call<ListRes>('/api/catalog', { priority });
  return { books: d.books.map(toBook), slides: d.slides.map(toSlide), total: d.total, pages: d.pages };
}
export async function searchBooks(q: BookQuery, signal?: AbortSignal): Promise<{ books: Book[]; total: number; pages: number }> {
  const d = await call<ListRes>(`/api/catalog?${qs({ only: 'books', q: q.q.trim(), category: q.category, sort: q.sort, avail: q.avail ? 1 : '', page: q.page > 1 ? q.page : '' })}`, { priority: 'high', ...(signal ? { signal } : {}) });
  return { books: d.books.map(toBook), total: d.total, pages: d.pages };
}
export async function getBook(id: number): Promise<{ book: Book; waiting: number; related: Book[] }> {
  const d = await call<{ book: BookRow & { waiting: number }; related: BookRow[] }>(`/api/catalog?id=${id}`, { priority: 'high' });
  return { book: toBook(d.book), waiting: d.book.waiting, related: d.related.map(toBook) };
}

/* ---------- Auth ---------- */
export const login = (email: string, password: string): Promise<{ ok: true; role: 'ADMIN' | 'MEMBER' }> =>
  call('/api/auth?action=login', { method: 'POST', json: { email, password } });
export const register = (name: string, email: string, password: string, website: string): Promise<{ ok: true }> =>
  call('/api/auth?action=register', { method: 'POST', json: { name, email, password, website } });
export const logout = (): Promise<{ ok: true }> => call('/api/auth?action=logout', { method: 'POST' });

/* ---------- Anggota ---------- */
export const getMe = (): Promise<{ profile: { name: string; email: string; memberNo: string | null }; loans: LoanView[]; reservations: ReservationView[] }> =>
  call('/api/member');
export const renewMine = (id: string): Promise<{ loan: LoanView }> => call(`/api/member?action=renew&id=${id}`, { method: 'POST' });
export const reserve = (bookId: number): Promise<{ ok: true; status: 'WAITING' | 'READY' }> => call('/api/member?action=reserve', { method: 'POST', json: { bookId } });
export const cancelReservation = (id: string): Promise<{ ok: true }> => call(`/api/member?id=${id}`, { method: 'DELETE' });

/* ---------- Admin: buku ---------- */
export async function listBooks(): Promise<Book[]> {
  return (await call<{ books: BookRow[] }>('/api/books', { priority: 'high' })).books.map(toBook);
}
export async function createBook(b: Omit<Book, 'id' | 'av'>): Promise<Book> {
  return toBook((await call<{ book: BookRow }>('/api/books', { method: 'POST', json: bookBody(b) })).book);
}
export async function updateBook(id: number, b: Omit<Book, 'id' | 'av'>): Promise<Book> {
  return toBook((await call<{ book: BookRow }>(`/api/books?id=${id}`, { method: 'PUT', json: bookBody(b) })).book);
}
export async function deleteBook(id: number): Promise<true> {
  await call(`/api/books?id=${id}`, { method: 'DELETE' });
  return true;
}
export const lookupIsbn = async (isbn: string): Promise<Isbn> => (await call<{ info: Isbn }>(`/api/books?action=isbn&isbn=${encodeURIComponent(isbn)}`)).info;
export const importBooks = (rows: Record<string, unknown>[]): Promise<{ created: number; skipped: number; errors: { row: number; error: string }[] }> =>
  call('/api/books?action=import', { method: 'POST', json: { rows } });

/* ---------- Admin: slide ---------- */
export async function listSlides(): Promise<Slide[]> {
  return (await call<{ slides: SlideRow[] }>('/api/slides', { priority: 'high' })).slides.map(toSlide);
}
export async function createSlide(s: Omit<Slide, 'id'>): Promise<Slide> {
  return toSlide((await call<{ slide: SlideRow }>('/api/slides', { method: 'POST', json: slideBody(s) })).slide);
}
export async function updateSlide(id: number, s: Omit<Slide, 'id'>): Promise<Slide> {
  return toSlide((await call<{ slide: SlideRow }>(`/api/slides?id=${id}`, { method: 'PUT', json: slideBody(s) })).slide);
}
export async function deleteSlide(id: number): Promise<true> {
  await call(`/api/slides?id=${id}`, { method: 'DELETE' });
  return true;
}
export async function reorderSlides(order: number[]): Promise<true> {
  await call('/api/slides', { method: 'PATCH', json: { order } });
  return true;
}
export async function uploadImage(blob: Blob): Promise<string> {
  const d = await call<{ url: string }>('/api/image', { method: 'POST', raw: blob, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Type': blob.type } });
  return d.url;
}

/* ---------- Admin: pengguna, sirkulasi, laporan ---------- */
export async function listUsers(): Promise<User[]> {
  return (await call<{ users: UserRow[] }>('/api/users', { priority: 'low' })).users.map(toUser);
}
export async function setUserActive(id: string, active: boolean): Promise<User> {
  return toUser((await call<{ user: UserRow }>(`/api/users?id=${encodeURIComponent(id)}`, { method: 'PATCH', json: { active } })).user);
}
export async function addMember(name: string, email: string, password: string): Promise<User> {
  return toUser((await call<{ user: UserRow }>('/api/users', { method: 'POST', json: { name, email, password } })).user);
}
export async function listLoans(status: string, q: string): Promise<LoanView[]> {
  return (await call<{ loans: LoanView[] }>(`/api/loans?${qs({ status, q })}`)).loans;
}
export async function listReady(): Promise<ReadyView[]> {
  return (await call<{ ready: ReadyView[] }>('/api/loans?view=ready')).ready;
}
export async function findMembers(q: string): Promise<{ id: string; name: string; email: string; memberNo: string | null }[]> {
  return (await call<{ members: { id: string; name: string; email: string; memberNo: string | null }[] }>(`/api/loans?${qs({ lookup: 'member', q })}`)).members;
}
export const createLoan = (memberNo: string, bookId: number): Promise<{ loan: LoanView }> => call('/api/loans', { method: 'POST', json: { memberNo, bookId } });
export const returnLoan = (id: string): Promise<{ loan: LoanView }> => call(`/api/loans?id=${id}&action=return`, { method: 'PATCH' });
export const renewLoan = (id: string): Promise<{ loan: LoanView }> => call(`/api/loans?id=${id}&action=renew`, { method: 'PATCH' });
export const getReports = (): Promise<Reports> => call('/api/reports');

/* ---------- Informasi perpustakaan ---------- */
export const getSite = (fresh = false): Promise<{ site: Site; rules: Rules }> => call(`/api/site${fresh ? `?t=${Date.now()}` : ''}`, { priority: 'high' });
export async function saveSite(site: Site): Promise<Site> {
  return (await call<{ site: Site }>('/api/site', { method: 'PUT', json: site })).site;
}
