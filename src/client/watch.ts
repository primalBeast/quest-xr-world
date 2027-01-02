import { WATCH_POLL_MS, smoothWatchPose, watchTarget, type WatchPose } from "../shared/watch.ts";

export type WatchSession = {
  enabled: boolean;
  requested: string | null;
  following: string | null;
  pose: WatchPose | null;
  players: WatchPose[];
  status: string;
};

const session: WatchSession = {
  enabled: false,
  requested: null,
  following: null,
  pose: null,
  players: [],
  status: "",
};

let panel: HTMLElement | null = null;
let list: HTMLElement | null = null;
let label: HTMLElement | null = null;
let rendered = "";

export function watchSession(): WatchSession {
  return session;
}

export function startWatchMode(): boolean {
  const requested = watchTarget(location.search);
  if (!requested) return false;
  session.enabled = true;
  session.requested = requested === "1" ? null : requested;
  session.status = "Looking for a VR player";
  document.body.classList.add("watch");
  panel = document.getElementById("watch-panel");
  list = document.getElementById("watch-list");
  label = document.getElementById("watch-status");
  panel?.removeAttribute("hidden");
  renderWatchPanel();
  void pollWatch();
  window.setInterval(() => void pollWatch(), WATCH_POLL_MS);
  return true;
}

export function tickWatch(dt: number): WatchPose | null {
  if (!session.enabled || !session.pose) return session.pose;
  const latest = session.players.find((player) => player.clientId === session.following) ?? null;
  if (!latest) return session.pose;
  session.pose = smoothWatchPose(session.pose, latest, dt);
  return session.pose;
}

async function pollWatch() {
  if (!session.enabled) return;
  try {
    const query = session.following || session.requested;
    const url = query ? `/api/watch?session=${encodeURIComponent(query)}` : "/api/watch";
    const response = await fetch(url, { credentials: "include", cache: "no-store" });
    if (!response.ok) throw new Error("watch unavailable");
    const body = await response.json() as { players?: WatchPose[]; player?: WatchPose | null };
    session.players = body.players ?? [];
    const chosen = body.player
      ?? session.players.find((player) => player.clientId === (session.following || session.requested))
      ?? (session.players.length === 1 ? session.players[0] : null);
    if (chosen) {
      if (session.following !== chosen.clientId || !session.pose) session.pose = chosen;
      session.following = chosen.clientId;
      session.status = `Watching ${chosen.name || chosen.device}`;
    } else if (session.following) {
      session.status = "That VR player left. Pick another.";
      session.following = null;
      session.pose = null;
    } else {
      session.status = session.players.length ? "Pick a VR player" : "No one is in VR right now";
    }
  } catch {
    session.status = "Watch connection lost";
  }
  renderWatchPanel();
}

function renderWatchPanel() {
  if (label) label.textContent = session.status;
  if (!list) return;
  const signature = `${session.following}|${session.players.map((player) => `${player.clientId}:${player.name || player.device}`).join(",")}`;
  if (signature === rendered) return;
  rendered = signature;
  list.replaceChildren();
  for (const player of session.players) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${player.name || player.device}`;
    button.classList.toggle("active", player.clientId === session.following);
    button.onclick = () => {
      session.following = player.clientId;
      session.requested = player.clientId;
      session.pose = player;
      session.status = `Watching ${player.name || player.device}`;
      const url = new URL(location.href);
      url.searchParams.set("watch", player.clientId);
      history.replaceState(null, "", url);
      renderWatchPanel();
    };
    list.append(button);
  }
}
