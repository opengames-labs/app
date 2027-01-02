import { useSyncExternalStore } from "react";

export type PlayConsoleLevel = "debug" | "info" | "warn" | "error";

export interface PlayConsoleEntry {
  id: number;
  level: PlayConsoleLevel;
  message: string;
  timestamp: number;
}

export interface PlayConsole {
  log(level: PlayConsoleLevel, ...args: unknown[]): void;
  clear(): void;
  getEntries(): readonly PlayConsoleEntry[];
  subscribe(listener: () => void): () => void;
}

/** Oldest entries are dropped past this, so a chatty game cannot grow memory forever. */
export const PLAY_CONSOLE_LIMIT = 1000;

function formatArg(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return arg.stack ?? `${arg.name}: ${arg.message}`;
  try {
    return JSON.stringify(arg) ?? String(arg);
  } catch {
    return String(arg);
  }
}

export function createPlayConsole(limit = PLAY_CONSOLE_LIMIT): PlayConsole {
  let entries: readonly PlayConsoleEntry[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };

  return {
    log(level, ...args) {
      const entry: PlayConsoleEntry = {
        id: nextId++,
        level,
        message: args.map(formatArg).join(" "),
        timestamp: Date.now(),
      };
      entries = [...entries, entry].slice(-limit);
      emit();
    },
    clear() {
      entries = [];
      emit();
    },
    getEntries: () => entries,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Where the app's client logger writes so the play screen can show it. */
export const playConsole = createPlayConsole();

export function usePlayConsoleEntries(source: PlayConsole = playConsole) {
  return useSyncExternalStore(source.subscribe, source.getEntries, source.getEntries);
}
