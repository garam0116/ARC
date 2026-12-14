import { research } from "./reform";
import { authorize } from "./clearance";
import { getDocumentThreshold } from "./logic";
import { createInitialState } from "./state";
import type { DiscoveryRecord, GameContent, GameState } from "./types";

export const SAVE_KEY = "arc-prototype-save";
/** 저장 형식이 바뀌면 숫자를 올리고 parseSave에 변환 규칙을 추가합니다. */
export const SAVE_VERSION = 5;

/** localStorage와 같은 모양의 저장소. 테스트에서는 가짜 저장소를 넣습니다. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type ParseResult = { ok: true; savedAt: number; state: GameState } | { ok: false; reason: string };

export type LoadResult =
  | { status: "new"; state: GameState }
  | { status: "loaded"; savedAt: number; state: GameState }
  /** 저장 데이터를 읽지 못해 원본을 백업 키에 복사한 뒤 새로 시작함 */
  | { status: "recovered"; state: GameState; reason: string; backupKey: string }
  /** 저장 데이터를 읽지도, 백업하지도 못함. 덮어쓰지 않도록 자동 저장을 꺼야 함 */
  | { status: "unsafe"; state: GameState; reason: string };

export function serializeState(state: GameState, now: number): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: now, state });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegative(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** 저장 문자열을 검사해 게임 상태로 바꿉니다. 모르는 항목은 버리고 빠진 항목은 기본값을 씁니다. */
export function parseSave(raw: string, content: GameContent, now: number): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "저장 데이터 형식이 올바르지 않습니다." };
  }
  if (!isRecord(data) || !isRecord(data.state)) {
    return { ok: false, reason: "저장 데이터 구조를 알 수 없습니다." };
  }
  if (typeof data.version !== "number" || data.version > SAVE_VERSION || data.version < 1) {
    return { ok: false, reason: `지원하지 않는 저장 버전입니다: ${String(data.version)}` };
  }

  const saved = data.state;
  const state = createInitialState(content, now);
  state.resource = nonNegative(saved.resource, 0);
  state.totalProduced = Math.max(nonNegative(saved.totalProduced, 0), state.resource);
  state.clicks = Math.floor(nonNegative(saved.clicks, 0));
  state.playTimeSeconds = nonNegative(saved.playTimeSeconds, 0);
  state.documentsIssued = Math.floor(nonNegative(saved.documentsIssued, 0));
  state.lastDocumentAt = Math.min(nonNegative(saved.lastDocumentAt, 0), now);
  state.createdAt = nonNegative(saved.createdAt, now);

  if (isRecord(saved.facilities)) {
    for (const facility of content.facilities) {
      state.facilities[facility.id] = Math.floor(nonNegative(saved.facilities[facility.id], 0));
    }
  }

  const knownUpgrades = new Set(content.upgrades.map((u) => u.id));
  for (const key of ["upgrades", "previousUpgrades"] as const) {
    if (key === "previousUpgrades" && data.version < 5) continue;
    const ids = saved[key];
    if (!Array.isArray(ids)) continue;
    state[key] = [...new Set(ids)].filter(
      (id): id is string => typeof id === "string" && knownUpgrades.has(id),
    );
  }

  if (isRecord(saved.discovered)) {
    const known = new Set(content.documents.map((d) => d.id));
    for (const [id, record] of Object.entries(saved.discovered)) {
      if (!known.has(id) || !isRecord(record)) continue;
      const count = Math.floor(nonNegative(record.count, 0));
      if (count < 1) continue;
      const firstSeenAt = nonNegative(record.firstSeenAt, now);
      const entry: DiscoveryRecord = {
        firstSeenAt,
        lastSeenAt: Math.max(nonNegative(record.lastSeenAt, firstSeenAt), firstSeenAt),
        count,
      };
      if (data.version >= 4) {
        for (const key of ["unread", "favorite", "inReport"] as const) {
          if (record[key] === true) entry[key] = true;
        }
      }
      state.discovered[id] = entry;
    }
  }

  if (data.version >= 3) {
    state.reforms = Math.floor(nonNegative(saved.reforms, 0));
    state.credits = Math.floor(nonNegative(saved.credits, 0));
    if (isRecord(saved.research)) {
      for (const { id, maxLevel } of research) {
        if (id === "continuity" && data.version < 5) continue;
        const level = Math.floor(nonNegative(saved.research[id], 0));
        if (level) state.research[id] = Math.min(level, maxLevel ?? Infinity);
      }
    }
  }
  if (data.version >= 2 && Array.isArray(saved.permits)) {
    for (const id of saved.permits) {
      if (typeof id === "string") authorize(state, id);
    }
  }
  state.documentProgress = Math.min(
    nonNegative(saved.documentProgress, 0),
    getDocumentThreshold(state, content),
  );
  const savedAt = nonNegative(data.savedAt, now);
  return { ok: true, state, savedAt: savedAt > 0 ? Math.min(now, savedAt) : now };
}

export function loadGame(storage: KeyValueStorage, content: GameContent, now: number): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return {
      status: "unsafe",
      state: createInitialState(content, now),
      reason: "브라우저 저장소에 접근할 수 없습니다.",
    };
  }
  if (raw === null) return { status: "new", state: createInitialState(content, now) };

  const parsed = parseSave(raw, content, now);
  if (parsed.ok) return { status: "loaded", state: parsed.state, savedAt: parsed.savedAt };

  const backupKey = `${SAVE_KEY}-backup-${now}`;
  try {
    storage.setItem(backupKey, raw);
  } catch {
    return { status: "unsafe", state: createInitialState(content, now), reason: parsed.reason };
  }
  return { status: "recovered", state: createInitialState(content, now), reason: parsed.reason, backupKey };
}

export function saveGame(storage: KeyValueStorage, state: GameState, now: number): boolean {
  try {
    storage.setItem(SAVE_KEY, serializeState(state, now));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage: KeyValueStorage): boolean {
  try {
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 다른 탭이 마지막으로 읽은 저장본을 변경했으면 덮어쓰기와 삭제를 중단한다. */
export function watchSave(storage: KeyValueStorage, onConflict: () => void): KeyValueStorage {
  let snapshot: string | null = null;
  function check(key: string): void {
    if (key === SAVE_KEY && storage.getItem(key) !== snapshot) {
      onConflict();
      throw new Error("Save changed in another tab");
    }
  }
  return {
    getItem(key) {
      const value = storage.getItem(key);
      if (key === SAVE_KEY) snapshot = value;
      return value;
    },
    setItem(key, value) {
      check(key);
      storage.setItem(key, value);
      if (key === SAVE_KEY) snapshot = value;
    },
    removeItem(key) {
      check(key);
      storage.removeItem(key);
      if (key === SAVE_KEY) snapshot = null;
    },
  };
}
