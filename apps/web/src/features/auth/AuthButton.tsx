import { Link } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

export function AuthButton() {
  const { t } = useTranslation();
  const label = t("auth.action");

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/auth"
            aria-label={label}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          />
        }
      >
        <LogIn className="size-[1.2rem]" />
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
