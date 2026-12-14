import { paginate } from "./ui/pages";
import { reform, research, reward, study, threshold } from "./game/reform";
import { authorize, bonus, earnedPoints, permits, points, ranks } from "./game/clearance";
import { settle } from "./game/offline";
import "./style.css";
import { content } from "./game/content";
import {
  buyFacility,
  buyUpgrade,
  crossedMilestones,
  copyShare,
  getArchiveMultiplier,
  meetsRequirement,
  getAvailableUpgrades,
  getCopyRate,
  getDocumentThreshold,
  quoteFacility,
  type Quantity,
  getFacilityProduction,
  getProductionPerSecond,
  getStatusLines,
  pickTickerLine,
  tick,
  type DocumentEvent,
} from "./game/logic";
import { exportBackup, readBackup } from "./game/backup";
import { clearSave, loadGame, saveGame, watchSave, type KeyValueStorage } from "./game/save";
import { createInitialState } from "./game/state";
import type { CategoryId, DocumentDef, RarityId } from "./game/types";
import { formatDateTime, formatDuration, formatNumber, formatTime } from "./ui/format";

const { config } = content;
const unit = config.resource.unit;

function $(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`화면 요소를 찾을 수 없습니다: #${id}`);
  return element;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// ---------- 불러오기 ----------

/** 일부 브라우저 설정에서는 localStorage 접근 자체가 막혀 있습니다. 그때는 모든 저장 시도가 실패하도록 합니다. */
function getStorage(): KeyValueStorage {
  try {
    return window.localStorage;
  } catch {
    const blocked = (): never => {
      throw new Error("storage blocked");
    };
    return { getItem: blocked, setItem: blocked, removeItem: blocked };
  }
}

const storage = watchSave(getStorage(), () => {
  savingEnabled = false;
  $("warning").hidden = false;
  $("warning").textContent = "다른 탭의 진행을 보호하기 위해 이 탭의 저장을 중지했습니다. 다른 탭을 닫고 새로고침하십시오.";
});
let lastTickAt = Date.now();
const loadResult = loadGame(storage, content, lastTickAt);
let state = loadResult.state;
/** 저장 데이터를 안전하게 백업하지 못했다면 기존 데이터를 덮어쓰지 않도록 저장을 멈춥니다. */
let savingEnabled = loadResult.status !== "unsafe";

// ---------- 피드 ----------

const feed = $("feed");

function pushFeed(item: HTMLLIElement): void {
  feed.prepend(item);
  while (feed.children.length > config.feedLimit) feed.lastElementChild?.remove();
}

type Tone = "normal" | "warn" | "notice";

function pushSystemMessage(message: string, tone: Tone = "normal"): HTMLLIElement {
  const item = el("li", `feed-item system ${tone === "normal" ? "" : tone}`);
  item.append(el("span", "feed-time", formatTime(Date.now())), el("span", "", message));
  pushFeed(item);
  return item;
}

function openInArchive(documentId: string): void {
  archiveFilter.value = "all";
  archiveView.value = "recent";
  archiveSearch.value = "";
  showTab("archive");
  readDocument(documentId);
}

function rarityLabel(doc: DocumentDef): string {
  return config.rarities[doc.rarity].label;
}

function categoryLabel(category: CategoryId): string {
  return config.categories[category];
}

const notices: DocumentDef[] = [];
const notice = $("notice");
const handover = $("handover") as HTMLDialogElement;
let dismissTimer: number | undefined;

function scheduleDismiss(): void {
  window.clearTimeout(dismissTimer);
  if (notice.hidden || document.hidden || notice.matches(":hover, :focus-within")) return;
  dismissTimer = window.setTimeout(dismissNotice, 7000);
}

function showNotice(restart = true): void {
  if (restart) window.clearTimeout(dismissTimer);
  const doc = notices[0];
  notice.hidden = !doc || handover.open || document.hidden;
  if (notice.hidden) return;
  $("open-doc").textContent = doc.title + " ↗";
  $("open-doc").title = `${categoryLabel(doc.category)} · ${rarityLabel(doc)} · 문서고에서 읽기`;
  $("dismiss").textContent = notices.length > 1 ? `다음 (${notices.length - 1})` : "닫기";
  $("dismiss-all").hidden = notices.length < 2;
  if (restart) scheduleDismiss();
}

function dismissNotice(): void {
  notices.shift();
  showNotice();
}

function queueNotice(doc: DocumentDef): void {
  notices.push(doc);
  showNotice(notices.length === 1);
}

$("open-doc").onclick = () => {
  openInArchive(notices[0].id);
  dismissNotice();
};
$("dismiss").onclick = dismissNotice;
$("dismiss-all").onclick = () => {
  notices.length = 0;
  showNotice();
};
notice.addEventListener("focusin", () => window.clearTimeout(dismissTimer));
notice.onmouseenter = () => window.clearTimeout(dismissTimer);
notice.onmouseleave = scheduleDismiss;
notice.addEventListener("focusout", () => queueMicrotask(scheduleDismiss));
handover.onclose = () => showNotice();

