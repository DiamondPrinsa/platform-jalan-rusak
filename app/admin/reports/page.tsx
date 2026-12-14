import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminReportsPage() {
  return (
    <AdminProtectedShell
      title="Daftar Laporan"
      permission="reports.read"
      description="Rute dilindungi oleh izin `reports.read`."
    />
  );
}
