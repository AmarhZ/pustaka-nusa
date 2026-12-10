# Perpustakaan (TypeScript + Prisma Postgres + Vercel)

```
src/       frontend TypeScript (landing, login, admin, klien API, slider)
api/       fungsi serverless Vercel (TypeScript); api/_lib = auth, sesi, validasi, klien Prisma
prisma/    schema.prisma, migrations/, seed.ts
scripts/   build.ts (esbuild), create-admin.ts
private/   admin.html (+ app.js hasil build) - hanya dilayani ke admin yang sudah login
public/    situs publik: index.html, login.html, common.css, img/
```

## Fitur
- **Katalog**: pencarian (judul/penulis/penerbit/ISBN), filter kategori & "hanya tersedia", urutan, pagination "muat lebih banyak" (24 per halaman).
- **Detail buku** `/buku?id=…`: sampul, sinopsis, penerbit, halaman, ketersediaan, buku terkait, tombol reservasi.
- **Akun anggota**: `/daftar` (butuh persetujuan petugas), `/akun` (kartu anggota + kode QR, pinjaman, perpanjang, reservasi, riwayat).
- **Admin**: Sirkulasi (pinjam/kembali/perpanjang, denda, daftar "siap diambil"), Laporan, impor/ekspor CSV, isi otomatis dari ISBN, unggah sampul, kelola anggota.

## Aturan sirkulasi (ubah di `api/_lib/circ.ts`)
Masa pinjam 14 hari · maks 5 pinjaman aktif · perpanjang maks 2x (tidak bila terlambat atau ada antrean) · denda Rp 500/hari (bagian hari dihitung 1 hari) · maks 3 reservasi · buku yang siap diambil ditahan 3 hari.
`Book.stock` = jumlah eksemplar total; tersedia = stok - pinjaman aktif - reservasi yang sedang ditahan.

## Alur akses
- `/`       publik: katalog + slider (data dari database lewat `/api/catalog`)
- `/login`  halaman login terpisah (email + kata sandi)
- `/akun`   anggota aktif (API `/api/member` menolak selain anggota)
- `/admin`  hanya untuk User dengan `role = ADMIN` dan `active = true`; selain itu diarahkan ke `/login`.
            Semua `/api/books|slides|users|upload` juga menolak non-admin (401).

## Memperbarui yang sudah di-deploy
Cukup `git push`: build menjalankan `prisma migrate deploy` (tabel Loan/Reservation + kolom baru buku & anggota ditambahkan otomatis tanpa menghapus data).

## Keamanan
- Kata sandi di-hash dengan scrypt; sesi disimpan di tabel `Session` (hanya hash token), cookie HttpOnly + Secure + SameSite=Strict, berlaku 12 jam.
- Akun terkunci 15 menit setelah 5 kali gagal login. Menonaktifkan admin langsung memutus sesinya.

## Setup (urutan)
1. Push ke GitHub, lalu import repo di Vercel (build pertama boleh gagal karena database belum terhubung).
2. Vercel -> Storage -> Create Database -> **Prisma Postgres** -> Connect ke project
   (menyetel `DATABASE_URL`, `DATABASE_URL_POOLED`, `POSTGRES_URL`, `PRISMA_DATABASE_URL`).
3. Redeploy. Build menjalankan `prisma migrate deploy` (membuat tabel) lalu bundel frontend.
4. Di komputer Anda:
   ```bash
   npm install
   npx vercel link
   npx vercel env pull .env.local
   npm run db:seed                     # opsional: 10 buku CONTOH (ISBN karangan). Hapus sebelum dipakai sungguhan
   ADMIN_EMAIL=anda@contoh.com ADMIN_PASSWORD='kata-sandi-min-10-karakter' ADMIN_NAME='Nama Anda' npm run create-admin
   ```
5. Buka `/login`, masuk, lalu isi menu **Informasi perpustakaan** (nama, alamat, kontak, jam buka). Beranda hanya menampilkan data yang Anda isi; tidak ada data bawaan.
6. Bagian **Sorotan** di beranda muncul setelah Anda mengunggah foto di menu *Sorotan beranda*.

## Perintah
`npm run typecheck` · `npm run build` · `npm run db:migrate` · `npm run db:seed` · `npm run db:studio` · `npm run create-admin`

## Desain
Arah, palet, huruf, dan alasan tiap keputusan ada di `DESIGN.md` (disusun dengan aturan plugin anti-slop).
