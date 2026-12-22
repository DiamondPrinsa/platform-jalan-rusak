import Link from "next/link";
import { Suspense } from "react";
import { LoadingMessage } from "@/features/loading/skeletons";
import { connection } from "next/server";
import { getPublicLookups } from "@/features/public-reporting/public-reporting.repository";
import { PublicShell } from "@/features/public-reporting/public-ui";
import { ReportForm } from "@/features/public-reporting/report-form";

export default function NewReportPage() {
  return <PublicShell><main className="page-container new-report-page"><div className="breadcrumbs"><Link href="/">Beranda</Link><span>/</span><span>Buat laporan</span></div><div className="page-heading form-page-heading"><div><span className="eyebrow">Laporan warga</span><h1>Laporkan jalan rusak</h1><p>Isi informasi berikut. Laporan Anda akan langsung tersedia untuk publik dan menunggu verifikasi.</p></div></div><Suspense fallback={<LoadingMessage>Memuat formulir…</LoadingMessage>}><NewReportForm /></Suspense></main></PublicShell>;
}

async function NewReportForm() {
  await connection();
  const lookups = await getPublicLookups();
  return lookups.categories.length === 0 || lookups.provinces.length === 0 ? <div className="empty-state"><h2>Formulir belum siap</h2><p>Data kategori atau wilayah belum tersedia. Silakan coba kembali nanti.</p><Link className="text-link" href="/">Kembali ke beranda</Link></div> : <ReportForm lookups={lookups} />;
}
