import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logoutAdminAction } from "@/lib/auth/admin-actions";
import type { Permission } from "@/lib/authorization/authorization.types";
import {
  requireAdminPage,
  requireAdminPagePermission,
} from "@/lib/authorization/page-guards";

interface AdminProtectedShellProps {
  title: string;
  description: string;
  permission?: Permission;
  children?: ReactNode;
}

async function AdminProtectedContent({
  title,
  description,
  permission,
  children,
}: AdminProtectedShellProps) {
  const admin = permission
    ? await requireAdminPagePermission(permission)
    : await requireAdminPage();

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Platform Jalan Rusak · Admin
            </p>
            <h1 className="text-lg font-semibold">{title}</h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="font-medium">{admin.name}</p>
              <p className="text-xs text-zinc-500">
                {admin.email} · {admin.role}
              </p>
            </div>
            <form action={logoutAdminAction}>
              <button
                type="submit"
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100"
              >
                Keluar
              </button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl flex-wrap gap-4 px-6 pb-3 text-sm text-zinc-600">
          <Link href="/admin/dashboard" className="hover:text-zinc-900">
            Dashboard
          </Link>
          <Link href="/admin/reports" className="hover:text-zinc-900">
            Laporan
          </Link>
          <Link href="/admin/verification" className="hover:text-zinc-900">
            Verifikasi
          </Link>
          <Link href="/admin/handling" className="hover:text-zinc-900">
            Penanganan
          </Link>
          <Link href="/admin/assignments" className="hover:text-zinc-900">
            Penugasan
          </Link>
          <Link href="/admin/comments" className="hover:text-zinc-900">
            Komentar
          </Link>
          <Link href="/admin/admins" className="hover:text-zinc-900">
            Admin
          </Link>
          <Link href="/admin/audit-logs" className="hover:text-zinc-900">
            Audit Log
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="rounded-lg border border-zinc-200 bg-white p-6">
          <p className="text-sm text-zinc-600">{description}</p>
          {children}
        </div>
      </main>
    </div>
  );
}

export function AdminProtectedShell(props: AdminProtectedShellProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Memverifikasi sesi administrator...
        </div>
      }
    >
      <AdminProtectedContent {...props} />
    </Suspense>
  );
}
