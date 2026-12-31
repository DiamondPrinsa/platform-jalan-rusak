import Link from "next/link";
import type { ReactNode } from "react";
import { statusLabel } from "@/features/public-reporting/public-ui";
import type { SearchParams } from "@/features/admin-dashboard/dashboard-query";

const labels: Record<string, string> = {
  PUBLISHED: "Terbit", REMOVED: "Dihapus", HIDDEN: "Tersembunyi",
  APPROVED: "Disetujui", ASSIGNED: "Ditugaskan",
  INITIAL: "Foto awal", PROGRESS: "Foto progres", COMPLETION: "Foto penyelesaian",
  VERIFICATION: "Verifikasi", HANDLING: "Penanganan",
  MANUAL: "Alamat manual", MAP: "Peta", GPS: "GPS", GPS_AND_MAP: "GPS dan peta",
};

export function adminLabel(status: string) {
  return labels[status] ?? statusLabel(status);
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = ["VERIFIED", "APPROVED", "COMPLETED", "PUBLISHED"].includes(status) ? "positive"
    : ["REJECTED", "CANCELLED", "REMOVED"].includes(status) ? "negative"
    : ["PENDING", "BUDGET_PROPOSED", "DUPLICATE"].includes(status) ? "caution"
    : ["ASSIGNED", "IN_PROGRESS", "UNDER_REVIEW"].includes(status) ? "progress" : "neutral";
  return <span className={`admin-badge admin-badge-${tone}`}>{label ?? adminLabel(status)}</span>;
}

const dateTimeFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
export function AdminTime({ value }: { value: Date }) {
  return <time dateTime={value.toISOString()}>{dateTimeFormat.format(value)}</time>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="admin-empty">{children}</div>;
}

export function SelectField({ label, name, value, options, placeholder = "Semua" }: {
  label: string; name: string; value?: string; options: readonly { id: string; name: string }[]; placeholder?: string;
}) {
  return <label>{label}<select name={name} defaultValue={value ?? ""}>
    <option value="">{placeholder}</option>
    {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
  </select></label>;
}

export function enumOptions(values: readonly string[]) {
  return values.map((id) => ({ id, name: adminLabel(id) }));
}

export function Table({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return <div className="admin-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="admin-table"><caption className="sr-only">{label}</caption>
      <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function queryLink(path: string, params: SearchParams, updates: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...updates })) {
    if (typeof value === "string" && value) query.set(key, value);
  }
  return query.size ? `${path}?${query}` : path;
}

export function Pagination({ path, params, page }: {
  path: string; params: SearchParams; page: { page: number; pages: number; count: number };
}) {
  return <nav className="admin-pagination" aria-label="Halaman hasil">
    <span>{page.count.toLocaleString("id-ID")} hasil · Halaman {page.page} dari {page.pages}</span>
    <div className="admin-form-actions">
      {page.page > 1 && <Link className="admin-button admin-secondary" href={queryLink(path, params, { page: String(page.page - 1) })}>Sebelumnya</Link>}
      {page.page < page.pages && <Link className="admin-button admin-secondary" href={queryLink(path, params, { page: String(page.page + 1) })}>Berikutnya</Link>}
    </div>
  </nav>;
}

export function ReportLink({ report }: { report: { id: string; title: string; publicCode: string } }) {
  return <div className="admin-report-link">
    <Link href={`/admin/reports/${report.id}`}>{report.title}</Link>
    <small>{report.publicCode}</small>
  </div>;
}
