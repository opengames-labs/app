import { normalizeEmail } from "@/shared/lib/blob-avatar";

/**
 * Access control: every account has exactly one role, and each role grants a fixed set of
 * permissions. UI and (later) server checks ask for a permission, never for a role, so new
 * roles can be added by extending `ROLE_PERMISSIONS` alone.
 */

export const ROLES = ["admin", "user"] as const;
export type Role = (typeof ROLES)[number];

/** Role given to every new account. */
export const DEFAULT_ROLE: Role = "user";

export const PERMISSIONS = ["admin:access", "users:manage", "games:manage", "games:join"] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  admin: ["admin:access", "users:manage", "games:manage", "games:join"],
  user: ["games:join"],
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: Role | null | undefined, permission: Permission): boolean {
  return role ? ROLE_PERMISSIONS[role].includes(permission) : false;
}

/** Parses a comma- or whitespace-separated email list, as used by `ADMIN_EMAILS`. */
export function parseEmailList(raw: string | undefined): ReadonlySet<string> {
  return new Set(
    (raw ?? "")
      .split(/[\s,]+/)
      .map((email) => normalizeEmail(email))
      .filter((email) => email.length > 0),
  );
}

// TODO: Once the server owns accounts, ADMIN_EMAILS is read there and never shipped to the browser.
/** Emails listed in `ADMIN_EMAILS` are always admins and can't be demoted from the UI. */
export function isEnvAdmin(email: string): boolean {
  return parseEmailList(import.meta.env.ADMIN_EMAILS).has(normalizeEmail(email));
}
