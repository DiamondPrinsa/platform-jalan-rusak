import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminReportList } from "../_components/report-list";

export default function AdminReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Laporan" description="Cari laporan warga berdasarkan status, lokasi, atau operator." permission="reports.read"
    render={async (admin) => <AdminReportList admin={admin} params={await searchParams} mode="reports" path="/admin/reports" />} />;
}
