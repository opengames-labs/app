import { SquareTerminal, Trash2 } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { ScrollArea } from "@/shared/ui/scroll-area";
import {
  type PlayConsole,
  type PlayConsoleLevel,
  playConsole,
  usePlayConsoleEntries,
} from "./play-console";

const LEVEL_STYLES: Record<PlayConsoleLevel, string> = {
  debug: "text-neutral-500",
  info: "text-sky-400",
  warn: "text-amber-400",
  error: "text-red-400",
};

export interface ConsoleDialogProps {
  /** Where the dialog renders; pass the fullscreen element so it stays visible there. */
  container?: RefObject<HTMLElement | null>;
  source?: PlayConsole;
}

export function ConsoleDialog({ container, source = playConsole }: ConsoleDialogProps) {
  const { t } = useTranslation();
  const label = t("playDebug.console.open");

  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} title={label} />}
      >
        <SquareTerminal />
      </DialogTrigger>
      <DialogContent
        container={container}
        className="dark flex h-[min(32rem,80svh)] flex-col gap-0 overflow-hidden bg-neutral-950 p-0 text-foreground sm:max-w-3xl"
      >
        <DialogHeader className="flex-row items-center gap-3 border-b border-white/10 py-2 pr-12 pl-4">
          <DialogTitle className="font-mono text-sm">{t("playDebug.console.title")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("playDebug.console.description")}
          </DialogDescription>
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => source.clear()}>
            <Trash2 />
            {t("playDebug.console.clear")}
          </Button>
        </DialogHeader>
        <ConsoleOutput source={source} />
      </DialogContent>
    </Dialog>
  );
}

function ConsoleOutput({ source }: { source: PlayConsole }) {
  const { t, i18n } = useTranslation();
  const entries = usePlayConsoleEntries(source);
  const endRef = useRef<HTMLDivElement>(null);
  const timeFormat = new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hour12: false,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the newest line.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries.length]);

  return (
    <ScrollArea className="min-h-0 flex-1">
      {entries.length === 0 ? (
        <p className="p-4 font-mono text-xs text-muted-foreground">
          {t("playDebug.console.empty")}
        </p>
      ) : (
        <ol
          aria-label={t("playDebug.console.title")}
          className="py-2 font-mono text-xs leading-relaxed"
        >
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={cn(
                "flex gap-3 px-4 hover:bg-white/5",
                entry.level === "warn" && "bg-amber-400/5",
                entry.level === "error" && "bg-red-400/5",
              )}
            >
              <time
                dateTime={new Date(entry.timestamp).toISOString()}
                className="shrink-0 text-neutral-500 select-none"
              >
                {timeFormat.format(entry.timestamp)}
              </time>
              <span
                className={cn("w-10 shrink-0 uppercase select-none", LEVEL_STYLES[entry.level])}
              >
                {entry.level}
              </span>
              <span className="min-w-0 flex-1 break-words whitespace-pre-wrap text-neutral-200">
                {entry.message}
              </span>
            </li>
          ))}
        </ol>
      )}
      <div ref={endRef} />
    </ScrollArea>
  );
}
