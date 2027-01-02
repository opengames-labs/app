import { createFileRoute } from "@tanstack/react-router";
import { DebugPlayPage } from "@/features/play";

export const Route = createFileRoute("/play/debug")({
  component: DebugPlayPage,
});
