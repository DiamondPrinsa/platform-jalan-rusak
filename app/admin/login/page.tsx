import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth/current-admin";
import { AdminLoginForm } from "@/app/admin/login/login-form";
import "../_components/admin.css";

async function RedirectIfAuthenticated() {
  const admin = await getCurrentAdmin();
  if (admin) {
    redirect("/admin/dashboard");
  }
  return null;
}

export default function AdminLoginPage() {
  return (
    <main className="admin-signin">
      <Suspense fallback={null}>
        <RedirectIfAuthenticated />
      </Suspense>
      <section className="admin-panel admin-signin-card">
        <div className="admin-brand"><span aria-hidden="true">JR</span><span>Jalan Rusak</span></div>
        <h1>Masuk administrator</h1>
        <AdminLoginForm />
      </section>
    </main>
  );
}
