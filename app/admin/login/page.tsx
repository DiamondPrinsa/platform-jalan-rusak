import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth/current-admin";
import { AdminLoginForm } from "@/app/admin/login/login-form";

async function RedirectIfAuthenticated() {
  const admin = await getCurrentAdmin();
  if (admin) {
    redirect("/admin/dashboard");
  }
  return null;
}

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
      <Suspense fallback={null}>
        <RedirectIfAuthenticated />
      </Suspense>
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-8 shadow-xs">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          Platform Jalan Rusak
        </p>
        <h1 className="mt-1 text-xl font-semibold text-zinc-900">
          Masuk Administrator
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Akses terbatas untuk administrator terdaftar.
        </p>
        <div className="mt-6">
          <AdminLoginForm />
        </div>
      </div>
    </div>
  );
}
