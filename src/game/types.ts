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
  clicks?: number;
  facilities?: Record<string, number>;
}

export interface FacilityDef {
  id: string;
  name: string;
  description: string;
  baseCost: number;
  costMultiplier: number;
  baseProduction: number;
}

export type UpgradeEffect =
  | { type: "clickMultiplier"; value: number }
  | { type: "autoMultiplier"; value: number }
  | { type: "facilityMultiplier"; facilityId: string; value: number };

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  cost: number;
  effect: UpgradeEffect;
  requires?: Requirement;
}

export interface DocumentDef {
  id: string;
  category: CategoryId;
  rarity: RarityId;
  title: string;
  text: string;
  /** 같은 희귀도 안에서의 상대 가중치. 생략하면 1입니다. */
  weight?: number;
  requires?: Requirement;
}

export interface GameConfig {
  resource: { name: string; unit: string };
  clickBaseValue: number;
  documentThreshold: number;
  documentCooldownMs: number;
  archiveBonusPerDocument: number;
  autosaveIntervalMs: number;
  tickIntervalMs: number;
  maxTickSeconds: number;
  feedLimit: number;
  rarities: Record<RarityId, { label: string; weight: number }>;
  categories: Record<CategoryId, string>;
}

export interface GameContent {
  config: GameConfig;
  facilities: FacilityDef[];
  upgrades: UpgradeDef[];
  documents: DocumentDef[];
}

export interface DiscoveryRecord {
  /** 최초 발견 시각 (Unix ms) */
  firstSeenAt: number;
  lastSeenAt: number;
  count: number;
}

/** 저장되는 실제 게임 상태. 연출용 표시 상태는 여기에 넣지 않습니다. */
export interface GameState {
  resource: number;
  totalProduced: number;
  clicks: number;
  playTimeSeconds: number;
  documentsIssued: number;
  documentProgress: number;
  lastDocumentAt: number;
  facilities: Record<string, number>;
  upgrades: string[];
  discovered: Record<string, DiscoveryRecord>;
  createdAt: number;
}
