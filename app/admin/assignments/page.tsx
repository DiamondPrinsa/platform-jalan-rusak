import Link from "next/link";
import { AssignmentStatus } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ACTIVE_ASSIGNMENT_STATUSES } from "@/lib/authorization/authorization";
import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { listActiveOperators, listDashboardAssignments } from "@/features/admin-dashboard/report-read.repository";
import { AdminProtectedShell } from "../_components/admin-shell";
import { AdminReportList } from "../_components/report-list";
import { AssignmentStatusForm } from "../_components/assignment-actions";
import { FilterForm } from "../_components/admin-client";
import { AdminTime, EmptyState, Pagination, ReportLink, SelectField, StatusBadge, Table, enumOptions } from "../_components/admin-ui";

const path = "/admin/assignments";

async function AssignmentPage({ admin, params }: { admin: CurrentAdmin; params: SearchParams }) {
  const operator = admin.role === "OPERATOR";
  const view = params.view === "history" ? "history" : !operator && params.view === "unassigned" ? "unassigned" : "active";
  return <>
    <nav aria-label="Tampilan penugasan" className="admin-tabs">
      <Link className="admin-button admin-secondary" href={path} aria-current={view === "active" ? "page" : undefined}>Penugasan aktif</Link>
      <Link className="admin-button admin-secondary" href={`${path}?view=history`} aria-current={view === "history" ? "page" : undefined}>Riwayat</Link>
      {!operator && <Link className="admin-button admin-secondary" href={`${path}?view=unassigned`}
        aria-current={view === "unassigned" ? "page" : undefined}>Belum ditugaskan</Link>}
    </nav>
    {view === "unassigned" ? <AdminReportList admin={admin} params={params} mode="unassigned" path={path} />
      : <AssignmentResults admin={admin} params={params} history={view === "history"} />}
    {!operator && <AvailableOperators admin={admin} />}
  </>;
}

async function AvailableOperators({ admin }: { admin: CurrentAdmin }) {
  const operators = await listActiveOperators(admin);
  return <section className="admin-panel">
    <h2>Operator aktif</h2>
    {operators.length ? <ul className="admin-badges">{operators.map(({ id, user }) =>
      <li key={id}><span className="admin-badge admin-badge-neutral">{user.name}</span></li>)}</ul>
      : <p className="admin-muted">Belum ada operator aktif.</p>}
  </section>;
}

async function AssignmentResults({ admin, params, history }: { admin: CurrentAdmin; params: SearchParams; history: boolean }) {
  const { items, page, status } = await listDashboardAssignments(admin, params);
  const operator = admin.role === "OPERATOR";
  return <>
    <FilterForm key={`${history}-${status ?? ""}`} path={path} clearPath={history ? `${path}?view=history` : path}>
      {history && <input type="hidden" name="view" value="history" />}
      <SelectField label="Status penugasan" name="status" value={status}
        options={enumOptions(history ? Object.values(AssignmentStatus) : ACTIVE_ASSIGNMENT_STATUSES)} />
    </FilterForm>
    {items.length ? <Table label="Daftar penugasan" columns={["Laporan", "Lokasi", "Operator", "Penugasan", "Penanganan", "Waktu", "Tindakan"]}>
      {items.map((item) => {
        const active = ACTIVE_ASSIGNMENT_STATUSES.some((status) => item.status === status);
        const showReport = !operator || active;
        return <tr key={item.id}>
          <td>{showReport ? <ReportLink report={item.report} /> :
            <div className="admin-report-link"><strong>{item.report.title}</strong><small>{item.report.publicCode}</small></div>}</td>
          <td>{showReport ? <>{item.report.address}<div className="admin-muted">{item.report.regency.name}, {item.report.province.name}</div></> : "—"}</td>
          <td>{item.admin.user.name}</td>
          <td><StatusBadge status={item.status} /></td>
          <td>{showReport ? <StatusBadge status={item.report.handlingStatus} /> : "—"}</td>
          <td><AdminTime value={item.assignedAt} />{item.completedAt && <div className="admin-muted">Selesai <AdminTime value={item.completedAt} /></div>}</td>
          <td>{active ? <details className="admin-inline-details">
            <summary>Perbarui</summary>
            <AssignmentStatusForm key={item.status} reportId={item.report.id} assignmentId={item.id} status={item.status} />
            {!operator && <Link className="admin-link" href={`/admin/reports/${item.report.id}`}>Ganti operator di detail</Link>}
          </details> : "—"}</td>
        </tr>;
      })}
    </Table> : <EmptyState>Tidak ada penugasan pada tampilan ini.</EmptyState>}
    <Pagination path={path} params={params} page={page} />
  </>;
}

export default function AdminAssignmentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Penugasan operator" description="Lihat penugasan aktif dan riwayat pekerjaan."
    roles={["SUPER_ADMIN", "OPERATOR"]} render={async (admin) => <AssignmentPage admin={admin} params={await searchParams} />} />;
}
