import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AccountError,
  getAccountRole,
  listAccounts,
  registerAccount,
  setAccountRole,
} from "./accounts";
import { signIn } from "./session";

describe("accounts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("registers each email once with the default user role", () => {
    registerAccount("Ada@Example.com");
    registerAccount("ada@example.com");

    expect(listAccounts()).toEqual([
      expect.objectContaining({ email: "ada@example.com", role: "user", managedByEnv: false }),
    ]);
  });

  it("registers accounts on sign-in", () => {
    signIn("bob@example.com");
    expect(listAccounts().map((account) => account.email)).toEqual(["bob@example.com"]);
  });

  it("changes roles and reports the effective role", () => {
    registerAccount("ada@example.com");
    expect(getAccountRole("ada@example.com")).toBe("user");

    setAccountRole("ada@example.com", "admin");
    expect(getAccountRole("ada@example.com")).toBe("admin");
  });

  it("keeps ADMIN_EMAILS accounts admin and refuses to change them", () => {
    vi.stubEnv("ADMIN_EMAILS", "ada@example.com");
    registerAccount("ada@example.com");

    expect(listAccounts()[0]).toMatchObject({ role: "admin", managedByEnv: true });
    expect(() => setAccountRole("ada@example.com", "user")).toThrow(AccountError);
  });

  it("refuses to change the role of unknown accounts", () => {
    expect(() => setAccountRole("nobody@example.com", "admin")).toThrow(AccountError);
  });
});
