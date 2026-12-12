import { useSyncExternalStore } from "react";
import { normalizeEmail } from "@/shared/lib/blob-avatar";
import { createLocalStore } from "@/shared/lib/local-store";
import { DEFAULT_ROLE, isEnvAdmin, isRole, type Role } from "./access";

// TODO: Temporary browser-only account registry until the server stores accounts.
// It lists everyone who signed in from this browser; replace with the accounts API.

export const ACCOUNTS_STORAGE_KEY = "opengames-accounts";

interface StoredAccount {
  email: string;
  role: Role;
  registeredAt: string;
}

export interface Account {
  email: string;
  /** Effective role: `admin` for ADMIN_EMAILS, otherwise the stored role. */
  role: Role;
  registeredAt: string;
  /** True when the role comes from ADMIN_EMAILS and can't be changed from the UI. */
  managedByEnv: boolean;
}

export class AccountError extends Error {
  readonly code: "NOT_FOUND" | "MANAGED_BY_ENV";

  constructor(code: AccountError["code"], message: string) {
    super(message);
    this.name = "AccountError";
    this.code = code;
  }
}

function parseAccounts(value: unknown): readonly StoredAccount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): StoredAccount[] => {
    if (
      typeof entry === "object" &&
      entry !== null &&
      "email" in entry &&
      typeof entry.email === "string" &&
      "registeredAt" in entry &&
      typeof entry.registeredAt === "string"
    ) {
      const role = "role" in entry && isRole(entry.role) ? entry.role : DEFAULT_ROLE;
      return [{ email: entry.email, role, registeredAt: entry.registeredAt }];
    }
    return [];
  });
}

const store = createLocalStore(ACCOUNTS_STORAGE_KEY, parseAccounts);

function toAccount(stored: StoredAccount): Account {
  const managedByEnv = isEnvAdmin(stored.email);
  return { ...stored, role: managedByEnv ? "admin" : stored.role, managedByEnv };
}

/** Adds the account with the default role if it isn't known yet. Safe to call repeatedly. */
export function registerAccount(email: string): void {
  const normalized = normalizeEmail(email);
  const accounts = store.get();
  if (!normalized || accounts.some((account) => account.email === normalized)) return;
  store.set([
    ...accounts,
    { email: normalized, role: DEFAULT_ROLE, registeredAt: new Date().toISOString() },
  ]);
}

/** Everyone registered, newest first. */
export function listAccounts(): Account[] {
  return store
    .get()
    .map(toAccount)
    .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
}

export function setAccountRole(email: string, role: Role): Account {
  const normalized = normalizeEmail(email);
  const accounts = store.get();
  const existing = accounts.find((account) => account.email === normalized);
  if (!existing) {
    throw new AccountError("NOT_FOUND", `No account for ${normalized}.`);
  }
  if (isEnvAdmin(normalized)) {
    throw new AccountError("MANAGED_BY_ENV", `${normalized} is an admin through ADMIN_EMAILS.`);
  }
  const updated = { ...existing, role };
  store.set(accounts.map((account) => (account === existing ? updated : account)));
  return toAccount(updated);
}

export function getAccountRole(email: string): Role {
  const normalized = normalizeEmail(email);
  if (isEnvAdmin(normalized)) return "admin";
  return store.get().find((account) => account.email === normalized)?.role ?? DEFAULT_ROLE;
}

/** The role of `email`, kept in sync with role changes (also from other tabs). */
export function useAccountRole(email: string | null): Role | null {
  return useSyncExternalStore(
    store.subscribe,
    () => (email ? getAccountRole(email) : null),
    () => null,
  );
}
