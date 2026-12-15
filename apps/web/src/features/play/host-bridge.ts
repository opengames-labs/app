import {
  type GamePermissionId,
  USER_IDENTIFY_TYPE,
  type UserIdentify,
  wakeSignalSchema,
} from "@opengames-labs/protocol";
import { fetchGamePermissions } from "@/features/game-permissions";
import { DEFAULT_LOCALE, i18n } from "@/shared/i18n";
import { normalizeEmail, seedHash } from "@/shared/lib/blob-avatar";
import { getAppliedTheme } from "@/shared/theme";

export const OPAQUE_ORIGIN = "null";

export function avatarUrl(email: string, size = 256): string {
  const url = new URL("/api/v1/avatars", window.location.origin);
  url.search = new URLSearchParams({
    hash: seedHash(normalizeEmail(email)),
    format: "png",
    size: String(size),
  }).toString();
  return url.toString();
}

export interface HostBridge {
  dispose(): void;
}

export function createHostBridge(
  iframe: HTMLIFrameElement,
  gameId: string,
  username: string,
  userEmail: string,
  handleGameMessage: (data: unknown) => void,
): HostBridge {
  let port: MessagePort | null = null;
  let handshakeStarted = false;
  const abort = new AbortController();

  const gamePermissions: Promise<GamePermissionId[]> = fetchGamePermissions(
    gameId,
    userEmail,
    abort.signal,
  ).catch(() => []);

  function onMessage(event: MessageEvent) {
    const target = iframe.contentWindow;
    if (!target || event.source !== target) return;
    if (event.origin !== OPAQUE_ORIGIN) return;
    if (handshakeStarted) return;
    const wake = wakeSignalSchema.safeParse(event.data);
    if (!wake.success || wake.data.game_id !== gameId) return;
    handshakeStarted = true;

    void gamePermissions.then((permissions) => {
      if (abort.signal.aborted) return; // disposed while the permissions were loading

      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = (e) => handleGameMessage(e.data);

      target.postMessage(
        // this will be both identification and authorization
        {
          type: USER_IDENTIFY_TYPE,
          protocolVersion: 1,
          username,
          iconSrc: avatarUrl(userEmail),
          locale: i18n.resolvedLanguage ?? DEFAULT_LOCALE,
          theme: getAppliedTheme(),
          game_permissions: permissions,
        } satisfies UserIdentify,
        "*", // an opaque origin can't be named as the target, so "*" is the only option
        [channel.port2],
      );
    });
  }

  window.addEventListener("message", onMessage);

  return {
    dispose() {
      abort.abort();
      window.removeEventListener("message", onMessage);
      port?.close();
      port = null;
    },
  };
}
