import Link from "next/link";
import type { ReactNode } from "react";

export function PublicShell({ children }: { children: ReactNode }) {
  return <><header className="site-header"><div className="site-header-inner"><Link href="/" className="brand" aria-label="Jalan Rusak, beranda"><span className="brand-mark" aria-hidden="true">JR</span><span>Jalan<span className="brand-accent">Rusak</span><small>Suara warga, jalan lebih baik</small></span></Link><nav aria-label="Navigasi utama"><Link href="/">Beranda</Link><Link href="/reports">Lihat laporan</Link><Link className="nav-cta" href="/reports/new">+ Laporkan jalan</Link></nav></div></header>{children}<footer className="site-footer"><div><strong>Platform Jalan Rusak</strong><p>Informasi jalan rusak dari warga, untuk perbaikan bersama.</p></div><span>Gunakan jalan dengan aman. Laporkan dengan bijak.</span></footer></>;
}

export function statusLabel(value: string): string {
  const labels: Record<string, string> = {
    PENDING: "Menunggu verifikasi", VERIFIED: "Terverifikasi", REJECTED: "Ditolak", DUPLICATE: "Laporan duplikat",
    NOT_STARTED: "Belum ditangani", UNDER_REVIEW: "Sedang ditinjau", PROPOSED: "Diusulkan", BUDGET_PROPOSED: "Menunggu anggaran",
    BUDGET_APPROVED: "Anggaran disetujui", IN_PROGRESS: "Dalam penanganan", COMPLETED: "Selesai", CANCELLED: "Dibatalkan",
  };
  return labels[value] ?? value;
}

export function ReportCard({ report }: { report: { publicCode: string; title: string; category: { name: string }; address: string; province: { name: string }; regency: { name: string }; createdAt: Date; verificationStatus: string; handlingStatus: string; images: { id: string }[]; description?: string } }) {
  return <article className="report-card"><Link className="report-image" href={`/reports/${encodeURIComponent(report.publicCode)}`} aria-label={`Lihat laporan ${report.title}`}>{report.images[0] ? <img src={`/api/public/images/${report.images[0].id}`} alt={`Foto kondisi jalan: ${report.title}`} loading="lazy" /> : <span aria-hidden="true">📷<small>Belum ada foto</small></span>}</Link><div className="report-card-content"><div className="card-meta"><span className="report-code">{report.publicCode}</span><time dateTime={report.createdAt.toISOString()}>{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(report.createdAt)}</time></div><h3><Link href={`/reports/${encodeURIComponent(report.publicCode)}`}>{report.title}</Link></h3><p className="report-description">{report.description ?? report.address}</p><p className="report-place">{report.regency.name}, {report.province.name}</p><div className="card-badges"><span className="badge badge-category">{report.category.name}</span><span className="badge">{statusLabel(report.verificationStatus)}</span><span className="badge">{statusLabel(report.handlingStatus)}</span></div></div></article>;
}
