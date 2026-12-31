"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReportQuery } from "./public-reporting.schemas";
import { statusLabel } from "./public-ui";
import { VerificationStatus, HandlingStatus } from "@/generated/prisma/enums";
import type { getPublicFilterOptions } from "./public-reporting.repository";

type Options = Awaited<ReturnType<typeof getPublicFilterOptions>>;
export function ReportFilters({ query, options }: { query: ReportQuery; options: Options }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [values, setValues] = useState(() => Object.fromEntries(current.entries()));
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sent = useRef("");
  const currentKey = current.toString();
  useEffect(() => { setValues(Object.fromEntries(new URLSearchParams(currentKey).entries())); }, [currentKey]);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  function navigate(next: Record<string, string>, replace: boolean) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) if (value) params.set(key, value);
    params.set("page", "1");
    const href = `${pathname}?${params.toString()}`;
    if (href === `${pathname}?${currentKey}` || href === `${pathname}?`) return;
    sent.current = params.toString();
    window.dispatchEvent(new Event("app:navigation-start"));
    replace ? router.replace(href, { scroll: false }) : router.push(href, { scroll: false });
  }
  function change(name: string, value: string) {
    const next = { ...values, [name]: value };
    setValues(next);
    if (pending.current) clearTimeout(pending.current);
    const commit = () => navigate(next, name === "q");
    if (name === "q") pending.current = setTimeout(commit, 350);
    else commit();
  }
  return <form className="filter-panel" onSubmit={(event) => { event.preventDefault(); if (pending.current) clearTimeout(pending.current); navigate(values, false); }}>
    <label className="search-field"><span>Cari laporan</span><input type="search" aria-label="Cari laporan" value={values.q ?? query.q} onChange={(e) => change("q", e.target.value)} placeholder="Kode, judul, alamat, atau patokan" /></label>
    <label><span>Provinsi</span><select value={values.province ?? query.province ?? ""} onChange={(e) => change("province", e.target.value)}><option value="">Semua provinsi</option>{options.provinces.map((x)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label><span>Kabupaten / kota</span><select value={values.regency ?? query.regency ?? ""} onChange={(e) => change("regency", e.target.value)}><option value="">Semua kabupaten/kota</option>{options.regencies.map((x)=><option key={x.id} value={x.id}>{x.name} · {x.province.name}</option>)}</select></label>
    <label><span>Jenis kerusakan</span><select value={values.category ?? query.category ?? ""} onChange={(e) => change("category", e.target.value)}><option value="">Semua kategori</option>{options.categories.map((x)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label><span>Verifikasi</span><select value={values.verification ?? query.verification ?? ""} onChange={(e)=>change("verification",e.target.value)}><option value="">Semua status</option>{Object.values(VerificationStatus).map(x=><option key={x} value={x}>{statusLabel(x)}</option>)}</select></label>
    <label><span>Penanganan</span><select value={values.handling ?? query.handling ?? ""} onChange={(e)=>change("handling",e.target.value)}><option value="">Semua status</option>{Object.values(HandlingStatus).map(x=><option key={x} value={x}>{statusLabel(x)}</option>)}</select></label>
    <label><span>Urutkan</span><select value={values.sort ?? query.sort} onChange={(e)=>change("sort",e.target.value)}><option value="newest">Terbaru</option><option value="oldest">Terlama</option></select></label>
    <input type="hidden" name="pageSize" value={values.pageSize ?? query.pageSize} /><button className="button button-primary filter-submit" type="submit">Terapkan filter</button>
  </form>;
}
