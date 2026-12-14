import data from "../data/clearance.json";
import type { GameState } from "./types";

export const { ranks, permits } = data;

export function earnedPoints(state: GameState): number {
  if (state.reforms > 0) return ranks.length;
  return ranks.filter((rank) => state.totalProduced >= rank.at).length;
}

export function points(state: GameState): number {
  return earnedPoints(state) - permits.reduce(
    (spent, permit) => spent + (state.permits.includes(permit.id) ? permit.cost : 0), 0,
  );
}

export function authorize(state: GameState, id: string): boolean {
  const permit = permits.find((p) => p.id === id);
  if (!permit || state.permits.includes(id) || points(state) < permit.cost) return false;
  state.permits.push(id);
  return true;
}

export function bonus(state: GameState, id: string): number {
  if (!state.permits.includes(id)) return 0;
  return permits.find((p) => p.id === id)?.bonus ?? 0;
}

export function handoverNote(state: GameState, rng: () => number): string {
  if (state.totalProduced >= 20000 && rng() < 0.02) {
    return data.irregular[Math.floor(rng() * data.irregular.length)];
  }
  return data.handover.filter((line) => line.at <= state.totalProduced).at(-1)!.text;
}
