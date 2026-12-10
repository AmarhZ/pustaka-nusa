# Arah desain

Reading this as: situs perpustakaan umum untuk warga dan pelajar, berbahasa visual percetakan buku
(huruf serif, kertas Magnolia, tinta ungu tua, satu aksen Wisteria), dial ENERGY 2 / RHYTHM 3 / MOTION 2.
Dial: ENERGY 2 / RHYTHM 3 / MOTION 2

## Sumber arah
Palet, huruf, dan permintaan "kekinian, umum dipakai perpustakaan" berasal dari pemilik proyek. Itu identitas, bukan pola slop.

## Keputusan dan alasannya (R-31)
- Palet: Magnolia `#F8F4FF` (kertas), tinta `#241d3b` (teks), Wisteria `#A599C9` (satu-satunya aksen, dipakai untuk tombol utama dan penanda fokus). Alasan: palet dari pemilik; tinta gelap menjaga kontras, Wisteria tidak dipakai untuk teks kecil.
- Teks tautan memakai `#5b4d8f` (turunan Wisteria yang lolos kontras 6,7:1). Alasan: Wisteria asli hanya 2,6:1 di atas kertas.
- Huruf: Inter untuk antarmuka (diminta pemilik, terbaca di ukuran kecil), Merriweather untuk judul, Libre Baskerville untuk penanda "buku" (nama situs, angka, label sampul). Alasan: konteksnya buku, jadi suara tipografinya cetak.
- Motif identitas: sampul buku bertipografi dengan punggung buku di kiri. Alasan: katalog adalah isi utama situs; sampul tanpa foto tetap terlihat seperti buku tanpa memakai ikon atau emoji.
- Sudut: hanya dua ukuran, 4px (sampul, kecil) dan 8px (kontrol, kartu). Pil tidak dipakai. Alasan: konsisten dan tidak terlihat seperti template.
- Bayangan: hanya untuk daftar saran (melayang di atas isi) dan sampul (buku di rak). Alasan: bayangan menandai elevasi nyata.
- Tanpa ikon dekoratif, emoji, lencana, kaca buram, glow, grid latar, atau gradien. Alasan: tidak ada yang dilayani; hierarki dibangun dari ukuran, bobot, dan garis.
- Tata letak: beranda asimetris (judul + pencarian, jam hari ini), katalog dua kolom (filter + hasil), layanan berupa daftar bergaris (bukan kartu), informasi dua kolom, pita Sorotan hanya muncul bila pengelola mengunggah foto. Alasan: tiap bagian punya bentuk sesuai isinya (RHYTHM 3).
- Gerak: perpindahan halaman (view transitions), kartu buku muncul pelan saat digulir, gambar Sorotan bergeser tipis. Semua berhenti bila pengguna memilih mengurangi gerak; slider otomatis punya tombol jeda. Alasan: MOTION 2, gerak membantu perhatian dan tidak menghias.
- Isi: tidak ada angka, alamat, jam, kontak, atau tautan sosial karangan. Semuanya diisi pengelola lewat menu Pengaturan; yang kosong tidak ditampilkan. Aturan pinjam (14 hari, denda, dst.) dibaca dari konfigurasi sistem.

## Placeholder yang harus diganti pemilik
- Favicon (`<link rel="icon">` di tiap halaman) hanya penanda sementara berupa dua balok warna palet. Ganti dengan logo perpustakaan.
- Logo teks memakai nama dari menu Informasi perpustakaan. Belum ada logo gambar.
- Contoh buku dari `npm run db:seed` hanya data demo (ISBN karangan). Hapus sebelum dipakai sungguhan.
