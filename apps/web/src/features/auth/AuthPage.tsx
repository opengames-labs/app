import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { signIn } from "./session";

export function AuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const emailId = useId();
  const [email, setEmail] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    signIn(email);
    void navigate({ to: "/" });
  }

  return (
    <main className="flex flex-1 items-center justify-center px-6 pb-14">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{t("auth.title")}</CardTitle>
          <CardDescription>{t("auth.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor={emailId}>{t("auth.emailLabel")}</Label>
              <Input
                id={emailId}
                type="email"
                autoComplete="email"
                required
                placeholder={t("auth.emailPlaceholder")}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <Button type="submit">{t("auth.submit")}</Button>
            <p className="text-xs text-muted-foreground">{t("auth.previewNote")}</p>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
