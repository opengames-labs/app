import { useMemo } from "react";
import { type BlobAvatarVariant, blobAvatarDataUri } from "@/shared/lib/blob-avatar";
import { cn } from "@/shared/lib/utils";

export interface UserAvatarProps {
  email: string;
  /** `icon` for small UI such as menus, `squircle` for the profile. */
  variant?: BlobAvatarVariant;
  className?: string;
}

export function UserAvatar({ email, variant = "icon", className }: UserAvatarProps) {
  const src = useMemo(() => blobAvatarDataUri(email, { variant }), [email, variant]);

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      data-testid="user-avatar"
      data-variant={variant}
      className={cn("size-8 shrink-0 select-none", className)}
    />
  );
}
