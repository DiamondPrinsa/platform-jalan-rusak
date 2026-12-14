import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminCommentsPage() {
  return (
    <AdminProtectedShell
      title="Moderasi Komentar"
      permission="comments.moderate"
      description="Rute dilindungi oleh izin `comments.moderate` (SUPER_ADMIN)."
    />
  );
}
