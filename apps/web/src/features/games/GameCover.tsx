import { useMemo, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { gameCoverDataUri } from "./game-cover";

export interface GameCoverProps {
  /** Stable key for the game (its catalog id); the generated cover is derived from it. */
  seed: string;
  /** The catalog's cover image. Falls back to the generated cover if missing or broken. */
  image?: string | undefined;
  className?: string;
}

/** Decorative: the game's name is always shown next to it. */
export function GameCover({ seed, image, className }: GameCoverProps) {
  const generated = useMemo(() => gameCoverDataUri(seed), [seed]);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const src = image && image !== failedImage ? image : generated;

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      loading="lazy"
      onError={() => setFailedImage(image ?? null)}
      data-testid="game-cover"
      className={cn("aspect-[16/10] w-full select-none bg-muted object-cover", className)}
    />
  );
}
