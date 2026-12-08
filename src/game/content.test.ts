import { describe, expect, it } from "vitest";
import { content } from "./content";
import { getStatusValues } from "./logic";
import { createInitialState } from "./state";

const facilityIds = new Set(content.facilities.map((f) => f.id));
const upgradeIds = new Set(content.upgrades.map((u) => u.id));
const conditionalItems = [...content.documents, ...content.ticker, ...content.status];

function expectUnique(ids: string[]): void {
  expect(new Set(ids).size).toBe(ids.length);
}

describe("게임 데이터 검사", () => {
  it("ID가 중복되지 않는다", () => {
    expectUnique(content.facilities.map((f) => f.id));
    expectUnique(content.upgrades.map((u) => u.id));
    expectUnique(content.documents.map((d) => d.id));
    expectUnique(content.ticker.map((t) => t.id));
    expectUnique(content.status.map((s) => s.id));
  });

  it("문서의 분류와 희귀도가 설정에 정의되어 있다", () => {
    for (const doc of content.documents) {
      expect(content.config.categories[doc.category], doc.id).toBeDefined();
      expect(content.config.rarities[doc.rarity], doc.id).toBeDefined();
      expect(doc.title.trim(), doc.id).not.toBe("");
      expect(doc.text.trim(), doc.id).not.toBe("");
    }
  });

  it("조건과 효과가 존재하는 시설만 참조한다", () => {
    const requirements = [
      ...content.upgrades.map((x) => x.requires),
      ...conditionalItems.flatMap((x) => [x.requires, x.expires]),
    ];
    for (const requirement of requirements) {
      for (const id of Object.keys(requirement?.facilities ?? {})) {
        expect(facilityIds.has(id), id).toBe(true);
      }
      for (const id of requirement?.upgrades ?? []) {
        expect(upgradeIds.has(id), id).toBe(true);
      }
    }
    for (const upgrade of content.upgrades) {
      if (upgrade.effect.type === "facilityMultiplier") {
        expect(facilityIds.has(upgrade.effect.facilityId), upgrade.id).toBe(true);
      }
    }
  });

  it("처음부터 등장 가능한 문서는 모두 이상 기록이 아니다", () => {
    const initial = content.documents.filter((d) => !d.requires);
    expect(initial.length).toBeGreaterThan(0);
    expect(initial.every((d) => d.rarity !== "anomalous")).toBe(true);
  });

  it("사라질 조건(expires)은 비어 있지 않다", () => {
    for (const item of conditionalItems) {
      if (item.expires) expect(Object.keys(item.expires).length, item.id).toBeGreaterThan(0);
    }
  });

  it("개선안 시행 문구, 시설 이정표, 전광판 문구가 비어 있지 않다", () => {
    for (const upgrade of content.upgrades) expect(upgrade.announcement.trim(), upgrade.id).not.toBe("");
    for (const facility of content.facilities) {
      for (const milestone of facility.milestones ?? []) {
        expect(milestone.text.trim(), facility.id).not.toBe("");
      }
    }
    for (const line of content.ticker) expect(line.text.trim(), line.id).not.toBe("");
  });

  it("업무 현황판 문구의 자리표시자는 모두 알려진 이름이다", () => {
    const known = new Set(Object.keys(getStatusValues(createInitialState(content, 0), content)));
    for (const line of content.status) {
      for (const [, name] of line.text.matchAll(/\{([\w.]+)\}/g)) {
        expect(known.has(name), `${line.id}: ${name}`).toBe(true);
      }
    }
  });
});
