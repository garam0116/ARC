import { expect, it } from "vitest";
import { authorize, points } from "./clearance";
import { content } from "./content";
import {
  buyFacility, buyUpgrade, getCopyRate, getDocumentThreshold, getProductionPerSecond,
  quoteFacility, recordDiscovery,
} from "./logic";
import { settle } from "./offline";
import { reform, reward, study, threshold } from "./reform";
import { parseSave, serializeState } from "./save";
import { createInitialState } from "./state";

const fresh = () => createInitialState(content, 0);
const desk = content.facilities[0];

it.each([1, 10] as const)("한 번에 %i개 구매해도 낱개 합계와 같고 부족하면 전액 보존한다", count => {
  const state = fresh();
  state.facilities[desk.id] = 3;
  const { cost } = quoteFacility(state, desk, count);
  state.resource = cost - 1;
  expect(buyFacility(state, content, desk.id, count)).toBe(false);
  expect(state.resource).toBe(cost - 1);
  expect(state.facilities[desk.id]).toBe(3);
  state.resource++;
  const single = structuredClone(state);
  for (let i = 0; i < count; i++) expect(buyFacility(single, content, desk.id)).toBe(true);
  expect(buyFacility(state, content, desk.id, count)).toBe(true);
  expect(state).toEqual(single);
  expect(state.resource).toBe(0);
});

it("최대 구매는 개방된 시설만 잔액 한도까지 설치한다", () => {
  const state = fresh();
  state.resource = 900000;
  expect(buyFacility(state, content, "central_server", "max")).toBe(false);
  expect(buyFacility(state, content, desk.id, "max")).toBe(true);
  expect(state.resource).toBeGreaterThanOrEqual(0);
  expect(buyFacility(state, content, desk.id)).toBe(false);
  expect(buyFacility(state, content, desk.id, "max")).toBe(false);
});

it("구버전 후반 저장은 인가 배정을 유지하고 1분 이내에 다시 편철된다", () => {
  const parsed = parseSave(JSON.stringify({ version: 2, state: {
    totalProduced: 90e9, documentsIssued: 1000, permits: ["production"], facilities: { central_server: 10 },
  }}), content, 10000);
  if (!parsed.ok) throw Error(parsed.reason);
  const state = parsed.state;
  expect(state.permits).toEqual(["production"]);
  expect(getDocumentThreshold(state, content)).toBeLessThanOrEqual(60 * getProductionPerSecond(state, content));
  expect(settle(state, content, 10000, 70000, () => 0).issued).toBe(1);
  expect(reward(state)).toBe(30);
});

it("개편 후 문서 이력과 인가는 남고 회차 실적은 초기화된다", () => {
  const state = fresh();
  state.totalProduced = threshold - 1;
  expect(reform(state, content, 1)).toBeNull();
  state.totalProduced++;
  state.resource = 3000;
  buyFacility(state, content, desk.id);
  buyUpgrade(state, content, "standard_form_revision");
  authorize(state, "production");
  const doc = content.documents[0];
  recordDiscovery(state, doc, 1);
  const next = reform(state, content, 2)!;
  expect(next).toMatchObject({ credits: 1, reforms: 1, resource: 0, totalProduced: 0,
    documentsIssued: 0, facilities: fresh().facilities, upgrades: [], permits: ["production"] });
  expect(points(next)).toBe(points(state));
  expect(next.discovered).toEqual(state.discovered);
  expect(recordDiscovery(next, doc, 3)).toBe(false);
  expect(reward(next)).toBe(0);
});

it("영구 연구는 반복 개편과 재접속 후 자동 필사과 부재 생산에 적용된다", () => {
  const state = fresh();
  state.totalProduced = threshold * 4;
  const next = reform(state, content, 1)!;
  expect(study(next, "manual")).toBe(true);
  expect(study(next, "manual")).toBe(false);
  expect(study(next, "network")).toBe(true);
  next.totalProduced = threshold;
  const again = reform(next, content, 2)!;
  const parsed = parseSave(serializeState(again, 3), content, 4);
  if (!parsed.ok) throw Error(parsed.reason);
  expect(parsed.state).toEqual(again);
  expect(again.credits).toBe(1);
  expect(getCopyRate(again, content)).toBe(2);
  again.facilities[desk.id] = 2;
  expect(settle(again, content, 1000, 2000, () => 0).amount).toBeCloseTo(3.725);
});

