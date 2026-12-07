import { describe, expect, it } from "vitest";
import { content } from "./content";
import {
  buyFacility,
  buyUpgrade,
  clickProduce,
  getClickValue,
  getFacilityCost,
  getProductionPerSecond,
  pickDocument,
  produce,
  tick,
} from "./logic";
import { createInitialState } from "./state";

const fixedRng = () => 0;
const desk = content.facilities.find((f) => f.id === "handwriting_desk")!;

describe("생산과 구매", () => {
  it("시설 가격은 보유 수에 따라 배율만큼 증가한다", () => {
    expect(getFacilityCost(desk, 0)).toBe(desk.baseCost);
    expect(getFacilityCost(desk, 1)).toBe(Math.ceil(desk.baseCost * desk.costMultiplier));
  });

  it("자원이 부족하면 구매하지 않고, 충분하면 비용을 차감한다", () => {
    const state = createInitialState(content, 0);
    expect(buyFacility(state, content, desk.id)).toBe(false);
    state.resource = desk.baseCost;
    expect(buyFacility(state, content, desk.id)).toBe(true);
    expect(state.resource).toBe(0);
    expect(state.facilities[desk.id]).toBe(1);
  });

  it("자동 생산은 경과 시간에 비례하고 업그레이드 배율이 적용된다", () => {
    const state = createInitialState(content, 0);
    state.facilities[desk.id] = 2;
    tick(state, content, 2, 0, fixedRng);
    expect(state.resource).toBeCloseTo(2 * desk.baseProduction * 2);

    state.facilities[desk.id] = 5;
    state.resource = 10_000;
    expect(buyUpgrade(state, content, "pen_distribution")).toBe(true);
    expect(getProductionPerSecond(state, content)).toBeCloseTo(5 * desk.baseProduction * 2);
  });

  it("조건을 만족하지 않은 업그레이드는 구매할 수 없다", () => {
    const state = createInitialState(content, 0);
    state.resource = 1_000_000;
    expect(buyUpgrade(state, content, "pen_distribution")).toBe(false);
    expect(state.upgrades).toEqual([]);
  });
});

describe("문서 발행", () => {
  it("생산량이 기준치에 도달하면 문서를 발행하고 발견 기록을 남긴다", () => {
    const state = createInitialState(content, 0);
    const threshold = content.config.documentThreshold;
    let event = null;
    for (let i = 0; i < threshold; i++) event = clickProduce(state, content, 10_000, fixedRng);
    expect(event?.isNew).toBe(true);
    expect(state.documentsIssued).toBe(1);
    expect(state.discovered[event!.document.id].count).toBe(1);
    expect(state.documentProgress).toBe(0);
  });

  it("같은 문서가 다시 나오면 신규가 아니라 등장 횟수만 늘어난다", () => {
    const state = createInitialState(content, 0);
    const threshold = content.config.documentThreshold;
    const first = produce(state, content, threshold, 10_000, fixedRng)!;
    const second = produce(state, content, threshold, 20_000, fixedRng)!;
    expect(second.document.id).toBe(first.document.id);
    expect(second.isNew).toBe(false);
    expect(state.discovered[first.document.id]).toMatchObject({
      count: 2,
      firstSeenAt: 10_000,
      lastSeenAt: 20_000,
    });
  });

  it("대기 시간 안에는 문서를 연속으로 발행하지 않는다", () => {
    const state = createInitialState(content, 0);
    const threshold = content.config.documentThreshold;
    expect(produce(state, content, threshold, 10_000, fixedRng)).not.toBeNull();
    expect(produce(state, content, threshold * 100, 10_001, fixedRng)).toBeNull();
    expect(state.documentProgress).toBe(threshold);
  });

  it("조건을 만족하지 않은 문서는 뽑히지 않는다", () => {
    const state = createInitialState(content, 0);
    for (let i = 0; i < 200; i++) {
      const doc = pickDocument(state, content, () => i / 200)!;
      expect(doc.requires).toBeUndefined();
    }
  });

  it("새 문서를 발견하면 문서고 보너스로 생산량이 늘어난다", () => {
    const state = createInitialState(content, 0);
    const before = getClickValue(state, content);
    produce(state, content, content.config.documentThreshold, 10_000, fixedRng);
    expect(getClickValue(state, content)).toBeCloseTo(
      before * (1 + content.config.archiveBonusPerDocument),
    );
  });
});
