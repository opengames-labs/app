import { useSyncExternalStore } from "react";
import { normalizeEmail } from "@/shared/lib/blob-avatar";
import { registerAccount } from "./accounts";

// TODO: Temporary browser-only session until the platform has real authentication.
// It only remembers an email in localStorage; nothing is verified or sent to the server.

export const SESSION_STORAGE_KEY = "opengames-session";

export interface Session {
  email: string;
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSession: Session | null = null;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "email" in value &&
      typeof value.email === "string" &&
      value.email.length > 0
    ) {
      return { email: value.email };
    }
  } catch {
    // Treat corrupt storage as logged out.
  }
  return null;
}

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSession = parse(raw);
  }
  return cachedSession;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SESSION_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function signIn(email: string): void {
  registerAccount(email);
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ email: normalizeEmail(email) } satisfies Session),
    );
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
  notify();
}

export function signOut(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
  notify();
}

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSession, () => null);
}

/** Display name until accounts have real profiles: the part of the email before the "@". */
export function displayNameFromEmail(email: string): string {
  return email.split("@")[0] || email;
}