it("버전 3의 필사 연구와 두 개선안이 자동 필사로 이어지고 기존 문서는 읽음이다", () => {
  const old = parseSave(JSON.stringify({ version: 3, state: {
    research: { manual: 2 }, reforms: 1, credits: 3, clicks: 208,
    upgrades: ["standard_form_revision", "double_approval_waiver"],
    facilities: { typing_room: 1 }, discovered: { admin_001: { count: 2 } },
  }}), content, 100);
  if (!old.ok) throw Error(old.reason);
  expect(old.state.credits).toBe(3);
  expect(old.state.discovered.admin_001.unread).toBeUndefined();
  expect(getProductionPerSecond(old.state, content)).toBeCloseTo((12 + 4 * 1.3) * 1.01);
});

it("인계분·미열람·즐겨찾기가 개편과 저장을 거쳐 유지되고 중복 편철은 읽음 상태를 유지한다", () => {
  const state = fresh();
  const report = settle(state, content, 0, 60000, () => 0);
  const id = report.newIds[0];
  expect(state.discovered[id]).toMatchObject({ inReport: true, unread: true });
  state.discovered[id].favorite = true;
  state.totalProduced = threshold;
  const next = reform(state, content, 60001)!;
  const parsed = parseSave(serializeState(next, 60002), content, 60003);
  if (!parsed.ok) throw Error(parsed.reason);
  const entry = parsed.state.discovered[id];
  expect(entry).toMatchObject({ inReport: true, favorite: true, unread: true });
  delete entry.unread;
  recordDiscovery(parsed.state, content.documents.find(doc => doc.id === id)!, 60004);
  expect(entry.unread).toBeUndefined();
});

it("개편 후 재접속해 승계를 연구하면 직전 개선안만 중복 없이 무료로 복원한다", () => {
  const state = fresh();
  state.totalProduced = threshold;
  state.upgrades = ["standard_form_revision", "district_1"];
  const next = reform(state, content, 1)!;
  const parsed = parseSave(serializeState(next, 2), content, 3);
  if (!parsed.ok) throw Error(parsed.reason);
  const active = parsed.state;
  active.resource = 91;
  active.upgrades = ["standard_form_revision", "pen_distribution"];
  expect(study(active, "continuity")).toBe(true);
  expect(active.credits).toBe(0);
  expect(active.resource).toBe(91);
  expect(active.upgrades).toEqual(["standard_form_revision", "pen_distribution", "district_1"]);
  active.totalProduced = 4 * threshold;
  const again = reform(active, content, 4)!;
  expect(study(again, "continuity")).toBe(false);
  expect(again.credits).toBe(2);
  expect(again.upgrades).toEqual(active.upgrades);
  expect(again.facilities).toEqual(fresh().facilities);
  expect(settle(again, content, 4000, 5000, () => 0).amount).toBe(getCopyRate(active, content));
  expect(parseSave(serializeState(again, 5), content, 6)).toMatchObject({ state: again });
});

it("승계 연구 전에는 가장 최근 한 회차만 보관하고 구버전의 기록을 추측하지 않는다", () => {
  const old = parseSave(JSON.stringify({ version: 4, state: {
    reforms: 2, credits: 1, upgrades: ["standard_form_revision"], research: { manual: 1 },
  }}), content, 1);
  if (!old.ok) throw Error(old.reason);
  expect(old.state.previousUpgrades).toEqual([]);
  old.state.totalProduced = threshold;
  const next = reform(old.state, content, 2)!;
  expect(next.previousUpgrades).toEqual(["standard_form_revision"]);
  next.upgrades = ["pen_distribution"];
  next.totalProduced = threshold;
  const last = reform(next, content, 3)!;
  expect(study(last, "continuity")).toBe(true);
  expect(last.upgrades).toEqual(["pen_distribution"]);
  expect(last.research.manual).toBe(1);
});
