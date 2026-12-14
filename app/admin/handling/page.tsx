import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminHandlingPage() {
  return (
    <AdminProtectedShell
      title="Penanganan Laporan"
      permission="reports.update_handling"
      description="Rute dilindungi oleh izin `reports.update_handling` (SUPER_ADMIN & OPERATOR)."
    />
  );
}
