# Operasi dashboard

## Verifikasi

Buka laporan dari antrean **Verifikasi laporan**. Tinjau isi, foto awal, dan lokasi sebelum memilih keputusan. Penolakan memerlukan alasan. Untuk duplikat, cari berdasarkan kode, judul, atau lokasi di **Cari kandidat laporan utama**, lalu pilih kandidat. Endpoint M5A memvalidasi status dan hubungan duplikat sebelum menyimpan. Keputusan verifikasi tidak mengubah publikasi.

## Penanganan dan dokumentasi

Buka laporan terverifikasi dari **Penanganan laporan**. Formulir menampilkan pilihan berikutnya dari aturan yang dipakai layanan M5A. Pembatalan dan pembukaan kembali memerlukan alasan. Pembukaan kembali hanya tersedia untuk Super Admin.

Gunakan **Unggah dokumentasi** untuk foto progres dan penyelesaian. Sistem menerima JPEG, PNG, dan WebP, dengan batas ukuran yang sama seperti konfigurasi M3 dan batas dimensi 6.000 piksel. Sistem memeriksa tipe dan dimensi dari isi berkas, menghasilkan kunci penyimpanan sendiri, dan memverifikasi objek melalui HEAD sebelum membuat catatan foto dan audit. Pilih foto penyelesaian yang sudah tersimpan sebelum menyelesaikan penanganan. Jika penyimpanan gagal, unggahan menampilkan kesalahan dan tidak membuat catatan foto palsu.

Foto admin memakai penyimpanan S3 yang sama dengan M3. Rute admin memakai sesi dan cakupan laporan, dengan respons privat dan tanpa cache. Foto progres dan penyelesaian tidak ditambahkan ke rute foto publik. Pengujian integrasi memakai respons S3 terkontrol dan tidak menulis ke bucket konfigurasi.

## Penugasan

Buka **Belum ditugaskan** untuk memilih laporan. Penggantian operator dilakukan di rincian laporan. Super Admin memilih operator aktif, dan M5A membatalkan tugas sebelumnya secara atomik sebelum membuat tugas baru. Operator dapat memperbarui status tugas aktif mereka dan melihat riwayat sendiri. Selesaikan penanganan serta unggah bukti sebelum menutup penugasan jika akses operator masih dibutuhkan.

PostgreSQL menegakkan satu penugasan aktif per laporan melalui migrasi `20261231000000_one_active_assignment_per_report`. Untuk lingkungan lain, periksa konflik sebelum menerapkan migrasi. Lihat [prosedur migrasi penugasan](report-assignment-workflow.md).

## Komentar

Pilih status untuk meninjau komentar. Endpoint M4 tetap menjadi sumber keputusan. Status yang dibaca saat membuka formulir dikirim sebagai prasyarat untuk mencegah keputusan berdasarkan data lama. Alasan opsional mengikuti aturan M4. Hanya komentar yang disetujui terlihat di halaman publik.

## Audit dan administrator

Super Admin dapat memfilter log audit dan melihat ringkasan metadata yang diizinkan. Log tidak dapat diubah melalui dashboard. Buat akun dengan nama, email, kata sandi awal, dan peran. Penonaktifan mencabut semua sesi akun. Operasi penonaktifan diserialkan di PostgreSQL agar dua administrator tidak dapat menonaktifkan satu sama lain secara bersamaan dan menghilangkan akses Super Admin terakhir.

Backend yang ada mendukung penetapan peran saat pembuatan akun. Perubahan peran setelah pembuatan dan pengaktifan kembali belum tersedia.

## Konflik dan pengujian

Jika tindakan ditolak karena data berubah, muat ulang data dan tinjau status atau penugasan saat ini sebelum mencoba lagi. Sesi kedaluwarsa mengarahkan kembali ke halaman masuk.

Jalankan pengujian integrasi hanya pada PostgreSQL yang terisolasi. Terapkan migrasi dan isi kategori kerusakan menggunakan seed yang ada. Rangkaian pengujian membuat dan menghapus data uji dan dapat membersihkan tabel pembatasan laju.
