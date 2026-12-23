import type { SkillKey } from "../../shared/war/data.js";

export type GameKind = "clan" | "player";
/** A clan as the source has it. Anything it doesn't say is null. */
export interface GameClan {
  name: string;
  /** How much of the clan's tech is done, 0 to 100. The source doesn't say which parts. */
  techPercent: number | null;
  /** Copies made before this was read don't have it. */
  server?: number | null;
  members: { id: string; name: string; role: string | null; power: number | null }[];
  /** When the source last read this from the game. */
  asOf: string | null;
}
export interface GamePlayer {
  name: string;
  forgeLevel: number | null;
  /** Equipped skills. The game doesn't show others what else a player owns. The key is null for a skill we don't know. */
  skills: { key: SkillKey | null; name: string; level: number }[];
  asOf: string | null;
}
export type GameData = { clan: GameClan; player: GamePlayer };

/**
 * The one door to the outside. Everything else here works on saved copies.
 *
 * A call may make ONE request and never tries again by itself: the limit is counted per call, outside.
 */
export interface GameConnector {
  read<K extends GameKind>(kind: K, id: string, signal: AbortSignal): Promise<GameData[K]>;
}

/** The source has nothing under this id, or the player asked it to hide them. */
export class GameNotFound extends Error {}
/** This one record makes no sense to us. The others may be fine. */
export class GameUnreadable extends Error {}
/** The source asked us to slow down. */
export class GameBusy extends Error {
  constructor(readonly retryAfterMs?: number, message = "The source is busy") {
    super(message);
  }
}
