import type { Change, ThemeEvent } from "./protocol.ts";

type Command = Extract<Change, { op: "media" }>;

// Bind playback to the response to a specific trusted click, never to a guest event name.
export function mediaControls(page: HTMLElement) {
  const gestures = new WeakMap<ThemeEvent, number>();
  const touched = new Map<string, { player: HTMLMediaElement; volume: number }>();
  function pause() {
    for (const { player } of touched.values()) player.pause();
  }
  return {
    authorize(event: ThemeEvent) { gestures.set(event, performance.now()); },
    apply(commands: Command[], event?: ThemeEvent) {
      const click = event && gestures.get(event);
      if (event) gestures.delete(event);
      const trusted = click !== undefined && performance.now() - click <= 1000 && !document.hidden;
      let played = false;
      for (const { kind, id, command, value } of commands) {
        const player = page.querySelector<HTMLMediaElement>(kind + "#" + id);
        if (!player) continue;
        if (command === "play" && (!trusted || played)) continue;
        if (command === "volume" && !trusted && value > player.volume) continue;
        if (touched.get(id)?.player !== player) touched.set(id, { player, volume: player.volume });
        if (command === "play") {
          played = true;
          void player.play().catch(() => {});
        } else if (command === "pause") player.pause();
        else if (command === "volume") player.volume = value;
        else if (Number.isFinite(player.duration)) player.currentTime = Math.min(player.duration, value);
      }
    },
    pause,
    reset() {
      pause();
      for (const { player, volume } of touched.values()) player.volume = volume;
      touched.clear();
    }
  };
}
