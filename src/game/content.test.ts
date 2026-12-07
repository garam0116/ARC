import { describe, expect, it } from "vitest";
import { content } from "./content";

const facilityIds = new Set(content.facilities.map((f) => f.id));

function expectUnique(ids: string[]): void {
  expect(new Set(ids).size).toBe(ids.length);
}

describe("게임 데이터 검사", () => {
  it("ID가 중복되지 않는다", () => {
    expectUnique(content.facilities.map((f) => f.id));
    expectUnique(content.upgrades.map((u) => u.id));
    expectUnique(content.documents.map((d) => d.id));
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
    const requirements = [...content.upgrades, ...content.documents].map((x) => x.requires);
    for (const requirement of requirements) {
      for (const id of Object.keys(requirement?.facilities ?? {})) {
        expect(facilityIds.has(id), id).toBe(true);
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
});