function pushDocument(event: DocumentEvent): void {
  const { document: doc, isNew } = event;
  const item = el("li", `feed-item doc rarity-${doc.rarity}${isNew ? " is-new" : ""}`);
  const head = el("div", "feed-head");
  head.append(el("span", "feed-time", formatTime(Date.now())));
  head.append(el("span", "tag", categoryLabel(doc.category)));
  head.append(el("span", `tag rarity rarity-${doc.rarity}`, rarityLabel(doc)));
  if (isNew) head.append(el("span", "tag new", "신규 편철"));
  head.append(el("strong", "", doc.title));
  item.append(head, el("p", "feed-text", doc.text));
  if (isNew) item.append(el("p", "feed-note", `문서고 등재 — 전체 생산량 +${archiveBonusPercent()}%`));
  item.addEventListener("click", () => openInArchive(doc.id));
  pushFeed(item);
}

function archiveBonusPercent(): number {
  return Math.round((config.archiveBonusPerDocument + bonus(state, "preservation")) * 100);
}

/**
 * 일반 문서와 이미 본 문서는 전광판으로 흘려보내고, 업무 로그에는 새로 등재된 사실만 한 줄 남깁니다.
 * 처음 발견한 비일반 이상 등급 문서만 업무 로그에 본문까지 표시합니다.
 */
function handleDocument(event: DocumentEvent | null): void {
  if (!event) return;
  const { document: doc, isNew } = event;
  if (isNew) {
    archiveDirty = true;
    queueNotice(doc);
    save("auto");
  }
  if (isNew && doc.rarity !== "common") {
    pushDocument(event);
    return;
  }
  enqueueTicker({
    text: `[${categoryLabel(doc.category)}] ${doc.title} — ${doc.text}`,
    documentId: doc.id,
    rarity: doc.rarity,
  });
  if (isNew) {
    const item = pushSystemMessage(
      `신규 편철 · ${doc.title} (${categoryLabel(doc.category)}) — 문서고 등재, 전체 생산량 +${archiveBonusPercent()}%`,
      "notice",
    );
    item.classList.add("clickable");
    item.addEventListener("click", () => openInArchive(doc.id));
  }
}

// ---------- 전광판 ----------

interface TickerItem {
  text: string;
  documentId?: string;
  rarity?: RarityId;
}

const ticker = $("ticker");
const tickerText = $("ticker-text");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const tickerQueue: TickerItem[] = [];
let tickerCurrent: TickerItem | null = null;
let tickerAnimation: Animation | null = null;
let tickerTimer: number | undefined;
let lastTickerLineId: string | undefined;

function enqueueTicker(item: TickerItem): void {
  tickerQueue.push(item);
  while (tickerQueue.length > config.tickerQueueLimit) tickerQueue.shift();
}

function nextTickerItem(): TickerItem | null {
  const queued = tickerQueue.shift();
  if (queued) return queued;
  const line = pickTickerLine(state, content, Math.random, lastTickerLineId);
  if (!line) return null;
  lastTickerLineId = line.id;
  return { text: line.text };
}

function showNextTicker(): void {
  tickerAnimation?.cancel();
  tickerAnimation = null;
  window.clearTimeout(tickerTimer);
  tickerCurrent = nextTickerItem();
  tickerText.textContent = tickerCurrent?.text ?? "";
  tickerText.className = `ticker-text${tickerCurrent?.rarity ? ` rarity-${tickerCurrent.rarity}` : ""}`;
  ticker.classList.toggle("clickable", Boolean(tickerCurrent?.documentId));
  if (!tickerCurrent) {
    tickerTimer = window.setTimeout(showNextTicker, 3000);
    return;
  }
  if (reducedMotion.matches || typeof tickerText.animate !== "function") {
    tickerTimer = window.setTimeout(showNextTicker, Math.max(4000, tickerCurrent.text.length * 120));
    return;
  }
  const start = ticker.clientWidth;
  const end = -tickerText.scrollWidth;
  tickerAnimation = tickerText.animate(
    [{ transform: `translateX(${start}px)` }, { transform: `translateX(${end}px)` }],
    { duration: ((start - end) / config.tickerSpeedPxPerSecond) * 1000, easing: "linear" },
  );
  tickerAnimation.onfinish = showNextTicker;
}

ticker.addEventListener("click", () => {
  if (tickerCurrent?.documentId) openInArchive(tickerCurrent.documentId);
});

// ---------- 탭 ----------

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-tab]"));
const tabPanels = Array.from(document.querySelectorAll<HTMLElement>("[data-panel]"));

const workspace = $("workspace");
const archivePages = paginate($("archive-pages"), "문서고");
const compact = matchMedia("(max-width: 960px), (max-height: 560px)");

function showTab(name: string): void {
  workspace.hidden = name === "log" || name === "board" || name === "archive";
  for (const button of tabButtons) {
    button.setAttribute("aria-selected", String(button.dataset.tab === name));
  }
  for (const panel of tabPanels) {
    panel.hidden = panel.parentElement !== $("activity") && panel.dataset.panel !== name;
  }
  if (name === "archive") {
    listPage = 0;
    showDetail(false);
  } else {
    archivePages.fit();
    workspace.scrollTop = 0;
  }
}

function arrangePanels(): void {
  const active = tabButtons.find(button => button.getAttribute("aria-selected") === "true");
  for (const name of ["board", "log"]) {
    const button = tabButtons.find(button => button.dataset.tab === name)!;
    button.hidden = !compact.matches;
    const panel = tabPanels.find(panel => panel.dataset.panel === name)!;
    (compact.matches ? workspace.parentElement! : $("activity")).append(panel);
  }
  showTab(active?.hidden ? "facilities" : active?.dataset.tab ?? "facilities");
}
compact.addEventListener("change", arrangePanels);

for (const button of tabButtons) {
  button.addEventListener("click", () => showTab(button.dataset.tab ?? "facilities"));
}

