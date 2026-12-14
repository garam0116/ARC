import { expect, it } from "vitest";
import { authorize, points } from "./clearance";
import { content } from "./content";
import {
  buyFacility, buyUpgrade, getClickValue, getDocumentThreshold, getProductionPerSecond,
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

it("영구 연구는 반복 개편과 재접속 후 직접 작성과 부재 생산에 적용된다", () => {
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
  expect(getClickValue(again, content)).toBe(2);
  again.facilities[desk.id] = 2;
  expect(settle(again, content, 1000, 2000, () => 0).amount).toBe(1.5);
});
