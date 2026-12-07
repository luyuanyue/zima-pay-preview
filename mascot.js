(function initVibeMascot() {
  if (!document.getElementById("mascot-root")) return;

  const stage = document.getElementById("mascot-stage");
  const help = document.getElementById("mascot-help-btn");
  const collapse = document.getElementById("mascot-collapse-btn");
  const expand = document.getElementById("mascot-expand-btn");
  const bubble = document.getElementById("mascot-bubble");
  const hints = [
    "勾选可交互数学实验页，生成后拖动滑块就能看见波形变化。",
    "在探索空间点「试看」，可以先体验课件的部分内容。",
    "想分享自己的课件？先在工坊生成，再选择上架。"
  ];
  let nextHint = 0;
  let welcomeTimer;
  let bubbleTimer;

  function hideBubble() {
    clearTimeout(bubbleTimer);
    bubble.classList.add("is-hidden");
  }

  function say(message) {
    if (stage.hidden) return;
    clearTimeout(welcomeTimer);
    clearTimeout(bubbleTimer);
    bubble.classList.remove("is-hidden");
    bubble.textContent = message;
    bubbleTimer = setTimeout(hideBubble, 5200);
  }

  help.addEventListener("click", () => {
    say(hints[nextHint]);
    nextHint = (nextHint + 1) % hints.length;
  });

  collapse.addEventListener("click", () => {
    clearTimeout(welcomeTimer);
    hideBubble();
    stage.hidden = true;
    expand.hidden = false;
    expand.focus();
  });

  expand.addEventListener("click", () => {
    expand.hidden = true;
    stage.hidden = false;
    help.focus();
    say("我回来啦！点我可以查看工坊和探索空间的使用提示。");
  });

  window.VibeMascot = { say };
  function welcome() {
    welcomeTimer = setTimeout(() => {
      say("你好老师，我是齐马娘。点我可以看看课件工坊怎么用。");
    }, 900);
  }

  const intro = document.getElementById("site-intro");
  if (intro?.open) intro.addEventListener("close", welcome, { once: true });
  else welcome();
})();
