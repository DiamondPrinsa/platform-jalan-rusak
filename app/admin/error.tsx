"use client";

import Link from "next/link";
import "./_components/admin.css";

export default function AdminError({ reset }: { reset: () => void }) {
  return <main className="admin-main">
    <div className="admin-empty">
      <h1>Data admin belum dapat dimuat</h1>
      <p>Periksa koneksi lalu coba lagi.</p>
      <div className="admin-form-actions">
        <button type="button" className="admin-button" onClick={reset}>Coba lagi</button>
        <Link className="admin-button admin-secondary" href="/admin/dashboard">Kembali ke ringkasan</Link>
      </div>
    </div>
  </main>;
}
