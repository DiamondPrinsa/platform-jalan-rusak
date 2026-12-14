"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  signInAdmin,
  signOutAdmin,
} from "@/lib/auth/admin-auth.service";

export interface AdminLoginActionState {
  error?: string;
}

/**
 * Server Action for administrator email/password authentication.
 */
export async function loginAdminAction(
  _previousState: AdminLoginActionState,
  formData: FormData
): Promise<AdminLoginActionState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const requestHeaders = await headers();

  const result = await signInAdmin({
    email,
    password,
    requestHeaders,
  });

  if (!result.ok) {
    return {
      error: result.message,
    };
  }

  redirect("/admin/dashboard");
}

/**
 * Server Action to revoke the current Better Auth administrator session.
 */
export async function logoutAdminAction(): Promise<void> {
  const requestHeaders = await headers();
  await signOutAdmin(requestHeaders);
  redirect("/admin/login");
}
