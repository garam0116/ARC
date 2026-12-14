import { expect, it } from "vitest";
import { authorize, permits } from "./clearance";
import { content } from "./content";
import { buyFacility, buyUpgrade, getAvailableUpgrades, tick } from "./logic";
import { reform, study, threshold } from "./reform";
import { createInitialState } from "./state";

// 첫 회차를 언제 마감하느냐에 따라 다음 개편까지의 시간과 수집량을 비교한다.
function simulate(points: number, seed: number) {
  let state = createInitialState(content, 0);
  let now = 0;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const byCost = [...content.facilities].reverse();
  function run(target: number) {
    const start = now;
    while (state.totalProduced < target && now - start < 3600000) {
      now += 1000;
      tick(state, content, 1, now, random);
      const facility = content.facilities.find(f => !state.facilities[f.id]);
      if (facility) {
        if (state.facilities.handwriting_desk && !state.upgrades.includes("standard_form_revision")) {
          buyUpgrade(state, content, "standard_form_revision");
        } else {
          buyFacility(state, content, facility.id);
        }
      } else if ((now - start) % 10000 === 0) {
        for (const permit of permits) authorize(state, permit.id);
        for (const u of getAvailableUpgrades(state, content)) buyUpgrade(state, content, u.id);
        for (const f of byCost) buyFacility(state, content, f.id, "max");
      }
    }
    expect(state.totalProduced).toBeGreaterThanOrEqual(target);
    return (now - start) / 1000;
  }
  const first = run(threshold * points ** 2);
  const found = Object.keys(state.discovered).length;
  const approved = [...state.upgrades];
  state = reform(state, content, now)!;
  expect(state.credits).toBe(points);
  for (const id of ["continuity", "network", "manual"].slice(0, points)) {
    expect(study(state, id)).toBe(true);
  }
  expect(state.upgrades).toEqual(approved);
  const second = run(threshold);
  expect(Object.keys(state.discovered).length).toBeGreaterThanOrEqual(found);
  return { first, found, second };
}

it.each([1, 2, 3])("개편 %i점 경로에서 승계 후 다음 1억 건에 도달한다", points => {
  const trials = Array.from({ length: 11 }, (_, i) => simulate(points, i + 1));
  const median = (key: keyof typeof trials[number]) => trials.map(t => t[key]).sort((a, b) => a - b)[5];
  console.info("첫 개편까지(초)", median("first"), "발견 종수", median("found"), "다음 회차(초)", median("second"));
  expect(median("second")).toBeLessThan(median("first"));
});
