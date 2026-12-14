import { describe, expect, it } from "vitest";
import { content } from "./content";
import {
  buyFacility,
  buyUpgrade,
  clickProduce,
  getClickValue,
  getDocumentThreshold,
  getEligibleDocuments,
  getFacilityCost,
  crossedMilestones,
  getProductionPerSecond,
  getStatusLines,
  pickDocument,
  pickTickerLine,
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
    const first = produce(state, content, getDocumentThreshold(state, content), 10_000, fixedRng)!;
    const second = produce(state, content, getDocumentThreshold(state, content), 20_000, fixedRng)!;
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
    expect(produce(state, content, getDocumentThreshold(state, content), 10_000, fixedRng)).not.toBeNull();
    const threshold = getDocumentThreshold(state, content);
    expect(produce(state, content, threshold * 100, 10_001, fixedRng)).toBeNull();
    expect(state.documentProgress).toBe(threshold);
  });

  it("문서가 편철될수록 다음 편철 기준치가 늘어난다", () => {
    const state = createInitialState(content, 0);
    const first = getDocumentThreshold(state, content);
    expect(first).toBe(content.config.documentThreshold);
    produce(state, content, first, 10_000, fixedRng);
    expect(getDocumentThreshold(state, content)).toBeGreaterThan(first);
  });

  it("이미 발견한 문서는 덜 뽑혀 중복이 줄어든다", () => {
    const state = createInitialState(content, 0);
    const [firstDoc] = getEligibleDocuments(state, content);
    const firstWeight = content.config.rarities[firstDoc.rarity].weight * (firstDoc.weight ?? 1);
    const total = getEligibleDocuments(state, content).reduce(
      (sum, d) => sum + content.config.rarities[d.rarity].weight * (d.weight ?? 1),
      0,
    );
    // 미발견 상태에서는 첫 문서 가중치 구간 안쪽을 가리키는 난수
    const rng = () => (firstWeight * 0.5) / total;
    expect(pickDocument(state, content, rng)!.id).toBe(firstDoc.id);
    state.discovered[firstDoc.id] = { firstSeenAt: 0, lastSeenAt: 0, count: 1 };
    expect(pickDocument(state, content, rng)!.id).not.toBe(firstDoc.id);
  });

  it("사라질 조건에 도달한 문서는 이미 발견했을 때만 빠지고, 개선안 조건 문서가 새로 열린다", () => {
    const state = createInitialState(content, 0);
    const ids = () => getEligibleDocuments(state, content).map((d) => d.id);
    expect(ids()).toContain("admin_002");
    expect(ids()).not.toContain("admin_008");

    state.upgrades.push("standard_form_revision");
    expect(ids()).toContain("admin_002");
    expect(ids()).toContain("admin_008");

    state.discovered.admin_002 = { firstSeenAt: 0, lastSeenAt: 0, count: 1 };
    expect(ids()).not.toContain("admin_002");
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

describe("전광판·업무 현황·이정표 문구", () => {
  it("전광판 문구는 진행에 따라 열리고 오래된 문구는 사라진다", () => {
    const state = createInitialState(content, 0);
    const activeIds = () =>
      Array.from({ length: 100 }, (_, i) => pickTickerLine(state, content, () => i / 100)?.id);
    expect(activeIds()).toContain("tick_solo");
    expect(activeIds()).not.toContain("tick_desk_assign");

    state.facilities.handwriting_desk = 1;
    expect(activeIds()).not.toContain("tick_solo");
    expect(activeIds()).toContain("tick_desk_assign");
  });

  it("전광판은 직전 문구를 바로 반복하지 않는다", () => {
    const state = createInitialState(content, 0);
    const first = pickTickerLine(state, content, fixedRng)!;
    expect(pickTickerLine(state, content, fixedRng, first.id)!.id).not.toBe(first.id);
  });

  it("업무 현황판은 고정 문구에 현재 수치를 채워 넣는다", () => {
    const state = createInitialState(content, 0);
    state.clicks = 7;
    const initial = getStatusLines(state, content);
    expect(initial.some((line) => line.includes("직접 작성 7회"))).toBe(true);
    expect(initial.join("\n")).not.toMatch(/[{}]/);

    state.facilities.handwriting_desk = 3;
    const later = getStatusLines(state, content);
    expect(later.some((line) => line.includes("직접 작성"))).toBe(false);
    expect(later.some((line) => line.includes("수기 기록대 3대"))).toBe(true);
  });

  it("묶음 구매로 통과한 이정표를 빠짐없이 한 번씩 알린다", () => {
    expect(crossedMilestones(desk, 0, 25)).toHaveLength(3);
    expect(crossedMilestones(desk, 1, 2)).toEqual([]);
    expect(crossedMilestones(desk, 1, 11)).toEqual([desk.milestones![1].text]);
  });
});
