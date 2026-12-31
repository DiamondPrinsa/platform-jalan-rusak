import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { listAdminAudit } from "@/features/admin-dashboard/audit.repository";
import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { AdminProtectedShell } from "../_components/admin-shell";
import { FilterForm } from "../_components/admin-client";
import { AdminTime, EmptyState, Pagination, SelectField, Table } from "../_components/admin-ui";

const path = "/admin/audit-logs";

async function Audit({ admin, params }: { admin: CurrentAdmin; params: SearchParams }) {
  const { items, page, filters, admins, actions, entities } = await listAdminAudit(admin, params);
  return <>
    <FilterForm key={JSON.stringify(filters)} path={path}>
      <SelectField label="Administrator" name="admin" value={filters.admin} options={admins.map(({ id, user }) => ({ id, name: user.name }))} />
      <SelectField label="Tindakan" name="action" value={filters.action} options={actions.map(({ action }) => ({ id: action, name: action }))} />
      <SelectField label="Tipe entitas" name="entity" value={filters.entity} options={entities.map(({ entityType }) => ({ id: entityType, name: entityType }))} />
      <label>Dari tanggal<input name="from" type="date" defaultValue={filters.from} /></label>
      <label>Sampai tanggal<input name="to" type="date" defaultValue={filters.to} /></label>
    </FilterForm>
    {items.length ? <Table label="Log audit administrator" columns={["Administrator", "Tindakan", "Entitas", "ID target", "Waktu", "Ringkasan"]}>
      {items.map((item) => <tr key={item.id}>
        <td>{item.admin.user.name}</td><td className="admin-mono">{item.action}</td><td>{item.entityType}</td>
        <td className="admin-mono">{item.entityId ?? "—"}</td><td><AdminTime value={item.createdAt} /></td>
        <td>{item.metadata.length ? <dl>{item.metadata.map((part) => <div key={part.label}>
          <dt className="admin-muted">{part.label}</dt><dd className="admin-mono">{part.value}</dd>
        </div>)}</dl> : "—"}</td>
      </tr>)}
    </Table> : <EmptyState>Tidak ada catatan audit yang sesuai.</EmptyState>}
    <Pagination path={path} params={params} page={page} />
  </>;
}

export default function AdminAuditLogsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AdminProtectedShell title="Log audit" description="Riwayat tindakan administratif dalam mode baca saja." permission="audit_logs.read"
    render={async (admin) => <Audit admin={admin} params={await searchParams} />} />;
}
