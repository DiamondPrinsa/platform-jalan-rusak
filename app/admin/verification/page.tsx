import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminReportList } from "../_components/report-list";

export default function AdminVerificationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Verifikasi laporan" description="Buka laporan yang menunggu keputusan untuk meninjau lokasi dan foto awal." permission="reports.verify"
    render={async (admin) => <AdminReportList admin={admin} params={await searchParams} mode="verification" path="/admin/verification" />} />;
}
