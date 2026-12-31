# Moderasi komentar

## Alur dan transisi

Komentar publik selalu masuk sebagai `PENDING`. Layanan `features/comments/comment.service.ts` menerima aksi eksplisit dan menerapkan transisi berikut:

| Status saat ini | Aksi | Status baru |
| --- | --- | --- |
| `PENDING` | Setujui | `APPROVED` |
| `PENDING` | Tolak | `REJECTED` |
| `APPROVED` | Sembunyikan | `HIDDEN` |
| `HIDDEN` | Setujui | `APPROVED` |
| `REJECTED` | Setujui | `APPROVED` |

Transisi lain mengembalikan konflik dan tidak mengubah data. Alur biasa tidak menghapus komentar.

## Akses dan audit

Endpoint moderasi memakai guard RBAC `comments.moderate`. `SUPER_ADMIN` dan `VERIFIER` memiliki izin; `OPERATOR` tidak. Perubahan dan `AuditLog` dibuat atomik. Log menyimpan administrator, aksi, tipe dan ID entitas, status sebelumnya/baru, waktu, serta alasan opsional. Isi komentar dan data sesi tamu tidak dicatat.

Data antrean hanya tersedia lewat endpoint dan halaman admin terlindungi. Alasan moderasi tetap internal. Respons publik tidak mengandung status, alasan, atau informasi administrator.

## Integrasi M5

Dashboard M5 dapat menggunakan `GET /api/admin/comments?cursor=...&pageSize=...` dan `PATCH /api/admin/comments/{commentId}/moderate` dengan `{ "action": "approve|reject|hide", "reason": "..." }`. UI M5 harus tetap memanggil endpoint ini; otorisasi dan validasi transisi berada di server. Tidak perlu membuat model atau sistem RBAC kedua.
