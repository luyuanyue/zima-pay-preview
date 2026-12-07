(() => {
  if (!["localhost", "127.0.0.1"].includes(location.hostname) || window !== window.top) return;

  const panel = document.getElementById("site-share");
  // 面板默认隐藏（仅本机分享功能开启时出现）：隐藏时不必轮询 /api/site/share，避免无谓 404
  if (!panel || panel.hidden || panel.classList.contains("hidden")) return;
  const status = document.getElementById("site-share-status");
  const url = document.getElementById("site-share-url");
  const copy = document.getElementById("site-share-copy");
  const toggle = document.getElementById("site-share-toggle");
  const labels = {
    connecting: "正在连接 Cloudflare…",
    online: "可以分享",
    stopped: "已停止",
    error: "连接失败",
  };
  let timer;
  let activeRequest = 0;
  let nextAction = "";

  async function update(action = "") {
    clearTimeout(timer);
    const request = ++activeRequest;
    if (action) {
      toggle.disabled = true;
      copy.disabled = true;
    }
    try {
      const path = "/api/site/share" + (action ? "/" + action : "");
      const options = { cache: "no-store" };
      if (action) Object.assign(options, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const response = await fetch(path, options);
      if (!response.ok) throw new Error();
      const share = await response.json();
      if (request !== activeRequest || !Object.hasOwn(labels, share.status)) return;

      const online = share.status === "online" && Boolean(share.url);
      nextAction = online || share.status === "connecting" ? "stop" : "start";
      status.textContent = share.message || labels[share.status];
      if (url.value !== (share.url || "")) {
        url.value = share.url || "";
        copy.textContent = "复制网址";
      }
      url.classList.toggle("hidden", !online);
      copy.classList.toggle("hidden", !online);
      copy.disabled = !online;
      toggle.textContent = nextAction === "stop" ? "停止分享" : share.status === "error" ? "重试连接" : "开启分享";
      toggle.disabled = false;
      panel.classList.remove("hidden");
      if (!document.hidden) timer = setTimeout(update, share.status === "connecting" ? 1200 : 10000);
    } catch {
      if (request !== activeRequest || panel.classList.contains("hidden")) return;
      status.textContent = "暂时无法读取分享状态";
      url.value = "";
      url.classList.add("hidden");
      copy.classList.add("hidden");
      toggle.textContent = "刷新状态";
      toggle.disabled = false;
      nextAction = "";
    }
  }

  toggle.addEventListener("click", () => update(nextAction));
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url.value);
      copy.textContent = "已复制";
    } catch {
      url.focus();
      url.select();
      status.textContent = "网址已选中，请手动复制";
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearTimeout(timer);
    else if (!panel.classList.contains("hidden") && !toggle.disabled) void update();
  });

  void update();
})();