// ---------- 메인 작업 영역 ----------

for (const node of document.querySelectorAll("[data-resource-name]")) {
  node.textContent = config.resource.name;
}

function renderWorkArea(): void {
  $("resource-amount").textContent = `${formatNumber(state.resource)}${unit}`;
  const rate = getProductionPerSecond(state, content);
  $("production-rate").textContent = `초당 ${formatNumber(rate, true)}${unit}`;
  $("copy-rate").textContent = `초당 ${formatNumber(getCopyRate(state, content), true)}${unit}`;
  const threshold = getDocumentThreshold(state, content, rate);
  const progress = Math.min(state.documentProgress / threshold, 1);
  $("doc-progress-bar").style.width = `${progress * 100}%`;
  const remaining = Math.max(threshold - state.documentProgress, 0);
  const cooldown = (state.lastDocumentAt + config.documentCooldownMs - Date.now()) / 1000;
  const seconds = Math.ceil(Math.max(cooldown, rate ? remaining / rate : 0));
  const eta = rate && seconds > 0 ? ` · 약 ${seconds}초` : "";
  $("doc-progress-text").textContent = remaining > 0
    ? `${formatNumber(Math.ceil(remaining))}${unit}${eta}`
    : `처리 대기 중${eta}`;
}

// ---------- 업무 현황판 ----------

const statusBoard = $("status-board");

function formatStatusValue(value: number): string {
  return formatNumber(value, !Number.isInteger(value) && value < 1000);
}

function renderStatusBoard(): void {
  const lines = getStatusLines(state, content, formatStatusValue);
  while (statusBoard.children.length > lines.length) statusBoard.lastElementChild?.remove();
  while (statusBoard.children.length < lines.length) statusBoard.append(el("li"));
  lines.forEach((line, i) => {
    const item = statusBoard.children[i];
    if (item.textContent !== line) item.textContent = line;
  });
}

// ---------- 시설 ----------

type PurchaseOption = { button: HTMLButtonElement; increase: HTMLElement };
const facilityRows = new Map<
  string,
  { item: HTMLElement; owned: HTMLElement; production: HTMLElement; buttons: Map<Quantity, PurchaseOption> }
>();

for (const facility of content.facilities) {
  const row = el("li", "item");
  const info = el("div", "item-info");
  const title = el("div", "item-title");
  const owned = el("span", "owned");
  title.append(el("strong", "", facility.name), owned);
  const production = el("div", "small muted");
  info.append(title, el("div", "small", facility.description), production);
  const actions = el("div", "quick-buy");
  const buttons = new Map<Quantity, PurchaseOption>();
  for (const quantity of [1, 10, "max"] as const) {
    const button = el("button", "buy");
    button.type = "button";
    button.onclick = () => {
      const previous = state.facilities[facility.id];
      if (!buyFacility(state, content, facility.id, quantity)) return;
      for (const message of crossedMilestones(facility, previous, state.facilities[facility.id])) {
        pushSystemMessage(message, "notice");
      }
      save("auto");
      render();
    };
    const option = el("div", "buy-option");
    const increase = el("span", "muted");
    increase.setAttribute("aria-hidden", "true");
    buttons.set(quantity, { button, increase });
    option.append(button, increase);
    actions.append(option);
  }
  row.append(info, actions);
  const icon = el("img", "facility-icon");
  icon.alt = "";
  icon.src = `${import.meta.env.BASE_URL}art/${facility.id}.png`;
  row.prepend(icon);
  $("facility-list").append(row);
  facilityRows.set(facility.id, { item: row, owned, production, buttons });
}

function renderFacilities(): void {
  const goal = $("next-facility");
  goal.hidden = true;
  for (const facility of content.facilities) {
    const row = facilityRows.get(facility.id);
    if (!row) continue;
    const target = facility.unlockAt ?? 0;
    row.item.hidden = state.totalProduced < target;
    if (row.item.hidden) {
      if (goal.hidden) {
        goal.hidden = false;
        goal.textContent = `다음 시설 · ${facility.name} — 누적 ${formatNumber(target)}${unit} 달성 시 개방 (남은 기록 ${formatNumber(Math.ceil(target - state.totalProduced))}${unit})`;
      }
      continue;
    }
    const owned = state.facilities[facility.id] ?? 0;
    const total = getFacilityProduction(state, content, facility);
    const perUnit = getFacilityProduction(state, content, facility, 1) * (1 + copyShare(state, content));
    row.owned.textContent = `보유 ${owned}`;
    row.production.textContent = `대당 +${formatNumber(perUnit, true)}${unit}/초 · 합계 ${formatNumber(total, true)}${unit}/초`;
    for (const [quantity, { button, increase }] of row.buttons) {
      const { cost, count } = quoteFacility(state, facility, quantity);
      const label = quantity === "max" ? `최대 ${count}` : `+${count}`;
      const text = label + "\n" + (count ? formatNumber(cost) + unit : "—");
      const delta = count ? `+${formatNumber(count * perUnit, true)}건/초` : "—";
      if (button.textContent !== text || increase.textContent !== delta) {
        increase.textContent = delta;
        button.textContent = text;
        button.title = `${facility.name} ${count}개 설치 · 합계 ${cost.toLocaleString("ko-KR")}건 · 초당 +${formatNumber(count * perUnit, true)}건`;
        button.setAttribute("aria-label", button.title);
      }
      button.disabled = !count || state.resource < cost;
    }
  }
}

// ---------- 개선 ----------

