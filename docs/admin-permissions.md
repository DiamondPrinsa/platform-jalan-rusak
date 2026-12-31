# Izin dashboard

| Modul | Super Admin | Verifier | Operator |
| --- | --- | --- | --- |
| Ringkasan dan laporan | Semua laporan | Semua laporan | Laporan dengan penugasan aktif sendiri |
| Filter publikasi | Ya | Ya | — |
| Filter operator | Ya | — | — |
| Keputusan verifikasi | Ya | Ya | — |
| Penanganan dan unggah foto | Semua laporan yang sesuai aturan tindakan | — | Laporan dengan penugasan aktif sendiri |
| Buka kembali penanganan | Ya | — | — |
| Izin menugaskan atau mengganti operator | Ya | — | — |
| Siklus dan riwayat penugasan | Semua | — | Penugasan sendiri |
| Moderasi komentar | Ya | Ya | — |
| Log audit | Baca saja | — | — |
| Manajemen administrator | Ya | — | — |

Sesi dan peran berasal dari Better Auth dan catatan administrator yang aktif di PostgreSQL. Operator kehilangan akses ke rincian dan foto ketika penugasan berakhir. Riwayat pribadi tetap menampilkan referensi laporan yang pernah ditugaskan, tanpa tautan rincian atau status penanganan terkini jika penugasan tersebut sudah berakhir. Hubungan duplikat di rincian mengikuti cakupan laporan yang sama.

Operasi perubahan menggunakan otorisasi M2, M4, dan M5A. Unggah foto memeriksa izin serta penugasan sebelum menerima berkas dan sekali lagi sebelum menulis catatan. Foto admin hanya tersedia melalui rute privat yang memeriksa laporan dan ID foto dalam satu pencarian.

Log audit hanya menampilkan identitas administrator, tindakan, tipe dan ID target, waktu, serta nilai metadata yang diizinkan. Ringkasan mengabaikan teks bebas dan kunci metadata yang tidak diizinkan. Kredensial dan sesi tidak ditampilkan.
