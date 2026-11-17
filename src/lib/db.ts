import { PrismaClient } from "@prisma/client";

/**
 * Single Prisma client for the whole process.
 * Next.js dev server hot-reloads modules, so we cached the instance on
 * globalThis to avoid exhausting SQLite connections.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
