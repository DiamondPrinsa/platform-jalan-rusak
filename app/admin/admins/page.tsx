import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminAdminsPage() {
  return (
    <AdminProtectedShell
      title="Manajemen Administrator"
      permission="admins.read"
      description="Rute dilindungi oleh izin `admins.read` (SUPER_ADMIN)."
    />
  );
}
