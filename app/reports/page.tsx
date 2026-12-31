import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listPublicReports, getPublicFilterOptions } from "@/features/public-reporting/public-reporting.repository";
import { reportQuerySchema } from "@/features/public-reporting/public-reporting.schemas";
import { PublicShell, ReportCard, statusLabel } from "@/features/public-reporting/public-ui";
import { VerificationStatus, HandlingStatus } from "@/generated/prisma/enums";
import { ReportListSkeleton } from "@/features/loading/skeletons";
import { ReportFilters } from "@/features/public-reporting/report-filters";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const raw = await searchParams;
  const entries = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
  const parsed = reportQuerySchema.safeParse(entries);
  const query = parsed.success ? parsed.data : reportQuerySchema.parse({});
  const options = await getPublicFilterOptions();
  return <PublicShell><main className="page-container">
    <div className="page-heading"><div><span className="eyebrow">Peta kepedulian warga</span><h1>Laporan kerusakan jalan</h1><p>Cari laporan jalan rusak berdasarkan daerah atau informasi yang Anda ketahui.</p></div><Link className="button button-primary" href="/reports/new">+ Buat laporan</Link></div>
    <ReportFilters query={query} options={options} />
    <Suspense key={new URLSearchParams(Object.entries(query).map(([k,v])=>[k,String(v)])).toString()} fallback={<ReportListSkeleton pageSize={query.pageSize} />}>
      <ReportsListing query={query} />
    </Suspense>
  </main></PublicShell>;
}

async function ReportsListing({ query }: { query: ReturnType<typeof reportQuerySchema.parse> }) {
  const { items, total, pages } = await listPublicReports(query);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (key !== "page" && value !== "" && value != null) params.set(key, String(value));
  const pageUrl = (page: number) => { const next = new URLSearchParams(params); next.set("page", String(page)); return `/reports?${next.toString()}`; };
  return <section aria-live="polite" aria-busy="false"><div className="results-heading"><p><strong>{total.toLocaleString("id-ID")}</strong> laporan ditemukan</p><span>Halaman {query.page} dari {Math.max(pages, 1)}</span></div>
    {items.length ? <><div className="report-grid">{items.map((report) => <ReportCard key={report.publicCode} report={report} />)}</div><nav className="pagination" aria-label="Halaman laporan">{query.page > 1 ? <Link href={pageUrl(query.page - 1)} scroll={false}>← Sebelumnya</Link> : <span aria-disabled="true">← Sebelumnya</span>}<span>Halaman {query.page}</span>{query.page < pages ? <Link href={pageUrl(query.page + 1)} scroll={false}>Berikutnya →</Link> : <span aria-disabled="true">Berikutnya →</span>}</nav></> : <div className="empty-state"><span aria-hidden="true">⌕</span><h2>Laporan tidak ditemukan</h2><p>Coba ubah kata kunci atau filter pencarian Anda.</p><Link className="text-link" href="/reports">Hapus filter</Link></div>}
  </section>;
}
