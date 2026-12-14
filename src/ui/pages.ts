// CSS가 남은 높이에 맞춰 열을 나눈다. 한 번에 한 열씩 표시한다.
export function paginate(view: HTMLElement, label: string) {
  const controls = document.createElement("div");
  controls.className = "pager";
  controls.hidden = true;
  const previous = document.createElement("button");
  const next = document.createElement("button");
  const count = document.createElement("span");
  previous.textContent = "‹ 이전";
  next.textContent = "다음 ›";
  previous.setAttribute("aria-label", label + " 이전 페이지");
  next.setAttribute("aria-label", label + " 다음 페이지");
  count.setAttribute("aria-live", "polite");
  controls.append(previous, count, next);
  view.after(controls);

  // 정수로 반올림한 너비를 쓰면 뒤쪽 열에서 오차가 누적된다.
  const gap = 16;
  view.style.columnGap = gap + "px";
  const stride = () => view.getBoundingClientRect().width + gap;
  let page = 0;
  function update(target = page) {
    if (!view.clientWidth) return;
    const step = stride();
    const pages = Math.round((view.scrollWidth + gap) / step);
    page = Math.max(0, Math.min(target, pages - 1));
    view.scrollLeft = page * step;
    previous.disabled = page === 0;
    next.disabled = page === pages - 1;
    const text = `${page + 1} / ${pages}`;
    if (count.textContent !== text) count.textContent = text;
  }
  function fit() {
    if (!view.clientWidth) {
      controls.hidden = true;
      return;
    }
    // 한 페이지로 줄었을 때에만 버튼 영역을 돌려준다.
    const fits = view.scrollWidth <= view.clientWidth + 1;
    if (controls.hidden !== fits) controls.hidden = fits;
    update();
  }
  previous.onclick = () => update(page - 1);
  next.onclick = () => update(page + 1);
  view.addEventListener("focusin", (event) => {
    const x = (event.target as HTMLElement).getBoundingClientRect().left - view.getBoundingClientRect().left;
    update(Math.floor((view.scrollLeft + x + 1) / stride()));
  });
  new ResizeObserver(() => {
    controls.hidden = true;
    fit();
  }).observe(view.parentElement!);
  return { fit, current: () => page, go: update };
}
