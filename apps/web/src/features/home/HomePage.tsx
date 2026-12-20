import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";

export function HomePage() {
  const { t } = useTranslation();

  return (
    <main className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-6 pb-14 text-center">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[42%] w-full bg-foreground [mask-composite:intersect] [mask-image:url(/wavy-grid.svg),radial-gradient(ellipse_70%_100%_at_55%_100%,black_25%,transparent_75%)] [mask-repeat:no-repeat] [mask-size:100%_100%]"
      />
      <h1 className="font-heading text-5xl font-semibold tracking-tighter sm:text-7xl">
        {t("app.name")}
      </h1>
      <p className="mt-4 max-w-md text-balance text-muted-foreground sm:text-lg">
        {t("app.tagline")}
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button
          size="lg"
          className="h-10 px-4"
          nativeButton={false}
          render={<Link to="/play/debug" />}
        >
          {t("home.openDebugGame")}
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </main>
  );
}
