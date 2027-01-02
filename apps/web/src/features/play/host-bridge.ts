/** Origin of a frame sandboxed without `allow-same-origin`. */
export const OPAQUE_ORIGIN = "null";

export interface HostBridge {
  dispose(): void;
}

export function createHostBridge(
  iframe: HTMLIFrameElement,
  handleGameMessage: (data: unknown) => void,
): HostBridge {
  let port: MessagePort | null = null;

  function onMessage(event: MessageEvent) {
    const target = iframe.contentWindow;
    if (!target || event.source !== target) return;
    if (event.origin !== OPAQUE_ORIGIN) return;
    if (port) return;
    // TODO: replace with helloSchema.safeParse(event.data) from @opengames-labs/protocol
    if (event.data?.type !== "ogl:game:client:wake" || event.data.protocolVersion !== 1) return;

    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = (e) => handleGameMessage(e.data); // ready, error, match:request

    target.postMessage(
      // TODO: granted capabilities and GameContext
      { type: "ogl:welcome", protocolVersion: 1, capabilities: [] },
      "*", // an opaque origin can't be named as the target, so "*" is the only option
      [channel.port2], // transferred: the host gives this end away
    );
  }

  window.addEventListener("message", onMessage);

  return {
    dispose() {
      window.removeEventListener("message", onMessage);
      port?.close();
      port = null;
    },
  };
}