let renderedUpgradeKey: string | null = null;
const upgradeButtons = new Map<string, HTMLButtonElement>();

function renderUpgrades(): void {
  const upcoming = content.upgrades.find(u => !state.upgrades.includes(u.id) && (u.requires?.totalProduced ?? 0) > state.totalProduced);
  const target = upcoming?.requires?.totalProduced;
  $("next-upgrade").textContent = upcoming && target
    ? `다음 실적 목표 · ${upcoming.name}까지 ${formatNumber(Math.ceil(target - state.totalProduced))}건`
    : "";
  const available = getAvailableUpgrades(state, content);
  const affordable = available.filter((upgrade) => state.resource >= upgrade.cost).length;
  $("upgrade-count").textContent = affordable ? ` (${affordable})` : "";
  const key = available.map((u) => u.id).join(",") + "|" + state.upgrades.join(",");
  if (key !== renderedUpgradeKey) {
    renderedUpgradeKey = key;
    const list = $("upgrade-list");
    list.replaceChildren();
    upgradeButtons.clear();
    for (const upgrade of available) {
      const row = el("li", "item");
      const info = el("div", "item-info");
      info.append(el("strong", "", upgrade.name), el("div", "small", upgrade.description));
      const button = el("button", "buy", `승인 ${formatNumber(upgrade.cost)}${unit}`);
      button.type = "button";
      button.addEventListener("click", () => {
        if (buyUpgrade(state, content, upgrade.id)) {
          pushSystemMessage(upgrade.announcement, "notice");
          render();
        }
      });
      row.append(info, button);
      list.append(row);
      upgradeButtons.set(upgrade.id, button);
    }
    $("upgrade-empty").hidden = available.length > 0;
    const owned = $("upgrade-owned");
    owned.replaceChildren();
    for (const upgrade of content.upgrades.filter((u) => state.upgrades.includes(u.id))) {
      owned.append(el("li", "", `${upgrade.name} — ${upgrade.description}`));
    }
    if (state.upgrades.length === 0) owned.append(el("li", "muted", "없음"));
  }
  for (const upgrade of available) {
    const button = upgradeButtons.get(upgrade.id);
    if (button) button.disabled = state.resource < upgrade.cost;
  }
}

// ---------- 문서고 ----------

let archiveDirty = true;
let selectedDocumentId: string | null = null;
let listPage = 0;
function showDetail(open: boolean): void {
  $("archive-toolbar").hidden = open;
  $("archive-list").hidden = open;
  $("archive-detail").hidden = !open;
  $("back-list").hidden = !open;
  archivePages.fit();
  archivePages.go(open ? 0 : listPage);
}
$("back-list").onclick = () => {
  showDetail(false);
  $("archive-list").querySelector<HTMLButtonElement>(".selected button")?.focus({ preventScroll: true });
};

const archiveFilter = $("archive-filter") as HTMLSelectElement;

archiveFilter.append(new Option("전체", "all"));
for (const [id, label] of Object.entries(config.categories)) {
  archiveFilter.append(new Option(label, id));
}
const archiveView = $("archive-view") as HTMLSelectElement;
const archiveSearch = $("archive-search") as HTMLInputElement;
function refreshList(): void {
  listPage = 0;
  renderArchive();
  showDetail(false);
}
archiveFilter.onchange = archiveView.onchange = archiveSearch.oninput = refreshList;

function readDocument(id: string): void {
  const record = state.discovered[id];
  if (!record) return;
  if (!$("archive-list").hidden) listPage = archivePages.current();
  selectedDocumentId = id;
  if (record.unread) {
    delete record.unread;
    save("auto");
  }
  showDetail(true);
  renderArchive();
  archivePages.go(0);
  $("back-list").focus({ preventScroll: true });
}

