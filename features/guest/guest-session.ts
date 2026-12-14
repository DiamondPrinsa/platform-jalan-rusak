import "server-only";
import { cookies, headers } from "next/headers";
import {
  GUEST_SESSION_COOKIE_NAME,
  getGuestCookieAttributes,
} from "@/features/guest/guest-cookie";
import {
  resolveGuestFromToken,
  resolveOrCreateGuestSession,
  rotateGuestSessionToken,
} from "@/features/guest/guest.service";
import type { ResolvedGuestSession } from "@/features/guest/guest.types";
import { getRateLimitClientIdentifier } from "@/lib/security/client-ip";

/**
 * Read-only server helper to resolve an existing guest session without mutating cookies.
 * Safe to call inside Server Components.
 */
export async function getCurrentGuest(): Promise<ResolvedGuestSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  const resolved = await resolveGuestFromToken(rawToken);
  if (!resolved) {
    return null;
  }

  return {
    guest: resolved.guest,
    session: resolved.session,
    isNew: false,
  };
}

/**
 * Resolves the guest from the `__Host-guest_session` cookie or creates a new Guest
 * and GuestSession transactionally and sets the HTTP-only cookie.
 * Must be called from a Route Handler or Server Action (where cookies can be set).
 */
export async function getOrCreateGuest(): Promise<ResolvedGuestSession> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const rawToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  const clientIdentifier = getRateLimitClientIdentifier(requestHeaders);

  const result = await resolveOrCreateGuestSession({
    rawToken,
    clientIdentifier,
  });

  if (result.rawTokenToSet) {
    cookieStore.set(
      GUEST_SESSION_COOKIE_NAME,
      result.rawTokenToSet,
      getGuestCookieAttributes()
    );
  }

  return {
    guest: result.guest,
    session: result.session,
    isNew: result.isNew,
  };
}

/**
 * Rotates the current guest session token atomically and updates the browser cookie.
 * Must be called from a Route Handler or Server Action.
 */
export async function rotateGuestSession(): Promise<ResolvedGuestSession> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const rawToken = cookieStore.get(GUEST_SESSION_COOKIE_NAME)?.value;
  const clientIdentifier = getRateLimitClientIdentifier(requestHeaders);

  const result = await rotateGuestSessionToken({
    rawToken,
    clientIdentifier,
  });

  if (result.rawTokenToSet) {
    cookieStore.set(
      GUEST_SESSION_COOKIE_NAME,
      result.rawTokenToSet,
      getGuestCookieAttributes()
    );
  }

  return {
    guest: result.guest,
    session: result.session,
    isNew: result.isNew,
  };
}
