import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getPublicSummary } from "@/features/public-reporting/public-reporting.repository";
import { PublicShell, ReportCard } from "@/features/public-reporting/public-ui";

export default function Home() {
  return <PublicShell><Suspense fallback={<main className="latest-section" aria-busy="true"><p>Memuat ringkasan laporan…</p></main>}><HomeContent /></Suspense></PublicShell>;
}

async function HomeContent() {
  await connection();
  const summary = await getPublicSummary();
  return <main>
    <section className="hero"><div className="hero-inner"><div className="hero-copy"><span className="eyebrow"><span className="eyebrow-dot" />Jalan aman dimulai dari kepedulian</span><h1>Temukan jalan rusak?<br /><em>Laporkan bersama.</em></h1><p>Bantu pemerintah mengetahui kondisi jalan di sekitar Anda. Satu laporan yang jelas bisa menjadi langkah awal perbaikan.</p><div className="hero-actions"><Link className="button button-primary" href="/reports/new">Laporkan kerusakan <span aria-hidden="true">→</span></Link><Link className="button button-light" href="/reports">Jelajahi laporan</Link></div><div className="hero-note"><span aria-hidden="true">✓</span> Gratis dan mudah. Tidak perlu membuat akun.</div></div><div className="hero-art" aria-hidden="true"><div className="sun"/><div className="hill hill-back"/><div className="hill hill-front"/><div className="road"><i/><i/><i/></div><div className="pin"><b>!</b></div><div className="art-label">Perhatian warga<br /><strong>membuka jalan perbaikan</strong></div></div></div></section>
    <section className="stats-section" aria-label="Ringkasan laporan"><div className="stats-inner"><div className="stats-intro"><span className="eyebrow">Dampak bersama</span><h2>Setiap laporan<br />berarti.</h2><p>Data laporan yang sudah dipublikasikan untuk semua.</p></div><div className="stat"><span className="stat-icon">↗</span><strong>{summary.total.toLocaleString("id-ID")}</strong><span>Laporan dipublikasikan</span></div><div className="stat"><span className="stat-icon stat-yellow">◷</span><strong>{summary.pending.toLocaleString("id-ID")}</strong><span>Menunggu verifikasi</span></div><div className="stat"><span className="stat-icon stat-blue">⚒</span><strong>{summary.inProgress.toLocaleString("id-ID")}</strong><span>Sedang ditangani</span></div><div className="stat"><span className="stat-icon stat-green">✓</span><strong>{summary.completed.toLocaleString("id-ID")}</strong><span>Penanganan selesai</span></div></div></section>
    <section className="latest-section"><div className="section-heading"><div><span className="eyebrow">Dari berbagai daerah</span><h2>Laporan terbaru</h2><p>Lihat kondisi jalan yang baru saja dilaporkan warga.</p></div><Link className="text-link" href="/reports">Lihat semua laporan <span aria-hidden="true">→</span></Link></div>{summary.latest.length ? <div className="report-grid">{summary.latest.map((report) => <ReportCard key={report.publicCode} report={report} />)}</div> : <div className="empty-state"><span aria-hidden="true">🛣️</span><h3>Belum ada laporan</h3><p>Jadilah warga pertama yang membantu mencatat kondisi jalan.</p><Link className="button button-primary" href="/reports/new">Buat laporan pertama</Link></div>}</section>
    <section className="cta-band"><div className="cta-icon" aria-hidden="true">📍</div><div><span className="eyebrow">Mulai dari sekitar Anda</span><h2>Jalan rusak tidak harus dibiarkan.</h2><p>Ambil foto, tentukan lokasi, dan ceritakan kondisinya.</p></div><Link className="button button-dark" href="/reports/new">Buat laporan <span aria-hidden="true">→</span></Link></section>
  </main>;
}
