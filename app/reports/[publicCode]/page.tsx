import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getPublicReport } from "@/features/public-reporting/public-reporting.repository";
import { PublicShell, statusLabel } from "@/features/public-reporting/public-ui";
import { LocationMap } from "@/features/public-reporting/location-map";
import { DetailSkeleton } from "@/features/loading/skeletons";
import { getPublicComments } from "@/features/comments/comment.service";
import { CommentSection } from "@/features/comments/comment-section";

export default function ReportDetailPage({ params }: { params: Promise<{ publicCode: string }> }) {
  return <PublicShell><Suspense fallback={<DetailSkeleton />}><ReportDetail params={params} /></Suspense></PublicShell>;
}

async function ReportDetail({ params }: { params: Promise<{ publicCode: string }> }) {
  await connection();
  const { publicCode } = await params;
  if (publicCode.length > 32) notFound();
  const report = await getPublicReport(publicCode);
  if (!report) notFound();
  const commentPage = await getPublicComments(publicCode, undefined, 10);
  const coordinate = report.latitude !== null && report.longitude !== null ? { latitude: Number(report.latitude), longitude: Number(report.longitude) } : null;
  return <main className="page-container detail-page"><div className="breadcrumbs"><Link href="/reports">Laporan jalan</Link><span>/</span><span>{report.publicCode}</span></div><div className="detail-header"><div><span className="report-code">{report.publicCode}</span><h1>{report.title}</h1><p>{report.regency.name}, {report.province.name} · {new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(report.createdAt)}</p></div><div className="detail-badges"><span className="badge">{statusLabel(report.verificationStatus)}</span><span className="badge badge-category">{statusLabel(report.handlingStatus)}</span></div></div>
    <div className="detail-layout"><div className="detail-main"><section className="detail-gallery" aria-label="Foto laporan">{report.images.length ? report.images.map((image) => <figure key={image.id}><img src={`/api/public/images/${image.id}`} alt={`Foto kondisi jalan: ${report.title}`} loading="lazy" /></figure>) : <div className="gallery-empty">Foto belum tersedia</div>}</section><section className="detail-card"><span className="eyebrow">Tentang kerusakan</span><h2>{report.category.name}</h2><p className="detail-description">{report.description}</p><div className="detail-facts"><div><span>Alamat</span><strong>{report.address}</strong></div>{report.landmark && <div><span>Patokan</span><strong>{report.landmark}</strong></div>}<div><span>Wilayah</span><strong>{report.village ? `${report.village.name}, ` : ""}{report.district ? `${report.district.name}, ` : ""}{report.regency.name}, {report.province.name}</strong></div>{coordinate && <div><span>Koordinat</span><strong>{coordinate.latitude.toFixed(6)}, {coordinate.longitude.toFixed(6)}</strong></div>}</div></section>{coordinate && <section className="detail-card"><span className="eyebrow">Lokasi</span><h2>Titik laporan</h2><LocationMap value={coordinate} readOnly /></section>}<CommentSection publicCode={publicCode} initialComments={commentPage?.items ?? []} initialCursor={commentPage?.nextCursor ?? null} /></div><aside className="detail-aside"><section className="status-card"><span className="eyebrow">Status laporan</span><div className="status-row"><span>Verifikasi</span><strong>{statusLabel(report.verificationStatus)}</strong></div><div className="status-row"><span>Penanganan</span><strong>{statusLabel(report.handlingStatus)}</strong></div><p>Status diperbarui oleh petugas. Informasi ini dapat berubah seiring proses penanganan.</p></section><section className="history-card"><span className="eyebrow">Riwayat status</span>{report.statusHistory.length ? <ol className="status-history">{report.statusHistory.map((item) => <li key={`${item.statusType}-${item.createdAt.toISOString()}`}><span className="history-dot"/><strong>{item.statusType === "VERIFICATION" ? "Verifikasi" : "Penanganan"}: {statusLabel(item.newStatus)}</strong><small>{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(item.createdAt)}</small></li>)}</ol> : <p className="history-empty">Belum ada perubahan status sejak laporan dibuat.</p>}</section><Link className="button button-primary aside-button" href="/reports/new">Laporkan kerusakan lain</Link></aside></div></main>;
}
