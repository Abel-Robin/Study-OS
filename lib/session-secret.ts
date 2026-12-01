const DEV_SESSION_SECRET = "study-os-local-dev-secret-change-me";

/**
 * The cookie-signing secret. Production must supply SESSION_SECRET and has no
 * fallback; development uses a fixed local secret so the app runs out of the box.
 *
 * Kept free of Node/database imports so the instrumentation hook can call it
 * without pulling the SQLite binding into the Edge bundle.
 */
export function sessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET is required in production. Set it to a long random string (for example `openssl rand -base64 48`) before starting the server.",
    );
  }

  return DEV_SESSION_SECRET;
}
