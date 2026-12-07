(() => {
  if (window !== window.top || !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  const key = "zima-desktop-session";
  const fragment = new URLSearchParams(location.hash.slice(1));
  const launched = fragment.get("studio-session");
  if (launched) {
    localStorage.setItem(key, launched);
    fragment.delete("studio-session");
    history.replaceState(null, "", location.pathname + location.search + (fragment.size ? "#" + fragment : ""));
  }
  let token = localStorage.getItem(key);
  window.zimaDesktopSession = Boolean(token);
  let lifetime;
  async function connect(signal) {
    while (!signal.aborted) {
      try {
        const response = await fetch("/api/desktop/page", {
          method: "POST", headers: { Authorization: "Bearer " + token }, signal,
        });
        if (response.status === 403 || response.status === 404) {
          if (localStorage.getItem(key) === token) localStorage.removeItem(key);
          window.zimaDesktopSession = false;
          return;
        }
        if (response.ok && (await response.text()).includes("stopped\n")) return;
      } catch { /* A restored tab can reconnect after a brief interruption. */ }
      if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 700));
    }
  }
  function join() {
    if (lifetime || !token) return;
    lifetime = new AbortController();
    const signal = lifetime.signal;
    // One connection per browser origin. The next tab takes over when its owner leaves.
    if (navigator.locks) navigator.locks.request(key, {signal}, () => connect(signal)).catch(() => {});
    else void connect(signal);
  }
  addEventListener("pagehide", () => { lifetime?.abort(); lifetime = undefined; });
  addEventListener("storage", event => {
    if (event.key !== key) return;
    lifetime?.abort();
    lifetime = undefined;
    token = event.newValue;
    window.zimaDesktopSession = Boolean(token);
    join();
  });
  addEventListener("pageshow", join);
  join();
})();
