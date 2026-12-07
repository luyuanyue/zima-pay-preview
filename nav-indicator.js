// nav-indicator.js —— 顶部分段导航的滑动指示器
// 贴合标签实际宽度（styles.css 的三等分指示器已被 theme-clay.css 停用）
(() => {
  const segmented = document.querySelector(".nav-segmented");
  if (!segmented) return;

  const indicator = document.createElement("span");
  indicator.className = "nav-indicator";
  indicator.setAttribute("aria-hidden", "true");
  segmented.appendChild(indicator);

  let frame = 0;

  function place() {
    frame = 0;
    const active = segmented.querySelector(".nav-tab.is-active");
    if (!active) {
      indicator.style.opacity = "0";
      return;
    }
    const track = segmented.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    const offset = rect.left - track.left - segmented.clientLeft;
    indicator.style.width = rect.width + "px";
    indicator.style.transform = "translateX(" + offset + "px)";
    indicator.style.opacity = "1";
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(place);
  }

  new MutationObserver(schedule).observe(segmented, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  new ResizeObserver(schedule).observe(segmented);
  window.addEventListener("resize", schedule);
  if (document.fonts?.ready) document.fonts.ready.then(schedule).catch(() => {});
  document.addEventListener("visibilitychange", schedule);

  schedule();
  requestAnimationFrame(() => requestAnimationFrame(place));
})();
