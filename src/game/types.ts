export type RarityId = "common" | "uncommon" | "rare" | "special" | "anomalous";

export type CategoryId =
  | "administrative"
  | "observation"
  | "statistics"
  | "correction"
  | "security"
  | "special"
  | "system"
  | "anomalous";

/** 업그레이드·문서가 등장하기 위한 조건. 모든 항목을 만족해야 합니다. */
export interface Requirement {
  totalProduced?: number;
  document?: string;
  facilities?: Record<string, number>;
  /** 모두 시행 중이어야 하는 개선안 ID 목록 */
  upgrades?: string[];
}

/** 조건부로 나타났다가 진행이 쌓이면 사라지는 텍스트의 공통 속성 */
export interface Conditional {
  requires?: Requirement;
  /** 이 조건을 모두 만족하면 더 이상 나오지 않습니다(오래된 초기 텍스트 정리용). */
  expires?: Requirement;
}

export interface FacilityMilestone {
  /** 보유 수가 이 수를 처음 넘거나 도달한 순간 업무 로그에 한 번 출력됩니다. */
  count: number;
  text: string;
}

export interface FacilityDef {
  id: string;
  name: string;
  description: string;
  unlockAt?: number;
  baseCost: number;
  costMultiplier: number;
  baseProduction: number;
  milestones?: FacilityMilestone[];
}

export type UpgradeEffect =
  | { type: "copyMultiplier"; value: number }
  | { type: "autoMultiplier"; value: number }
  | { type: "facilityMultiplier"; facilityId: string; value: number };

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  cost: number;
  effect: UpgradeEffect;
  /** 시행 시 업무 로그에 출력되는 문구 */
  announcement: string;
  requires?: Requirement;
}

export interface DocumentDef extends Conditional {
  id: string;
  category: CategoryId;
  rarity: RarityId;
  title: string;
  text: string;
  /** 같은 희귀도 안에서의 상대 가중치. 생략하면 1입니다. */
  weight?: number;
  officeNote?: string;
}

/** 전광판에 흘러가는 짧은 안내 문구. 수집 대상이 아닙니다. */
export interface TickerLineDef extends Conditional {
  id: string;
  text: string;
}

/**
 * 업무 현황판의 고정 문구. {totalProduced}, {facility.<시설ID>}, {rate.<시설ID>} 같은
 * 자리표시자는 현재 수치로 바뀝니다. 사용 가능한 이름은 logic.ts의 getStatusValues를 참고합니다.
 */
export interface StatusLineDef extends Conditional {
  id: string;
  text: string;
}

export interface GameConfig {
  resource: { name: string; unit: string };
  baseCopyRate: number;
  copySharePerLevel: number;
  documentThreshold: number;
  /** 문서가 1부 편철될 때마다 다음 편철 기준치에 곱해지는 배율 */
  documentThresholdGrowth: number;
  documentMaxSeconds: number;
  documentCooldownMs: number;
  /** 이미 발견한 문서의 출현 가중치 배율(0~1). 낮을수록 중복이 줄어듭니다. */
  discoveredWeightMultiplier: number;
  archiveBonusPerDocument: number;
  autosaveIntervalMs: number;
  tickIntervalMs: number;
  feedLimit: number;
  /** 전광판에 밀려 있는 문구가 이보다 많으면 오래된 것부터 버립니다. */
  tickerQueueLimit: number;
  /** 전광판 글자가 1초에 이동하는 거리(px) */
  tickerSpeedPxPerSecond: number;
  rarities: Record<RarityId, { label: string; weight: number }>;
  categories: Record<CategoryId, string>;
}

export interface GameContent {
  config: GameConfig;
  facilities: FacilityDef[];
  upgrades: UpgradeDef[];
  documents: DocumentDef[];
  ticker: TickerLineDef[];
  status: StatusLineDef[];
}

export interface DiscoveryRecord {
  unread?: boolean;
  favorite?: boolean;
  inReport?: boolean;
  /** 최초 발견 시각 (Unix ms) */
  firstSeenAt: number;
  lastSeenAt: number;
  count: number;
}

/** 저장되는 실제 게임 상태. 연출용 표시 상태는 여기에 넣지 않습니다. */
export interface GameState {
  reforms: number;
  credits: number;
  research: Record<string, number>;
  resource: number;
  totalProduced: number;
  clicks: number;
  playTimeSeconds: number;
  documentsIssued: number;
  documentProgress: number;
  lastDocumentAt: number;
  facilities: Record<string, number>;
  upgrades: string[];
  previousUpgrades: string[];
  permits: string[];
  discovered: Record<string, DiscoveryRecord>;
  createdAt: number;
}
