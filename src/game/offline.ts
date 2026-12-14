import { earnedPoints, handoverNote } from "./clearance";
import { documentDraw, getDocumentThreshold, getProductionPerSecond, produce, type Rng } from "./logic";
import type { GameContent, GameState } from "./types";

// 편철될 시점까지 건너뛰고, 새 문서의 생산 보너스를 다음 구간부터 반영합니다.
export function settle(state: GameState, content: GameContent, from: number, now: number, rng: Rng) {
  const original = state.resource;
  const issued = state.documentsIssued;
  const rank = earnedPoints(state);
  const discoveries: string[] = [];
  const newIds: string[] = [];
  let rate = getProductionPerSecond(state, content);
  let draw: ReturnType<typeof documentDraw> | undefined;
  let refreshAt = 0;
  const boundaries = content.documents.flatMap(doc =>
    [doc.requires?.totalProduced, doc.expires?.totalProduced]
  ).filter((value): value is number => value !== undefined);
  function pick(current: GameState, data: GameContent, random: Rng) {
    if (!draw || current.totalProduced >= refreshAt) {
      draw = documentDraw(current, data);
      refreshAt = Math.min(...boundaries.filter(value => value > current.totalProduced));
    }
    return draw(random);
  }
  let cursor = from;
  while (cursor < now) {
    if (!(rate > 0)) break;
    const threshold = getDocumentThreshold(state, content, rate);
    const missing = threshold - state.documentProgress;
    const ready = Math.max(cursor + Math.ceil(missing * 1000 / rate),
      state.lastDocumentAt + content.config.documentCooldownMs);
    const next = Math.min(now, Math.max(cursor + 1, ready));
    const event = produce(state, content, rate * (next - cursor) / 1000, next, rng, threshold, pick);
    if (event?.isNew) {
      discoveries.push(event.document.title);
      newIds.push(event.document.id);
      draw = undefined;
      rate = getProductionPerSecond(state, content);
    }
    cursor = next;
  }
  if (now - from >= 60000 && newIds.length) {
    for (const record of Object.values(state.discovered)) delete record.inReport;
    for (const id of newIds) state.discovered[id].inReport = true;
  }
  return {
    seconds: Math.max(0, now - from) / 1000,
    amount: state.resource - original,
    issued: state.documentsIssued - issued,
    gained: earnedPoints(state) - rank,
    discoveries,
    newIds,
    note: handoverNote(state, rng),
  };
}
