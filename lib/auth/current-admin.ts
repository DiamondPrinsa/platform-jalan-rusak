import "server-only";
import { headers } from "next/headers";
import {
  getCurrentAdminFromHeaders,
  type CurrentAdmin,
} from "@/lib/auth/admin-session";

/**
 * Resolves the currently authenticated administrator for the active Next.js request.
 * Returns null if unauthenticated, session expired/revoked, or admin is inactive.
 */
export async function getCurrentAdmin(): Promise<CurrentAdmin | null> {
  const requestHeaders = await headers();
  return getCurrentAdminFromHeaders(requestHeaders);
}
