import { exportBackup, readBackup } from "./backup";
import { describe, expect, it } from "vitest";
import { content } from "./content";
import { SAVE_KEY, watchSave, clearSave, loadGame, parseSave, saveGame, type KeyValueStorage } from "./save";
import { createInitialState } from "./state";

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

describe("저장과 불러오기", () => {
  it("저장한 상태를 그대로 복원한다", () => {
    const storage = memoryStorage();
    const state = createInitialState(content, 1000);
    state.resource = 123.5;
    state.totalProduced = 500;
    state.clicks = 42;
    state.facilities.handwriting_desk = 3;
    state.upgrades = ["standard_form_revision"];
    state.discovered.admin_001 = { firstSeenAt: 1000, lastSeenAt: 2000, count: 2 };
    expect(saveGame(storage, state, 3000)).toBe(true);

    const result = loadGame(storage, content, 4000);
    expect(result.status).toBe("loaded");
    expect(result.state).toEqual(state);
  });

  it("저장 데이터가 없으면 새 게임으로 시작한다", () => {
    expect(loadGame(memoryStorage(), content, 0).status).toBe("new");
  });

  it("손상된 저장 데이터는 백업한 뒤 새로 시작한다", () => {
    const storage = memoryStorage({ [SAVE_KEY]: "{broken" });
    const result = loadGame(storage, content, 777);
    expect(result.status).toBe("recovered");
    expect(storage.data[`${SAVE_KEY}-backup-777`]).toBe("{broken");
  });

  it("백업조차 할 수 없으면 저장을 막도록 unsafe 상태를 돌려준다", () => {
    const storage = memoryStorage({ [SAVE_KEY]: "{broken" });
    storage.setItem = () => {
      throw new Error("quota");
    };
    expect(loadGame(storage, content, 0).status).toBe("unsafe");
  });

  it("더 새로운 버전의 저장 데이터는 읽지 않는다", () => {
    const raw = JSON.stringify({ version: 999, state: {} });
    expect(parseSave(raw, content, 0).ok).toBe(false);
  });

  it("알 수 없는 항목과 잘못된 값은 버리고 기본값을 쓴다", () => {
    const raw = JSON.stringify({
      version: 1,
      state: {
        resource: -5,
        clicks: "many",
        facilities: { handwriting_desk: 2.7, unknown_facility: 9 },
        upgrades: ["standard_form_revision", "standard_form_revision", "missing"],
        discovered: { admin_001: { firstSeenAt: 10, lastSeenAt: 20, count: 1 }, ghost: {} },
      },
    });
    const parsed = parseSave(raw, content, 0);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state.resource).toBe(0);
    expect(parsed.state.clicks).toBe(0);
    expect(parsed.state.facilities).toEqual({
      handwriting_desk: 2,
      typing_room: 0,
      printing_department: 0,
      repository: 0,
      central_server: 0,
    });
    expect(parsed.state.upgrades).toEqual(["standard_form_revision"]);
    expect(Object.keys(parsed.state.discovered)).toEqual(["admin_001"]);
  });
});

it("다른 탭에서 개편한 뒤에는 이전 탭이 덮어쓰거나 초기화할 수 없다", () => {
  const shared = memoryStorage();
  let conflicts = 0;
  const stale = watchSave(shared, () => conflicts++);
  const state = loadGame(stale, content, 0).state;
  expect(saveGame(stale, state, 1)).toBe(true);
  const newer = { ...state, reforms: 1 };
  expect(saveGame(shared, newer, 2)).toBe(true);
  expect(saveGame(stale, state, 3)).toBe(false);
  expect(clearSave(stale)).toBe(false);
  expect(conflicts).toBe(2);
  expect(loadGame(shared, content, 4).state).toEqual(newer);
});

describe("파일 백업", () => {
  it("전체 문서와 연구, 직전 개선안을 새 저장소에 복원한다", async () => {
    const state = createInitialState(content, 1);
    state.research = { continuity: 1, manual: 2 };
    state.previousUpgrades = ["standard_form_revision"];
    state.upgrades = [...state.previousUpgrades];
    for (const doc of content.documents) {
      state.discovered[doc.id] = { firstSeenAt: 1, lastSeenAt: 2, count: 3, favorite: true, unread: true };
    }
    const restored = await readBackup(await exportBackup(state, 3), content, 4);
    const target = memoryStorage();
    expect(saveGame(target, restored.state, restored.savedAt)).toBe(true);
    expect(loadGame(target, content, 5)).toMatchObject({ status: "loaded", state, savedAt: 3 });
  });

  it("손상된 파일과 미래 시각의 백업은 거부한다", async () => {
    const raw = await exportBackup(createInitialState(content, 1), 3);
    await expect(readBackup(raw.replace("resource", "missing"), content, 4)).rejects.toThrow();
    await expect(readBackup(raw, content, 2)).rejects.toThrow();
    await expect(readBackup("{}", content, 4)).rejects.toThrow();
  });
});
