import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ACTIVE_ASSIGNMENT_STATUSES, hasPermission } from "@/lib/authorization/authorization";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { searchValue, type SearchParams } from "@/features/admin-dashboard/dashboard-query";
import { getAdminReport, listActiveOperators, listPrimaryReports } from "@/features/admin-dashboard/report-read.repository";
import { permittedHandlingStatuses } from "@/features/admin-workflows/report-handling.service";
import { LocationMap } from "@/features/public-reporting/location-map";
import { MAX_IMAGE_BYTES } from "@/features/public-reporting/public-limits";
import { AdminProtectedShell } from "../../_components/admin-shell";
import { AdminMutationForm, FilterForm } from "../../_components/admin-client";
import { AdminTime, EmptyState, ReportLink, StatusBadge, adminLabel } from "../../_components/admin-ui";
import { AssignOperatorForm, AssignmentStatusForm } from "../../_components/assignment-actions";
import { HandlingForm, VerificationForm } from "../../_components/report-actions";

type ReportDetail = NonNullable<Awaited<ReturnType<typeof getAdminReport>>>;
const dateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

function ReportHistory({ report, type, operator }: {
  report: ReportDetail; type: "HANDLING" | "VERIFICATION"; operator: boolean;
}) {
  const history = report.statusHistory.filter((item) => item.statusType === type);
  return <section className="admin-panel">
    <h2>Riwayat {type === "VERIFICATION" ? "verifikasi" : "penanganan"}</h2>
    {history.length ? <ol className="admin-history">{history.map((item) => <li key={item.id}>
      <div className="admin-badges"><StatusBadge status={item.oldStatus} /><span aria-label="berubah menjadi">→</span><StatusBadge status={item.newStatus} /></div>
      <p className="admin-muted">{item.admin.user.name} · <AdminTime value={item.createdAt} /></p>
      {item.notes && (!operator || type === "HANDLING") && <p className="admin-prose">{item.notes}</p>}
    </li>)}</ol> : <p className="admin-muted">Belum ada perubahan.</p>}
  </section>;
}

function ReportPhotos({ report }: { report: ReportDetail }) {
  const base = `/api/admin/reports/${report.id}/images`;
  return <section className="admin-panel">
    <h2>Dokumentasi foto</h2>
    {report.images.length ? <div className="admin-photos">{report.images.map((image, index) => {
      const title = adminLabel(image.imageType);
      const url = `${base}/${image.id}`;
      return <figure key={image.id}>
        {/* eslint-disable-next-line @next/next/no-img-element -- image endpoint requires the active session */}
        <a href={url} aria-label={`Buka ${title.toLowerCase()} ${index + 1}`}><img src={url} alt={`${title} · ${report.publicCode}`} loading="lazy" /></a>
        <figcaption>{title} · <AdminTime value={image.createdAt} /></figcaption>
      </figure>;
    })}</div> : <p className="admin-muted">Belum ada foto pada laporan ini.</p>}
  </section>;
}

