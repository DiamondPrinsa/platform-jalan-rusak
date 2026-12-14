import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { AdminRole } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth/auth";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export interface TestAdminFixture {
  adminId: string;
  userId: string;
  email: string;
  password: string;
  name: string;
  role: AdminRole;
}

export async function createTestAdmin(params: {
  role: AdminRole;
  isActive?: boolean;
  name?: string;
  password?: string;
}): Promise<TestAdminFixture> {
  const suffix = randomUUID().slice(0, 8);
  const email = `m2-test-${params.role.toLowerCase()}-${suffix}@example.test`;
  const password = params.password ?? "TestAdminPassword!2026";
  const name = params.name ?? `Test ${params.role} ${suffix}`;
  const passwordHash = await hashPassword(password);
  const userId = randomUUID();

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        id: userId,
        name,
        email,
        emailVerified: true,
      },
      select: { id: true },
    });

    await tx.account.create({
      data: {
        id: randomUUID(),
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: passwordHash,
      },
    });

    const admin = await tx.admin.create({
      data: {
        userId: user.id,
        role: params.role,
        isActive: params.isActive ?? true,
      },
      select: { id: true },
    });

    return { adminId: admin.id, userId: user.id };
  });

  return {
    adminId: created.adminId,
    userId: created.userId,
    email,
    password,
    name,
    role: params.role,
  };
}

export async function cleanupTestAdmin(userIds: string[]): Promise<void> {
  if (userIds.length === 0) {
    return;
  }

  const admins = await prisma.admin.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const adminIds = admins.map((a) => a.id);

  if (adminIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { adminId: { in: adminIds } } });
    await prisma.reportAssignment.deleteMany({ where: { adminId: { in: adminIds } } });
    await prisma.reportStatusHistory.deleteMany({ where: { adminId: { in: adminIds } } });
    await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
  }

  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

export async function clearRateLimits(): Promise<void> {
  await prisma.rateLimit.deleteMany({});
}

export function extractSessionCookieHeader(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    return "";
  }
  const parts = setCookieHeader.split(/,(?=\s*[^;]+=)/);
  return parts
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

export async function signInViaAuthHandler(
  email: string,
  password: string
): Promise<{ response: Response; cookieHeader: string }> {
  const response = await auth.handler(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ email, password }),
    })
  );

  const cookieHeader = extractSessionCookieHeader(
    response.headers.get("set-cookie")
  );
  return { response, cookieHeader };
}
