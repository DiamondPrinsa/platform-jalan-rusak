import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createPrismaClient } from "../lib/prisma";

const BATCH_SIZE = 1000;

interface ProvinceRow {
  id: string;
  name: string;
}

interface RegencyRow {
  id: string;
  provinceId: string;
  name: string;
}

interface DistrictRow {
  id: string;
  regencyId: string;
  name: string;
}

interface VillageRow {
  id: string;
  districtId: string;
  name: string;
}

function resolveDataDir(): string {
  const dirFlagIndex = process.argv.indexOf("--dir");
  if (dirFlagIndex !== -1) {
    const value = process.argv[dirFlagIndex + 1];
    if (!value) {
      throw new Error("Missing directory path after --dir flag.");
    }
    return path.resolve(value);
  }

  if (process.env.REGIONS_DATA_DIR) {
    return path.resolve(process.env.REGIONS_DATA_DIR);
  }

  return path.resolve(process.cwd(), "prisma/data/regions");
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  cells.push(current.trim());
  return cells;
}

function readCsvRows(filePath: string, expectedColumns: number): string[][] {
  const raw = readFileSync(filePath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return [];
  }

  const parsed: string[][] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const row = parseCsvLine(lines[index]);
    if (row.length < expectedColumns) {
      throw new Error(
        `Invalid CSV row at ${filePath}:${index + 1} (expected at least ${expectedColumns} columns, got ${row.length}).`
      );
    }

    // Skip optional header row
    if (
      index === 0 &&
      (row[0].toLowerCase() === "id" || row[0].toLowerCase() === "code" || row[0].toLowerCase() === "kode")
    ) {
      continue;
    }

    parsed.push(row);
  }

  return parsed;
}

async function insertInBatches<T>(
  items: readonly T[],
  insertBatch: (batch: T[]) => Promise<{ count: number }>
): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const result = await insertBatch(batch);
    inserted += result.count;
  }
  return inserted;
}

async function main(): Promise<void> {
  const dataDir = resolveDataDir();
  const requiredFiles = ["provinces.csv", "regencies.csv", "districts.csv", "villages.csv"] as const;

  const missingFiles = requiredFiles.filter((file) => !existsSync(path.join(dataDir, file)));
  if (missingFiles.length > 0) {
    console.error(`[import-regions] Missing CSV file(s) in ${dataDir}: ${missingFiles.join(", ")}`);
    console.error(
      "[import-regions] Provide official Indonesian administrative region CSV files (Kemendagri/BPS) and retry."
    );
    process.exit(1);
  }

  const provinces: ProvinceRow[] = readCsvRows(path.join(dataDir, "provinces.csv"), 2).map(
    ([id, name]) => ({ id, name })
  );
  const regencies: RegencyRow[] = readCsvRows(path.join(dataDir, "regencies.csv"), 3).map(
    ([id, provinceId, name]) => ({ id, provinceId, name })
  );
  const districts: DistrictRow[] = readCsvRows(path.join(dataDir, "districts.csv"), 3).map(
    ([id, regencyId, name]) => ({ id, regencyId, name })
  );
  const villages: VillageRow[] = readCsvRows(path.join(dataDir, "villages.csv"), 3).map(
    ([id, districtId, name]) => ({ id, districtId, name })
  );

  const prisma = createPrismaClient();

  try {
    const provInserted = await insertInBatches(provinces, (batch) =>
      prisma.province.createMany({ data: batch, skipDuplicates: true })
    );
    const regInserted = await insertInBatches(regencies, (batch) =>
      prisma.regency.createMany({ data: batch, skipDuplicates: true })
    );
    const distInserted = await insertInBatches(districts, (batch) =>
      prisma.district.createMany({ data: batch, skipDuplicates: true })
    );
    const villInserted = await insertInBatches(villages, (batch) =>
      prisma.village.createMany({ data: batch, skipDuplicates: true })
    );

    console.log(
      `[import-regions] Completed idempotent import from ${dataDir}: ` +
        `provinces=${provInserted}/${provinces.length}, ` +
        `regencies=${regInserted}/${regencies.length}, ` +
        `districts=${distInserted}/${districts.length}, ` +
        `villages=${villInserted}/${villages.length}.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("[import-regions] Failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
