# Sistem komentar publik

## Model dan visibilitas

Komentar menggunakan model Prisma `Comment` yang sudah ada. Setiap baris terhubung ke satu laporan dan satu `Guest`; nama tampilan dan teks komentar disimpan sebagai teks biasa. Status yang tersedia adalah `PENDING`, `APPROVED`, `REJECTED`, dan `HIDDEN`. Alur publik membuat komentar hanya dengan status `PENDING`.

API publik dan halaman detail hanya mengambil komentar berstatus `APPROVED` pada laporan dengan `publicationStatus = PUBLISHED`. Respons publik memilih nama tampilan, isi, dan tanggal saja. Komentar pending, ditolak, tersembunyi, serta metadata internal tidak ikut dihitung atau dikirim.

## Pengiriman dan validasi

`POST /api/public/reports/[publicCode]/comments` membuat atau memulihkan sesi tamu melalui resolver M2. Server mengambil `guestId` dari sesi itu dan tidak menerima identitas tamu atau status dari payload. Nama dipangkas, panjang 2–80 karakter; isi dipangkas, panjang 3–2.000 karakter. Keduanya menolak karakter kontrol. JSON dibatasi 16 KiB. Honeypot kosong disertakan sebagai field tersembunyi.

Komentar plain text dirender sebagai teks React. Pemeriksaan lintas lapisan mencakup sesi tamu, asal permintaan, pembatasan laju, deteksi pengiriman duplikat, dan validasi schema.

## Daftar dan pagination

`GET /api/public/reports/[publicCode]/comments` mengembalikan maksimum 30 item per halaman (10 secara default). Urutan stabil adalah `createdAt DESC, id DESC`; cursor opaque membawa pasangan urutan terakhir dan query mengambil satu item tambahan untuk menentukan apakah halaman berikutnya ada. Indeks `reportId, status, createdAt` mendukung filter utama. Halaman detail merender halaman pertama di server dan tombol “Muat komentar lainnya” mengambil halaman lanjutan.

## Tanggung jawab endpoint

- `GET` komentar publik memeriksa kode laporan yang dipublikasikan dan mengembalikan field publik saja.
- `POST` komentar publik memvalidasi sesi, asal, ukuran body, payload, rate limit, serta duplikasi sebelum menyimpan status `PENDING`.
- `GET /api/admin/comments` mencantumkan antrean `PENDING` untuk administrator berizin.
- `PATCH /api/admin/comments/[commentId]/moderate` menjalankan transisi eksplisit lewat layanan domain dan menulis audit dalam transaksi yang sama.

Tidak ada perubahan skema pada milestone ini.
