import { Navigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { displayNameFromEmail, useSession } from "@/features/auth";
import { GameCover } from "@/features/games";
import { UserAvatar } from "@/shared/components/user-avatar";
import { useFormatDate } from "@/shared/i18n";
import { cn } from "@/shared/lib/utils";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Progress } from "@/shared/ui/progress";
import {
  type Achievement,
  MOCK_ACHIEVEMENTS,
  MOCK_PLAYED_GAMES,
  type PlayedGame,
} from "./mock-profile";

export function ProfilePage() {
  const { t } = useTranslation();
  const session = useSession();

  if (!session) {
    return <Navigate to="/auth" replace />;
  }

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 items-start gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[16rem_1fr]">
      <aside className="flex flex-col items-center text-center lg:sticky lg:top-24 lg:items-start lg:text-left">
        <UserAvatar
          email={session.email}
          variant="squircle"
          className="size-48 sm:size-56 lg:size-64"
        />
        <p className="mt-6 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("profile.title")}
        </p>
        <h1 className="mt-1 max-w-full truncate font-heading text-3xl font-semibold tracking-tight">
          {displayNameFromEmail(session.email)}
        </h1>
        <p className="mt-1 max-w-full truncate text-muted-foreground">{session.email}</p>
      </aside>

      <div className="flex min-w-0 flex-col gap-8">
        <AchievementsSection achievements={MOCK_ACHIEVEMENTS} />
        <PlayedGamesSection games={MOCK_PLAYED_GAMES} />
      </div>
    </main>
  );
}

function AchievementsSection({ achievements }: { achievements: readonly Achievement[] }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const unlocked = achievements.filter((achievement) => achievement.unlockedAt).length;

  return (
    <section aria-labelledby="profile-achievements">
      <Card>
        <CardHeader>
          <CardTitle id="profile-achievements">{t("profile.achievements.title")}</CardTitle>
          <CardAction className="text-sm text-muted-foreground tabular-nums">
            {t("profile.achievements.unlocked", { unlocked, total: achievements.length })}
          </CardAction>
        </CardHeader>
        <CardContent>
          {achievements.length === 0 ? (
            <p className="text-muted-foreground">{t("profile.achievements.empty")}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {achievements.map((achievement) => {
                const Icon = achievement.icon;
                const isUnlocked = Boolean(achievement.unlockedAt);
                return (
                  <li
                    key={achievement.id}
                    data-unlocked={isUnlocked}
                    className="flex gap-3 rounded-lg border p-3"
                  >
                    <div
                      className={cn(
                        "relative flex size-10 shrink-0 items-center justify-center rounded-lg",
                        isUnlocked
                          ? "bg-primary/10 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Icon className={cn("size-5", !isUnlocked && "opacity-40")} />
                      {!isUnlocked && (
                        <Lock className="absolute -right-1 -bottom-1 size-4 rounded-full bg-background p-0.5" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn("font-medium", !isUnlocked && "text-muted-foreground")}>
                        {achievement.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {achievement.description}
                      </span>
                      {achievement.unlockedAt ? (
                        <span className="mt-1 text-xs text-muted-foreground">
                          {t("profile.achievements.unlockedOn", {
                            date: formatDate(achievement.unlockedAt),
                          })}
                        </span>
                      ) : achievement.progress ? (
                        <div className="mt-2 flex items-center gap-2">
                          <Progress
                            className="flex-1"
                            value={achievement.progress.current}
                            max={achievement.progress.target}
                            aria-label={achievement.name}
                          />
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {achievement.progress.current} / {achievement.progress.target}
                          </span>
                        </div>
                      ) : (
                        <span className="mt-1 text-xs text-muted-foreground">
                          {t("profile.achievements.locked")}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function PlayedGamesSection({ games }: { games: readonly PlayedGame[] }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const byLastPlayed = [...games].sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt));

  return (
    <section aria-labelledby="profile-played-games">
      <Card>
        <CardHeader>
          <CardTitle id="profile-played-games">{t("profile.playedGames.title")}</CardTitle>
          <CardAction className="text-sm text-muted-foreground tabular-nums">
            {t("profile.playedGames.count", { count: games.length })}
          </CardAction>
        </CardHeader>
        <CardContent>
          {games.length === 0 ? (
            <p className="text-muted-foreground">{t("profile.playedGames.empty")}</p>
          ) : (
            <ul className="divide-y">
              {byLastPlayed.map((game) => (
                <li key={game.gameId} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                  <GameCover seed={game.gameId} className="w-16 shrink-0 rounded-md" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{game.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {t("profile.playedGames.lastPlayed", { date: formatDate(game.lastPlayedAt) })}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-right">
                    <span className="text-sm tabular-nums">
                      {t("profile.playedGames.playtime", {
                        hours: Math.floor(game.playtimeMinutes / 60),
                        minutes: game.playtimeMinutes % 60,
                      })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t("profile.playedGames.sessions", { count: game.sessions })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
