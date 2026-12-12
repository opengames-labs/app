import { useCallback, useEffect } from "react";
import { hasPermission, type Permission, type Role } from "./access";
import { registerAccount, useAccountRole } from "./accounts";
import { type Session, useSession } from "./session";

export interface Access {
  session: Session | null;
  role: Role | null;
  can: (permission: Permission) => boolean;
}

/** The signed-in session, its role and a permission check. Logged-out visitors can do nothing. */
export function useAccess(): Access {
  const session = useSession();
  const email = session?.email ?? null;
  const role = useAccountRole(email);

  // Sessions from before the account registry existed are registered on their next visit.
  useEffect(() => {
    if (email) registerAccount(email);
  }, [email]);

  const can = useCallback((permission: Permission) => hasPermission(role, permission), [role]);

  return { session, role, can };
}
