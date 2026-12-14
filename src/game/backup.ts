import { parseSave, SAVE_VERSION, serializeState } from "./save";
import type { GameContent, GameState } from "./types";

async function checksum(payload: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function exportBackup(state: GameState, now: number) {
  const payload = serializeState(state, now);
  return JSON.stringify({ format: "ARC-1", payload, sha256: await checksum(payload) });
}

export async function readBackup(raw: string, content: GameContent, now: number) {
  const file = JSON.parse(raw);
  if (file?.format !== "ARC-1" || typeof file.payload !== "string" ||
      file.sha256 !== await checksum(file.payload)) throw Error("잘못된 백업 파일");
  const { savedAt, version, state } = JSON.parse(file.payload);
  if (version !== SAVE_VERSION || !Number.isSafeInteger(savedAt) || savedAt <= 0 ||
      savedAt > now || !state || !Array.isArray(state.upgrades) ||
      !Array.isArray(state.previousUpgrades) || !state.discovered ||
      !Number.isFinite(state.resource) || !Number.isFinite(state.totalProduced)) {
    throw Error("지원하지 않는 저장 형식 또는 시각");
  }
  const result = parseSave(file.payload, content, now);
  if (!result.ok) throw Error(result.reason);
  return result;
}
