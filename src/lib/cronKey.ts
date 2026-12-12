import { createHash } from "node:crypto";

/**
 * Key for the site's own timer (instrumentation.ts → /api/cron/*). Worked out from
 * server secrets, so it is the same in every part of the app and nobody outside can
 * guess it. CRON_SECRET in .env can set it by hand.
 */
export function cronKey(): string {
  const seed = process.env.CRON_SECRET || `${process.env.AUTH_SECRET || ""}|${process.env.MONGODB_URI || ""}|kn-cron`;
  return createHash("sha256").update(seed).digest("hex").slice(0, 40);
}
