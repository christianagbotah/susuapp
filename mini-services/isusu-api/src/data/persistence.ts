import { PrismaClient, Prisma } from '@prisma/client';
import {exactPesewas} from './money';

// ============================================================
// Prisma persistence helpers for the iSusuPro API.
//
// Money rule: the database stores every amount as an INTEGER in
// pesewas (GHS 1.00 = 100p). Conversion happens ONLY here, at the
// boundary — every API response keeps the GHS `number` shape the
// frontend already consumes. No float arithmetic on balances
// outside these helpers.
// ============================================================

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.PRISMA_LOG === 'debug' ? ['query', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/** Interactive transaction client — passed through store/journal calls for atomic money flows. */
export type Tx = Prisma.TransactionClient;

/** GHS (2dp) -> exact pesewas. Reject invalid precision before persistence. */
export function toP(ghs: number): number {
  return exactPesewas(ghs);
}

/** pesewas (int) -> GHS float (2dp). */
export function toGhs(p: number): number {
  return Math.round(p) / 100;
}

export function formatGhs(ghs: number): string {
  return `₵${toGhs(toP(ghs)).toFixed(2)}`;
}
