import config from "../data/config.json";
import facilities from "../data/facilities.json";
import upgrades from "../data/upgrades.json";
import documents from "../data/documents.json";
import ticker from "../data/ticker.json";
import status from "../data/status.json";
import type {
  DocumentDef,
  FacilityDef,
  GameConfig,
  GameContent,
  StatusLineDef,
  TickerLineDef,
  UpgradeDef,
} from "./types";

/** 게임 데이터(JSON)를 한곳에서 불러옵니다. 내용 추가는 src/data 폴더에서 합니다. */
export const content: GameContent = {
  config: config as GameConfig,
  facilities: facilities as FacilityDef[],
  upgrades: upgrades as UpgradeDef[],
  documents: documents as DocumentDef[],
  ticker: ticker as TickerLineDef[],
  status: status as StatusLineDef[],
};
