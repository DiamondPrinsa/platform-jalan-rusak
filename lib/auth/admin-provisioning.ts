import { randomUUID } from "node:crypto";
import type { AdminRole } from "@/generated/prisma/enums";
import { createAdminSchema } from "@/lib/auth/admin-auth.schemas";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import {
  requirePermissionFromHeaders,
} from "@/lib/authorization/authorization";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export class AdminEmailConflictError extends Error {
  public readonly statusCode = 409;

  constructor(message = "An account with this email already exists.") {
    super(message);
    this.name = "AdminEmailConflictError";
  }
}

export class AdminProvisioningValidationError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "AdminProvisioningValidationError";
  }
}

export class AdminDeactivationConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminDeactivationConflictError";
  }
}

export interface ProvisionedAdminSummary {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: Date;
}

/**
 * Atomically provisions a Better Auth User, credential Account (Argon2id hash),
 * and domain Admin record inside a single database transaction.
 */
async function createAdminRecordsAtomic(params: {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
  actorAdminId?: string;
}): Promise<ProvisionedAdminSummary> {
  const parsed = createAdminSchema.safeParse({
    name: params.name,
    email: params.email,
    password: params.password,
    role: params.role,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid administrator input.";
    throw new AdminProvisioningValidationError(firstIssue);
  }

  const { name, email, password, role } = parsed.data;
  const passwordHash = await hashPassword(password);

  return prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      throw new AdminEmailConflictError();
    }

    const userId = randomUUID();
    const user = await tx.user.create({
      data: {
        id: userId,
        name,
        email,
        emailVerified: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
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
        role,
        isActive: true,
      },
      select: {
        id: true,
        userId: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    if (params.actorAdminId) {
      await tx.auditLog.create({
        data: {
          adminId: params.actorAdminId,
          action: "ADMIN_CREATED",
          entityType: "Admin",
          entityId: admin.id,
          metadata: {
            role: admin.role,
            targetUserId: user.id,
          },
        },
      });
    }

    return {
      id: admin.id,
      userId: admin.userId,
      name: user.name,
      email: user.email,
      role: admin.role,
      isActive: admin.isActive,
      createdAt: admin.createdAt,
    };
  });
}

/**
 * Creates a new administrator account on behalf of an authenticated SUPER_ADMIN.
 * Enforces `admins.create` permission on the server.
 */
export async function provisionAdminBySuperAdmin(params: {
  requestHeaders: Headers;
  input: {
    name: string;
    email: string;
    password: string;
    role: AdminRole;
  };
}): Promise<ProvisionedAdminSummary> {
  const actor = await requirePermissionFromHeaders(
    params.requestHeaders,
    "admins.create"
  );

  return createAdminRecordsAtomic({
    name: params.input.name,
    email: params.input.email,
    password: params.input.password,
    role: params.input.role,
    actorAdminId: actor.id,
  });
}

/**
 * Lists administrators safely (never exposes password hashes or session tokens).
 */
export async function listAdminsForSuperAdmin(
  actor: CurrentAdmin
): Promise<ProvisionedAdminSummary[]> {
  if (actor.role !== "SUPER_ADMIN") {
    throw new Error("Only SUPER_ADMIN may list administrators.");
  }

  const rows = await prisma.admin.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      userId: true,
      role: true,
      isActive: true,
      createdAt: true,
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    name: row.user.name,
    email: row.user.email,
    role: row.role,
    isActive: row.isActive,
    createdAt: row.createdAt,
  }));
}

/**
 * Deactivates an administrator and revokes all active Better Auth sessions.
 */
export async function deactivateAdminBySuperAdmin(params: {
  requestHeaders: Headers;
  targetAdminId: string;
}): Promise<void> {
  const actor = await requirePermissionFromHeaders(
    params.requestHeaders,
    "admins.deactivate"
  );

  const targetAdminId = params.targetAdminId.toLowerCase();
  if (actor.id === targetAdminId) {
    throw new AdminProvisioningValidationError(
      "You cannot deactivate your own administrator account."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('admin-deactivation', 0))::text`;
    const currentActor = await tx.admin.findUnique({
      where: { id: actor.id },
      select: { role: true, isActive: true },
    });
    if (!currentActor?.isActive || currentActor.role !== "SUPER_ADMIN") throw new ForbiddenAdminError();

    const target = await tx.admin.findUnique({
      where: { id: targetAdminId },
      select: { id: true, userId: true, role: true, isActive: true },
    });

    if (!target) {
      throw new AdminProvisioningValidationError("Administrator not found.");
    }

    if (target.isActive) {
      if (target.role === "SUPER_ADMIN" && await tx.admin.count({ where: { role: "SUPER_ADMIN", isActive: true } }) <= 1) {
        throw new AdminDeactivationConflictError("The last active Super Admin cannot be deactivated.");
      }
      await tx.admin.update({
        where: { id: target.id },
        data: { isActive: false },
      });
    }

    await tx.session.deleteMany({
      where: { userId: target.userId },
    });

    await tx.auditLog.create({
      data: {
        adminId: actor.id,
        action: "ADMIN_DEACTIVATED",
        entityType: "Admin",
        entityId: target.id,
      },
    });
  }, { isolationLevel: "ReadCommitted" });
}

/**
 * Idempotent bootstrap helper for CLI seeding (`prisma/seed.ts`).
 * Never overwrites an existing administrator or prints secrets.
 */
export async function bootstrapSuperAdmin(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ created: boolean; email: string; role: AdminRole }> {
  const normalizedEmail = params.email.trim().toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      admin: {
        select: { id: true, role: true },
      },
    },
  });

  if (existingUser) {
    if (!existingUser.admin) {
      throw new Error(
        `User record already exists for ${normalizedEmail} without an Admin profile.`
      );
    }

    return {
      created: false,
      email: normalizedEmail,
      role: existingUser.admin.role,
    };
  }

  const created = await createAdminRecordsAtomic({
    name: params.name,
    email: normalizedEmail,
    password: params.password,
    role: "SUPER_ADMIN",
  });

  return {
    created: true,
    email: created.email,
    role: created.role,
  };
}
