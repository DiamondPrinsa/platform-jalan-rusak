import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { getTrustedProxyConfig } from "@/lib/security/client-ip";

export const ADMIN_SESSION_EXPIRES_IN_SECONDS = 12 * 60 * 60; // 12 hours
export const ADMIN_SESSION_UPDATE_AGE_SECONDS = 60 * 60; // 1 hour
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 128;

function resolveBaseUrl(): string {
  const configured =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (configured) {
    return configured.replace(/\/+$/g, "");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_URL must be configured in production.");
  }

  return "http://localhost:3000";
}

function resolveSecret(): string | undefined {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (secret) {
    return secret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET must be configured in production.");
  }

  return undefined;
}

function resolveTrustedOrigins(baseUrl: string): string[] {
  const origins = new Set<string>();
  try {
    origins.add(new URL(baseUrl).origin);
  } catch {
    // Ignore invalid URL here; Better Auth validates baseURL
  }

  const configured = process.env.TRUSTED_ORIGINS;
  if (configured) {
    for (const rawOrigin of configured.split(",")) {
      const origin = rawOrigin.trim();
      if (origin) {
        origins.add(origin);
      }
    }
  }

  return Array.from(origins);
}

const baseURL = resolveBaseUrl();
const trustedOrigins = resolveTrustedOrigins(baseURL);
const proxyConfig = getTrustedProxyConfig();
const isProduction = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: "Platform Jalan Rusak",
  baseURL,
  basePath: "/api/auth",
  secret: resolveSecret(),
  trustedOrigins,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    minPasswordLength: ADMIN_PASSWORD_MIN_LENGTH,
    maxPasswordLength: ADMIN_PASSWORD_MAX_LENGTH,
    password: {
      hash: hashPassword,
      verify: async ({ hash, password }) => verifyPassword(password, hash),
    },
  },
  session: {
    expiresIn: ADMIN_SESSION_EXPIRES_IN_SECONDS,
    updateAge: ADMIN_SESSION_UPDATE_AGE_SECONDS,
    cookieCache: {
      enabled: false,
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    storage: "database",
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 10,
      },
      "/request-password-reset": {
        window: 60,
        max: 3,
      },
      "/reset-password": {
        window: 60,
        max: 5,
      },
    },
  },
  advanced: {
    database: {
      generateId: "uuid",
    },
    useSecureCookies: isProduction,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: isProduction,
    },
    crossSubDomainCookies: {
      enabled: false,
    },
    trustedProxyHeaders: proxyConfig.trustedProxies.length > 0,
    ipAddress: {
      ipAddressHeaders: proxyConfig.ipAddressHeaders,
      trustedProxies:
        proxyConfig.trustedProxies.length > 0
          ? proxyConfig.trustedProxies
          : undefined,
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const admin = await prisma.admin.findUnique({
            where: { userId: session.userId },
            select: { id: true, isActive: true },
          });

          if (!admin || !admin.isActive) {
            throw new APIError("UNAUTHORIZED", {
              code: "INVALID_EMAIL_OR_PASSWORD",
              message: "Invalid email or password",
            });
          }
        },
      },
    },
  },
  plugins: [
    nextCookies(), // Must remain the last plugin for Next.js cookie integration
  ],
});
