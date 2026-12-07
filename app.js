(function initVibeSlidesApp() {
  "use strict";

  const USER_STORAGE_KEY = "vibe_slides_active_teacher";
  const creditsFormat = new Intl.NumberFormat("zh-CN");

  const state = {
    activeView: new URLSearchParams(window.location.search).get("out_trade_no") ? "studio" : "home",
    currentUserId: window.localStorage.getItem(USER_STORAGE_KEY) || "teacher_lin",
    authRequired: true,
    authUser: null,
    authMode: "login",
    users: [],
    userSummary: null,
    openAIKey: "",
    serverOpenAI: false,
    localCodex: false,
    agentLlm: null,
    activeModelSource: "auto",
    decks: [],
    activeDeckId: null,
    deckRequestVersion: 0,
    quotaPacks: [],
    listings: [],
    orders: [],
    filterMyOrders: false,
    marketFilter: "all",
    selectedModules: new Set(),
    selectedFigure: "wang-zhihuan",
    customPortraitDataUrl: "",
    selectedPhysicsScenario: "magnetism",
    selectedBiologyModel: "heart",
    busyKeys: new Set()
  };

  const MODULE_PROMPTS = {
    history: {
      "wang-zhihuan": "制作 5 页《登鹳雀楼》与《凉州词》盛唐气象课件，安排与王之涣跨时空对话与原文赏析",
      confucius: "制作 5 页《论语》学思关系课件，安排与孔子杏坛对话问答",
      "sima-qian": "制作 5 页《史记》纪传体例与修史精神课件，安排与司马迁对话互动",
      "li-bai": "制作 5 页《将进酒》夸张意象与盛唐诗风课件，安排与李白对话赏析",
      "su-shi": "制作 5 页《前赤壁赋》水月变与不变课件，安排与苏轼夜游问答"
    },
    video: "制作 5 页导数几何意义与割线逼近切线课件，内嵌可定制教学视频动态分镜并支持录制导出",
    math3d: "制作 5 页高二立体几何正方体平面截面与空间向量法向量课件，配备可旋转三维截面实验",
    physics: {
      magnetism: "制作 5 页通电螺线管磁场与磁感线分布物理课件，配备实时动态模拟实验台",
      wave: "制作 5 页机械波传播、干涉与固定端反射物理课件，配备动态波动仿真实验",
      conveyor: "制作 5 页水平传送带滑块摩擦力突变与共速 v-t 图像物理课件，含动力学仿真",
      incline: "制作 5 页斜面滑块重力正交分解与静滑摩擦临界分析物理课件，含实时受力模拟"
    },
    biology: {
      heart: "制作 5 页人体心脏四腔室瓣膜与动静脉血液双循环生物课件，含交互解剖与随堂测验",
      alveoli: "制作 5 页肺泡与毛细血管气体交换扩散原理生物课件，含动态生理可视化",
      nephron: "制作 5 页肾单位肾小球滤过与肾小管重吸收生物课件，含生理流动模拟"
    },
    vocab: "制作 5 页高考核心学术英语词汇辨析课件，配备大屏红蓝双人抢答 PK 竞技场"
  };

  const MODULE_LABELS = {
    history: "01 与古人对话",
    video: "02 教学视频定制",
    math3d: "03 数学三维可视化",
    physics: "04 物理动态模拟",
    biology: "05 生物可视化",
    vocab: "06 英语单词竞技"
  };

  // ==================== SAFE MONEY & HTML UTILITIES ====================

  function formatCents(cents) {
    const n = Number.isFinite(Number(cents)) ? Math.trunc(Number(cents)) : 0;
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    const yuan = Math.floor(abs / 100);
    const fen = String(abs % 100).padStart(2, "0");
    return `${sign}¥${yuan}.${fen}`;
  }

  function yuanStringToCents(raw) {
    const text = String(raw || "").trim();
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
    if (!match) return null;
    const whole = Number(match[1]);
    const frac = Number((match[2] || "").padEnd(2, "0"));
    return whole * 100 + frac;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setBusy(key, busy, buttonEl, busyText) {
    if (busy) {
      state.busyKeys.add(key);
      if (buttonEl) {
        buttonEl.dataset.origText = buttonEl.textContent || "";
        if (busyText) buttonEl.textContent = busyText;
        buttonEl.disabled = true;
      }
    } else {
      state.busyKeys.delete(key);
      if (buttonEl) {
        if (buttonEl.dataset.origText) {
          buttonEl.textContent = buttonEl.dataset.origText;
        }
        buttonEl.disabled = false;
      }
    }
  }

  async function apiFetch(url, options, readResponse) {
    const res = await fetch(url, options);
    if (res.ok && readResponse) return readResponse(res);
    const contentType = res.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    const payload = isJson ? await res.json().catch(() => null) : await res.text();

    if (!res.ok) {
      const errObj = payload && typeof payload === "object" ? payload.error || payload : null;
      const code = errObj && errObj.code ? String(errObj.code) : `HTTP_${res.status}`;
      const message =
        errObj && errObj.message
          ? String(errObj.message)
          : typeof payload === "string" && payload
            ? payload
            : `请求失败 (${res.status})`;
      const err = new Error(message);
      err.code = code;
      err.status = res.status;
      err.payload = payload;
      throw err;
    }
    return payload;
  }

  /**
   * CRITICAL ALIPAY INTEGRATION RULE:
   * Mount HTML <form> from paymentHtml into DOM and invoke form.submit().
   */
  function submitAlipayFormHtml(paymentHtml) {
    const mount = document.getElementById("alipay-form-mount");
    if (!mount) throw new Error("缺少支付宝表单挂载节点");
    mount.innerHTML = paymentHtml;
    const form = mount.querySelector("form");
    if (!form) {
      throw new Error("支付网关未返回可提交的 <form> 表单");
    }
    form.submit();
  }

  // ==================== VIEW & MODAL NAVIGATION ====================

  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      const active = tab.dataset.view === viewName;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `view-${viewName}`);
    });
  }

  function needsLogin() {
    return state.authRequired && !state.authUser;
  }

  async function navigateTo(viewName, focusPanel = true) {
    await initialSession;
    if (viewName !== "home" && needsLogin()) {
      openProfile("account");
      return;
    }
    switchView(viewName);
    if (focusPanel) {
      window.scrollTo(0, 0);
      document.getElementById(`view-${viewName}`)?.focus({ preventScroll: true });
    }
    if (viewName === "market") {
      loadMarketAndConsole();
    }
  }

  // 弹层开闭：div 型弹层走「退出动画 -> 隐藏」，避免瞬切；
  // 原生 dialog（个人空间）由 profile-back.js 单独处理。
  const MODAL_EXIT_MS = 200;
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden", "is-closing");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el || el.classList.contains("hidden") || el.classList.contains("is-closing")) return;
    el.classList.add("is-closing");
    let done = false;
    const onEnd = (e) => {
      if (e.target === el) finish();
    };
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener("animationend", onEnd);
      el.classList.remove("is-closing");
      el.classList.add("hidden");
    };
    el.addEventListener("animationend", onEnd);
    // 兜底：prefers-reduced-motion 下没有动画事件，仍要能关掉
    setTimeout(finish, MODAL_EXIT_MS + 120);
  }

  const AGENT_PROVIDER_PRESETS = {
    deepseek: {
      label: "DeepSeek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat"
    },
    qwen: {
      label: "通义千问 Qwen",
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      model: "qwen-plus"
    },
    moonshot: {
      label: "Kimi / Moonshot",
      baseUrl: "https://api.moonshot.cn/v1",
      model: "moonshot-v1-32k"
    },
    zhipu: {
      label: "智谱 GLM",
      baseUrl: "https://open.bigmodel.cn/api/paas/v4",
      model: "glm-4-plus"
    },
    siliconflow: {
      label: "SiliconFlow",
      baseUrl: "https://api.siliconflow.cn/v1",
      model: "deepseek-ai/DeepSeek-V3"
    },
    ollama: {
      label: "Ollama 本地",
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "qwen2.5:14b"
    },
    custom: {
      label: "自定义 Agent",
      baseUrl: "",
      model: ""
    }
  };

  function syncStudioEngineBadge() {
    const badge = document.getElementById("studio-codex-source");
    const openAiBadge = document.getElementById("profile-openai-badge");
    const agentBadge = document.getElementById("profile-agent-badge");
    if (!badge) return;

    if (state.localCodex) {
      badge.textContent = "Codex · GPT-6.2 Sol";
      badge.classList.remove("hidden");
      openAiBadge?.classList.add("hidden");
      agentBadge?.classList.add("hidden");
      return;
    }

    const usingAgent = Boolean(state.agentLlm && state.activeModelSource === "agent");
    const usingOpenAI = !usingAgent && Boolean(state.openAIKey || state.serverOpenAI);

    openAiBadge?.classList.toggle("hidden", !usingOpenAI);
    agentBadge?.classList.toggle("hidden", !usingAgent);

    if (usingAgent) {
      badge.textContent = `${state.agentLlm.label} · ${state.agentLlm.model}`;
      badge.classList.remove("hidden");
    } else if (usingOpenAI) {
      badge.textContent = "OpenAI · GPT-6.2 Sol";
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  async function openProfile(focusSection) {
    const dialog = document.getElementById("profile-dialog");
    if (!dialog) return;
    // 先开弹窗再等业务数据：点击反馈必须跟手，否则入场动画与点击脱节、观感像卡死
    if (!dialog.open) dialog.showModal();
    await initialSession;
    if (needsLogin()) {
      document.getElementById("auth-user-id")?.focus();
      return;
    }
    loadOpenAIStatus();
    showAgentStatus();
    if (focusSection === "recharge") {
      loadProducts();
      document.getElementById("profile-recharge-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (focusSection === "api") {
      document.getElementById("profile-api-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (focusSection === "account") {
      document.getElementById("profile-account-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderAuthSessionState(statusMessage) {
    const demoSwitcher = document.getElementById("profile-demo-switcher");
    const sessionBox = document.getElementById("profile-auth-session");
    const detailsBox = document.getElementById("profile-auth-details");
    const userNameEl = document.getElementById("profile-auth-user-name");
    const userIdEl = document.getElementById("profile-auth-user-id");
    const adminBadge = document.getElementById("profile-auth-admin-badge");
    const adminLink = document.getElementById("profile-admin-link");
    const nameGroup = document.getElementById("auth-name-group");
    const nameInput = document.getElementById("auth-name");
    const submitBtn = document.getElementById("btn-auth-submit");
    const toggleBtn = document.getElementById("btn-auth-mode-toggle");
    const authStatus = document.getElementById("profile-auth-status");

    document.querySelectorAll("[data-account-content]").forEach((section) => {
      section.classList.toggle("hidden", needsLogin());
    });
    const isRegister = state.authMode === "register";
    document.getElementById("auth-password").autocomplete = isRegister ? "new-password" : "current-password";
    nameGroup?.classList.toggle("hidden", !isRegister);
    if (nameInput) nameInput.required = isRegister;
    if (submitBtn && !state.busyKeys.has("auth-submit")) {
      submitBtn.textContent = isRegister ? "注册并登录" : "登录账号";
    }
    if (toggleBtn) {
      toggleBtn.textContent = isRegister ? "已有账号？去登录" : "切换到注册新账号";
    }
    if (authStatus && statusMessage) {
      authStatus.textContent = statusMessage;
    }

    if (state.authUser) {
      demoSwitcher?.classList.add("hidden");
      detailsBox?.classList.add("hidden");
      sessionBox?.classList.remove("hidden");
      if (userNameEl) userNameEl.textContent = state.authUser.name;
      if (userIdEl) userIdEl.textContent = `(@${state.authUser.id})`;
      const isAdmin = Boolean(state.authUser.isAdmin);
      adminBadge?.classList.toggle("hidden", !isAdmin);
      adminLink?.classList.toggle("hidden", !isAdmin);
    } else {
      demoSwitcher?.classList.toggle("hidden", Boolean(state.authRequired));
      detailsBox?.classList.remove("hidden");
      if (state.authRequired && detailsBox) detailsBox.open = true;
      sessionBox?.classList.add("hidden");
      adminLink?.classList.add("hidden");
    }
  }

  async function loadAuthSession() {
    try {
      const statusRes = await apiFetch("/api/auth/status");
      state.authRequired = statusRes.required;
      state.authUser = statusRes.user || null;
      if (state.authUser) state.currentUserId = state.authUser.id;
      renderAuthSessionState();
    } catch {
      renderAuthSessionState("暂时无法读取登录状态，请刷新页面重试。");
    }
  }

  async function handleAuthFormSubmit(event) {
    event.preventDefault();
    const busy = "auth-submit";
    if (state.busyKeys.has(busy)) return;

    const userIdInput = document.getElementById("auth-user-id");
    const nameInput = document.getElementById("auth-name");
    const passwordInput = document.getElementById("auth-password");
    const submitBtn = document.getElementById("btn-auth-submit");

    const userId = (userIdInput?.value || "").trim().toLowerCase();
    const name = (nameInput?.value || "").trim();
    const password = passwordInput?.value || "";
    const isRegister = state.authMode === "register";

    setBusy(busy, true, submitBtn, isRegister ? "注册中…" : "登录中…");
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const payload = isRegister ? { userId, name, password } : { userId, password };
      const res = await apiFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      state.authUser = res?.user || null;
      if (state.authUser?.id) {
        state.currentUserId = state.authUser.id;
      }
      if (passwordInput) passwordInput.value = "";
      renderAuthSessionState(`已登录账号 ${state.authUser?.name || userId}`);
      await loadAccountContent();
    } catch (err) {
      renderAuthSessionState(err.message || "登录或注册失败");
    } finally {
      setBusy(busy, false, submitBtn);
      renderAuthSessionState();
    }
  }

  async function handleAuthLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      document.getElementById("btn-auth-logout").textContent = "退出失败，重试";
      return;
    }
    if (state.authRequired) {
      window.location.reload();
      return;
    }
    state.authUser = null;
    state.currentUserId = window.localStorage.getItem(USER_STORAGE_KEY) || "teacher_lin";
    renderAuthSessionState("已退出会话登录，恢复演示教师身份。");
    await Promise.all([loadUsersAndSummary(), loadStudioDecks(), loadMarketAndConsole()]);
  }

  function showOpenAIStatus(message) {
    const status = document.getElementById("profile-openai-status");
    const clear = document.getElementById("btn-disconnect-openai");
    document.getElementById("profile-openai-form").classList.toggle("hidden", state.localCodex);
    document.getElementById("profile-agent-form")?.classList.toggle("hidden", state.localCodex);
    syncStudioEngineBadge();
    if (state.localCodex) {
      status.textContent = "工坊使用本机 Codex 的 ChatGPT 登录生成课件。";
      return;
    }
    const shadowedByAgent = Boolean(state.openAIKey && state.agentLlm && state.activeModelSource === "agent");
    status.textContent = message ?? (state.openAIKey
      ? shadowedByAgent
        ? "GPT-6.2 Sol 已保存（当前优先使用下方已启用的第三方 Agent 接口）。"
        : "GPT-6.2 Sol 已启用。"
      : state.serverOpenAI ? "GPT-6.2 Sol 已由服务端配置。" : "未配置时可以使用本地试用。");
    clear.disabled = !state.openAIKey || state.busyKeys.has("verify-openai");
  }

  function showAgentStatus(message) {
    const status = document.getElementById("profile-agent-status");
    const clear = document.getElementById("btn-disconnect-agent");
    if (!status || !clear) return;
    syncStudioEngineBadge();
    if (state.localCodex) {
      status.textContent = "本机 Codex 模式已接管课件生成。";
      clear.disabled = true;
      return;
    }
    if (message) {
      status.textContent = message;
    } else if (state.agentLlm) {
      status.textContent =
        state.activeModelSource === "agent"
          ? `已启用 ${state.agentLlm.label}（${state.agentLlm.model}），工坊对话将直接调用该接口。`
          : `${state.agentLlm.label}（${state.agentLlm.model}）已保存，重新点击验证可切回优先使用。`;
    } else {
      status.textContent = "未启用第三方 Agent 接口（可选择 DeepSeek 等预设填入 API Key 启用）。";
    }
    clear.disabled = !state.agentLlm || state.busyKeys.has("verify-agent");
  }

  async function loadOpenAIStatus() {
    showOpenAIStatus();
    showAgentStatus();
    try {
      const { serverConfigured, localCodex } = await apiFetch("/api/slides/openai");
      state.serverOpenAI = serverConfigured;
      state.localCodex = localCodex;
      if (!state.busyKeys.has("verify-openai")) showOpenAIStatus();
      if (!state.busyKeys.has("verify-agent")) showAgentStatus();
    } catch {
      if (!state.openAIKey && !state.busyKeys.has("verify-openai")) showOpenAIStatus("暂时无法读取 OpenAI 配置。");
    }
  }

  async function handleOpenAIVerification(event) {
    event.preventDefault();
    const busy = "verify-openai";
    if (state.busyKeys.has(busy)) return;
    const keyInput = document.getElementById("profile-openai-key");
    const button = document.getElementById("btn-verify-openai");
    const key = keyInput.value.trim();
    if (!window.isSecureContext) {
      showOpenAIStatus("请在 HTTPS 或本机地址中配置 API Key。");
      return;
    }
    setBusy(busy, true, button, "正在验证…");
    showOpenAIStatus("正在验证 API Key…");
    let errorMessage;
    try {
      await apiFetch("/api/slides/openai", { method: "POST", headers: { "X-OpenAI-API-Key": key } });
      state.openAIKey = key;
      state.activeModelSource = "openai";
      keyInput.value = "";
    } catch (err) {
      errorMessage = err.message;
    } finally {
      setBusy(busy, false, button);
      showOpenAIStatus(errorMessage);
      showAgentStatus();
    }
  }

  async function handleAgentVerification(event) {
    event.preventDefault();
    const busy = "verify-agent";
    if (state.busyKeys.has(busy)) return;

    const providerEl = document.getElementById("profile-agent-provider");
    const baseUrlEl = document.getElementById("profile-agent-baseurl");
    const modelEl = document.getElementById("profile-agent-model");
    const keyInput = document.getElementById("profile-agent-key");
    const button = document.getElementById("btn-verify-agent");

    const provider = providerEl?.value || "deepseek";
    const preset = AGENT_PROVIDER_PRESETS[provider] || AGENT_PROVIDER_PRESETS.custom;
    const baseUrl = (baseUrlEl?.value || "").trim();
    const model = (modelEl?.value || "").trim();
    const key = (keyInput?.value || "").trim() || (state.agentLlm?.baseUrl === baseUrl ? state.agentLlm.apiKey : "");

    if (!window.isSecureContext) {
      showAgentStatus("请在 HTTPS 或本机地址中配置 API Key。");
      return;
    }
    if (!key) {
      showAgentStatus("请填写对应平台的 API Key。");
      keyInput?.focus();
      return;
    }

    setBusy(busy, true, button, "正在验证…");
    showAgentStatus(`正在连接验证 ${preset.label || provider} (${model})…`);
    let errorMessage;
    try {
      const verified = await apiFetch("/api/slides/agent-llm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify({ provider, baseUrl, model })
      });
      state.agentLlm = {
        provider,
        label: preset.label || "兼容 Agent",
        baseUrl: verified.baseUrl || baseUrl,
        model: verified.model || model,
        apiKey: key
      };
      state.activeModelSource = "agent";
      if (keyInput) keyInput.value = "";
      if (keyInput) keyInput.required = false;
    } catch (err) {
      errorMessage = err.message;
    } finally {
      setBusy(busy, false, button);
      showAgentStatus(errorMessage);
      showOpenAIStatus();
    }
  }

  function showReturnBanner(kind, html, id = "return-verify-banner") {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden", "inline-alert--error", "inline-alert--success");
    el.classList.add(kind === "error" ? "inline-alert--error" : "inline-alert--success");
    el.innerHTML = `<div>${html}</div><button type="button" class="btn btn-ghost btn-xs">关闭</button>`;
    el.querySelector("button")?.addEventListener("click", () => el.classList.add("hidden"));
  }

  // ==================== DATA LOADERS & RENDERERS ====================

  async function loadUsersAndSummary() {
    const selectEl = document.getElementById("teacher-select");
    try {
      const usersRes = await apiFetch("/api/users");
      const users = Array.isArray(usersRes) ? usersRes : usersRes.users || [];
      state.users = users;

      if (users.length > 0 && !users.some((u) => u.id === state.currentUserId)) {
        state.currentUserId = users[0].id;
      }
      window.localStorage.setItem(USER_STORAGE_KEY, state.currentUserId);

      if (selectEl) {
        selectEl.innerHTML = users
          .map(
            (u) =>
              `<option value="${escapeHtml(u.id)}" ${u.id === state.currentUserId ? "selected" : ""}>${escapeHtml(u.name)} · ${escapeHtml(u.roleTitle || u.id)}</option>`
          )
          .join("");
      }

      const user = users.find(({ id }) => id === state.currentUserId);
      const avatar = document.getElementById("profile-avatar");
      const avatarButton = document.getElementById("btn-open-profile");
      if (avatar) avatar.textContent = Array.from(user?.name.trim() || "我")[0];
      avatarButton?.style.setProperty("--avatar-color", user?.avatarColor || "");

      const summary = await apiFetch(`/api/users/${encodeURIComponent(state.currentUserId)}/summary`);
      state.userSummary = summary;
      renderTeacherMetrics(summary);
    } catch (err) {
      renderTeacherMetrics(null, err.message);
    }
  }

  function renderTeacherMetrics(summary, errorMessage) {
    const creditsEl = document.getElementById("metric-credits");
    const proEl = document.getElementById("metric-pro");
    const earningsEl = document.getElementById("metric-earnings");
    const homeBalanceEl = document.getElementById("home-credits-balance");
    const homePlanEl = document.getElementById("home-credits-plan");
    if (!creditsEl || !proEl || !earningsEl) return;

    if (errorMessage || !summary) {
      creditsEl.textContent = "额度 加载失败";
      proEl.textContent = "--";
      earningsEl.textContent = "分账 --";
      if (homeBalanceEl) homeBalanceEl.textContent = errorMessage ? "加载失败" : "—";
      homePlanEl?.classList.add("hidden");
      return;
    }

    const credits =
      summary.stats?.aiCredits ??
      summary.user?.aiCredits ??
      0;
    const isPro = Boolean(summary.stats?.isProActive ?? summary.user?.isProActive);
    const earningsCents =
      summary.stats?.totalCreatorNetCents ??
      0;
    const planLabel = isPro ? "Pro 会员" : "标准版";

    creditsEl.textContent = `额度 ${creditsFormat.format(credits)} 点`;
    proEl.textContent = planLabel;
    proEl.className = isPro ? "metric-pill metric-pill--pro" : "metric-pill";
    earningsEl.textContent = `分账 ${formatCents(earningsCents)}`;
    if (homeBalanceEl) homeBalanceEl.textContent = creditsFormat.format(credits);
    if (homePlanEl) {
      homePlanEl.textContent = planLabel;
      homePlanEl.classList.remove("hidden");
    }
    // 首页积分卡：等级 + 目标进度条（每 1000 点一级，目标 5000 点）
    const creditsGoal = 5000;
    const levelEl = document.getElementById("home-credits-level");
    const meterEl = document.getElementById("home-credits-meter-fill");
    const goalEl = document.getElementById("home-credits-goal");
    if (levelEl) levelEl.textContent = `LV.${Math.max(1, Math.floor(credits / 1000) + 1)}`;
    if (meterEl) meterEl.style.width = `${Math.min(100, (credits / creditsGoal) * 100).toFixed(1)}%`;
    if (goalEl) goalEl.textContent = `${creditsFormat.format(credits)} / ${creditsFormat.format(creditsGoal)}`;
    const studioCost = document.getElementById("studio-credit-cost");
    if (studioCost) studioCost.textContent = isPro ? "Pro 会员生成免扣额度" : "每次消耗 1 点额度";
  }

  // ==================== VIEW 1: STUDIO ====================

  function syncStudioModuleDrawers() {
    document.querySelectorAll("[data-module-chip]").forEach((btn) => {
      const id = btn.dataset.moduleChip;
      const active = state.selectedModules.has(id);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const clearBtn = document.getElementById("btn-clear-modules");
    if (clearBtn) clearBtn.classList.toggle("hidden", state.selectedModules.size === 0);

    const historyDrawer = document.getElementById("studio-history-drawer");
    if (historyDrawer) historyDrawer.classList.toggle("hidden", !state.selectedModules.has("history"));

    const hasPhysics = state.selectedModules.has("physics");
    const hasBiology = state.selectedModules.has("biology");
    const stemDrawer = document.getElementById("studio-stem-drawer");
    const physicsRow = document.getElementById("studio-physics-row");
    const biologyRow = document.getElementById("studio-biology-row");
    if (stemDrawer) stemDrawer.classList.toggle("hidden", !hasPhysics && !hasBiology);
    if (physicsRow) physicsRow.classList.toggle("hidden", !hasPhysics);
    if (biologyRow) biologyRow.classList.toggle("hidden", !hasBiology);
  }

  function setPortraitUploadState(mode, detail) {
    const emptyEl = document.getElementById("portrait-state-empty");
    const loadingEl = document.getElementById("portrait-state-loading");
    const previewEl = document.getElementById("portrait-state-preview");
    const errorEl = document.getElementById("portrait-state-error");
    for (const [el, active] of [
      [emptyEl, mode === "empty"],
      [loadingEl, mode === "loading"],
      [previewEl, mode === "preview"],
      [errorEl, mode === "error"]
    ]) {
      if (el) el.classList.toggle("hidden", !active);
    }

    if (mode === "preview" && detail) {
      const thumb = document.getElementById("studio-portrait-thumb");
      const nameEl = document.getElementById("studio-portrait-name");
      const infoEl = document.getElementById("studio-portrait-info");
      if (thumb) thumb.src = detail.dataUrl;
      if (nameEl) nameEl.textContent = detail.name || "自定义立绘图片";
      if (infoEl) infoEl.textContent = detail.info || "已压缩并就绪，将随单文件课件导出";
    } else if (mode === "error") {
      const errMsg = document.getElementById("studio-portrait-error-msg");
      if (errMsg) errMsg.textContent = detail || "图片读取失败，请重新选择";
    }
  }

  function compressPortraitImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(?:png|jpeg|webp|gif)$/i.test(file.type)) {
        reject(new Error("仅支持 PNG、JPG、WebP 或 GIF 图片格式"));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        reject(new Error("原始图片不能超过 5MB，请更换较小图片"));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("读取本地图片文件失败"));
      reader.onload = () => {
        const rawUrl = typeof reader.result === "string" ? reader.result : "";
        const img = new Image();
        img.onerror = () => reject(new Error("图片解码失败，文件可能已损坏"));
        img.onload = () => {
          const maxSide = 512;
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round((img.naturalWidth || 256) * scale));
          const h = Math.max(1, Math.round((img.naturalHeight || 256) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({ dataUrl: rawUrl, width: w, height: h });
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL("image/webp", 0.86);
          if (!/^data:image\/webp;base64,/i.test(out)) {
            out = canvas.toDataURL("image/jpeg", 0.86);
          }
          if (out.length > 2_200_000) {
            reject(new Error("压缩后图片仍过大，请选择分辨率更适中的图片"));
            return;
          }
          resolve({ dataUrl: out, width: w, height: h });
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function getSingleModuleSamplePrompt(moduleId) {
    if (moduleId === "history") {
      return MODULE_PROMPTS.history[state.selectedFigure] || MODULE_PROMPTS.history["wang-zhihuan"];
    }
    if (moduleId === "physics") {
      return MODULE_PROMPTS.physics[state.selectedPhysicsScenario] || MODULE_PROMPTS.physics.magnetism;
    }
    if (moduleId === "biology") {
      return MODULE_PROMPTS.biology[state.selectedBiologyModel] || MODULE_PROMPTS.biology.heart;
    }
    return MODULE_PROMPTS[moduleId] || MODULE_PROMPTS.history["wang-zhihuan"];
  }

  function buildSamplePromptForSelection() {
    if (state.selectedModules.size === 0) {
      state.selectedModules.add("history");
      syncStudioModuleDrawers();
    }
    const items = Array.from(state.selectedModules);
    if (items.length === 1) {
      return getSingleModuleSamplePrompt(items[0]);
    }
    const labels = items.map((id) => MODULE_LABELS[id]).filter(Boolean).join(" + ");
    return `制作 6 页跨学科综合探究课件，融合挂载【${labels}】课堂互动页，做到讲练结合`;
  }

  function buildExplicitModulesPayload() {
    if (state.selectedModules.size === 0) return undefined;
    const payload = {};
    if (state.selectedModules.has("history")) {
      payload.historicalFigure = state.selectedFigure || "wang-zhihuan";
      if (state.customPortraitDataUrl) {
        payload.customPortraitDataUrl = state.customPortraitDataUrl;
      }
    }
    if (state.selectedModules.has("video")) {
      payload.includeVideoLab = true;
    }
    if (state.selectedModules.has("math3d")) {
      payload.includeMath3dSurface = true;
    }
    if (state.selectedModules.has("physics")) {
      payload.includePhysicsLab = true;
      payload.physicsScenario = state.selectedPhysicsScenario || "magnetism";
    }
    if (state.selectedModules.has("biology")) {
      payload.includeBiologyLab = true;
      payload.biologyModel = state.selectedBiologyModel || "heart";
    }
    if (state.selectedModules.has("vocab")) {
      payload.includeVocabArena = true;
    }
    return payload;
  }

  async function loadStylePreviews() {
    const container = document.getElementById("styles-container");
    const slotsEl = document.getElementById("plugin-slots-strip");
    if (!container) return;

    container.innerHTML = `<div class="state-box state-loading">正在渲染 16:9 风格样卡...</div>`;
    try {
      const data = await apiFetch("/api/slides/styles");
      const styles = Array.isArray(data) ? data : data.styles || [];
      const slots = data.pluginSlots || [];
      const figures = data.historicalFigures || [];

      if (figures.length > 0) {
        const figureSelect = document.getElementById("studio-figure-select");
        if (figureSelect) {
          const ordered = [
            ...figures.filter((f) => f.id === "wang-zhihuan"),
            ...figures.filter((f) => f.id !== "wang-zhihuan")
          ];
          figureSelect.innerHTML = ordered
            .map(
              (f) =>
                `<option value="${escapeHtml(f.id)}" ${f.id === state.selectedFigure ? "selected" : ""}>${escapeHtml(f.name)} · ${escapeHtml(f.era)}</option>`
            )
            .join("");
        }
      }

      if (slotsEl) {
        slotsEl.innerHTML = slots
          .map((slot) => {
            const isReady = slot.status === "ready_builtin";
            return `<span class="slot-pill ${isReady ? "slot-pill--ready" : "slot-pill--tbd"}" title="${escapeHtml(slot.description || "")}">
              ${escapeHtml(slot.name || slot.label || slot.id)} · ${isReady ? "内置就绪" : "探索待定 TBD"}
            </span>`;
          })
          .join("");
      }

      if (styles.length === 0) {
        container.innerHTML = `<div class="state-box state-empty">暂无可用课件视觉风格</div>`;
        return;
      }

      container.innerHTML = styles
        .map((s) => `
            <button type="button" class="style-card" data-style-id="${escapeHtml(s.id)}">
              <div class="style-thumb">
                <iframe title="${escapeHtml(s.name)}" tabindex="-1" aria-hidden="true" sandbox="allow-scripts" data-style-preview="${escapeHtml(s.id)}"></iframe>
              </div>
              <div class="style-card-body">
                <div>
                  <div class="style-card-name">${escapeHtml(s.name)}</div>
                  <div class="style-card-sub">${escapeHtml(s.tagline || s.subtitle || s.description || "")}</div>
                </div>
                <span class="tag">查看样例</span>
              </div>
            </button>
          `)
        .join("");

      styles.forEach((s) => {
        const card = container.querySelector(`[data-style-id="${CSS.escape(s.id)}"]`);
        card.querySelector("iframe").srcdoc = s.previewHtml || "";
        card.addEventListener("click", () => {
          document.getElementById("preview-modal-title").textContent = `${s.name} · 风格样例`;
          document.getElementById("modal-preview-iframe").srcdoc = s.previewHtml || "";
          openModal("preview-modal");
        });
      });
    } catch (err) {
      container.innerHTML = `
        <div class="state-box state-error">
          <div>风格样卡加载失败：${escapeHtml(err.message)}</div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-retry-styles">重试</button>
        </div>
      `;
      const retry = document.getElementById("btn-retry-styles");
      if (retry) retry.addEventListener("click", loadStylePreviews);
    }
  }

  async function loadStudioDecks() {
    const listEl = document.getElementById("studio-deck-list");
    if (!listEl) return;
    const requestVersion = ++state.deckRequestVersion;
    listEl.innerHTML = `<span class="muted-text">正在加载课件列表...</span>`;

    try {
      const data = await apiFetch(`/api/slides?userId=${encodeURIComponent(state.currentUserId)}`);
      if (requestVersion !== state.deckRequestVersion) return;
      const decks = Array.isArray(data) ? data : data.decks || [];
      state.decks = decks.filter((deck) => deck.creatorId === state.currentUserId && !deck.id.startsWith("deck_seed_"));
      renderStudioDecks();
    } catch (err) {
      if (requestVersion !== state.deckRequestVersion) return;
      listEl.innerHTML = `<span class="muted-text">课件列表加载失败：${escapeHtml(err.message)}</span> <button type="button" class="btn btn-ghost btn-xs" id="btn-retry-decks">重试</button>`;
      document.getElementById("btn-retry-decks")?.addEventListener("click", loadStudioDecks);
    }
  }

  function renderStudioDecks(generatedHtml) {
    const listEl = document.getElementById("studio-deck-list");
    const decks = state.decks;
    document.getElementById("studio-deck-history").classList.toggle("hidden", decks.length === 0);

    if (!decks.some((d) => d.id === state.activeDeckId)) {
      state.activeDeckId = null;
    }

    listEl.innerHTML = decks
      .map((d) => {
        const active = d.id === state.activeDeckId;
        const badge = d.unlocked ? "可完整预览" : "试看 2 页";
        return `<button type="button" class="deck-pill ${active ? "is-active" : ""}" data-deck-id="${escapeHtml(d.id)}">
          ${escapeHtml(d.title)} · ${badge}
        </button>`;
      })
      .join("");

    listEl.querySelectorAll(".deck-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.activeDeckId = pill.dataset.deckId;
        listEl.querySelectorAll(".deck-pill").forEach((p) => {
          p.classList.toggle("is-active", p === pill);
        });
        const deck = state.decks.find((d) => d.id === state.activeDeckId);
        renderActiveDeckStage(deck);
      });
    });

    const activeDeck = decks.find((d) => d.id === state.activeDeckId);
    renderActiveDeckStage(activeDeck, generatedHtml);
  }

  async function renderActiveDeckStage(deck, generatedHtml) {
    const metaEl = document.getElementById("active-deck-meta");
    const placeholder = document.getElementById("stage-placeholder");
    const iframe = document.getElementById("slide-preview-iframe");
    const btnOpen = document.getElementById("btn-open-deck-tab");
    const btnDown = document.getElementById("btn-download-deck");
    const btnPublish = document.getElementById("btn-open-publish-modal");

    if (!deck) {
      if (metaEl) metaEl.textContent = "发送消息后，课件会在这里生成";
      if (placeholder) {
        placeholder.classList.remove("hidden");
        placeholder.textContent = "在左侧发来主题，生成的课件会显示在这里。";
      }
      if (iframe) {
        iframe.classList.add("hidden");
        iframe.removeAttribute("srcdoc");
      }
      if (btnOpen) btnOpen.disabled = true;
      if (btnDown) btnDown.disabled = true;
      if (btnPublish) btnPublish.disabled = true;
      return;
    }

    if (metaEl) {
      metaEl.textContent = `${deck.title} · ${deck.slideCount} 页${deck.unlocked ? "" : " · 试看前 2 页"}`;
    }
    if (btnOpen) btnOpen.disabled = false;
    if (btnDown) btnDown.disabled = !deck.unlocked;
    if (btnPublish) btnPublish.disabled = deck.creatorId !== state.currentUserId;

    if (placeholder) {
      placeholder.classList.remove("hidden");
      placeholder.textContent = "正在加载 16:9 课件舞台...";
    }
    if (iframe) iframe.classList.add("hidden");

    const userId = state.currentUserId;
    try {
      const html = generatedHtml ?? await apiFetch(
        `/api/slides/${encodeURIComponent(deck.id)}?userId=${encodeURIComponent(userId)}`
      );
      if (state.activeDeckId !== deck.id || state.currentUserId !== userId) return;
      if (iframe) {
        // A still-loading cover can finish after the complete srcdoc in Chromium.
        const stage = iframe.cloneNode(false);
        stage.srcdoc = typeof html === "string" ? html : "";
        stage.classList.remove("hidden");
        iframe.replaceWith(stage);
      }
      if (placeholder) placeholder.classList.add("hidden");
    } catch (err) {
      if (state.activeDeckId !== deck.id || state.currentUserId !== userId) return;
      if (placeholder) {
        placeholder.classList.remove("hidden");
        placeholder.innerHTML = `<div>课件加载失败：${escapeHtml(err.message)}</div>`;
      }
    }
  }

  function appendStudioMessage(sender, text) {
    const log = document.getElementById("studio-messages");
    const message = document.createElement("p");
    message.className = `studio-message studio-message--${sender}`;
    message.textContent = text;
    log.append(message);
    log.scrollTop = log.scrollHeight;
    return message;
  }

  async function readStudioStream(response, onPreview) {
    if (!response.body) throw new Error("没有收到课件生成结果。");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() || "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.type === "preview") onPreview(event);
          if (event.type === "error") throw new Error(event.message);
          if (event.type === "complete") return event;
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    throw new Error("课件生成连接已中断，请重试。");
  }

  function renderStudioCover({ title, html }) {
    const iframe = document.getElementById("slide-preview-iframe");
    iframe.srcdoc = html;
    iframe.classList.remove("hidden");
    document.getElementById("stage-placeholder").classList.add("hidden");
    document.getElementById("active-deck-meta").textContent = `${title} · 封面预览`;
    document.getElementById("stage-generation-status").textContent = "封面已生成，正在补全课件…";
    for (const id of ["btn-open-deck-tab", "btn-download-deck", "btn-open-publish-modal"]) {
      document.getElementById(id).disabled = true;
    }
  }

  async function handleGenerateSlide(ev) {
    ev.preventDefault();
    const key = "generate-slide";
    if (state.busyKeys.has(key)) return;

    const btn = document.getElementById("btn-generate-slide");
    const prompt = document.getElementById("input-topic");
    const message = prompt.value.trim();
    if (message.length < 2) {
      prompt.setCustomValidity("请输入至少 2 个字。");
      prompt.reportValidity();
      return;
    }
    const userId = state.currentUserId;
    const previousDeckId = state.activeDeckId || undefined;
    const explicitModules = buildExplicitModulesPayload();
    const selectedLabels = Array.from(state.selectedModules).map((id) => MODULE_LABELS[id]).filter(Boolean);
    const usingAgent = Boolean(!state.localCodex && state.agentLlm && state.activeModelSource === "agent");
    const headers = { "Content-Type": "application/json" };
    if (usingAgent) {
      headers.Authorization = `Bearer ${state.agentLlm.apiKey}`;
    } else if (state.openAIKey) {
      headers["X-OpenAI-API-Key"] = state.openAIKey;
    }

    const bubbleSummary = selectedLabels.length > 0
      ? `${message}\n[已挂载：${selectedLabels.join("、")}${state.selectedModules.has("history") && state.customPortraitDataUrl ? " · 含自定义立绘" : ""}]`
      : message;
    appendStudioMessage("user", bubbleSummary);
    const generating = state.localCodex
      ? "Codex 正在设计课件…"
      : usingAgent
        ? `${state.agentLlm.label} (${state.agentLlm.model}) 正在设计课件…`
        : "正在生成课件…";
    const reply = appendStudioMessage("assistant", generating);
    prompt.value = "";
    const stageStatus = document.getElementById("stage-generation-status");
    stageStatus.textContent = generating;
    stageStatus.classList.remove("hidden");
    setBusy(key, true, btn, "生成中…");
    let coverShown = false;
    try {
      const chatPayload = { userId, prompt: message, previousDeckId };
      if (usingAgent) {
        chatPayload.llmConfig = {
          baseUrl: state.agentLlm.baseUrl,
          model: state.agentLlm.model
        };
      }
      if (explicitModules) {
        chatPayload.modules = explicitModules;
        if (explicitModules.customPortraitDataUrl) {
          chatPayload.customPortraitDataUrl = explicitModules.customPortraitDataUrl;
        }
      }
      const { deck, html, engineMode } = await apiFetch("/api/slides/chat", {
        method: "POST",
        headers,
        body: JSON.stringify(chatPayload)
      }, (response) => readStudioStream(response, (draft) => {
        if (userId !== state.currentUserId) return;
        coverShown = true;
        renderStudioCover(draft);
      }));

      if (userId === state.currentUserId) {
        state.deckRequestVersion += 1;
        state.activeDeckId = deck.id;
        state.decks = [deck, ...state.decks.filter(({ id }) => id !== deck.id)];
        renderStudioDecks(html);
        const mode =
          engineMode === "CODEX_CHATGPT"
            ? "Codex 已生成"
            : engineMode === "OPENAI_COMPAT_LLM"
              ? `${state.agentLlm?.label || "兼容 Agent"} 已生成`
              : engineMode === "LOCAL_COMPILER"
                ? "本地试用已生成"
                : "已生成";
        reply.textContent = `${mode} ${deck.slideCount} 页，可以在右侧翻页预览。`;
        loadUsersAndSummary();
      } else {
        reply.textContent = "课件已保存到发送这条消息时使用的教师账号。";
      }
    } catch (err) {
      if (coverShown && userId === state.currentUserId) {
        renderActiveDeckStage(state.decks.find(({ id }) => id === state.activeDeckId));
      }
      if (!prompt.value) prompt.value = message;
      if (err.code === "INSUFFICIENT_QUOTA" || err.status === 402) {
        const recharge = document.createElement("button");
        recharge.type = "button";
        recharge.className = "btn btn-primary btn-xs";
        recharge.textContent = "去个人空间充值";
        recharge.addEventListener("click", openProfile);
        reply.textContent = "生成额度不足。";
        reply.append(recharge);
      } else {
        reply.textContent = `生成失败：${err.message}`;
      }
    } finally {
      stageStatus.classList.add("hidden");
      const log = reply.parentElement;
      log.scrollTop = log.scrollHeight;
      setBusy(key, false, btn);
    }
  }

  async function handlePublishListing(ev) {
    ev.preventDefault();
    const key = "publish-listing";
    if (state.busyKeys.has(key)) return;

    const btn = document.getElementById("btn-confirm-publish");
    const errBox = document.getElementById("publish-modal-error");
    if (errBox) errBox.classList.add("hidden");

    const deck = state.decks.find((d) => d.id === state.activeDeckId);
    if (!deck) return;

    const priceCents = yuanStringToCents(document.getElementById("publish-price-yuan").value);
    if (priceCents === null || priceCents < 1) {
      if (errBox) {
        errBox.classList.remove("hidden");
        errBox.textContent = "请输入大于 0 的合法两位小数金额（例如 9.90）";
      }
      return;
    }

    setBusy(key, true, btn, "上架中...");
    try {
      await apiFetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deckId: deck.id,
          creatorId: state.currentUserId,
          title: document.getElementById("publish-title").value.trim(),
          summary: document.getElementById("publish-summary").value.trim(),
          subjectTag: deck.subjectTag || "学科教学",
          gradeLevel: deck.gradeLevel || "通用学段",
          stylePreset: deck.stylePreset || "apple-linear-light",
          slideCount: deck.slideCount || 6,
          hasInteractiveLab: Boolean(deck.hasInteractiveLab),
          priceCents
        })
      });
      closeModal("publish-modal");
      await loadMarketAndConsole();
      if (window.VibeMascot) {
        window.VibeMascot.say("上架成功！其他老师可在探索空间购买该课件，成交后 90% 记入您的分账。");
      }
    } catch (err) {
      if (errBox) {
        errBox.classList.remove("hidden");
        errBox.textContent = err.message;
      }
    } finally {
      setBusy(key, false, btn);
    }
  }

  // ==================== VIEW 2: MARKETPLACE & ALIPAY CONSOLE ====================

  async function loadMarketAndConsole() {
    const errEl = document.getElementById("market-error-banner");
    if (errEl) errEl.classList.add("hidden");

    await Promise.all([loadProducts(), loadOrders()]);
  }

  async function loadProducts() {
    const packsEl = document.getElementById("quota-packs-grid");
    const listingsEl = document.getElementById("listings-grid");
    if (!packsEl || !listingsEl) return;

    packsEl.innerHTML = `<div class="state-box state-loading">正在加载充值选项…</div>`;
    listingsEl.innerHTML = `<div class="state-box state-loading">正在加载上架课件…</div>`;

    try {
      const data = await apiFetch(`/api/products?userId=${encodeURIComponent(state.currentUserId)}`);
      const quotaPacks = data.quotaPacks || [];
      const listings = data.listings || [];
      state.quotaPacks = quotaPacks;
      state.listings = listings;

      if (quotaPacks.length === 0) {
        packsEl.innerHTML = `<div class="state-box state-empty">暂无可用的充值选项</div>`;
      } else {
        packsEl.innerHTML = quotaPacks
          .map(
            (p) => `
          <div class="product-card">
            <div class="product-top">
              <div class="badge-row">
                <span class="tag tag--primary">${p.proDays > 0 ? `Pro 会员 (${p.proDays} 天)` : "AI 生成点数包"}</span>
                ${p.credits > 0 ? `<span class="tag">+${p.credits} 点生成额度</span>` : ""}
                ${p.badge ? `<span class="tag tag--emerald">${escapeHtml(p.badge)}</span>` : ""}
              </div>
              <h3 class="product-title">${escapeHtml(p.title)}</h3>
              <p class="product-desc">${escapeHtml(p.description || "")}</p>
            </div>
            <div class="product-footer">
              <span class="price-tag">${formatCents(p.priceCents)}</span>
              <button
                type="button"
                class="btn btn-primary btn-sm js-buy-item"
                data-item-type="QUOTA_PACK"
                data-item-id="${escapeHtml(p.id)}"
              >${p.proDays > 0 ? "支付宝开通" : "支付宝充值"}</button>
            </div>
          </div>
        `
          )
          .join("");
      }

      renderMarketListings();
      bindProductActions();
    } catch (err) {
      const errorHtml = `
        <div class="state-box state-error">
          <div>加载商品列表失败：${escapeHtml(err.message)}</div>
          <button type="button" class="btn btn-ghost btn-sm">重试</button>
        </div>
      `;
      for (const container of [packsEl, listingsEl]) {
        container.innerHTML = errorHtml;
        container.querySelector("button")?.addEventListener("click", loadProducts);
      }
    }
  }

  function matchesMarketFilter(item, filter) {
    if (!filter || filter === "all") return true;
    if (filter === "free") return Number(item.priceCents) === 0;
    const haystack = `${item.title || ""} ${item.summary || ""} ${item.subjectTag || ""}`;
    const patterns = {
      "01": /01|古人|王之涣|孔子|司马迁|李白|苏轼|历史人物/,
      "02": /02|教学视频|动态分镜|微课/,
      "03": /03|数学三维|正方体截面|立体几何|空间向量/,
      "04": /04|物理动态|螺线管|磁场|传送带|斜面|电磁/,
      "05": /05|生物可视|心脏|双循环|肺泡|肾单位/,
      "06": /06|单词竞技|词汇|英语/
    };
    return patterns[filter] ? patterns[filter].test(haystack) : true;
  }

  function renderMarketListings() {
    const listingsEl = document.getElementById("listings-grid");
    if (!listingsEl) return;
    const listings = state.listings || [];
    if (listings.length === 0) {
      listingsEl.innerHTML = `<div class="state-box state-empty">探索空间暂无上架课件，可在「AI 课件工坊」生成后定价上架。</div>`;
      return;
    }

    const filtered = listings.filter((item) => matchesMarketFilter(item, state.marketFilter));
    if (filtered.length === 0) {
      listingsEl.innerHTML = `
        <div class="state-box state-empty">
          <div>当前筛选条件下暂无匹配课件</div>
          <button type="button" class="btn btn-ghost btn-xs" id="btn-reset-market-filter">查看全部精选课件</button>
        </div>
      `;
      document.getElementById("btn-reset-market-filter")?.addEventListener("click", () => {
        state.marketFilter = "all";
        document.querySelectorAll("[data-market-filter]").forEach((pill) => {
          pill.classList.toggle("is-active", pill.dataset.marketFilter === "all");
        });
        renderMarketListings();
        bindListingCardActions();
      });
      return;
    }

    listingsEl.innerHTML = filtered
      .map((item) => {
        const isCreator = item.creatorId === state.currentUserId;
        const unlocked = Boolean(item.unlocked || item.owned || isCreator || item.priceCents === 0);
        const isFree = Number(item.priceCents) === 0;
        return `
        <div class="product-card">
          <div class="product-top">
            <div class="badge-row">
              <span class="tag">${escapeHtml(item.subjectTag || "学科")}</span>
              <span class="tag">${escapeHtml(item.gradeLevel || "通用")}</span>
              ${item.hasInteractiveLab ? `<span class="tag tag--emerald">含课堂互动实验</span>` : ""}
              ${unlocked ? `<span class="tag tag--primary">${isCreator ? "我发布的" : "已解锁"}</span>` : ""}
            </div>
            <h3 class="product-title">${escapeHtml(item.title)}</h3>
            <p class="product-desc">${escapeHtml(item.summary || "")}</p>
            <div class="muted-text">创作者：${escapeHtml(item.creatorName || item.creatorId)} · ${item.slideCount || 6} 页</div>
          </div>
          <div class="product-footer">
            <span class="price-tag">${isFree ? "免费体验" : formatCents(item.priceCents)}</span>
            <div class="order-actions">
              <button type="button" class="btn btn-ghost btn-xs js-preview-listing" data-deck-id="${escapeHtml(item.deckId)}" data-title="${escapeHtml(item.title)}">
                ${unlocked ? "完整预览" : "试看前2页"}
              </button>
              ${
                unlocked
                  ? `<button type="button" class="btn btn-secondary btn-xs js-download-listing" data-deck-id="${escapeHtml(item.deckId)}">下载 .html</button>`
                  : `<button type="button" class="btn btn-primary btn-xs js-buy-item" data-item-type="SLIDE_LISTING" data-item-id="${escapeHtml(item.id)}">支付宝购买解锁</button>`
              }
            </div>
          </div>
        </div>
      `;
      })
      .join("");
  }

  function bindListingCardActions() {
    const listingsEl = document.getElementById("listings-grid");
    if (!listingsEl) return;
    listingsEl.querySelectorAll(".js-buy-item").forEach((btn) => {
      btn.addEventListener("click", () =>
        handleCreateOrder(btn.dataset.itemType, btn.dataset.itemId, btn)
      );
    });
    listingsEl.querySelectorAll(".js-preview-listing").forEach((btn) => {
      btn.addEventListener("click", () =>
        openDeckPreviewModal(btn.dataset.deckId, btn.dataset.title)
      );
    });
    listingsEl.querySelectorAll(".js-download-listing").forEach((btn) => {
      btn.addEventListener("click", () => triggerDeckDownload(btn.dataset.deckId));
    });
  }

  function bindProductActions() {
    document.querySelectorAll(".js-buy-item").forEach((btn) => {
      btn.addEventListener("click", () =>
        handleCreateOrder(btn.dataset.itemType, btn.dataset.itemId, btn)
      );
    });

    document.querySelectorAll(".js-preview-listing").forEach((btn) => {
      btn.addEventListener("click", () =>
        openDeckPreviewModal(btn.dataset.deckId, btn.dataset.title)
      );
    });

    document.querySelectorAll(".js-download-listing").forEach((btn) => {
      btn.addEventListener("click", () => triggerDeckDownload(btn.dataset.deckId));
    });
  }

  async function openDeckPreviewModal(deckId, title) {
    const titleEl = document.getElementById("preview-modal-title");
    const iframe = document.getElementById("modal-preview-iframe");
    if (titleEl) titleEl.textContent = `${title || "课件"} · 16:9 舞台预览`;
    openModal("preview-modal");
    if (iframe) {
      const showStatus = (message, isError = false) => {
        const classes = isError ? "preview-status preview-status--error" : "preview-status";
        iframe.srcdoc = `<link rel="stylesheet" href="/styles.css"><div class="${classes}">${escapeHtml(message)}</div>`;
      };
      showStatus("正在加载课件...");
      try {
        const html = await apiFetch(
          `/api/slides/${encodeURIComponent(deckId)}?userId=${encodeURIComponent(state.currentUserId)}`
        );
        iframe.srcdoc = typeof html === "string" ? html : "";
      } catch (err) {
        showStatus(`加载失败：${err.message}`, true);
      }
    }
  }

  function triggerDeckDownload(deckId) {
    const url = `/api/slides/${encodeURIComponent(deckId)}/download?userId=${encodeURIComponent(state.currentUserId)}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `${deckId}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleCreateOrder(itemType, itemId, btnEl) {
    const key = `buy:${itemType}:${itemId}`;
    if (state.busyKeys.has(key)) return;
    const isRecharge = itemType === "QUOTA_PACK";
    const errEl = document.getElementById(isRecharge ? "profile-checkout-error" : "market-error-banner");
    if (isRecharge) document.getElementById("profile-return-banner")?.classList.add("hidden");
    if (errEl) errEl.classList.add("hidden");

    setBusy(key, true, btnEl, "创建支付宝订单...");
    try {
      const res = await apiFetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerId: state.currentUserId,
          itemType,
          itemId
        })
      });

      if (!res.paymentHtml) {
        throw new Error("下单成功但未返回 paymentHtml");
      }
      // Mount <form> into DOM and execute form.submit()
      submitAlipayFormHtml(res.paymentHtml);
    } catch (err) {
      if (errEl) {
        errEl.classList.remove("hidden");
        errEl.innerHTML = `<span>下单失败 (${escapeHtml(err.code || "ERROR")})：${escapeHtml(err.message)}</span>`;
      }
      setBusy(key, false, btnEl);
    }
  }

  async function loadOrders() {
    const ordersEl = document.getElementById("orders-container");
    if (!ordersEl) return;

    ordersEl.innerHTML = `<div class="state-box state-loading">正在加载订单台账...</div>`;
    try {
      const data = await apiFetch("/api/orders");
      state.orders = data.orders || [];
      renderOrdersTable();
    } catch (err) {
      ordersEl.innerHTML = `
        <div class="state-box state-error">
          <div>订单加载失败：${escapeHtml(err.message)}</div>
          <button type="button" class="btn btn-ghost btn-sm">重试</button>
        </div>
      `;
      ordersEl.querySelector("button").addEventListener("click", loadOrders);
    }
  }

  function renderStatusTag(status) {
    const map = {
      WAIT_BUYER_PAY: { label: "待支付 WAIT_BUYER_PAY", cls: "tag--amber" },
      PAID: { label: "已支付 PAID", cls: "tag--emerald" },
      CLOSED: { label: "已关闭 CLOSED", cls: "" },
      REFUNDED: { label: "已全额退款 REFUNDED", cls: "tag--danger" },
      PARTIAL_REFUNDED: { label: "部分退款 PARTIAL_REFUNDED", cls: "tag--amber" }
    };
    const meta = map[status] || { label: status || "UNKNOWN", cls: "" };
    return `<span class="tag ${meta.cls}">${escapeHtml(meta.label)}</span>`;
  }

  function renderOrdersTable() {
    const ordersEl = document.getElementById("orders-container");
    if (!ordersEl) return;

    const list = state.filterMyOrders
      ? state.orders.filter((o) => o.buyerId === state.currentUserId)
      : state.orders;

    if (list.length === 0) {
      ordersEl.innerHTML = `<div class="state-box state-empty">暂无订单记录，点击上方商品即可发起支付宝沙箱收单测试。</div>`;
      return;
    }

    ordersEl.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>商户订单号</th>
              <th>商品与类型</th>
              <th>买家</th>
              <th>金额 / 已退</th>
              <th>状态</th>
              <th>支付宝流水 / 模式</th>
              <th>收款生命周期实测操作</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map((o) => {
                const isWait = o.status === "WAIT_BUYER_PAY";
                const canRefund = o.status === "PAID" || o.status === "PARTIAL_REFUNDED";
                const refundedCents = Number(o.refundedCents || 0);
                return `
                <tr>
                  <td class="mono-sm">${escapeHtml(o.outTradeNo)}</td>
                  <td>
                    <div><strong>${escapeHtml(o.itemTitle || o.subject || o.itemId)}</strong></div>
                    <div class="muted-text">${escapeHtml(o.itemType)}</div>
                  </td>
                  <td>${escapeHtml(o.buyerId)}</td>
                  <td class="mono-sm">
                    <div>${formatCents(o.amountCents)}</div>
                    ${refundedCents > 0 ? `<div class="muted-text">已退 ${formatCents(refundedCents)}</div>` : ""}
                  </td>
                  <td>${renderStatusTag(o.status)}</td>
                  <td class="mono-sm">
                    <div>${escapeHtml(o.alipayTradeNo || o.tradeNo || "-")}</div>
                    <div class="muted-text">${escapeHtml(o.gatewayMode || "LOCAL_SANDBOX_SIM")}</div>
                  </td>
                  <td>
                    <div class="order-actions">
                      <button type="button" class="btn btn-ghost btn-xs js-order-query" data-out-trade-no="${escapeHtml(o.outTradeNo)}">
                        主动查单
                      </button>
                      ${
                        isWait
                          ? `<button type="button" class="btn btn-ghost btn-xs js-order-close" data-out-trade-no="${escapeHtml(o.outTradeNo)}">关闭未付单</button>`
                          : ""
                      }
                      ${
                        canRefund
                          ? `<button type="button" class="btn btn-danger-ghost btn-xs js-order-refund" data-out-trade-no="${escapeHtml(o.outTradeNo)}" data-max-cents="${Number(o.amountCents) - refundedCents}">申请退款</button>`
                          : ""
                      }
                      ${
                        refundedCents > 0 || o.status === "REFUNDED" || o.status === "PARTIAL_REFUNDED"
                          ? `<button type="button" class="btn btn-ghost btn-xs js-order-refund-query" data-out-trade-no="${escapeHtml(o.outTradeNo)}">退款查询</button>`
                          : ""
                      }
                    </div>
                  </td>
                </tr>
              `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    ordersEl.querySelectorAll(".js-order-query").forEach((btn) => {
      btn.addEventListener("click", () => handleOrderAction("query", btn.dataset.outTradeNo, btn));
    });
    ordersEl.querySelectorAll(".js-order-close").forEach((btn) => {
      btn.addEventListener("click", () => handleOrderAction("close", btn.dataset.outTradeNo, btn));
    });
    ordersEl.querySelectorAll(".js-order-refund").forEach((btn) => {
      btn.addEventListener("click", () => handleOrderAction("refund", btn.dataset.outTradeNo, btn));
    });
    ordersEl.querySelectorAll(".js-order-refund-query").forEach((btn) => {
      btn.addEventListener("click", () => handleOrderAction("refund-query", btn.dataset.outTradeNo, btn));
    });
  }

  async function handleOrderAction(action, outTradeNo, btnEl) {
    const key = `order:${action}:${outTradeNo}`;
    if (state.busyKeys.has(key)) return;
    const errEl = document.getElementById("market-error-banner");
    if (errEl) errEl.classList.add("hidden");

    setBusy(key, true, btnEl, "处理中...");
    try {
      let res;
      if (action === "query") {
        res = await apiFetch(`/api/orders/${encodeURIComponent(outTradeNo)}/query`, { method: "POST" });
        showReturnBanner("success", `主动查单完成 (${escapeHtml(outTradeNo)})：状态 <strong>${escapeHtml(res.order?.status || res.tradeStatus || "OK")}</strong>`);
      } else if (action === "close") {
        res = await apiFetch(`/api/orders/${encodeURIComponent(outTradeNo)}/close`, { method: "POST" });
        showReturnBanner("success", `已调用 <code>alipay.trade.close</code> 关闭未付单 <code>${escapeHtml(outTradeNo)}</code>`);
      } else if (action === "refund") {
        const maxCents = Number(btnEl.dataset.maxCents || 0);
        res = await apiFetch(`/api/orders/${encodeURIComponent(outTradeNo)}/refund`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            refundCents: maxCents > 0 ? maxCents : undefined,
            reason: "教师端实测全额退款并收回权益"
          })
        });
        showReturnBanner(
          "success",
          `退款处理完成 (${escapeHtml(outTradeNo)})：状态 <strong>${escapeHtml(res.order?.status || "REFUNDED")}</strong>，对应额度/课件权限与分账已同步冲销。`
        );
      } else if (action === "refund-query") {
        res = await apiFetch(`/api/orders/${encodeURIComponent(outTradeNo)}/refund-query`);
        showReturnBanner(
          "success",
          `退款查询 (${escapeHtml(outTradeNo)})：<code>${escapeHtml(JSON.stringify(res.gatewayResult || res))}</code>`
        );
      }

      await Promise.all([loadUsersAndSummary(), loadProducts(), loadOrders()]);
    } catch (err) {
      if (errEl) {
        errEl.classList.remove("hidden");
        errEl.textContent = `订单操作失败 (${action}): ${err.message}`;
      }
    } finally {
      setBusy(key, false, btnEl);
    }
  }

  // ==================== PAYMENT RETURN URL ====================

  async function handleAlipayReturnQuery() {
    const params = new URLSearchParams(window.location.search);
    const outTradeNo = params.get("out_trade_no");
    const from = params.get("from");
    if (!outTradeNo) return;

    showReturnBanner(
      "success",
      `检测到支付宝同步回跳（<code>${escapeHtml(outTradeNo)}</code>），正在调用 <code>/api/orders/${escapeHtml(outTradeNo)}/query</code> 向网关核实真实付款状态...`
    );

    try {
      const res = await apiFetch(`/api/orders/${encodeURIComponent(outTradeNo)}/query`, {
        method: "POST"
      });
      const status = res.order?.status || res.tradeStatus || "UNKNOWN";
      const kind = status === "PAID" ? "success" : "error";
      if (res.order?.itemType === "QUOTA_PACK") {
        document.getElementById("return-verify-banner")?.classList.add("hidden");
        const message = status === "PAID" ? "充值成功，权益已到账。" : "这笔充值尚未到账。";
        showReturnBanner(kind, message, "profile-return-banner");
        openProfile();
      } else {
        switchView("market");
        showReturnBanner(
          kind,
          `支付宝回跳核单完成（<code>${escapeHtml(outTradeNo)}</code>，来源：${escapeHtml(from || "return")}）：真实订单状态为 <strong>${escapeHtml(status)}</strong>${status === "PAID" ? "，对应课件权限已安全入账！" : "（未以同步回跳参数直接改单，已按查单结果如实展示）"}`
        );
      }
      if (window.VibeMascot) {
        window.VibeMascot.say(
          status === "PAID"
            ? "主动查单核验成功，权益已幂等发放！"
            : `已调用 trade.query 核实，当前订单状态为 ${status}。`
        );
      }
    } catch (err) {
      switchView("market");
      showReturnBanner("error", `回跳查单失败：${escapeHtml(err.message)}`);
    } finally {
      window.history.replaceState({}, "", "/");
    }
  }

  // ==================== EVENT WIRING & BOOTSTRAP ====================

  function bindEvents() {
    const tabs = Array.from(document.querySelectorAll(".nav-tab"));
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => {
        navigateTo(tab.dataset.view, false);
      });
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const direction = event.key === "ArrowRight" ? 1 : -1;
        const next = tabs[(index + direction + tabs.length) % tabs.length];
        next.focus();
        next.click();
      });
    });

    document.querySelectorAll("[data-return-home]").forEach((button) => {
      button.addEventListener("click", () => navigateTo("home"));
    });
    document.getElementById("home-workflow")?.addEventListener("click", () => navigateTo("studio"));
    document.getElementById("home-profile")?.addEventListener("click", () => openProfile("account"));
    document.getElementById("home-credits")?.addEventListener("click", () => openProfile("recharge"));
    document.getElementById("home-api")?.addEventListener("click", () => navigateTo("market"));
    document.getElementById("btn-clay-menu")?.addEventListener("click", () => openProfile());
    document.getElementById("btn-clay-home")?.addEventListener("click", () => navigateTo("home"));

    document.getElementById("btn-open-profile")?.addEventListener("click", () => openProfile());
    document.getElementById("btn-auth-mode-toggle")?.addEventListener("click", () => {
      state.authMode = state.authMode === "register" ? "login" : "register";
      renderAuthSessionState();
    });
    document.getElementById("profile-auth-form")?.addEventListener("submit", handleAuthFormSubmit);
    document.getElementById("btn-auth-logout")?.addEventListener("click", handleAuthLogout);
    document.getElementById("profile-openai-form").addEventListener("submit", handleOpenAIVerification);
    document.getElementById("btn-disconnect-openai").addEventListener("click", () => {
      state.openAIKey = "";
      if (state.activeModelSource === "openai") {
        state.activeModelSource = state.agentLlm ? "agent" : "auto";
      }
      document.getElementById("profile-openai-key").value = "";
      showOpenAIStatus();
      showAgentStatus();
    });

    const agentProviderSelect = document.getElementById("profile-agent-provider");
    agentProviderSelect?.addEventListener("change", () => {
      const preset = AGENT_PROVIDER_PRESETS[agentProviderSelect.value];
      if (!preset) return;
      const baseInput = document.getElementById("profile-agent-baseurl");
      const modelInput = document.getElementById("profile-agent-model");
      const keyInput = document.getElementById("profile-agent-key");
      if (preset.baseUrl && baseInput) baseInput.value = preset.baseUrl;
      if (preset.model && modelInput) modelInput.value = preset.model;
      if (keyInput) keyInput.required = !state.agentLlm;
    });

    document.getElementById("profile-agent-form")?.addEventListener("submit", handleAgentVerification);
    document.getElementById("btn-disconnect-agent")?.addEventListener("click", () => {
      state.agentLlm = null;
      if (state.activeModelSource === "agent") {
        state.activeModelSource = state.openAIKey ? "openai" : "auto";
      }
      const keyInput = document.getElementById("profile-agent-key");
      if (keyInput) {
        keyInput.value = "";
        keyInput.required = true;
      }
      showAgentStatus();
      showOpenAIStatus();
    });
    const teacherSelect = document.getElementById("teacher-select");
    if (teacherSelect) {
      teacherSelect.addEventListener("change", async () => {
        state.currentUserId = teacherSelect.value;
        window.localStorage.setItem(USER_STORAGE_KEY, state.currentUserId);
        document.getElementById("profile-return-banner")?.classList.add("hidden");
        document.getElementById("profile-checkout-error")?.classList.add("hidden");
        await Promise.all([loadUsersAndSummary(), loadStudioDecks(), loadMarketAndConsole()]);
        if (window.VibeMascot) {
          window.VibeMascot.say(`已切换教师身份为 ${state.currentUserId}，权限与分账视角已同步更新。`);
        }
      });
    }


    const genForm = document.getElementById("generate-slide-form");
    const prompt = document.getElementById("input-topic");
    genForm.addEventListener("submit", handleGenerateSlide);
    prompt.addEventListener("input", () => prompt.setCustomValidity(""));
    prompt.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      genForm.requestSubmit();
    });

    document.querySelectorAll("[data-module-chip]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const moduleId = chip.dataset.moduleChip;
        if (!moduleId) return;
        const wasSelected = state.selectedModules.has(moduleId);
        if (wasSelected) {
          state.selectedModules.delete(moduleId);
        } else {
          state.selectedModules.add(moduleId);
        }
        syncStudioModuleDrawers();
        if (!wasSelected && prompt && !prompt.value.trim()) {
          prompt.value = getSingleModuleSamplePrompt(moduleId);
          prompt.setCustomValidity("");
        }
      });
    });

    document.getElementById("btn-fill-module-prompt")?.addEventListener("click", () => {
      if (!prompt) return;
      prompt.value = buildSamplePromptForSelection();
      prompt.setCustomValidity("");
      prompt.focus();
    });

    document.getElementById("btn-clear-modules")?.addEventListener("click", () => {
      state.selectedModules.clear();
      syncStudioModuleDrawers();
    });

    document.getElementById("studio-figure-select")?.addEventListener("change", (ev) => {
      state.selectedFigure = ev.target.value || "wang-zhihuan";
    });

    document.getElementById("studio-physics-select")?.addEventListener("change", (ev) => {
      state.selectedPhysicsScenario = ev.target.value || "magnetism";
    });

    document.getElementById("studio-biology-select")?.addEventListener("change", (ev) => {
      state.selectedBiologyModel = ev.target.value || "heart";
    });

    const portraitInput = document.getElementById("studio-portrait-input");
    portraitInput?.addEventListener("change", async () => {
      const file = portraitInput.files?.[0];
      if (!file) return;
      setPortraitUploadState("loading");
      try {
        const result = await compressPortraitImageToDataUrl(file);
        state.customPortraitDataUrl = result.dataUrl;
        const kb = Math.max(1, Math.round((result.dataUrl.length * 0.75) / 1024));
        setPortraitUploadState("preview", {
          dataUrl: result.dataUrl,
          name: file.name,
          info: `${result.width}×${result.height} · 约 ${kb} KB（已内联）`
        });
      } catch (err) {
        state.customPortraitDataUrl = "";
        portraitInput.value = "";
        setPortraitUploadState("error", err.message || "图片处理失败");
      }
    });

    document.getElementById("btn-clear-portrait")?.addEventListener("click", () => {
      state.customPortraitDataUrl = "";
      if (portraitInput) portraitInput.value = "";
      setPortraitUploadState("empty");
    });

    document.querySelectorAll("[data-market-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.marketFilter = pill.dataset.marketFilter || "all";
        document.querySelectorAll("[data-market-filter]").forEach((p) => {
          p.classList.toggle("is-active", p === pill);
        });
        renderMarketListings();
        bindListingCardActions();
      });
    });

    const publishForm = document.getElementById("publish-listing-form");
    if (publishForm) publishForm.addEventListener("submit", handlePublishListing);

    document.getElementById("btn-open-publish-modal")?.addEventListener("click", () => {
      const deck = state.decks.find((d) => d.id === state.activeDeckId);
      if (!deck) return;
      document.getElementById("publish-title").value = deck.title || "";
      document.getElementById("publish-summary").value =
        deck.summary || `${deck.subjectTag || "学科"} ${deck.slideCount} 页单文件互动 HTML 课件`;
      openModal("publish-modal");
    });

    document.getElementById("btn-open-deck-tab")?.addEventListener("click", () => {
      if (!state.activeDeckId) return;
      window.open(
        `/api/slides/${encodeURIComponent(state.activeDeckId)}?userId=${encodeURIComponent(state.currentUserId)}`,
        "_blank",
        "noopener"
      );
    });

    document.getElementById("btn-download-deck")?.addEventListener("click", () => {
      if (state.activeDeckId) triggerDeckDownload(state.activeDeckId);
    });

    document.getElementById("btn-refresh-market")?.addEventListener("click", () => {
      loadMarketAndConsole();
      loadUsersAndSummary();
    });

    document.getElementById("filter-my-orders")?.addEventListener("change", (ev) => {
      state.filterMyOrders = Boolean(ev.target.checked);
      renderOrdersTable();
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });
  }

  async function loadAccountContent() {
    await handleAlipayReturnQuery();
    await loadUsersAndSummary();
    await Promise.all([loadOpenAIStatus(), loadStylePreviews(), loadStudioDecks(), loadMarketAndConsole()]);
  }

  async function boot() {
    switchView(state.activeView);
    bindEvents();
    await initialSession;
    if (needsLogin()) {
      openProfile("account");
      return;
    }
    await loadAccountContent();
  }

  const initialSession = loadAuthSession();
  boot();
})();
