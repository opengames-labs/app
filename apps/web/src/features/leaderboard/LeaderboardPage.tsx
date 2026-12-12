import { Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";

export function LeaderboardPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6">
      <h1 className="flex items-center gap-2 font-heading text-2xl font-semibold tracking-tight">
        <Trophy className="size-6 text-muted-foreground" />
        {t("leaderboard.title")}
      </h1>
      <p className="mt-1 text-muted-foreground">{t("leaderboard.description")}</p>
      <div className="mt-6 flex flex-col items-center gap-4 rounded-lg border border-dashed py-14 text-center">
        <p className="text-sm text-muted-foreground">{t("leaderboard.empty")}</p>
      </div>
    </main>
  );
}
