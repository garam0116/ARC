import { expect, it } from "vitest";
import { authorize, earnedPoints, handoverNote, points, ranks } from "./clearance";
import { content } from "./content";
import { getArchiveMultiplier, getClickValue, getProductionPerSecond } from "./logic";
import { settle } from "./offline";
import { parseSave, serializeState } from "./save";
import { createInitialState } from "./state";

const start = 1_800_000_000_000;
const fixed = () => 0;
const fresh = () => createInitialState(content, start);

it("장기 부재에 시간 제한이 없고 동일한 생산 배율이 적용된다", () => {
  const state = fresh();
  state.totalProduced = 100000000;
  state.facilities.central_server = 4;
  authorize(state, "automation");
  state.upgrades.push("work_log_mandate");
  const seconds = 365 * 86400;
  const rate = getProductionPerSecond(state, content);
  const report = settle(state, { ...content, config: { ...content.config, archiveBonusPerDocument: 0 } },
    start, start + seconds * 1000, fixed);
  expect(report.amount).toBeCloseTo(seconds * rate);
  expect(report.issued).toBeGreaterThan(300);
  expect(state.playTimeSeconds).toBe(0);
});

it("편철 간격과 발견 보너스가 부재 중에도 즉시 적용된다", () => {
  const state = fresh();
  state.facilities.handwriting_desk = 8;
  const report = settle(state, content, start, start + 9000, fixed);
  expect(report.issued).toBe(2);
  expect(report.discoveries).toHaveLength(1);
  expect(state.lastDocumentAt).toBe(start + 6500);
  expect(state.resource).toBeCloseTo(10 + 6.5 * 4.04);
  expect(state.documentProgress).toBeCloseTo(2.5 * 4.04);
});

it("짧은 부재도 반영하고 다시 읽을 때 중복 지급하지 않는다", () => {
  const state = fresh();
  const now = start + 500;
  state.facilities.handwriting_desk = 1;
  settle(state, content, start, now, fixed);
  const saved = parseSave(serializeState(state, now), content, now);
  if (!saved.ok) throw new Error(saved.reason);
  expect(settle(saved.state, content, saved.savedAt, now, fixed).amount).toBe(0);
  expect(saved.state.resource).toBe(0.25);
});

it("구버전 누적 실적을 인정하고 잘못된 저장 시각으로 생산하지 않는다", () => {
  for (const savedAt of [undefined, -10, start + 10000]) {
    const old = parseSave(JSON.stringify({ version: 1, savedAt, state: { totalProduced: 50000 } }), content, start);
    if (!old.ok) throw new Error(old.reason);
    expect(old.savedAt).toBe(start);
    expect(points(old.state)).toBe(3);
  }
});

it("승급으로 받은 점수만 지출하고 인가와 배정 효과를 복원한다", () => {
  const state = fresh();
  state.facilities.handwriting_desk = 2;
  expect(authorize(state, "production")).toBe(false);
  for (const [index, rank] of ranks.entries()) {
    state.totalProduced = rank.at - 1;
    expect(earnedPoints(state)).toBe(index);
    state.totalProduced++;
    expect(earnedPoints(state)).toBe(index + 1);
  }
  expect(authorize(state, "production")).toBe(true);
  expect(authorize(state, "production")).toBe(false);
  expect(authorize(state, "automation")).toBe(true);
  expect(authorize(state, "preservation")).toBe(true);
  expect(points(state)).toBe(0);
  expect(earnedPoints(state)).toBe(5);
  expect(getClickValue(state, content)).toBe(1.25);
  expect(getProductionPerSecond(state, content)).toBe(1.875);
  state.discovered.admin_001 = { firstSeenAt: start, lastSeenAt: start, count: 1 };
  expect(getArchiveMultiplier(state, content)).toBe(1.02);
  const saved = parseSave(serializeState(state, start), content, start);
  expect(saved.ok && saved.state).toEqual(state);
});

it("이상 인계는 초반에 차단하고 실적과 저장 상태를 바꾸지 않는다", () => {
  const state = fresh();
  expect(handoverNote(state, fixed)).toBe(handoverNote(state, () => 0.5));
  state.totalProduced = 20000;
  const before = structuredClone(state);
  expect(handoverNote(state, fixed)).not.toBe(handoverNote(state, () => 0.5));
  expect(state).toEqual(before);
});
