import Link from "next/link";
import { getDashboardOverview } from "@/features/admin-dashboard/report-read.repository";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminTime, EmptyState, ReportLink, StatusBadge, Table, adminLabel } from "../_components/admin-ui";

async function Overview({ admin }: { admin: CurrentAdmin }) {
  const { groups, awaiting, pendingComments, activity } = await getDashboardOverview(admin);
  const count = (condition: (group: (typeof groups)[number]) => boolean) =>
    groups.reduce((sum, group) => sum + (condition(group) ? group._count._all : 0), 0);
  const metrics = [
    ["Laporan terbit", count((group) => group.publicationStatus === "PUBLISHED"), admin.role === "OPERATOR" ? undefined : "/admin/reports?publication=PUBLISHED"],
    ["Menunggu verifikasi", count((group) => group.verificationStatus === "PENDING"), "/admin/reports?verification=PENDING"],
    ["Terverifikasi", count((group) => group.verificationStatus === "VERIFIED"), "/admin/reports?verification=VERIFIED"],
    ["Ditolak", count((group) => group.verificationStatus === "REJECTED"), "/admin/reports?verification=REJECTED"],
    ["Duplikat", count((group) => group.verificationStatus === "DUPLICATE"), "/admin/reports?verification=DUPLICATE"],
    ["Dalam alur penanganan", count((group) => ["UNDER_REVIEW", "PROPOSED", "BUDGET_PROPOSED", "BUDGET_APPROVED", "IN_PROGRESS"].includes(group.handlingStatus)), undefined],
    ["Sedang diperbaiki", count((group) => group.handlingStatus === "IN_PROGRESS"), "/admin/reports?handling=IN_PROGRESS"],
    ["Selesai", count((group) => group.handlingStatus === "COMPLETED"), "/admin/reports?handling=COMPLETED"],
    ...(awaiting === null ? [] : [["Menunggu operator", awaiting, "/admin/assignments?view=unassigned&verification=VERIFIED"]] as const),
    ...(pendingComments === null ? [] : [["Komentar menunggu", pendingComments, "/admin/comments?status=PENDING"]] as const),
  ] as const;
  return <div className="admin-stack">
    <dl className="admin-metrics">
      {metrics.map(([label, value, href]) => <div className="admin-metric" key={label}>
        <dt>{href ? <Link href={href}>{label}</Link> : label}</dt><dd>{value.toLocaleString("id-ID")}</dd>
      </div>)}
    </dl>
    <section className="admin-panel">
      <h2>Aktivitas laporan terbaru</h2>
      {activity.length ? <Table label="Aktivitas laporan terbaru" columns={["Laporan", "Perubahan", "Waktu"]}>
        {activity.map((item) => <tr key={item.id}>
          <td><ReportLink report={item.report} /></td>
          <td><span className="admin-muted">{adminLabel(item.statusType)} </span><StatusBadge status={item.newStatus} /></td>
          <td><AdminTime value={item.createdAt} /></td>
        </tr>)}
      </Table> : <EmptyState>Belum ada perubahan status laporan.</EmptyState>}
    </section>
  </div>;
}

export default function AdminDashboardPage() {
  return <AdminProtectedShell title="Ringkasan operasional" render={(admin) =>
    <Overview admin={admin} />} />;
}
