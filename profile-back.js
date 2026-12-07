/* ==========================================================================
   个人空间弹窗：返回控件 + 关闭过渡（profile-back.js）
   --------------------------------------------------------------------------
   - 返回按钮（#btn-profile-back）：子分区（弹窗已向下滚动）时退一层回顶部；
     根层时关闭弹窗，并把焦点交还给触发它的按钮。
   - Esc（cancel 事件）与 ✕（form[method=dialog] 提交）统一走关闭动画，
     动画结束后才调用 dialog.close()，避免瞬切。
   独立文件，不改动 app.js（79KB 全局巨石，函数改名会静默撞车）。
   ========================================================================== */
(function initProfileBack() {
  "use strict";

  const dialog = document.getElementById("profile-dialog");
  const backBtn = document.getElementById("btn-profile-back");
  if (!dialog || !backBtn) return;

  const CLOSE_ANIMATION_MS = 190; // 与 sg-views.css 的 sg-modal-out (170ms) 对齐 + 缓冲
  const ROOT_SCROLL_THRESHOLD = 48;
  let closing = false;
  let opener = null;

  // 记录触发来源：头像 / 首页卡片 / 左上角菜单都带 aria-controls="profile-dialog"
  document.addEventListener(
    "click",
    (event) => {
      const trigger = event.target.closest('[aria-controls="profile-dialog"], #btn-clay-menu');
      if (trigger) opener = trigger;
    },
    true
  );

  const atRoot = () => dialog.scrollTop <= ROOT_SCROLL_THRESHOLD;

  function syncBackButton() {
    const root = atRoot();
    backBtn.setAttribute("aria-label", root ? "关闭个人空间并返回" : "返回上一层");
    backBtn.title = root ? "关闭并返回首页" : "返回个人空间顶部";
    backBtn.classList.toggle("is-root", root);
  }

  function animatedClose() {
    if (closing || !dialog.open) return;
    closing = true;
    dialog.classList.add("is-closing");
    window.setTimeout(() => {
      dialog.classList.remove("is-closing");
      dialog.close();
      closing = false;
      const target =
        opener && opener.isConnected ? opener : document.getElementById("btn-open-profile");
      target?.focus({ preventScroll: true });
    }, CLOSE_ANIMATION_MS);
  }

  function retreatOneLayer() {
    dialog.scrollTo({ top: 0, behavior: "smooth" });
    backBtn.focus({ preventScroll: true });
  }

  backBtn.addEventListener("click", () => {
    if (!dialog.open) return;
    if (atRoot()) {
      animatedClose();
    } else {
      retreatOneLayer();
    }
  });

  // Esc：键盘退出 = 直接关闭整个弹窗（带过渡）
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    animatedClose();
  });

  // ✕ 是 form[method=dialog] 的 submit，拦截后走同一套关闭动画
  const closeForm = dialog.querySelector('form[method="dialog"]');
  closeForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    animatedClose();
  });

  dialog.addEventListener(
    "scroll",
    () => {
      if (dialog.open) syncBackButton();
    },
    { passive: true }
  );

  dialog.addEventListener("close", () => {
    dialog.scrollTop = 0;
    syncBackButton();
  });

  // 每次打开时同步一次按钮状态（openProfile 可能 scrollIntoView 到子分区）
  new MutationObserver(() => {
    if (dialog.open) syncBackButton();
  }).observe(dialog, { attributes: true, attributeFilter: ["open"] });

  syncBackButton();
})();
