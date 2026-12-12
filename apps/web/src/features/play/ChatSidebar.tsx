import { SendHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Separator } from "@/shared/ui/separator";

interface ChatMessage {
  id: number;
  author: string;
  text: string;
  sentAt: Date;
  own?: boolean;
}

// TODO: Mock-only. Messages come from the game session once the server relays chat.
const MOCK_PLAYERS_ONLINE = 3;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const MOCK_MESSAGES: ChatMessage[] = [
  { id: 1, author: "pixelfox", text: "Ready when you are!", sentAt: minutesAgo(6) },
  { id: 2, author: "nightowl", text: "Give me a sec, loading…", sentAt: minutesAgo(5) },
  { id: 3, author: "pixelfox", text: "No rush 🙂", sentAt: minutesAgo(4) },
  { id: 4, author: "nightowl", text: "Okay, I'm in.", sentAt: minutesAgo(2) },
];

export function ChatSidebar({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>(MOCK_MESSAGES);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const timeFormat = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever a message arrives.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setMessages((current) => [
      ...current,
      { id: Date.now(), author: t("playDebug.chat.you"), text, sentAt: new Date(), own: true },
    ]);
    setDraft("");
  }

  return (
    <aside
      aria-label={t("playDebug.chat.title")}
      className={cn("flex min-h-0 flex-col bg-background", className)}
    >
      <div className="flex items-baseline justify-between gap-2 px-4 py-3">
        <h2 className="text-sm font-semibold">{t("playDebug.chat.title")}</h2>
        <span className="text-xs text-muted-foreground">
          {t("playDebug.chat.online", { count: MOCK_PLAYERS_ONLINE })}
        </span>
      </div>
      <Separator />

      <ScrollArea className="min-h-0 flex-1">
        {messages.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("playDebug.chat.empty")}</p>
        ) : (
          <ol className="flex flex-col gap-3 p-4">
            {messages.map((message) => (
              <li
                key={message.id}
                className={cn("flex flex-col gap-1", message.own && "items-end")}
              >
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="font-medium">{message.author}</span>
                  <time dateTime={message.sentAt.toISOString()} className="text-muted-foreground">
                    {timeFormat.format(message.sentAt)}
                  </time>
                </div>
                <p
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-1.5 text-sm break-words",
                    message.own ? "bg-primary text-primary-foreground" : "bg-muted",
                  )}
                >
                  {message.text}
                </p>
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </ScrollArea>

      <Separator />
      <form onSubmit={handleSubmit} className="flex items-center gap-2 p-3">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t("playDebug.chat.placeholder")}
          aria-label={t("playDebug.chat.placeholder")}
          maxLength={500}
        />
        <Button
          type="submit"
          size="icon"
          disabled={!draft.trim()}
          aria-label={t("playDebug.chat.send")}
          title={t("playDebug.chat.send")}
        >
          <SendHorizontal />
        </Button>
      </form>
    </aside>
  );
}
