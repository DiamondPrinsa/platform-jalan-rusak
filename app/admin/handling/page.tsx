import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminReportList } from "../_components/report-list";

export default function AdminHandlingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Penanganan laporan" description="Buka laporan terverifikasi untuk melihat riwayat dan memperbarui progres." permission="reports.update_handling"
    render={async (admin) => <AdminReportList admin={admin} params={await searchParams} mode="handling" path="/admin/handling" />} />;
}
