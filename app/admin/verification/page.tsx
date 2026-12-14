import { AdminProtectedShell } from "@/app/admin/_components/admin-shell";

export default function AdminVerificationPage() {
  return (
    <AdminProtectedShell
      title="Verifikasi Laporan"
      permission="reports.verify"
      description="Rute dilindungi oleh izin `reports.verify` (SUPER_ADMIN & VERIFIER)."
    />
  );
}
