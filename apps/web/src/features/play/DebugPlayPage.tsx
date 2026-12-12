import { Maximize, Minimize, Volume1, Volume2, VolumeX } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { Slider } from "@/shared/ui/slider";
import { ChatSidebar } from "./ChatSidebar";
import { ConsoleDialog } from "./ConsoleDialog";
import { playConsole } from "./play-console";

// TODO: Mock-only. The app's client logger writes here once it exists.
function seedMockConsole() {
  if (playConsole.getEntries().length > 0) return;
  playConsole.log("info", "[host] Debug player mounted");
  playConsole.log("debug", "[bridge] Waiting for handshake from game frame");
  playConsole.log("info", "[bridge] Handshake complete", { protocol: "0.0.4" });
  playConsole.log("warn", "[game] Audio context suspended until first user gesture");
  playConsole.log("error", "[game] Failed to load asset", { path: "sprites/missing.png" });
}

const VOLUME_STEP = 5;
const DEFAULT_VOLUME = 20;

/**
 * Layout mock for the play screen: game stage, player controls and chat.
 * Nothing here talks to a backend or a game yet.
 */
export function DebugPlayPage() {
  const { t } = useTranslation();
  const playerRef = useRef<HTMLDivElement>(null);
  const isFullscreen = useIsFullscreen(playerRef);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);
  const [muted, setMuted] = useState(false);
  const effectiveVolume = muted ? 0 : volume;

  useEffect(seedMockConsole, []);

  const VolumeIcon = effectiveVolume === 0 ? VolumeX : effectiveVolume < 50 ? Volume1 : Volume2;
  const muteLabel = muted || volume === 0 ? t("playDebug.unmute") : t("playDebug.mute");
  const fullscreenLabel = isFullscreen
    ? t("playDebug.exitFullscreen")
    : t("playDebug.enterFullscreen");

  function toggleMute() {
    if (volume === 0) {
      setVolume(DEFAULT_VOLUME);
      setMuted(false);
    } else {
      setMuted((current) => !current);
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void playerRef.current?.requestFullscreen();
    }
  }

  return (
    <main className="flex h-[calc(100svh-3.5rem)] min-h-0 flex-col lg:flex-row">
      <div ref={playerRef} className="flex min-h-0 min-w-0 flex-1 flex-col bg-black">
        {/* The game iframe (GameFrame) goes here. */}
        <div
          data-testid="game-stage"
          className="flex min-h-0 flex-1 items-center justify-center text-sm text-white/40"
        >
          {t("playDebug.stagePlaceholder")}
        </div>

        <div className="dark flex items-center gap-2 border-t border-white/10 bg-neutral-950 px-3 py-2 text-foreground">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleMute}
            aria-label={muteLabel}
            title={muteLabel}
          >
            <VolumeIcon />
          </Button>
          <Slider
            className="data-horizontal:w-1/4"
            getAriaLabel={() => t("playDebug.volume")}
            min={0}
            max={100}
            step={VOLUME_STEP}
            value={[effectiveVolume]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value;
              setVolume(next);
              setMuted(false);
            }}
          />
          <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
            {effectiveVolume}%
          </span>

          <div className="flex-1" />
          <ConsoleDialog container={playerRef} />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleFullscreen}
            aria-label={fullscreenLabel}
            title={fullscreenLabel}
          >
            {isFullscreen ? <Minimize /> : <Maximize />}
          </Button>
        </div>
      </div>

      <ChatSidebar className="h-80 border-t lg:h-auto lg:w-80 lg:border-t-0 lg:border-l" />
    </main>
  );
}

function useIsFullscreen(ref: RefObject<HTMLElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const update = () => setIsFullscreen(document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [ref]);

  return isFullscreen;
}
