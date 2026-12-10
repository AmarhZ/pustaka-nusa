import { importBooks } from './api';
import { $, toast } from './shared';

/** Parser CSV (RFC 4180 sederhana): kutip ganda, koma/titik koma, CRLF, BOM. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const ALIAS: Record<string, string> = {
  judul: 'title', title: 'title', penulis: 'author', author: 'author', kategori: 'category', category: 'category',
  tahun: 'year', year: 'year', eksemplar: 'stock', stok: 'stock', stock: 'stock', isbn: 'isbn',
  penerbit: 'publisher', publisher: 'publisher', halaman: 'pages', pages: 'pages', sinopsis: 'synopsis', synopsis: 'synopsis',
};
const clean = (v: string): string => v.replace(/^'(?=[=+\-@])/, '').trim(); // buang apostrof penangkal formula dari ekspor

function download(name: string, content: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function initCsv(onDone: () => Promise<void> | void): void {
  const file = $<HTMLInputElement>('#csv-file');
  const msg = $('#csv-msg');

  $('#csv-tpl').addEventListener('click', () =>
    download('template-buku.csv', '\uFEFFjudul,penulis,kategori,tahun,eksemplar,isbn,penerbit,halaman,sinopsis\r\nContoh Judul Buku,Nama Penulis,Fiksi,2023,3,9781234567890,Nama Penerbit,250,"Sinopsis singkat, boleh pakai koma"\r\n'),
  );

  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { msg.textContent = 'File terlalu besar (maks 5 MB)'; return; }
    const table = parseCsv(await f.text());
    const head = (table.shift() ?? []).map((h) => ALIAS[h.trim().toLowerCase()] ?? '');
    if (!head.includes('title') || !head.includes('isbn')) { msg.textContent = 'Header CSV tidak dikenali. Unduh template terlebih dahulu.'; return; }
    const rows = table.map((cells) => {
      const o: Record<string, string> = {};
      head.forEach((k, i) => { if (k) o[k] = clean(cells[i] ?? ''); });
      return {
        title: o.title ?? '', author: o.author ?? '', category: o.category ?? '', year: Number(o.year), stock: Number(o.stock ?? 0),
        isbn: (o.isbn ?? '').replace(/[\s-]/g, ''), publisher: o.publisher ?? '', pages: o.pages ? Number(o.pages) : null, synopsis: o.synopsis ?? '',
      };
    });
    if (!rows.length) { msg.textContent = 'File tidak berisi data.'; return; }
    let created = 0, skipped = 0;
    const errors: string[] = [];
    try {
      for (let i = 0; i < rows.length; i += 200) {
        msg.textContent = `Mengimpor ${Math.min(i + 200, rows.length)}/${rows.length}…`;
        const r = await importBooks(rows.slice(i, i + 200));
        created += r.created; skipped += r.skipped;
        r.errors.forEach((e) => errors.push(`baris ${i + e.row + 1}: ${e.error}`));
      }
    } catch (e) {
      msg.textContent = e instanceof Error ? e.message : 'Impor gagal';
      return;
    }
    msg.textContent = `Selesai: ${created} ditambahkan, ${skipped} dilewati (ISBN sudah ada), ${errors.length} galat.${errors.length ? ' ' + errors.slice(0, 5).join('; ') : ''}`;
    toast(`${created} buku diimpor`);
    await onDone();
  });
}
