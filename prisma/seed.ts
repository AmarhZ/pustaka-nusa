import { config } from 'dotenv';
import { prisma } from '../api/_lib/db';

config({ path: ['.env.local', '.env'], quiet: true });

const books = [
  ['Laskar Pelangi', 'Andrea Hirata', 'Fiksi', 2005, 5, '9789793062792'],
  ['Bumi Manusia', 'Pramoedya A. Toer', 'Fiksi', 1980, 3, '9789799731234'],
  ['Sapiens', 'Yuval Noah Harari', 'Sejarah', 2011, 0, '9786020322056'],
  ['Kosmos', 'Carl Sagan', 'Sains', 1980, 4, '9789791234567'],
  ['Clean Code', 'Robert C. Martin', 'Teknologi', 2008, 6, '9780132350884'],
  ['Si Kancil dan Buaya', 'Tim Dongeng Nusantara', 'Anak', 2015, 9, '9786021111111'],
  ['Atomic Habits', 'James Clear', 'Bisnis', 2018, 2, '9786020633176'],
  ['Sejarah Indonesia Modern', 'M.C. Ricklefs', 'Sejarah', 1981, 2, '9789792222222'],
  ['Brief Answers', 'Stephen Hawking', 'Sains', 2018, 3, '9786020000003'],
  ['Eloquent JavaScript', 'Marijn Haverbeke', 'Teknologi', 2018, 4, '9781593279509'],
] as const;

async function main(): Promise<void> {
  const db = prisma();
  if ((await db.book.count()) === 0) {
    await db.book.createMany({
      data: books.map(([title, author, category, year, stock, isbn]) => ({ title, author, category, year, stock, isbn })),
    });
    console.log(`✔ ${books.length} buku ditambahkan`);
  } else console.log('• Buku sudah ada, dilewati');
}

main()
  .catch((e: unknown) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma().$disconnect());