function renderArchive(): void {
  const filter = archiveFilter.value;
  const mode = archiveView.value;
  const query = archiveSearch.value.trim().toLowerCase();
  const inCategory = content.documents.filter(d => filter === "all" || d.category === filter);
  const found = inCategory.filter(d => state.discovered[d.id]);
  const visible = found.filter(d => {
    const r = state.discovered[d.id];
    if (mode === "unread" && !r.unread) return false;
    if (mode === "favorite" && !r.favorite) return false;
    if (mode === "report" && !r.inReport) return false;
    return (d.title + " " + d.text).toLowerCase().includes(query);
  });
  if (mode !== "catalog") {
    visible.sort((a, b) => state.discovered[b.id].firstSeenAt - state.discovered[a.id].firstSeenAt);
  }
  const unread = found.filter(d => state.discovered[d.id].unread);
  $("archive-summary").textContent =
    `발견 ${found.length}/${inCategory.length} · 미열람 ${unread.length} · 표시 ${visible.length}`;

  const list = $("archive-list");
  list.replaceChildren();
  for (const doc of visible) {
    const item = el("li", `archive-item rarity-${doc.rarity}`);
    if (doc.id === selectedDocumentId) item.classList.add("selected");
    const entry = state.discovered[doc.id];
    const button = el("button", "", (entry.favorite ? "★ " : "") + doc.title);
    if (entry.unread) button.append(el("span", "tag new", "미열람"));
    button.type = "button";
    button.append(el("span", "small muted", ` · ${rarityLabel(doc)}`));
    button.onclick = () => readDocument(doc.id);
    item.append(button);
    list.append(item);
  }
  if (!visible.length) list.append(el("li", "muted small", found.length ? "조건에 맞는 문서가 없습니다." : "아직 편철된 문서가 없습니다."));

  const detail = $("archive-detail");
  const selected = content.documents.find((d) => d.id === selectedDocumentId);
  const record = selected ? state.discovered[selected.id] : undefined;
  if (selected && record) {
    const meta = el("dl", "doc-meta small");
    const rows: [string, string][] = [
      ["문서 번호", selected.id],
      ["분류", categoryLabel(selected.category)],
      ["희귀도", rarityLabel(selected)],
      ["최초 편철", formatDateTime(record.firstSeenAt)],
      ["최근 편철", formatDateTime(record.lastSeenAt)],
      ["편철 횟수", `${record.count}회`],
    ];
    for (const [label, value] of rows) meta.append(el("dt", "", label), el("dd", "", value));
    const actions = el("div", "doc-actions");
    const star = el("button", "", record.favorite ? "★ 즐겨찾기 해제" : "☆ 즐겨찾기");
    star.onclick = () => {
      if (record.favorite) delete record.favorite;
      else record.favorite = true;
      save("auto");
      renderArchive();
    };
    actions.append(star);
    const next = visible.find(doc => state.discovered[doc.id].unread);
    if (next) {
      const button = el("button", "", "다음 미열람 ›");
      button.onclick = () => readDocument(next.id);
      actions.append(button);
    }
    for (const doc of content.documents) {
      if (!state.discovered[doc.id]) continue;
      if (selected.requires?.document !== doc.id && doc.requires?.document !== selected.id) continue;
      const link = el("button", "", "관련 문서 · " + doc.title);
      link.onclick = () => readDocument(doc.id);
      actions.append(link);
    }
    detail.replaceChildren(el("h3", "", selected.title), el("p", "doc-body", selected.text), actions, meta);
  } else {
    detail.replaceChildren(el("p", "muted", "목록에서 문서를 선택하십시오."));
  }
  renderOfficeNote();
  archiveDirty = false;
  archivePages.fit();
}

// ---------- 인가와 업무 인계 ----------

// 집무실은 기존 시설과 인가 기록에서 복원합니다.
const furnishings: Record<string, string> = {
  handwriting_desk: "필기구",
  typing_room: "타자기",
  printing_department: "출력물",
  repository: "문서함",
  central_server: "전산 장치",
};

const officeItems = content.facilities.flatMap(({ id, name }) => {
  if (!furnishings[id]) return [];
  const image = el("img", "");
  image.alt = "";
  image.src = `${import.meta.env.BASE_URL}art/office/${id}.png`;
  $("equipment").append(image);
  const label = el("li", "small");
  const status = el("span", "muted");
  label.append(el("strong", "", furnishings[id]), status);
  $("inventory").append(label);
  return [{ id, name, image, label, status }];
});

// 집무실 연출은 화면에만 표시하며 생산과 추첨의 난수를 소비하지 않는다.
const effects = $("office-effects") as HTMLInputElement;
const preference = "arc-office-effects";
try { effects.checked = storage.getItem(preference) !== "off"; } catch { /* 저장 차단 */ }
effects.onchange = () => {
  try { storage.setItem(preference, effects.checked ? "on" : "off"); } catch { /* 이번 접속만 적용 */ }
  renderOfficeNote();
};

function renderOfficeNote(): void {
  const history = $("office-history");
  history.hidden = !state.reforms;
  history.textContent = `개편 ${state.reforms}회 · 명패는 유지되며 비품은 시설을 다시 설치하면 돌아옵니다.`;
  const slip = $("office-slip");
  const note = content.documents
    .filter(doc => doc.officeNote && state.discovered[doc.id])
    .sort((a, b) => state.discovered[b.id].firstSeenAt - state.discovered[a.id].firstSeenAt)[0]?.officeNote;
  slip.hidden = !effects.checked || !note;
  slip.textContent = effects.checked ? note ?? "" : "";
}

function renderOffice(): void {
  for (const { id, name, image, label, status } of officeItems) {
    const owned = state.facilities[id] > 0;
    if (label.dataset.owned === String(owned)) continue;
    label.dataset.owned = String(owned);
    image.hidden = !owned;
    label.classList.toggle("installed", owned);
    status.textContent = owned ? "비치 완료" : `${name} 설치 시`;
  }
}

let clearanceKey = "";
function renderClearance(): void {
  const level = earnedPoints(state);
  const rank = ranks[level - 1];
  const next = ranks[level];
  $("next-rank").textContent = next
    ? `${next.grade}급 · ${next.duty}까지 ${formatNumber(Math.ceil(next.at - state.totalProduced))}건`
    : "최고 등급 인가 완료";
  const key = [level, ...state.permits].join(",");
  if (key === clearanceKey) return;
  clearanceKey = key;
  const grade = rank ? `${rank.grade}급 인가 · ${rank.duty}` : "미인가";
  const balance = points(state);
  $("grade").textContent = grade;
  $("headquarters").dataset.stage = level === 0 ? "early" : level >= 3 ? "expanded" : "standard";
  $("nameplate").hidden = !rank;
  $("nameplate").textContent = rank ? `${rank.grade}급 · ${rank.duty}` : "";
  $("office-note").textContent = rank
    ? rank.memo.split("\n")[0]
    : "첫 인가를 받으면 책상에 담당관 명패가 놓입니다.";
  $("rank-title").textContent = `${grade} ／ 잔여 ${balance}점`;
  $("points").textContent = balance ? ` (${balance})` : "";
  const internal = rank?.grade === 1;
  const agency = internal ? "비정상기록관리국" : "국립기록보관소";
  $("agency").textContent = "· " + agency;
  $("agency-en").textContent = internal ? "Anomalous Records Commission" : "Archives and Records Center";
  document.title = "ARC · " + agency;

  const list = $("permits");
  list.replaceChildren();
  for (const permit of permits) {
    const row = el("li", "item");
    const info = el("div", "item-info");
    info.append(el("strong", "", permit.name), el("div", "small muted", permit.description));
    const owned = state.permits.includes(permit.id);
    const button = el("button", "buy", owned ? "배정 완료" : `배정 ${permit.cost}점`);
    button.disabled = owned || balance < permit.cost;
    button.onclick = () => {
      if (!authorize(state, permit.id)) return;
      pushSystemMessage(`${permit.name} 배정 완료. 인가점 ${permit.cost}점 사용.`, "notice");
      save("auto");
      render();
    };
    row.append(info, button);
    list.append(row);
  }
  const memos = $("memos");
  memos.replaceChildren();
  if (!rank) memos.append("인가 후 회람 문서가 도착합니다.");
  for (const entry of ranks.slice(0, level).reverse()) {
    memos.append(el("strong", "", `${entry.grade}급 ／ ${entry.duty}`), el("p", "", entry.memo));
  }
}

