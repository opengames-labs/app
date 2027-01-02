import type { Ref } from "react";
import { cn } from "@/shared/lib/utils";

export interface GameFrameProps {
  src: string;
  title: string;
  ref?: Ref<HTMLIFrameElement>;
  className?: string;
}

export function GameFrame({ src, title, ref, className }: GameFrameProps) {
  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      sandbox="allow-scripts"
      className={cn("size-full border-0", className)}
    />
  );
}
