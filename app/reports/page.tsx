import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listPublicReports, getPublicFilterOptions } from "@/features/public-reporting/public-reporting.repository";
import { reportQuerySchema } from "@/features/public-reporting/public-reporting.schemas";
import { PublicShell, ReportCard, statusLabel } from "@/features/public-reporting/public-ui";
import { VerificationStatus, HandlingStatus } from "@/generated/prisma/enums";
import { ListingSkeleton } from "@/features/loading/skeletons";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export default function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  return <PublicShell><Suspense fallback={<ListingSkeleton />}><ReportsContent searchParams={searchParams} /></Suspense></PublicShell>;
}

async function ReportsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const raw = await searchParams;
  const entries = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
  const parsed = reportQuerySchema.safeParse(entries);
  const query = parsed.success ? parsed.data : reportQuerySchema.parse({});
  const [{ items, total, pages }, options] = await Promise.all([listPublicReports(query), getPublicFilterOptions()]);
  const baseParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (key !== "page" && value && value !== "") baseParams.set(key, String(value));
  function pageUrl(page: number) { const params = new URLSearchParams(baseParams); params.set("page", String(page)); return `/reports?${params.toString()}`; }

  return <main className="page-container"><div className="page-heading"><div><span className="eyebrow">Peta kepedulian warga</span><h1>Laporan kerusakan jalan</h1><p>Cari laporan jalan rusak berdasarkan daerah atau informasi yang Anda ketahui.</p></div><Link className="button button-primary" href="/reports/new">+ Buat laporan</Link></div>
    <form className="filter-panel" action="/reports" method="get"><label className="search-field"><span>Cari laporan</span><input type="search" name="q" defaultValue={query.q} placeholder="Kode, judul, alamat, atau patokan" /></label><label><span>Provinsi</span><select name="province" defaultValue={query.province ?? ""}><option value="">Semua provinsi</option>{options.provinces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span>Kabupaten / kota</span><select name="regency" defaultValue={query.regency ?? ""}><option value="">Semua kabupaten/kota</option>{options.regencies.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.province.name}</option>)}</select></label><label><span>Jenis kerusakan</span><select name="category" defaultValue={query.category ?? ""}><option value="">Semua kategori</option>{options.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span>Verifikasi</span><select name="verification" defaultValue={query.verification ?? ""}><option value="">Semua status</option>{Object.values(VerificationStatus).map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label><label><span>Penanganan</span><select name="handling" defaultValue={query.handling ?? ""}><option value="">Semua status</option>{Object.values(HandlingStatus).map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label><label><span>Urutkan</span><select name="sort" defaultValue={query.sort}><option value="newest">Terbaru</option><option value="oldest">Terlama</option></select></label><input type="hidden" name="pageSize" value={query.pageSize} /><button className="button button-primary filter-submit">Terapkan filter</button></form>
    <div className="results-heading"><p><strong>{total.toLocaleString("id-ID")}</strong> laporan ditemukan</p><span>Halaman {query.page} dari {Math.max(pages, 1)}</span></div>
    {items.length ? <><div className="report-grid">{items.map((report) => <ReportCard key={report.publicCode} report={report} />)}</div><nav className="pagination" aria-label="Halaman laporan">{query.page > 1 ? <Link href={pageUrl(query.page - 1)}>← Sebelumnya</Link> : <span aria-disabled="true">← Sebelumnya</span>}<span>Halaman {query.page}</span>{query.page < pages ? <Link href={pageUrl(query.page + 1)}>Berikutnya →</Link> : <span aria-disabled="true">Berikutnya →</span>}</nav></> : <div className="empty-state"><span aria-hidden="true">⌕</span><h2>Laporan tidak ditemukan</h2><p>Coba ubah kata kunci atau filter pencarian Anda.</p><Link className="text-link" href="/reports">Hapus filter</Link></div>}
  </main>;
}
