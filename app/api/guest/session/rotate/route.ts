import { NextResponse } from "next/server";
import { rotateGuestSession } from "@/features/guest/guest-session";
import { GuestSessionInvalidError } from "@/features/guest/guest.service";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

/**
 * Rotates the current guest session token, revoking the previous token while
 * preserving the Guest identity.
 */
export async function POST(): Promise<NextResponse> {
  try {
    const rotated = await rotateGuestSession();
    return NextResponse.json(
      {
        guestId: rotated.guest.id,
        expiresAt: rotated.session.expiresAt.toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof GuestSessionInvalidError) {
      return NextResponse.json(
        { error: "Guest session is missing, expired, or revoked." },
        { status: 401 }
      );
    }

    if (error instanceof RateLimitExceededError) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(error.retryAfterSeconds),
          },
        }
      );
    }

    return NextResponse.json(
      { error: "Unable to rotate guest session." },
      { status: 500 }
    );
  }
}
