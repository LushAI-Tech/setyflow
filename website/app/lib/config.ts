/**
 * Per-environment links, from NEXT_PUBLIC_* variables (see .env.example).
 * Values are inlined at build time, so each environment needs its own build.
 */

/** Empty or unset reads as "not configured". */
const optional = (value: string | undefined) => value?.trim() || undefined;

const frontendUrl = (optional(process.env.NEXT_PUBLIC_FRONTEND_URL) ?? "http://localhost:5173").replace(/\/+$/, "");

export const siteConfig = {
  frontendUrl,
  loginUrl: `${frontendUrl}/login`,
  /** Undefined until the app is published; StoreBadge then renders a placeholder. */
  appStoreUrl: optional(process.env.NEXT_PUBLIC_APP_STORE_URL),
  playStoreUrl: optional(process.env.NEXT_PUBLIC_PLAY_STORE_URL),
};
