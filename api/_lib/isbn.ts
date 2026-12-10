export interface IsbnInfo {
  title: string; author: string; publisher: string; year: number | null; pages: number | null;
  synopsis: string; coverUrl: string | null; category: string;
}

const CATEGORY_HINTS: [RegExp, string][] = [
  [/juvenile|children|anak|picture book/i, 'Anak'],
  [/comput|program|software|technolog|engineering|internet/i, 'Teknologi'],
  [/fiction|novel|stories|fantasy|romance|literary/i, 'Fiksi'],
  [/business|econom|management|finance|self-help|leadership|marketing/i, 'Bisnis'],
  [/histor|biograph|war|politic/i, 'Sejarah'],
  [/science|physics|astronom|biolog|chemi|mathemat|nature/i, 'Sains'],
];
const guessCategory = (hint: string): string => CATEGORY_HINTS.find(([re]) => re.test(hint))?.[1] ?? '';
const yearOf = (d: unknown): number | null => {
  const m = typeof d === 'string' ? /\b(1[89]\d\d|20\d\d)\b/.exec(d) : null;
  return m?.[1] ? Number(m[1]) : null;
};
const https = (u: unknown): string | null => (typeof u === 'string' && u ? u.replace(/^http:\/\//, 'https://') : null);

async function getJson(url: string): Promise<unknown> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'PustakaNusa/1.0' } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/** Metadata buku dari ISBN: Google Books lebih dulu (punya sinopsis), Open Library sebagai cadangan. */
export async function lookupIsbn(isbn: string): Promise<IsbnInfo | null> {
  const g = (await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`)) as
    { items?: { volumeInfo?: Record<string, unknown> }[] } | null;
  const v = g?.items?.[0]?.volumeInfo;
  if (v && typeof v.title === 'string') {
    const cats = Array.isArray(v.categories) ? v.categories.join(' ') : '';
    const img = v.imageLinks as { thumbnail?: string } | undefined;
    return {
      title: v.title, author: Array.isArray(v.authors) ? v.authors.join(', ') : '',
      publisher: typeof v.publisher === 'string' ? v.publisher : '', year: yearOf(v.publishedDate),
      pages: typeof v.pageCount === 'number' && v.pageCount > 0 ? v.pageCount : null,
      synopsis: typeof v.description === 'string' ? v.description.slice(0, 4000) : '',
      coverUrl: https(img?.thumbnail), category: guessCategory(cats),
    };
  }
  const o = (await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`)) as
    Record<string, Record<string, unknown>> | null;
  const d = o?.[`ISBN:${isbn}`];
  if (d && typeof d.title === 'string') {
    const names = (x: unknown): string[] => (Array.isArray(x) ? x.map((i) => String((i as { name?: string }).name ?? '')).filter(Boolean) : []);
    const cover = d.cover as { large?: string; medium?: string } | undefined;
    return {
      title: d.title, author: names(d.authors).join(', '), publisher: names(d.publishers).join(', '),
      year: yearOf(d.publish_date), pages: typeof d.number_of_pages === 'number' ? d.number_of_pages : null,
      synopsis: '', coverUrl: https(cover?.large ?? cover?.medium), category: guessCategory(names(d.subjects).join(' ')),
    };
  }
  return null;
}
