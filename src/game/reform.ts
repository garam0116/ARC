import data from "../data/reform.json";
import { createInitialState } from "./state";
import type { GameContent, GameState } from "./types";

export const { threshold, research } = data;

export function reward(state: GameState): number {
  return Math.floor(Math.sqrt(state.totalProduced / threshold));
}

export function researchMultiplier(state: GameState, id: string): number {
  const project = research.find(entry => entry.id === id);
  return 1 + (state.research[id] ?? 0) * (project?.bonus ?? 0);
}

export function study(state: GameState, id: string): boolean {
  const project = research.find(entry => entry.id === id);
  if (!project) return false;
  const cost = (state.research[id] ?? 0) + 1;
  if (state.credits < cost || cost > (project.maxLevel ?? Infinity)) return false;
  state.credits -= cost;
  state.research[id] = cost;
  if (id === "continuity") {
    state.upgrades = [...new Set([...state.upgrades, ...state.previousUpgrades])];
  }
  return true;
}

export function reform(state: GameState, content: GameContent, now: number): GameState | null {
  const gain = reward(state);
  if (!gain) return null;
  return {
    ...createInitialState(content, now),
    reforms: state.reforms + 1,
    previousUpgrades: [...state.upgrades],
    upgrades: state.research.continuity ? [...state.upgrades] : [],
    credits: state.credits + gain,
    research: { ...state.research },
    discovered: structuredClone(state.discovered),
    permits: [...state.permits],
    createdAt: state.createdAt,
    playTimeSeconds: state.playTimeSeconds,
  };
}
