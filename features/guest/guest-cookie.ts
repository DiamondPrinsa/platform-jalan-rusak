export const GUEST_SESSION_COOKIE_NAME = "__Host-guest_session";
export const GUEST_SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 365 days

export interface GuestCookieAttributes {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

/**
 * Builds cookie attributes conforming to RFC 6265bis `__Host-` prefix rules:
 * - `Secure` is always required for `__Host-` cookies
 * - `Path=/`
 * - No `Domain` attribute (host-only)
 * - `HttpOnly` + `SameSite=Lax`
 */
export function getGuestCookieAttributes(
  maxAgeSeconds = GUEST_SESSION_MAX_AGE_SECONDS
): GuestCookieAttributes {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
