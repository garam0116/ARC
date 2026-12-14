import { researchMultiplier } from "./reform";
import { bonus } from "./clearance";
import type {
  Conditional,
  DocumentDef,
  FacilityDef,
  GameContent,
  GameState,
  Requirement,
  TickerLineDef,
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
  if (requirement.document && !state.discovered[requirement.document]) return false;
  if (requirement.totalProduced !== undefined && state.totalProduced < requirement.totalProduced) {
    return false;
  }
  for (const [facilityId, count] of Object.entries(requirement.facilities ?? {})) {
    if ((state.facilities[facilityId] ?? 0) < count) return false;
  }
  for (const upgradeId of requirement.upgrades ?? []) {
    if (!state.upgrades.includes(upgradeId)) return false;
  }
  return true;
}

/** 등장 조건을 만족했고, 아직 사라질 조건(expires)에 도달하지 않았는지 */
export function isActive(state: GameState, item: Conditional): boolean {
  if (!meetsRequirement(state, item.requires)) return false;
  return !(item.expires && meetsRequirement(state, item.expires));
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
  return 1 + discoveredCount * (content.config.archiveBonusPerDocument + bonus(state, "preservation"));
}

function getBaseCopyRate(state: GameState, content: GameContent): number {
  let multiplier = 1 + bonus(state, "production");
  for (const upgrade of purchasedUpgrades(state, content)) {
    if (upgrade.effect.type === "copyMultiplier") multiplier *= upgrade.effect.value;
  }
  return researchMultiplier(state, "manual") * content.config.baseCopyRate * multiplier * getArchiveMultiplier(state, content);
}

/** 해당 시설 전체(보유 수량 모두)가 1초에 생산하는 양 */
export function getFacilityProduction(
  state: GameState,
  content: GameContent,
  facility: FacilityDef,
  owned = state.facilities[facility.id] ?? 0,
): number {
  let multiplier = 1 + bonus(state, "production");
  for (const upgrade of purchasedUpgrades(state, content)) {
    const effect = upgrade.effect;
    if (effect.type === "autoMultiplier") multiplier *= effect.value;
    if (effect.type === "facilityMultiplier" && effect.facilityId === facility.id) {
      multiplier *= effect.value;
    }
  }
  return researchMultiplier(state, "network") * owned * (1 + bonus(state, "automation")) * facility.baseProduction * multiplier * getArchiveMultiplier(state, content);
}

function facilityRate(state: GameState, content: GameContent): number {
  return content.facilities.reduce(
    (sum, facility) => sum + getFacilityProduction(state, content, facility),
    0,
  );
}

export function copyShare(state: GameState, content: GameContent): number {
  return (state.research.manual ?? 0) * content.config.copySharePerLevel;
}

// 추가 필사는 시설 원본에만 적용해 필사본이 다시 복제되지 않게 한다.
export function getCopyRate(state: GameState, content: GameContent, facilities = facilityRate(state, content)): number {
  return getBaseCopyRate(state, content) + facilities * copyShare(state, content);
}

export function getProductionPerSecond(state: GameState, content: GameContent): number {
  const facilities = facilityRate(state, content);
  return facilities + getCopyRate(state, content, facilities);
}

/**
 * 지금 발행될 수 있는 문서. 사라질 조건(expires)에 도달한 문서는 이미 발견했을 때만 빠집니다.
 * 한 번도 못 본 문서가 영영 사라져 문서고를 채울 수 없게 되는 일을 막기 위해서입니다.
 */
export function getEligibleDocuments(state: GameState, content: GameContent): DocumentDef[] {
  return content.documents.filter((doc) => {
    if (!meetsRequirement(state, doc.requires)) return false;
    if (state.discovered[doc.id] && doc.expires) return !meetsRequirement(state, doc.expires);
    return true;
  });
}

/** 다음 문서가 편철되기까지 필요한 기록 수. 편철된 문서가 많을수록 늘어납니다. */
export function getDocumentThreshold(state: GameState, content: GameContent, production = getProductionPerSecond(state, content)): number {
  const { documentThreshold, documentThresholdGrowth } = content.config;
  const growth = documentThreshold * Math.pow(documentThresholdGrowth, state.documentsIssued);
  return Math.min(Math.ceil(growth), Math.max(1, Math.floor(production * content.config.documentMaxSeconds)));
}

export function pickDocument(
  state: GameState,
  content: GameContent,
  rng: Rng,
): DocumentDef | null {
  return documentDraw(state, content)(rng);
}

