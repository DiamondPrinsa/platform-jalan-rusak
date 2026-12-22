# Pencegahan penyalahgunaan komentar

## Rate limit

Layanan menggunakan tabel PostgreSQL `rate_limits` melalui limiter atomik yang sudah tersedia. Counter bersama ini berlaku lintas proses dan deployment. Default untuk jendela 600 detik adalah 5 kiriman per sesi tamu, 3 per tamu per laporan, dan 20 per sumber IP.

Nilai dapat diatur dengan `COMMENT_RATE_WINDOW_SECONDS`, `COMMENT_RATE_GUEST_MAX`, `COMMENT_RATE_REPORT_MAX`, dan `COMMENT_RATE_SOURCE_MAX`. Duplikasi diperiksa dalam `COMMENT_DUPLICATE_WINDOW_SECONDS` (default 600).

Key identitas tamu dan laporan menggunakan ID tamu dan ID laporan. IP hanya dipakai bila `resolveClientIp` mendapat alamat dari konfigurasi proxy tepercaya. Key IP diproses dengan HMAC-SHA-256 memakai `BETTER_AUTH_SECRET`; alamat mentah tidak dimasukkan ke database limiter dan tidak dicatat. Jangan mengaktifkan header proxy tanpa membatasi proxy tepercaya. Bila aplikasi produksi tidak memiliki resolver IP tepercaya, bucket IP dilewati dan dua bucket tamu tetap berlaku.

## Spam dan duplikasi

Server memvalidasi input dan batas body, memerlukan sesi tamu, membatasi laju, serta menolak honeypot yang terisi. Komentar dari tamu dan laporan yang sama dibandingkan setelah normalisasi Unicode NFKC, whitespace, dan huruf kecil dalam jendela konfigurasi. Advisory lock PostgreSQL menyerialkan kiriman identik yang datang bersamaan. Kiriman duplikat memperoleh respons `409` yang jelas; heuristik tidak menggunakan daftar kata sehingga bahasa Indonesia yang sah tidak ditolak.

## Privasi dan batas operasional

Rate limit IP tidak menyimpan IP mentah, tetapi key HMAC tetap merupakan data pseudonim. Baris `rate_limits` memuat counter dan waktu permintaan; kebijakan pembersihan berkala untuk bucket lama perlu dijalankan oleh operasi database. PostgreSQL wajib tersedia dan sudah menjadi dependensi aplikasi. CAPTCHA eksternal tidak diperlukan.

Header `X-Forwarded-For` hanya dipercaya sesuai `TRUSTED_PROXY_IPS` yang sudah ada. Dalam produksi tanpa IP tepercaya, throttling sumber tidak aktif; deployment perlu mengonfigurasi proxy dengan benar bila perlindungan berbasis IP dibutuhkan.
