import type { GameContent, GameState } from "./types";

export function createInitialState(content: GameContent, now: number): GameState {
  const facilities: Record<string, number> = {};
  for (const facility of content.facilities) facilities[facility.id] = 0;
  return {
    reforms: 0,
    credits: 0,
    research: {},
    resource: 0,
    totalProduced: 0,
    clicks: 0,
    playTimeSeconds: 0,
    documentsIssued: 0,
    documentProgress: 0,
    lastDocumentAt: 0,
    facilities,
    upgrades: [],
    previousUpgrades: [],
    permits: [],
    discovered: {},
    createdAt: now,
  };
}
