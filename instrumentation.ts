import { sessionSecret } from "@/lib/session-secret";

/**
 * Runs once when the Next.js server starts. In production a missing
 * SESSION_SECRET fails the boot instead of quietly signing cookies with a
 * public string.
 */
export async function register(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  sessionSecret();
}
