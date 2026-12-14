import { earnedPoints, handoverNote } from "./clearance";
import { getDocumentThreshold, getProductionPerSecond, produce, type Rng } from "./logic";
import type { GameContent, GameState } from "./types";

// 편철될 시점까지 건너뛰고, 새 문서의 생산 보너스를 다음 구간부터 반영합니다.
export function settle(state: GameState, content: GameContent, from: number, now: number, rng: Rng) {
  const original = state.resource;
  const issued = state.documentsIssued;
  const rank = earnedPoints(state);
  const discoveries: string[] = [];
  let cursor = from;
  while (cursor < now) {
    const rate = getProductionPerSecond(state, content);
    if (!(rate > 0)) break;
    const missing = getDocumentThreshold(state, content) - state.documentProgress;
    const ready = Math.max(cursor + Math.ceil(missing * 1000 / rate),
      state.lastDocumentAt + content.config.documentCooldownMs);
    const next = Math.min(now, Math.max(cursor + 1, ready));
    const event = produce(state, content, rate * (next - cursor) / 1000, next, rng);
    if (event?.isNew) discoveries.push(event.document.title);
    cursor = next;
  }
  return {
    seconds: Math.max(0, now - from) / 1000,
    amount: state.resource - original,
    issued: state.documentsIssued - issued,
    gained: earnedPoints(state) - rank,
    discoveries,
    note: handoverNote(state, rng),
  };
}