function resume(from: number, now: number): void {
  const before = new Set(getAvailableUpgrades(state, content).map((u) => u.id));
  const report = settle(state, content, from, now, Math.random);
  lastTickAt = now;
  archiveDirty = true;
  save("auto");
  for (const id of report.newIds) {
    const doc = content.documents.find(entry => entry.id === id);
    if (doc) notices.push(doc);
  }
  if (report.seconds < 60 || !report.amount) {
    showNotice();
    return;
  }
  const stats = $("report-stats");
  stats.replaceChildren();
  const changes = getAvailableUpgrades(state, content).filter((u) => !before.has(u.id));
  const rows = [
    ["부재 시간", formatDuration(report.seconds)],
    ["처리 기록", report.amount.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + unit],
    ["편철 문서", report.issued + "부"],
    ["신규 발견", report.discoveries.length + "종"],
    ["신규 개선안", changes.length + "건"],
    ["취득 인가점", report.gained + "점"],
  ];
  for (const [label, value] of rows) stats.append(el("dt", "", label), el("dd", "", value));
  const notes = $("report-notes");
  notes.replaceChildren(el("strong", "", "인계 사항"), el("p", "", report.note));
  if (report.gained) notes.append(el("p", "", `${ranks[earnedPoints(state) - 1].grade}급 인가 승인. 내부 회람을 확인하십시오.`));
  if (changes.length) notes.append(el("p", "", changes.map((u) => u.name).join(" · ")));
  if (report.newIds.length) {
    const review = el("button", "", `신규 문서 ${report.newIds.length}종 모아 보기`);
    review.onclick = () => {
      handover.close();
      const batch = new Set(report.newIds);
      const remaining = notices.filter(doc => !batch.has(doc.id));
      notices.splice(0, notices.length, ...remaining);
      archiveFilter.value = "all";
      archiveSearch.value = "";
      archiveView.value = "report";
      showTab("archive");
      refreshList();
    };
    notes.append(review, el("p", "muted", report.discoveries.join(" · ")));
  }
  if (!handover.open) handover.showModal();
  $("report").scrollTop = 0;
  showNotice();
}

// ---------- 조직 개편 ----------

const reformButton = $("reform") as HTMLButtonElement;
const projects = research.map(project => {
  const row = el("li", "item");
  const info = el("div", "item-info");
  const name = el("strong");
  info.append(name, el("div", "small muted", project.description));
  const button = el("button", "buy");
  button.onclick = () => {
    const prior = state.upgrades.length;
    if (!study(state, project.id)) return;
    if (project.id === "continuity") {
      pushSystemMessage(`개선안 승계 연구 완료 · 직전 회차 개선안 ${state.upgrades.length - prior}건 복원`, "notice");
    }
    save("auto");
    render();
  };
  row.append(info, button);
  $("research").append(row);
  return { project, name, button };
});

$("read-memo").onclick = () => {
  showTab("clearance");
  $("memos").scrollIntoView({ block: "nearest" });
};

