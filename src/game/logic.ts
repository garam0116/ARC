import type {
  DocumentDef,
  FacilityDef,
  GameContent,
  GameState,
  Requirement,
  UpgradeDef,
} from "./types";

/** 0 이상 1 미만의 난수를 돌려주는 함수. 테스트에서는 고정값을 넣습니다. */
export type Rng = () => number;

export interface DocumentEvent {
  document: DocumentDef;
  isNew: boolean;
}

export function meetsRequirement(state: GameState, requirement?: Requirement): boolean {
  if (!requirement) return true;
  if (requirement.totalProduced !== undefined && state.totalProduced < requirement.totalProduced) {
    return false;
  }
  if (requirement.clicks !== undefined && state.clicks < requirement.clicks) return false;
  for (const [facilityId, count] of Object.entries(requirement.facilities ?? {})) {
    if ((state.facilities[facilityId] ?? 0) < count) return false;
  }
  return true;
}

export function getFacilityCost(facility: FacilityDef, owned: number): number {
  return Math.ceil(facility.baseCost * Math.pow(facility.costMultiplier, owned));
}

function purchasedUpgrades(state: GameState, content: GameContent): UpgradeDef[] {
  return content.upgrades.filter((upgrade) => state.upgrades.includes(upgrade.id));
}

/** 문서고 보너스: 발견한 문서 종류 수만큼 모든 생산량이 증가합니다. */
export function getArchiveMultiplier(state: GameState, content: GameContent): number {
  const discoveredCount = Object.keys(state.discovered).length;
  return 1 + discoveredCount * content.config.archiveBonusPerDocument;
}

export function getClickValue(state: GameState, content: GameContent): number {
  let multiplier = 1;
  for (const upgrade of purchasedUpgrades(state, content)) {
    if (upgrade.effect.type === "clickMultiplier") multiplier *= upgrade.effect.value;
  }
  return content.config.clickBaseValue * multiplier * getArchiveMultiplier(state, content);
}

/** 해당 시설 전체(보유 수량 모두)가 1초에 생산하는 양 */
export function getFacilityProduction(
  state: GameState,
  content: GameContent,
  facility: FacilityDef,
): number {
  const owned = state.facilities[facility.id] ?? 0;
  let multiplier = 1;
  for (const upgrade of purchasedUpgrades(state, content)) {
    const effect = upgrade.effect;
    if (effect.type === "autoMultiplier") multiplier *= effect.value;
    if (effect.type === "facilityMultiplier" && effect.facilityId === facility.id) {
      multiplier *= effect.value;
    }
  }
  return owned * facility.baseProduction * multiplier * getArchiveMultiplier(state, content);
}

export function getProductionPerSecond(state: GameState, content: GameContent): number {
  return content.facilities.reduce(
    (sum, facility) => sum + getFacilityProduction(state, content, facility),
    0,
  );
}

export function getEligibleDocuments(state: GameState, content: GameContent): DocumentDef[] {
  return content.documents.filter((doc) => meetsRequirement(state, doc.requires));
}

export function pickDocument(
  state: GameState,
  content: GameContent,
  rng: Rng,
): DocumentDef | null {
  const eligible = getEligibleDocuments(state, content);
  const weights = eligible.map(
    (doc) => content.config.rarities[doc.rarity].weight * (doc.weight ?? 1),
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;
  let roll = rng() * total;
  for (let i = 0; i < eligible.length; i++) {
    roll -= weights[i];
    if (roll < 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

export function recordDiscovery(state: GameState, document: DocumentDef, now: number): boolean {
  const existing = state.discovered[document.id];
  state.documentsIssued += 1;
  if (existing) {
    existing.count += 1;
    existing.lastSeenAt = now;
    return false;
  }
  state.discovered[document.id] = { firstSeenAt: now, lastSeenAt: now, count: 1 };
  return true;
}

/**
 * 기록을 생산합니다. 생산한 기록이 일정량 쌓이면 문서 1부가 발행됩니다.
 * 발행 간격에는 최소 대기 시간이 있으며, 대기 중 넘친 진행도는 버립니다.
 */
export function produce(
  state: GameState,
  content: GameContent,
  amount: number,
  now: number,
  rng: Rng,
): DocumentEvent | null {
  if (!(amount > 0)) return null;
  state.resource += amount;
  state.totalProduced += amount;

  const { documentThreshold, documentCooldownMs } = content.config;
  state.documentProgress = Math.min(state.documentProgress + amount, documentThreshold);
  if (state.documentProgress < documentThreshold) return null;
  if (now - state.lastDocumentAt < documentCooldownMs) return null;

  const document = pickDocument(state, content, rng);
  if (!document) return null;
  state.documentProgress = 0;
  state.lastDocumentAt = now;
  return { document, isNew: recordDiscovery(state, document, now) };
}

export function clickProduce(
  state: GameState,
  content: GameContent,
  now: number,
  rng: Rng,
): DocumentEvent | null {
  state.clicks += 1;
  return produce(state, content, getClickValue(state, content), now, rng);
}

export function tick(
  state: GameState,
  content: GameContent,
  seconds: number,
  now: number,
  rng: Rng,
): DocumentEvent | null {
  const elapsed = Math.min(Math.max(seconds, 0), content.config.maxTickSeconds);
  state.playTimeSeconds += elapsed;
  return produce(state, content, getProductionPerSecond(state, content) * elapsed, now, rng);
}

export function buyFacility(state: GameState, content: GameContent, facilityId: string): boolean {
  const facility = content.facilities.find((f) => f.id === facilityId);
  if (!facility) return false;
  const owned = state.facilities[facilityId] ?? 0;
  const cost = getFacilityCost(facility, owned);
  if (state.resource < cost) return false;
  state.resource -= cost;
  state.facilities[facilityId] = owned + 1;
  return true;
}

export function getAvailableUpgrades(state: GameState, content: GameContent): UpgradeDef[] {
  return content.upgrades.filter(
    (upgrade) => !state.upgrades.includes(upgrade.id) && meetsRequirement(state, upgrade.requires),
  );
}

export function buyUpgrade(state: GameState, content: GameContent, upgradeId: string): boolean {
  const upgrade = getAvailableUpgrades(state, content).find((u) => u.id === upgradeId);
  if (!upgrade || state.resource < upgrade.cost) return false;
  state.resource -= upgrade.cost;
  state.upgrades.push(upgrade.id);
  return true;
}
