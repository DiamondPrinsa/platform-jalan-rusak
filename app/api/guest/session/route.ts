import { NextResponse } from "next/server";
import { getOrCreateGuest } from "@/features/guest/guest-session";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

/**
 * Resolves the current browser's guest identity or creates a new Guest session.
 * Never accepts client-supplied guestId parameters.
 */
export async function GET(): Promise<NextResponse> {
  try {
    const resolved = await getOrCreateGuest();
    return NextResponse.json(
      {
        guestId: resolved.guest.id,
        expiresAt: resolved.session.expiresAt.toISOString(),
        isNew: resolved.isNew,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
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
      { error: "Unable to resolve guest session." },
      { status: 500 }
    );
  }
}
