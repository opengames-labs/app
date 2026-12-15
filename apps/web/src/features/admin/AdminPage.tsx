import { Link, Navigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAccess } from "@/features/auth";
import { BUILT_IN_GAMES, toCatalogEntry } from "@/features/catalog";
import { useGames } from "@/features/games";
import { Button } from "@/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { useAccounts } from "./api";
import { GamesTab } from "./GamesTab";
import { type AdminTab, isAdminTab } from "./tabs";
import { UsersTab } from "./UsersTab";

export interface AdminPageProps {
  tab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
}

export function AdminPage(props: AdminPageProps) {
  const { session, can } = useAccess();

  if (!session) {
    return <Navigate to="/auth" replace />;
  }
  if (!can("admin:access")) {
    return <NoAccess />;
  }
  return <AdminConsole {...props} currentEmail={session.email} />;
}

function AdminConsole({
  tab,
  onTabChange,
  currentEmail,
}: AdminPageProps & { currentEmail: string }) {
  const { t } = useTranslation();
  const accounts = useAccounts();
  const games = useGames();
  const permissionGames = [
    ...BUILT_IN_GAMES,
    ...(games.data?.installed.map(toCatalogEntry) ?? []),
  ].filter((game) => (game.editablePermissions?.length ?? 0) > 0);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <header>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">{t("admin.title")}</h1>
        <p className="mt-1.5 text-muted-foreground">{t("admin.description")}</p>
      </header>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (isAdminTab(value)) onTabChange(value);
        }}
        className="mt-8 gap-0"
      >
        <div className="border-b">
          <TabsList variant="line" className="-ml-2">
            <TabsTrigger value="users" className="flex-none gap-2 px-2">
              {t("admin.tabs.users")}
              <TabCount value={accounts.data?.length} />
            </TabsTrigger>
            <TabsTrigger value="games" className="flex-none gap-2 px-2">
              {t("admin.tabs.games")}
              <TabCount value={games.data?.installed.length} />
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="users" className="pt-6">
          {accounts.data && (
            <UsersTab
              accounts={accounts.data}
              currentEmail={currentEmail}
              permissionGames={permissionGames}
            />
          )}
        </TabsContent>
        <TabsContent value="games" className="pt-6">
          {games.data && <GamesTab games={games.data} />}
        </TabsContent>
      </Tabs>
    </main>
  );
}

function TabCount({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return <span className="text-xs font-normal text-muted-foreground tabular-nums">{value}</span>;
}

function NoAccess() {
  const { t } = useTranslation();

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 pb-14 text-center">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        {t("admin.noAccess.title")}
      </h1>
      <p className="mt-2 max-w-sm text-balance text-muted-foreground">
        {t("admin.noAccess.description")}
      </p>
      <Button variant="secondary" className="mt-6" nativeButton={false} render={<Link to="/" />}>
        {t("admin.noAccess.back")}
      </Button>
    </main>
  );
}
