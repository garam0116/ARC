const smallFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
const integerFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const largeFormat = new Intl.NumberFormat("ko-KR", {
  notation: "compact",
  maximumFractionDigits: 2,
});

/** 화면 표시용 숫자. 100만 이상은 "120만"처럼 줄여 씁니다. */
export function formatNumber(value: number, allowDecimal = false): string {
  if (value >= 1_000_000) return largeFormat.format(value);
  return allowDecimal ? smallFormat.format(value) : integerFormat.format(Math.floor(value));
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}시간 ${m}분 ${s}초`;
  if (m > 0) return `${m}분 ${s}초`;
  return `${s}초`;
}

const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "medium",
});
const timeFormat = new Intl.DateTimeFormat("ko-KR", { timeStyle: "medium" });

export function formatDateTime(timestamp: number): string {
  return dateTimeFormat.format(timestamp);
}

export function formatTime(timestamp: number): string {
  return timeFormat.format(timestamp);
}
