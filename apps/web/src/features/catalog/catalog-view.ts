import { useCallback, useSyncExternalStore } from "react";
import { createLocalStore } from "@/shared/lib/local-store";

export type CatalogView = "cards" | "list";

export const CATALOG_VIEW_STORAGE_KEY = "opengames-catalog-view";

const viewStore = createLocalStore<CatalogView>(CATALOG_VIEW_STORAGE_KEY, (value) =>
  value === "list" ? "list" : "cards",
);

/** The catalogue layout, remembered across visits and kept in step between tabs. */
export function useCatalogView(): [CatalogView, () => void] {
  const view = useSyncExternalStore(viewStore.subscribe, viewStore.get, viewStore.get);
  const toggle = useCallback(
    () => viewStore.set(viewStore.get() === "cards" ? "list" : "cards"),
    [],
  );
  return [view, toggle];
}
