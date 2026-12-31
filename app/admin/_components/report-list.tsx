import { HandlingStatus, PublicationStatus, VerificationStatus } from "@/generated/prisma/enums";
import { hasPermission } from "@/lib/authorization/authorization";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { getReportFilterOptions, listAdminReports } from "@/features/admin-dashboard/report-read.repository";
import { FilterForm } from "./admin-client";
import { AdminTime, EmptyState, Pagination, ReportLink, SelectField, StatusBadge, Table, enumOptions } from "./admin-ui";

export async function AdminReportList({ admin, params, mode, path }: {
  admin: CurrentAdmin;
  params: SearchParams;
  mode: "reports" | "verification" | "handling" | "unassigned";
  path: string;
}) {
  const [{ filters, items, page }, options] = await Promise.all([
    listAdminReports(admin, params, mode),
    getReportFilterOptions(admin),
  ]);
  const canAssign = hasPermission(admin, "reports.assign");
  return <>
    <FilterForm key={JSON.stringify(filters)} path={path} clearPath={mode === "unassigned" ? `${path}?view=unassigned` : path}>
      {mode === "unassigned" && <input type="hidden" name="view" value="unassigned" />}
      <label className="admin-search">Cari laporan<input type="search" name="q" maxLength={120} placeholder="Kode, judul, atau lokasi" defaultValue={filters.q} /></label>
      {(mode === "reports" || mode === "unassigned") && <SelectField label="Verifikasi" name="verification" value={filters.verification} options={enumOptions(Object.values(VerificationStatus))} />}
      <SelectField label="Penanganan" name="handling" value={filters.handling} options={enumOptions(Object.values(HandlingStatus))} />
      {admin.role !== "OPERATOR" && <SelectField label="Publikasi" name="publication" value={filters.publication} options={enumOptions(Object.values(PublicationStatus))} />}
      <SelectField label="Kategori" name="category" value={filters.category} options={options.categories} />
      <SelectField label="Provinsi" name="province" value={filters.province} options={options.provinces} />
      <SelectField label="Kabupaten/kota" name="regency" value={filters.regency} options={options.regencies} />
      {canAssign && mode !== "unassigned" && <SelectField label="Operator" name="operator" value={filters.operator} options={options.operators.map(({ id, user }) => ({ id, name: user.name }))} />}
      <label>Dari tanggal<input type="date" name="from" defaultValue={filters.from} /></label>
      <label>Sampai tanggal<input type="date" name="to" defaultValue={filters.to} /></label>
    </FilterForm>
    {items.length ? <Table label="Daftar laporan" columns={["Laporan", "Kategori dan lokasi", "Verifikasi", "Penanganan", "Publikasi", "Tanggal masuk", "Operator"]}>
      {items.map((item) => <tr key={item.id}>
        <td><ReportLink report={item} /></td>
        <td><strong>{item.category.name}</strong><div className="admin-muted">{item.regency.name}, {item.province.name}</div></td>
        <td><StatusBadge status={item.verificationStatus} /></td>
        <td><StatusBadge status={item.handlingStatus} /></td>
        <td><StatusBadge status={item.publicationStatus} /></td>
        <td><AdminTime value={item.createdAt} /></td>
        <td>{item.assignments[0]?.admin.user.name ?? "Belum ditugaskan"}</td>
      </tr>)}
    </Table> : <EmptyState>Tidak ada laporan yang sesuai.</EmptyState>}
    <Pagination path={path} params={params} page={page} />
  </>;
}
