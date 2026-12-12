import { createFileRoute } from "@tanstack/react-router";
import { AdminPage, type AdminTab, isAdminTab } from "@/features/admin";

interface AdminSearch {
  tab?: AdminTab;
}

export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): AdminSearch =>
    isAdminTab(search.tab) && search.tab !== "users" ? { tab: search.tab } : {},
  component: AdminRoute,
});

function AdminRoute() {
  const { tab = "users" } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <AdminPage
      tab={tab}
      onTabChange={(next) =>
        void navigate({ search: next === "users" ? {} : { tab: next }, replace: true })
      }
    />
  );
}
