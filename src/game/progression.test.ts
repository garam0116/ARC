import { expect, it } from "vitest";
import { content } from "./content";
import { buyFacility, buyUpgrade, recordDiscovery, getEligibleDocuments, tick } from "./logic";
import { createInitialState } from "./state";

it.each([1, 42, 2026])("담당관이 자동으로 필사하면 초반 목표에 도달하며 후반 간격이 늘어난다 (%i)", (seed) => {
  const state = createInitialState(content, 0);
  const route = ["handwriting_desk", "standard_form_revision", "typing_room",
    "printing_department", "repository", "central_server"];
  const times: number[] = [];
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let second = 1; second <= 900 && times.length < route.length; second++) {
    const now = second * 1000;
    tick(state, content, 1, now, rng);
    const id = route[times.length];
    const bought = id === "standard_form_revision"
      ? buyUpgrade(state, content, id)
      : buyFacility(state, content, id);
    if (bought) times.push(second);
  }
  expect(times).toHaveLength(route.length);
  for (const [i, target] of [10, 30, 60, 180].entries()) {
    expect(Math.abs(times[i] - target)).toBeLessThanOrEqual(target * 0.1);
  }
  expect(times[5] - times[4]).toBeGreaterThan(times[4] - times[3]);
});

it.each([
  ["repository", 8000, "shelf_001", "shelf_index"],
  ["central_server", 85000, "server_001", "batch_processing"],
] as const)("%s 시설 개방과 문서 및 개선안 조건을 구분한다", (id, target, doc, upgrade) => {
  const state = createInitialState(content, 0);
  state.resource = 1_000_000;
  state.totalProduced = target - 1;
  expect(buyFacility(state, content, id)).toBe(false);
  state.totalProduced = target;
  const eligible = () => getEligibleDocuments(state, content).some((d) => d.id === doc);
  expect(eligible()).toBe(false);
  expect(buyFacility(state, content, id)).toBe(true);
  expect(eligible()).toBe(true);
  expect(buyUpgrade(state, content, upgrade)).toBe(false);
  buyFacility(state, content, id);
  buyFacility(state, content, id);
  expect(buyUpgrade(state, content, upgrade)).toBe(true);
});

it("원문과 실적 조건을 모두 만족해야 후속 문서가 열리며 열람은 강제하지 않는다", () => {
  for (const doc of content.documents.filter(d => d.requires?.document)) {
    const state = createInitialState(content, 0);
    const source = content.documents.find(d => d.id === doc.requires!.document)!;
    state.totalProduced = doc.requires!.totalProduced!;
    expect(getEligibleDocuments(state, content)).not.toContain(doc);
    recordDiscovery(state, source, 0);
    expect(getEligibleDocuments(state, content)).toContain(doc);
    state.totalProduced--;
    expect(getEligibleDocuments(state, content)).not.toContain(doc);
  }
});
