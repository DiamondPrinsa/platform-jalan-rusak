import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logoutAdminAction } from "@/lib/auth/admin-actions";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { hasPermission } from "@/lib/authorization/authorization";
import type { Permission } from "@/lib/authorization/authorization.types";
import { requireAdminPage, requireAdminPagePermission, requireAdminPageRole } from "@/lib/authorization/page-guards";
import { AdminNavigation, AdminFeedback } from "./admin-client";
import "./admin.css";

const modules = [
  { href: "/admin/dashboard", label: "Ringkasan" },
  { href: "/admin/reports", label: "Laporan", permission: "reports.read" },
  { href: "/admin/verification", label: "Verifikasi", permission: "reports.verify" },
  { href: "/admin/handling", label: "Penanganan", permission: "reports.update_handling" },
  { href: "/admin/assignments", label: "Penugasan", permission: "reports.assign" },
  { href: "/admin/comments", label: "Komentar", permission: "comments.moderate" },
  { href: "/admin/audit-logs", label: "Log audit", permission: "audit_logs.read" },
  { href: "/admin/admins", label: "Administrator", permission: "admins.read" },
] as const;

interface AdminPageProps {
  title: string;
  description?: string;
  permission?: Permission;
  roles?: readonly CurrentAdmin["role"][];
  parent?: { href: string; label: string };
  render: (admin: CurrentAdmin) => ReactNode | Promise<ReactNode>;
}

export function AdminLoading() {
  return <div className="admin-loading" role="status"><span aria-hidden="true" />Memuat data…</div>;
}

async function PageData({ render, admin }: Pick<AdminPageProps, "render"> & { admin: CurrentAdmin }) {
  return render(admin);
}

async function AdminLayout({ title, description, permission, roles, parent, render }: AdminPageProps) {
  const admin = permission ? await requireAdminPagePermission(permission)
    : roles ? await requireAdminPageRole(roles) : await requireAdminPage();
  const items = modules.filter((item) => !("permission" in item) || hasPermission(admin, item.permission) ||
    item.href === "/admin/assignments" && admin.role === "OPERATOR").map(({ href, label }) => ({ href, label }));
  return <div className="admin-layout">
    <AdminNavigation items={items} />
    <div className="admin-workspace">
      <header className="admin-header">
        <nav aria-label="Jejak navigasi" className="admin-crumbs">
          <Link href="/admin/dashboard">Admin</Link><span aria-hidden="true">/</span>
          {parent && <><Link href={parent.href}>{parent.label}</Link><span aria-hidden="true">/</span></>}
          <span aria-current="page">{title}</span>
        </nav>
        <div className="admin-account">
          <span className="admin-avatar" aria-hidden="true">{admin.name.charAt(0).toUpperCase()}</span>
          <div><strong>{admin.name}</strong><small>{admin.role.replaceAll("_", " ")}</small></div>
          <form action={logoutAdminAction}><button className="admin-button admin-secondary" type="submit">Keluar</button></form>
        </div>
      </header>
      <main className="admin-main" id="admin-main">
        <div className="admin-title"><h1>{title}</h1>{description && <p>{description}</p>}</div>
        <AdminFeedback />
        <Suspense fallback={<AdminLoading />}><PageData admin={admin} render={render} /></Suspense>
      </main>
    </div>
  </div>;
}

export function AdminProtectedShell(props: AdminPageProps) {
  return <Suspense fallback={<AdminLoading />}><AdminLayout {...props} /></Suspense>;
}