// 부재 중 조건과 발견 목록이 그대로라면 같은 추첨표를 재사용합니다.
export function documentDraw(state: GameState, content: GameContent) {
  const eligible = getEligibleDocuments(state, content);
  const { rarities, discoveredWeightMultiplier } = content.config;
  const weights = eligible.map(
    (doc) =>
      rarities[doc.rarity].weight *
      (doc.weight ?? 1) *
      (state.discovered[doc.id] ? discoveredWeightMultiplier : 1),
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  return (rng: Rng): DocumentDef | null => {
    if (total <= 0) return null;
    let roll = rng() * total;
    for (let i = 0; i < eligible.length; i++) {
      roll -= weights[i];
      if (roll < 0) return eligible[i];
    }
    return eligible[eligible.length - 1];
  };
}

export function recordDiscovery(state: GameState, document: DocumentDef, now: number): boolean {
  const existing = state.discovered[document.id];
  state.documentsIssued += 1;
  if (existing) {
    existing.count += 1;
    existing.lastSeenAt = now;
    return false;
  }
  state.discovered[document.id] = { firstSeenAt: now, lastSeenAt: now, count: 1, unread: true };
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
  documentThreshold = getDocumentThreshold(state, content),
  draw = pickDocument,
): DocumentEvent | null {
  if (!(amount > 0)) return null;
  state.resource += amount;
  state.totalProduced += amount;

  const { documentCooldownMs } = content.config;
  state.documentProgress = Math.min(state.documentProgress + amount, documentThreshold);
  if (state.documentProgress < documentThreshold) return null;
  if (now - state.lastDocumentAt < documentCooldownMs) return null;

  const document = draw(state, content, rng);
  if (!document) return null;
  state.documentProgress = 0;
  state.lastDocumentAt = now;
  return { document, isNew: recordDiscovery(state, document, now) };
}

export function tick(
  state: GameState,
  content: GameContent,
  seconds: number,
  now: number,
  rng: Rng,
): DocumentEvent | null {
  const elapsed = Math.max(seconds, 0);
  state.playTimeSeconds += elapsed;
  return produce(state, content, getProductionPerSecond(state, content) * elapsed, now, rng);
}

export type Quantity = 1 | 10 | "max";

export function quoteFacility(state: GameState, facility: FacilityDef, quantity: Quantity) {
  const owned = state.facilities[facility.id] ?? 0;
  let count = 0;
  let cost = 0;
  while (quantity === "max" || count < quantity) {
    const next = cost + getFacilityCost(facility, owned + count);
    if (quantity === "max" && (next > state.resource || !Number.isFinite(next))) break;
    cost = next;
    count++;
  }
  return { cost, count };
}

export function buyFacility(state: GameState, content: GameContent, facilityId: string, quantity: Quantity = 1): boolean {
  const facility = content.facilities.find((f) => f.id === facilityId);
  if (!facility || state.totalProduced < (facility.unlockAt ?? 0)) return false;
  const { count, cost } = quoteFacility(state, facility, quantity);
  if (!count || state.resource < cost) return false;
  state.resource -= cost;
  state.facilities[facilityId] = (state.facilities[facilityId] ?? 0) + count;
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

export function crossedMilestones(facility: FacilityDef, before: number, after: number): string[] {
  return (facility.milestones ?? [])
    .filter(m => before < m.count && m.count <= after)
    .map(m => m.text);
}

export function getActiveTickerLines(state: GameState, content: GameContent): TickerLineDef[] {
  return content.ticker.filter((line) => isActive(state, line));
}

export function pickTickerLine(
  state: GameState,
  content: GameContent,
  rng: Rng,
  excludeId?: string,
): TickerLineDef | null {
  const active = getActiveTickerLines(state, content);
  const pool = active.length > 1 ? active.filter((line) => line.id !== excludeId) : active;
  if (pool.length === 0) return null;
  return pool[Math.min(Math.floor(rng() * pool.length), pool.length - 1)];
}

/** 업무 현황판 자리표시자에 들어갈 현재 수치 */
export function getStatusValues(state: GameState, content: GameContent): Record<string, number> {
  const values: Record<string, number> = {
    resource: state.resource,
    totalProduced: state.totalProduced,
    perSecond: getProductionPerSecond(state, content),
    documentsIssued: state.documentsIssued,
    discovered: Object.keys(state.discovered).length,
    documentTotal: content.documents.length,
    archiveBonus: Math.round((getArchiveMultiplier(state, content) - 1) * 100),
    upgrades: state.upgrades.length,
  };
  for (const facility of content.facilities) {
    values[`facility.${facility.id}`] = state.facilities[facility.id] ?? 0;
    values[`rate.${facility.id}`] = getFacilityProduction(state, content, facility);
  }
  return values;
}

/** "{name}" 자리표시자를 값으로 바꿉니다. 모르는 이름은 그대로 둡니다. */
export function fillTemplate(
  template: string,
  values: Record<string, number>,
  format: (value: number) => string = String,
): string {
  return template.replace(/\{([\w.]+)\}/g, (match, name: string) =>
    name in values ? format(values[name]) : match,
  );
}

export function getStatusLines(
  state: GameState,
  content: GameContent,
  format?: (value: number) => string,
): string[] {
  const values = getStatusValues(state, content);
  return content.status
    .filter((line) => isActive(state, line))
    .map((line) => fillTemplate(line.text, values, format));
}
