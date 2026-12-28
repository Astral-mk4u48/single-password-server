import { z } from "zod";

export const accountCategorySchema = z.enum([
  "email",
  "git",
  "cloud-storage",
  "monitoring",
  "infrastructure",
  "other",
]);

export const base32SecretSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
  .refine(
    (v) => v.length === 0 || (/^[A-Z2-7]+=*$/.test(v) && v.length >= 16),
    "TOTP secret must be a valid Base32 string (at least 16 characters)"
  );

export const accountInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Application name must be at least 2 characters")
    .max(80, "Application name must be 80 characters or fewer"),
  category: accountCategorySchema,
  url: z
    .string()
    .trim()
    .url("Enter a valid URL including http:// or https://")
    .max(240, "URL is too long"),
  username: z
    .string()
    .trim()
    .min(1, "Username or email is required")
    .max(120, "Username must be 120 characters or fewer"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(256, "Password must be 256 characters or fewer"),
  totpSecret: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return null;
      const normalized = v.replace(/[\s-]/g, "").toUpperCase();
      return normalized.length === 0 ? null : normalized;
    })
    .refine(
      (v) => v === null || (/^[A-Z2-7]+=*$/.test(v) && v.length >= 16),
      "TOTP secret must be valid Base32 (at least 16 characters)"
    ),
  ssoGroup: z
    .string()
    .trim()
    .min(1, "SSO group is required")
    .max(64, "SSO group must be 64 characters or fewer")
    .regex(/^[a-z0-9][a-z0-9-_]*$/i, "Use letters, numbers, hyphens, or underscores"),
  notes: z.string().max(500, "Notes must be 500 characters or fewer").default(""),
});

export const hashPasswordRequestSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(256),
});

export const verifyLoginRequestSchema = z.object({
  accountName: z.string().trim().min(1).max(80),
  expectedUsername: z.string().trim().min(1).max(120),
  submittedUsername: z.string().trim().min(1, "Enter a username to verify").max(120),
  passwordHash: z.string().min(20, "Stored credential hash is required").max(512),
  submittedPassword: z.string().min(1, "Enter a password to verify").max(256),
  totpSecret: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.replace(/[\s-]/g, "").toUpperCase() : null)),
  submittedTotp: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/\s/g, "") : "")),
  masterMfaSecret: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.replace(/[\s-]/g, "").toUpperCase() : null)),
  submittedMasterTotp: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/\s/g, "") : "")),
});

export const exportRequestSchema = z.object({
  format: z.enum(["authelia-yaml", "caddy-auth", "json", "csv"]),
  ownerEmail: z.string().trim().email("Provide a valid operator email"),
  accounts: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(80),
        category: accountCategorySchema,
        url: z.string().url(),
        username: z.string().min(1).max(120),
        password: z.string().min(1).max(256),
        totpSecret: z.string().nullable(),
        ssoGroup: z.string().min(1).max(64),
        notes: z.string().max(500),
        passwordHash: z.string().min(1),
        passwordFingerprint: z.string().min(1),
        lastVerifiedAt: z.string().nullable(),
        createdAt: z.string(),
        updatedAt: z.string(),
      })
    )
    .max(500),
});

export const mfaVerifyRequestSchema = z.object({
  secret: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
    .refine((v) => /^[A-Z2-7]+=*$/.test(v) && v.length >= 16, "Invalid Base32 TOTP secret"),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "TOTP code must be 6 digits"),
});

export const serverEnvSchema = z.object({
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  OPS_AUTH_PEPPER: z.string().default("ops-local-dev-pepper-change-in-prod"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
  NEXT_PUBLIC_SITE_URL: z.string().url().default("https://single-password-server.vercel.app"),
});

export type AccountInput = z.infer<typeof accountInputSchema>;
export type VerifyLoginInput = z.infer<typeof verifyLoginRequestSchema>;
export type ExportRequestInput = z.infer<typeof exportRequestSchema>;