async function Detail({ admin, id, params }: { admin: CurrentAdmin; id: string; params: SearchParams }) {
  const report = await getAdminReport(admin, id);
  if (!report) notFound();
  const operator = admin.role === "OPERATOR";
  const canVerify = report.verificationStatus === "PENDING" && hasPermission(admin, "reports.verify");
  const canAssign = hasPermission(admin, "reports.assign");
  const canUpload = hasPermission(admin, "reports.upload_progress_image");
  const allowedHandling = report.verificationStatus === "VERIFIED" && hasPermission(admin, "reports.update_handling")
    ? permittedHandlingStatuses(report.handlingStatus, admin.role) : [];
  const primaryTerm = searchValue(params, "primary", z.string().trim().max(120));
  const [primaries, operators] = await Promise.all([
    canVerify ? listPrimaryReports(admin, report.id, primaryTerm) : [],
    canAssign ? listActiveOperators(admin) : [],
  ]);
  const active = report.assignments.find(({ status }) => ACTIVE_ASSIGNMENT_STATUSES.some((candidate) => candidate === status));
  const endpoint = `/api/admin/reports/${report.id}`;
  const path = `/admin/reports/${report.id}`;
  const coordinates = report.latitude !== null && report.longitude !== null
    ? { latitude: Number(report.latitude), longitude: Number(report.longitude) } : null;
  const location = [report.village, report.district, report.regency, report.province].flatMap((item) => item ? [item.name] : []).join(", ");

  return <div className="admin-columns">
    <div className="admin-stack">
      <section className="admin-panel">
        <p className="admin-mono">{report.publicCode}</p>
        <h2>{report.title}</h2>
        <div className="admin-badges">
          <StatusBadge status={report.verificationStatus} /><StatusBadge status={report.handlingStatus} /><StatusBadge status={report.publicationStatus} />
        </div>
        <p className="admin-prose">{report.description}</p>
        <dl className="admin-facts">
          <div><dt>Kategori</dt><dd>{report.category.name}</dd></div>
          <div><dt>Tanggal masuk</dt><dd><AdminTime value={report.createdAt} /></dd></div>
          <div><dt>Alamat</dt><dd>{report.address}</dd></div>
          {report.landmark && <div><dt>Patokan</dt><dd>{report.landmark}</dd></div>}
          <div><dt>Wilayah administratif</dt><dd>{location}</dd></div>
          <div><dt>Sumber lokasi</dt><dd>{adminLabel(report.locationSource)}{report.accuracyMeters !== null ? ` · ±${report.accuracyMeters} m` : ""}</dd></div>
          {coordinates && <div><dt>Koordinat</dt><dd>{coordinates.latitude.toFixed(6)}, {coordinates.longitude.toFixed(6)}</dd></div>}
        </dl>
      </section>
      <ReportPhotos report={report} />
      {coordinates && <section className="admin-panel"><h2>Peta lokasi</h2><LocationMap value={coordinates} readOnly /></section>}
      {(report.primary || report.duplicates.length > 0) && <section className="admin-panel">
        <h2>Hubungan duplikat</h2>
        {report.primary && <div><span className="admin-muted">Laporan utama</span><ReportLink report={report.primary} /></div>}
        {report.duplicates.length > 0 && <ul className="admin-history">{report.duplicates.map((duplicate) =>
          <li key={duplicate.id}><ReportLink report={duplicate} /></li>)}</ul>}
      </section>}
      <ReportHistory report={report} type="VERIFICATION" operator={operator} />
      <ReportHistory report={report} type="HANDLING" operator={operator} />
    </div>
    <div className="admin-stack">
      {canVerify && <section className="admin-panel">
        <h2>Keputusan verifikasi</h2>
        <details className="admin-inline-details" open={primaryTerm ? true : undefined}>
          <summary>Cari kandidat laporan utama</summary>
          <FilterForm key={primaryTerm ?? ""} path={path} label="Cari"><label>Cari kandidat<input type="search" name="primary" maxLength={120}
            placeholder="Kode, judul, atau lokasi" defaultValue={primaryTerm} /></label></FilterForm>
          {!primaries.length && <p className="admin-muted">Tidak ada kandidat yang sesuai.</p>}
        </details>
        <VerificationForm endpoint={`${endpoint}/verification`} primaries={primaries} />
      </section>}
      {allowedHandling.length > 0 && <section className="admin-panel">
        <h2>Perbarui penanganan</h2>
        <HandlingForm key={report.handlingStatus} endpoint={`${endpoint}/handling`} current={report.handlingStatus}
          options={allowedHandling.map((status) => ({ id: status, name: report.handlingStatus === "COMPLETED" ? "Buka kembali" : adminLabel(status) }))}
          photos={report.images.filter(({ imageType }) => imageType === "COMPLETION")
            .map(({ id: imageId, createdAt }, index) => ({ id: imageId, name: `Foto ${index + 1} · ${dateFormat.format(createdAt)}` }))} />
      </section>}
      {canUpload && <section className="admin-panel">
        <h2>Unggah dokumentasi</h2>
        <p className="admin-muted">JPEG, PNG, atau WebP. Maksimal {MAX_IMAGE_BYTES / 1024 / 1024} MiB per foto.</p>
        {(["PROGRESS", "COMPLETION"] as const).map((type) => <AdminMutationForm key={type} endpoint={`${endpoint}/images?type=${type}`}
          kind="image" method="POST" label={`Unggah ${adminLabel(type).toLowerCase()}`}
          confirmation={`Simpan ${adminLabel(type).toLowerCase()} ke laporan ini?`} success="Dokumentasi foto tersimpan.">
          <label>{adminLabel(type)}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required /></label>
        </AdminMutationForm>)}
      </section>}
      <section className="admin-panel">
        <h2>Penugasan operator</h2>
        {active ? <p className="admin-prose">{active.admin.user.name} <StatusBadge status={active.status} /></p>
          : <p className="admin-muted">Belum ada penugasan aktif.</p>}
        {canAssign && <AssignOperatorForm reportId={report.id} active={active} operators={operators} />}
        {active && (canAssign || operator) && <AssignmentStatusForm key={`${active.id}-${active.status}`} reportId={report.id} assignmentId={active.id} status={active.status} />}
        <p className="admin-prose"><Link className="admin-link" href={operator ? "/admin/assignments" : "/admin/assignments?view=history"}>Daftar penugasan</Link></p>
      </section>
      <section className="admin-panel">
        <h2>Riwayat penugasan</h2>
        {report.assignments.length ? <ol className="admin-history">{report.assignments.map((item) => <li key={item.id}>
          <strong>{item.admin.user.name}</strong> <StatusBadge status={item.status} />
          <div className="admin-muted">Ditugaskan <AdminTime value={item.assignedAt} />
            {item.completedAt && <> · Selesai <AdminTime value={item.completedAt} /></>}</div>
        </li>)}</ol> : <EmptyState>Belum ada riwayat penugasan.</EmptyState>}
      </section>
    </div>
  </div>;
}

export default function AdminReportDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<SearchParams>;
}) {
  return <AdminProtectedShell title="Detail laporan" permission="reports.read" parent={{ href: "/admin/reports", label: "Laporan" }}
    render={async (admin) => <Detail admin={admin} id={(await params).id} params={await searchParams} />} />;
}
