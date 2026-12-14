import "dotenv/config";
import { bootstrapSuperAdmin } from "../lib/auth/admin-provisioning";
import { createPrismaClient } from "../lib/prisma";

interface SeedCategory {
  code: string;
  name: string;
  description: string;
}

const INITIAL_DAMAGE_CATEGORIES: readonly SeedCategory[] = [
  {
    code: "POTHOLE",
    name: "Jalan berlubang",
    description: "Lubang atau cekungan pada permukaan perkerasan jalan yang membahayakan pengguna jalan.",
  },
  {
    code: "CRACK",
    name: "Jalan retak",
    description: "Retakan memanjang, melintang, atau retak buaya pada lapisan permukaan jalan.",
  },
  {
    code: "FLOODING",
    name: "Jalan tergenang",
    description: "Genangan air di badan jalan akibat drainase tersumbat atau elevasi permukaan menurun.",
  },
  {
    code: "UNEVEN",
    name: "Permukaan jalan tidak rata",
    description: "Gelombang, alur roda, atau perbedaan tinggi permukaan jalan yang mengganggu kenyamanan dan keselamatan.",
  },
  {
    code: "DAMAGED_ASPHALT",
    name: "Aspal mengelupas",
    description: "Pelepasan butiran atau lapisan aspal dari struktur perkerasan jalan.",
  },
  {
    code: "COLLAPSED",
    name: "Jalan ambles",
    description: "Penurunan atau keruntuhan struktur badan jalan akibat kegagalan tanah dasar atau gorong-gorong.",
  },
  {
    code: "OTHER",
    name: "Kerusakan lainnya",
    description: "Jenis kerusakan jalan lainnya di luar kategori utama yang tersedia.",
  },
] as const;

async function seedDamageCategories(prisma: ReturnType<typeof createPrismaClient>): Promise<void> {
  let createdCount = 0;

  for (const category of INITIAL_DAMAGE_CATEGORIES) {
    const existing = await prisma.damageCategory.findUnique({
      where: { code: category.code },
      select: { id: true },
    });

    if (!existing) {
      await prisma.damageCategory.upsert({
        where: { code: category.code },
        update: {},
        create: {
          code: category.code,
          name: category.name,
          description: category.description,
          isActive: true,
        },
      });
      createdCount += 1;
    }
  }

  console.log(
    `[seed] Damage categories: ${INITIAL_DAMAGE_CATEGORIES.length} configured, ${createdCount} newly created.`
  );
}

async function seedSuperAdmin(): Promise<void> {
  const rawName = process.env.SEED_ADMIN_NAME?.trim() ?? "";
  const rawEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  const rawPassword = process.env.SEED_ADMIN_PASSWORD ?? "";

  if (!rawName || !rawEmail || !rawPassword) {
    console.log(
      "[seed] Initial SUPER_ADMIN skipped: SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, and SEED_ADMIN_PASSWORD are required."
    );
    return;
  }

  const result = await bootstrapSuperAdmin({
    name: rawName,
    email: rawEmail,
    password: rawPassword,
  });

  if (result.created) {
    console.log(`[seed] Initial SUPER_ADMIN created for ${result.email}.`);
  } else {
    console.log(
      `[seed] Initial SUPER_ADMIN already exists for ${result.email} (role: ${result.role}); skipping without overwriting.`
    );
  }
}

async function main(): Promise<void> {
  const prisma = createPrismaClient();

  try {
    await seedDamageCategories(prisma);
    await seedSuperAdmin();
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("[seed] Failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
