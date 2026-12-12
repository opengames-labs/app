import {
  Clock,
  Footprints,
  Library,
  type LucideIcon,
  MessagesSquare,
  Moon,
  Sparkles,
} from "lucide-react";

// TODO: Mock-only. Achievements and play history come from the server once games report them.

export interface Achievement {
  id: string;
  icon: LucideIcon;
  name: string;
  description: string;
  /** Set once unlocked. */
  unlockedAt?: string;
  /** Steps towards a locked achievement, if it counts something. */
  progress?: { current: number; target: number };
}

export interface PlayedGame {
  gameId: string;
  name: string;
  playtimeMinutes: number;
  sessions: number;
  lastPlayedAt: string;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export const MOCK_ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: "first-steps",
    icon: Footprints,
    name: "First steps",
    description: "Play your first game.",
    unlockedAt: daysAgo(41),
  },
  {
    id: "night-owl",
    icon: Moon,
    name: "Night owl",
    description: "Start a game after midnight.",
    unlockedAt: daysAgo(23),
  },
  {
    id: "collector",
    icon: Library,
    name: "Collector",
    description: "Play 5 different games.",
    unlockedAt: daysAgo(3),
  },
  {
    id: "social-butterfly",
    icon: MessagesSquare,
    name: "Social butterfly",
    description: "Send 50 chat messages.",
    progress: { current: 32, target: 50 },
  },
  {
    id: "marathon",
    icon: Clock,
    name: "Marathon",
    description: "Play for 10 hours in total.",
    progress: { current: 7, target: 10 },
  },
  {
    id: "flawless",
    icon: Sparkles,
    name: "Flawless",
    description: "Win a round without losing a life.",
  },
];

export const MOCK_PLAYED_GAMES: readonly PlayedGame[] = [
  {
    gameId: "opengames-debug",
    name: "Debug game",
    playtimeMinutes: 95,
    sessions: 14,
    lastPlayedAt: daysAgo(0),
  },
  {
    gameId: "space-duel",
    name: "Space Duel",
    playtimeMinutes: 212,
    sessions: 9,
    lastPlayedAt: daysAgo(2),
  },
  {
    gameId: "tile-tumble",
    name: "Tile Tumble",
    playtimeMinutes: 48,
    sessions: 5,
    lastPlayedAt: daysAgo(6),
  },
  {
    gameId: "orbit-golf",
    name: "Orbit Golf",
    playtimeMinutes: 61,
    sessions: 3,
    lastPlayedAt: daysAgo(19),
  },
  {
    gameId: "word-weaver",
    name: "Word Weaver",
    playtimeMinutes: 17,
    sessions: 1,
    lastPlayedAt: daysAgo(40),
  },
];