let lastGoals = "";
function renderReform(): void {
  $("read-memo").hidden = earnedPoints(state) < ranks.length;
  const next = content.documents
    .filter(doc => !state.discovered[doc.id] && meetsRequirement(state, { ...doc.requires, totalProduced: 0 }))
    .map(doc => doc.requires?.totalProduced ?? 0)
    .filter(at => at > state.totalProduced)
    .sort((a, b) => a - b);
  const count = next.filter(at => at === next[0]).length;
  $("next-document").textContent = count
    ? `회차 누적 ${formatNumber(next[0])}건부터 새 문서 ${count}종 추첨 · 개편 시 누적 실적은 다시 시작합니다.`
    : "누적 실적으로 열리는 다음 문서가 없습니다.";
  const gain = reward(state);
  const target = threshold * (gain + 1) ** 2;
  if (($("reform-options") as HTMLDetailsElement).open) {
    const goals = [1, 2, 3].map(step => {
      const points = gain + step;
      const at = threshold * points ** 2;
      const unlocked = next.filter(value => value <= at).length;
      return `${formatNumber(at)}건 · 연구점 ${points}점 · 새 추첨 대상 ${unlocked}종`;
    });
    const key = goals.join("|");
    if (lastGoals !== key) {
      $("reform-targets").replaceChildren(...goals.map(goal => el("li", "", goal)));
      lastGoals = key;
    }
  }
  $("reward").textContent = gain ? ` (+${gain})` : "";
  $("reform-goal").textContent = `이번 회차 누적 ${formatNumber(state.totalProduced)}건 · ${gain + 1}점까지 ${formatNumber(Math.ceil(target - state.totalProduced))}건 남음 (목표 ${formatNumber(target)}건)`;
  const policy = state.research.continuity
    ? `개선안 ${state.upgrades.length}건은 그대로 시행합니다.`
    : "개선안은 초기화되며 ‘개선안 승계’ 연구로 복원할 수 있습니다.";
  $("rules").textContent = `개편하면 보유 기록, 이번 회차 실적·편철 수와 시설이 초기화됩니다. ${policy} 문서고와 발견 이력, 인가 등급과 배정, 연구점과 영구 연구는 유지됩니다.`;
  reformButton.disabled = !gain || !savingEnabled;
  reformButton.textContent = gain ? `조직 개편 · 연구점 +${gain}` : `누적 ${formatNumber(threshold)}건부터 개편 가능`;
  $("research-title").textContent = `영구 연구 · 잔여 ${state.credits}점 · 개편 ${state.reforms}회`;
  for (const { project, name, button } of projects) {
    const level = state.research[project.id] ?? 0;
    const done = level >= (project.maxLevel ?? Infinity);
    name.textContent = `${project.name} · ${level}단계`;
    if (project.id === "continuity") {
      const pending = state.previousUpgrades.filter(id => !state.upgrades.includes(id)).length;
      name.textContent = done ? `${project.name} · 자동 적용 중` : `${project.name} · 지금 복원 가능 ${pending}건`;
    }
    button.textContent = done ? "연구 완료" : `연구 ${level + 1}점`;
    button.disabled = done || state.credits <= level;
  }
}

reformButton.onclick = () => {
  if (!savingEnabled || !reward(state)) return;
  if (!window.confirm(`${$("rules").textContent}\n연구점 ${reward(state)}점을 받고 개편하시겠습니까?`)) return;
  const now = Date.now();
  const next = reform(state, content, now);
  if (!next) return;
  if (!saveGame(storage, next, now)) {
    pushSystemMessage("저장에 실패해 조직 개편을 취소했습니다.", "warn");
    return;
  }
  state = next;
  lastTickAt = now;
  $("last-saved").textContent = formatDateTime(now);
  clearRoundView();
  pushSystemMessage("조직 개편 완료. 새 회차를 시작합니다.", "notice");
  render();
};

// ---------- 통계 ----------

function renderStats(): void {
  const discoveredCount = Object.keys(state.discovered).length;
  const rows: [string, string][] = [
    [`보유 ${config.resource.name}`, `${formatNumber(state.resource)}${unit}`],
    [`이번 회차 생산 ${config.resource.name}`, `${formatNumber(state.totalProduced)}${unit}`],
    ["초당 생산량", `${formatNumber(getProductionPerSecond(state, content), true)}${unit}`],
    ["자동 필사 (총 생산에 포함)", `초당 ${formatNumber(getCopyRate(state, content), true)}건`],
    ["플레이 시간", formatDuration(state.playTimeSeconds)],
    ["이번 회차 편철", `${formatNumber(state.documentsIssued)}부`],
    ["발견한 문서 종류", `${discoveredCount} / ${content.documents.length}종`],
    ["문서고 보너스", `+${Math.round((getArchiveMultiplier(state, content) - 1) * 100)}%`],
  ];
  for (const facility of content.facilities) {
    rows.push([`${facility.name} 보유`, `${state.facilities[facility.id] ?? 0}개`]);
  }
  const stats = $("stats");
  stats.replaceChildren();
  for (const [label, value] of rows) stats.append(el("dt", "", label), el("dd", "", value));
}

// ---------- 표시와 백업 ----------

const largeText = $("large-text") as HTMLInputElement;
try { largeText.checked = storage.getItem("arc-large-text") === "on"; } catch { /* 저장 차단 */ }
function applyTextSize() {
  document.body.classList.toggle("large-text", largeText.checked);
  archivePages.fit();
}
largeText.onchange = () => {
  applyTextSize();
  try { storage.setItem("arc-large-text", largeText.checked ? "on" : "off"); } catch { /* 이번 접속만 적용 */ }
};
applyTextSize();

