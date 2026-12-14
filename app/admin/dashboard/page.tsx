import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminDashboardPage() {
  return (
    <AdminProtectedShell
      title="Dashboard Administrator"
      description="Sesi administrator terautentikasi. Modul ringkasan operasional akan diimplementasikan pada milestone berikutnya."
    />
  );
}
