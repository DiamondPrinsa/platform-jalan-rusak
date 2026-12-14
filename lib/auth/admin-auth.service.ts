import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth/auth";
import { adminLoginSchema } from "@/lib/auth/admin-auth.schemas";
import { getCurrentAdminFromHeaders, type CurrentAdmin } from "@/lib/auth/admin-session";
import { prisma } from "@/lib/prisma";
import { getRateLimitClientIdentifier } from "@/lib/security/client-ip";
import { consumeRateLimit } from "@/lib/security/rate-limit";

export interface AdminLoginResult {
  ok: true;
  admin: CurrentAdmin;
}

export interface AdminLoginFailure {
  ok: false;
  status: 400 | 401 | 429;
  message: string;
}

/**
 * Authenticates an administrator using Better Auth's email/password provider.
 * Always enforces rate limiting, input validation, active status, and generic errors.
 */
export async function signInAdmin(params: {
  email: string;
  password: string;
  requestHeaders: Headers;
}): Promise<AdminLoginResult | AdminLoginFailure> {
  const parsed = adminLoginSchema.safeParse({
    email: params.email,
    password: params.password,
  });

  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      message: "Please provide a valid email and password.",
    };
  }

  const clientIp = getRateLimitClientIdentifier(params.requestHeaders);
  const rateLimit = await consumeRateLimit(`admin:sign-in|${clientIp}`, {
    windowSeconds: 60,
    maxRequests: 10,
  });

  if (!rateLimit.allowed) {
    return {
      ok: false,
      status: 429,
      message: "Too many login attempts. Please try again later.",
    };
  }

  try {
    const signInResponse = await auth.api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
      },
      headers: params.requestHeaders,
    });

    if (!signInResponse?.user?.id) {
      return {
        ok: false,
        status: 401,
        message: "Invalid email or password.",
      };
    }

    const admin = await prisma.admin.findUnique({
      where: { userId: signInResponse.user.id },
      select: {
        id: true,
        userId: true,
        role: true,
        isActive: true,
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    if (!admin || !admin.isActive) {
      return {
        ok: false,
        status: 401,
        message: "Invalid email or password.",
      };
    }

    return {
      ok: true,
      admin: {
        id: admin.id,
        userId: admin.userId,
        name: admin.user.name,
        email: admin.user.email,
        role: admin.role,
      },
    };
  } catch (error) {
    if (error instanceof APIError) {
      if (error.statusCode === 429) {
        return {
          ok: false,
          status: 429,
          message: "Too many login attempts. Please try again later.",
        };
      }
    }

    return {
      ok: false,
      status: 401,
      message: "Invalid email or password.",
    };
  }
}

/**
 * Revokes the current Better Auth administrator session and clears auth cookies.
 */
export async function signOutAdmin(requestHeaders: Headers): Promise<void> {
  try {
    await auth.api.signOut({
      headers: requestHeaders,
    });
  } catch (error) {
    // Only ignore missing-session errors; log unexpected failures safely without secrets
    if (error instanceof APIError && error.statusCode === 401) {
      return;
    }
    throw error;
  }
}

export { getCurrentAdminFromHeaders };
