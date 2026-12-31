# Dashboard administrator

Dashboard menggunakan Next.js App Router dan sesi Better Auth. Halaman membaca data di server, dengan kontrol interaktif di komponen klien. Menu muncul sesuai peran, dan setiap halaman serta endpoint memeriksa izin di server. Navigasi admin memakai batas Suspense dan status transisi lokal.

| Rute | Fungsi |
| --- | --- |
| `/admin/login` | Masuk dengan akun Better Auth yang aktif. |
| `/admin/dashboard` | Ringkasan agregat laporan dan perubahan status terbaru sesuai akses. |
| `/admin/reports` | Cari kode, judul, alamat, patokan, dan nama wilayah. Filter status, kategori, wilayah, tanggal, dan operator sesuai izin. |
| `/admin/reports/[id]` | Lihat rincian, peta, foto, riwayat verifikasi dan penanganan, penugasan, dan hubungan duplikat yang dapat diakses. |
| `/admin/verification` | Antrean laporan menunggu keputusan. Pilih laporan untuk meninjau foto dan menyimpan keputusan. |
| `/admin/handling` | Daftar laporan terverifikasi dengan tautan ke riwayat dan tindakan penanganan. |
| `/admin/assignments` | Penugasan aktif dan riwayat. Super Admin juga dapat melihat laporan tanpa operator dan operator aktif. |
| `/admin/comments` | Antrean komentar berdasarkan status dan tindakan moderasi. |
| `/admin/audit-logs` | Catatan audit baca saja dengan filter administrator, tindakan, entitas, dan tanggal. |
| `/admin/admins` | Lihat profil akun, buat akun dengan peran awal, dan nonaktifkan akun. |

Daftar laporan, penugasan, dan audit memakai paginasi server dengan 15 entri per halaman. Antrean komentar memakai kursor. Filter tanggal memakai tanggal kalender WIB. Ringkasan menggunakan agregasi PostgreSQL dan hanya menampilkan laporan yang aktif ditugaskan untuk Operator. Hitungan menunggu operator mencakup laporan terverifikasi tanpa penugasan aktif.

Navigasi layar kecil tersedia melalui menu yang dapat dibuka dan ditutup. Tabel dapat digulir dengan sentuhan atau keyboard. Tindakan perubahan menampilkan konfirmasi, indikasi pemrosesan, dan hasil. Konflik menyediakan tombol pemuatan ulang yang mempertahankan filter.

[Izin administrator](admin-permissions.md) · [Panduan operasional](admin-operations.md)
