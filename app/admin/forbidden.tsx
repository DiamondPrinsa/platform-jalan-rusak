import Link from "next/link";

export default function AdminForbiddenPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
          403 · Akses Ditolak
        </p>
        <h1 className="mt-2 text-xl font-semibold text-zinc-900">
          Izin Tidak Mencukupi
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          Akun administrator Anda tidak memiliki izin untuk mengakses halaman ini.
        </p>
        <div className="mt-6">
          <Link
            href="/admin/dashboard"
            className="inline-block rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