const backupStatus = $("backup-status");
const backupFile = $("backup-file") as HTMLInputElement;
$("export-backup").onclick = async () => {
  try {
    const now = Date.now();
    const data = await exportBackup(state, now);
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    link.download = `ARC-${now}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    backupStatus.textContent = "백업 다운로드를 요청했습니다. 다운로드 폴더를 확인하십시오.";
  } catch {
    backupStatus.textContent = "백업 파일을 만들 수 없습니다. HTTPS 연결과 브라우저 설정을 확인하십시오.";
  }
};
$("import-backup").onclick = () => backupFile.click();
backupFile.onchange = async () => {
  const file = backupFile.files?.[0];
  backupFile.value = "";
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw Error("파일 용량 초과");
    const backup = await readBackup(await file.text(), content, Date.now());
    const summary = `${formatDateTime(backup.savedAt)} · 개편 ${backup.state.reforms}회 · 문서 ${Object.keys(backup.state.discovered).length}종`;
    if (!savingEnabled) {
      backupStatus.textContent = "저장이 중지되어 복원할 수 없습니다. 상단 경고를 확인하십시오.";
      return;
    }
    if (!window.confirm(`${summary}
현재 진행을 백업으로 교체하고 백업 시점부터 부재 실적을 계산합니다. 계속하시겠습니까?`)) {
      backupStatus.textContent = "복원을 취소했습니다.";
      return;
    }
    if (!saveGame(storage, backup.state, backup.savedAt)) {
      backupStatus.textContent = "저장에 실패해 복원을 중단했습니다.";
      return;
    }
    // 페이지 종료 시 이전 상태가 복원본을 덮어쓰지 않게 한다.
    savingEnabled = false;
    window.location.reload();
  } catch {
    backupStatus.textContent = "복원할 수 없습니다. ARC 백업 파일과 기기 시각을 확인하십시오.";
  }
};

// ---------- 저장 ----------

function save(reason: "auto" | "manual" | "exit"): void {
  if (!savingEnabled) {
    if (reason === "manual") {
      pushSystemMessage("저장이 중지된 상태입니다. 상단 경고를 확인하십시오.", "warn");
    }
    return;
  }
  const now = Date.now();
  if (saveGame(storage, state, now)) {
    $("last-saved").textContent = formatDateTime(now);
    if (reason === "manual") pushSystemMessage("업무 기록이 저장되었습니다.");
  } else if (savingEnabled && reason !== "exit") {
    pushSystemMessage("저장에 실패했습니다. 브라우저 저장 공간을 확인하십시오.", "warn");
  }
}

$("autosave-seconds").textContent = String(Math.round(config.autosaveIntervalMs / 1000));
$("save-button").addEventListener("click", () => save("manual"));
$("reset-button").addEventListener("click", () => {
  if (!savingEnabled) {
    pushSystemMessage("저장이 중지된 상태에서는 초기화할 수 없습니다. 기존 데이터를 보호합니다.", "warn");
    return;
  }
  const confirmed = window.confirm(
    "모든 진행 상황과 문서고 기록을 지우고 처음부터 시작합니다. 되돌릴 수 없습니다. 계속하시겠습니까?",
  );
  if (!confirmed) return;
  if (!clearSave(storage)) {
    pushSystemMessage("저장 데이터를 지우지 못했습니다.", "warn");
    return;
  }
  lastTickAt = Date.now();
  state = createInitialState(content, lastTickAt);
  $("last-saved").textContent = "없음";
  clearRoundView();
  pushSystemMessage("진행 상황이 초기화되었습니다. 새 담당관으로 배정되었습니다.");
  save("auto");
  render();
});

function clearRoundView(): void {
  archiveView.value = "recent";
  archiveFilter.value = "all";
  archiveSearch.value = "";
  selectedDocumentId = null;
  archiveDirty = true;
  renderedUpgradeKey = null;
  notices.length = 0;
  showNotice();
  feed.replaceChildren();
  tickerQueue.length = 0;
  showNextTicker();
}

let suspended = false;
function suspend(): void {
  if (suspended) return;
  advance();
  window.clearTimeout(dismissTimer);
  save("exit");
  suspended = true;
}

function wake(): void {
  if (!suspended || document.hidden) return;
  suspended = false;
  resume(lastTickAt, Date.now());
  render();
}
window.addEventListener("pagehide", suspend);
window.addEventListener("pageshow", wake);
document.addEventListener("visibilitychange", () => document.hidden ? suspend() : wake());

// ---------- 시작 ----------

function render(): void {
  renderReform();
  renderClearance();
  renderWorkArea();
  renderStatusBoard();
  renderFacilities();
  renderOffice();
  renderUpgrades();
  renderStats();
  if (archiveDirty) renderArchive();
}

const warning = $("warning");
if (loadResult.status === "loaded") {
  resume(loadResult.savedAt, lastTickAt);
  pushSystemMessage("ARC 업무 단말에 다시 접속했습니다. 이전 업무 기록을 불러왔습니다.");
} else if (loadResult.status === "new") {
  pushSystemMessage("ARC 업무 단말에 접속했습니다. 자동 필사를 시작합니다. 10건이 모이면 수기 기록대를 설치할 수 있습니다.");
} else if (loadResult.status === "recovered") {
  warning.hidden = false;
  warning.textContent = `저장 데이터를 읽지 못해 새로 시작합니다. 사유: ${loadResult.reason} 기존 데이터는 브라우저 저장소의 "${loadResult.backupKey}" 항목에 보관했습니다.`;
  pushSystemMessage("저장 데이터를 읽지 못해 새 업무 기록으로 시작합니다.", "warn");
} else {
  warning.hidden = false;
  warning.textContent = `저장 데이터를 안전하게 다룰 수 없어 이번 접속에서는 저장하지 않습니다. 사유: ${loadResult.reason} 기존 데이터는 덮어쓰지 않았습니다.`;
  pushSystemMessage("저장 기능이 중지되었습니다.", "warn");
}

function advance(): void {
  const now = Date.now();
  const seconds = (now - lastTickAt) / 1000;
  if (seconds >= 1) {
    resume(lastTickAt, now);
  } else {
    lastTickAt = now;
    handleDocument(tick(state, content, seconds, now, Math.random));
  }
}

setInterval(() => {
  if (suspended) return;
  advance();
  render();
}, config.tickIntervalMs);

setInterval(() => {
  if (!suspended) save("auto");
}, config.autosaveIntervalMs);

arrangePanels();
if (document.hidden) suspend();
render();
showNextTicker();
