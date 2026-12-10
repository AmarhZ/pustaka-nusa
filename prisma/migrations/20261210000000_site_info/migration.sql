-- CreateTable
CREATE TABLE "Site" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL DEFAULT 'Perpustakaan',
    "address" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "instagram" TEXT NOT NULL DEFAULT '',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jayapura',
    "weekdayOpen" TEXT NOT NULL DEFAULT '',
    "weekdayClose" TEXT NOT NULL DEFAULT '',
    "weekendOpen" TEXT NOT NULL DEFAULT '',
    "weekendClose" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- Slide contoh bawaan (gambar ilustrasi buatan) dihapus: banner hanya tampil bila pengelola mengunggah foto sendiri.
DELETE FROM "Slide" WHERE "imageUrl" IN ('/img/slide-1.svg', '/img/slide-2.svg', '/img/slide-3.svg', '/img/slide-4.svg');
