import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminAssignmentsPage() {
  return (
    <AdminProtectedShell
      title="Penugasan Operator"
      permission="reports.assign"
      description="Rute dilindungi oleh izin `reports.assign` (SUPER_ADMIN)."
    />
  );
}
