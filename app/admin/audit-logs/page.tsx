import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminAuditLogsPage() {
  return (
    <AdminProtectedShell
      title="Audit Log"
      permission="audit_logs.read"
      description="Rute dilindungi oleh izin `audit_logs.read` (SUPER_ADMIN)."
    />
  );
}
