import { z } from "zod";
import { AdminRole } from "@/generated/prisma/enums";
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from "@/lib/auth/auth";

export const adminLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .max(255, "Email is too long.")
    .email("Please enter a valid email address.")
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(1, "Password is required.")
    .max(ADMIN_PASSWORD_MAX_LENGTH, "Password is too long."),
});

export const createAdminSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(120, "Name must not exceed 120 characters."),
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .max(255, "Email must not exceed 255 characters.")
    .email("Please enter a valid email address.")
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(
      ADMIN_PASSWORD_MIN_LENGTH,
      `Password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`
    )
    .max(
      ADMIN_PASSWORD_MAX_LENGTH,
      `Password must not exceed ${ADMIN_PASSWORD_MAX_LENGTH} characters.`
    ),
  role: z.enum([AdminRole.SUPER_ADMIN, AdminRole.VERIFIER, AdminRole.OPERATOR]),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type CreateAdminInput = z.infer<typeof createAdminSchema>;
