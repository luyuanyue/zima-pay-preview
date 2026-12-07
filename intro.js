(function initIntro() {
  const page = document.documentElement;
  if (!page.classList.contains("intro-pending")) return;

  const intro = document.getElementById("site-intro");
  if (typeof intro?.showModal !== "function") {
    page.classList.remove("intro-pending");
    return;
  }

  const actor = intro.querySelector(".intro-actor");
  const canvas = actor.querySelector("canvas");
  const still = actor.querySelector("img");
  const context = canvas.getContext("2d");
  const title = intro.querySelector(".intro-title");
  const enter = intro.querySelector(".intro-continue");
  const mascot = document.getElementById("mascot-root");
  const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const teamName = title.textContent.trim();
  const letters = Array.from(teamName, (character, index) => {
    const slot = document.createElement("span");
    const glyph = document.createElement("span");
    slot.className = "intro-letter";
    slot.style.setProperty("--letter-index", index);
    slot.setAttribute("aria-hidden", "true");
    glyph.className = "intro-glyph";
    glyph.textContent = character;
    slot.append(glyph);
    return { slot, glyph, offset: 0, speed: 0, angle: 0 };
  });
  title.setAttribute("aria-label", teamName);
  title.replaceChildren(...letters.map(({ slot }) => slot));

  // See the intro export in render_zima_2d.mjs for the atlas layout.
  const runFrames = 12;
  const danceFrames = 24;
  const jumpFrames = 12;
  const runTime = 880;
  const danceTime = 1320;
  const jumpTime = 720;
  const jumpStart = runTime + danceTime;
  const nameTime = jumpStart + 185;
  const readyTime = nameTime + 800;

  const atlas = new Image();
  let useAtlas = false;
  let lastSprite = -1;
  let startTimer;
  let frame;
  let pointer = null;
  let previousFrame = 0;
  let titleVisible = false;
  let ready = false;
  let leaving = false;
  let actorX = 0;
  let actorY = 0;
  let actorSize = 0;

  function setActor(x, y, scaleX = 1) {
    actorX = x;
    actorY = y;
    actor.style.transform = `translate3d(${x}px, ${y}px, 0) scaleX(${scaleX})`;
  }

  function drawSprite(index) {
    const draw = useAtlas && index >= 0;
    still.hidden = draw;
    canvas.hidden = !draw;
    if (!draw || index === lastSprite) return;
    const size = canvas.width;
    context.clearRect(0, 0, size, size);
    context.drawImage(atlas, (index % 8) * size, Math.floor(index / 8) * size, size, size, 0, 0, size, size);
    lastSprite = index;
  }

  function revealTitle() {
    titleVisible = true;
    intro.classList.add("is-title-visible");
    measure();
  }

  function measure() {
    actorSize = actor.offsetWidth;
    if (!titleVisible) return;
    const bounds = title.getBoundingClientRect();
    for (const letter of letters) {
      const width = letter.slot.offsetWidth;
      letter.centerX = bounds.left + letter.slot.offsetLeft + width / 2;
      letter.centerY = bounds.top + bounds.height / 2;
      letter.reachX = width * .64 + 10;
      letter.height = bounds.height;
    }
  }

  function present(timestamp, start) {
    const elapsed = timestamp - start;
    if (elapsed < runTime) {
      const progress = elapsed / runTime;
      const distance = intro.clientWidth / 2 + actorSize * .45;
      setActor(-distance * (1 - progress) ** 1.45, 0);
      drawSprite(Math.floor(elapsed * .018) % runFrames);
    } else if (elapsed < jumpStart) {
      const progress = (elapsed - runTime) / danceTime;
      const step = Math.sin(progress * Math.PI * 2);
      setActor(step * actorSize * .095, -Math.abs(step) * actorSize * .045);
      drawSprite(runFrames + Math.floor(progress * danceFrames));
    } else if (elapsed < jumpStart + jumpTime) {
      const progress = (elapsed - jumpStart) / jumpTime;
      const airborne = Math.max(0, Math.min(1, (progress - .1) / .78));
      const lift = airborne * (1 - airborne) * 4 * actorSize * .32;
      const turn = useAtlas ? Math.max(.28, 1 - Math.max(0, progress - .84) * 4.5) : 1;
      setActor(0, -lift, turn);
      drawSprite(runFrames + danceFrames + Math.floor(progress * jumpFrames));
    } else {
      const settle = Math.min(1, (elapsed - jumpStart - jumpTime) / 165);
      setActor(0, 0, useAtlas ? .28 + .72 * (1 - (1 - settle) ** 2) : 1);
      drawSprite(-1);
    }

    if (!titleVisible && elapsed >= nameTime) revealTitle();
    if (elapsed >= readyTime) {
      ready = true;
      intro.classList.add("is-ready");
      frame = undefined;
      wakeLetters();
    } else {
      frame = requestAnimationFrame((next) => present(next, start));
    }
  }

  function start(hasAtlas) {
    clearTimeout(startTimer);
    if (leaving || !actor.hidden) return;
    useAtlas = hasAtlas;
    actor.hidden = false;
    measure();
    if (!motion) {
      revealTitle();
      intro.classList.add("is-ready");
      return;
    }
    const now = performance.now();
    present(now, now);
  }

  function moveLetters(timestamp) {
    const dt = previousFrame ? Math.min(.032, (timestamp - previousFrame) / 1000) : 1 / 60;
    previousFrame = timestamp;
    let moving = false;
    for (const [index, letter] of letters.entries()) {
      let target = 0;
      if (pointer) {
        const dx = Math.abs(pointer.x - letter.centerX);
        const dy = pointer.y - letter.centerY;
        const horizontal = Math.max(0, 1 - dx / letter.reachX);
        const vertical = Math.max(0, 1 - Math.abs(dy) / (letter.height * 1.15));
        target = -Math.tanh(dy / (letter.height * .16)) * horizontal ** 1.5 * vertical * letter.height * .58;
      }
      letter.speed += ((target - letter.offset) * 185 - letter.speed * 14) * dt;
      letter.offset += letter.speed * dt;
      letter.angle = letter.offset * (index % 2 ? -.13 : .13);
      letter.glyph.style.transform = `translateY(${letter.offset}px) rotate(${letter.angle}deg)`;
      moving ||= Math.abs(target - letter.offset) > .2 || Math.abs(letter.speed) > 2;
    }
    frame = moving ? requestAnimationFrame(moveLetters) : undefined;
    if (!moving) previousFrame = 0;
  }

  function wakeLetters() {
    if (ready && !leaving && frame === undefined) frame = requestAnimationFrame(moveLetters);
  }

  function closeIntro(focusWorkspace) {
    page.classList.remove("intro-pending");
    window.removeEventListener("resize", measure);
    if (motion && !actor.hidden) mascot.classList.add("is-arriving");
    intro.close();
    if (focusWorkspace) {
      (document.getElementById("view-home") || document.getElementById("tab-studio"))?.focus({ preventScroll: true });
    }
  }

  async function leave(focusWorkspace) {
    if (leaving) return;
    leaving = true;
    window.clearTimeout(startTimer);
    cancelAnimationFrame(frame);
    if (!motion || actor.hidden || typeof intro.animate !== "function") {
      closeIntro(focusWorkspace);
      return;
    }

    intro.classList.add("is-leaving");
    const falls = titleVisible ? letters.map((letter, index) => {
      const direction = index % 2 ? 1 : -1;
      const drop = intro.clientHeight - letter.centerY + letter.height * 1.5;
      return letter.glyph.animate([
        { transform: `translateY(${letter.offset}px) rotate(${letter.angle}deg)`, easing: "ease-out" },
        { transform: `translateY(${letter.offset - 8 - (index % 3) * 6}px) rotate(${direction * 7}deg)`, offset: .16, easing: "cubic-bezier(.42, 0, .86, .38)" },
        { transform: `translate(${direction * (18 + index * 5)}px, ${drop}px) rotate(${direction * (25 + index * 3)}deg)` },
      ], { duration: 670 + ((index * 79) % 190), delay: (index % 4) * 28, fill: "both" }).finished;
    }) : [];

    const actorExit = new Promise((resolve) => {
      const fromX = actorX;
      const fromY = actorY;
      const toX = intro.clientWidth / 2 + actorSize;
      const start = performance.now();
      function runOut(timestamp) {
        const elapsed = timestamp - start;
        const progress = Math.max(0, Math.min(1, elapsed / 620));
        setActor(fromX + (toX - fromX) * progress ** 1.45, fromY * (1 - progress) ** 4);
        drawSprite(Math.floor(Math.max(0, elapsed) * .022) % runFrames);
        if (progress < 1) requestAnimationFrame(runOut);
        else resolve();
      }
      requestAnimationFrame(runOut);
    });

    await Promise.allSettled([actorExit, ...falls]);
    page.classList.remove("intro-pending");
    await intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 190, easing: "ease-out", fill: "forwards" }).finished;
    closeIntro(focusWorkspace);
  }

  enter.addEventListener("click", (event) => leave(event.detail === 0));
  intro.addEventListener("cancel", (event) => {
    event.preventDefault();
    leave(true);
  });
  intro.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    pointer = { x: event.clientX, y: event.clientY };
    wakeLetters();
  });
  intro.addEventListener("pointerleave", () => {
    pointer = null;
    wakeLetters();
  });
  window.addEventListener("resize", measure);
  intro.showModal();

  // Keep the opening skippable while the sprite sheet loads.
  const blankTime = 230;
  const openedAt = performance.now();
  startTimer = setTimeout(() => start(false), motion && context ? 1400 : blankTime);
  if (motion && context) {
    atlas.src = "/zima-intro.webp";
    atlas.decode().then(() => true, () => false).then((loaded) => {
      if (leaving || !actor.hidden) return;
      clearTimeout(startTimer);
      startTimer = setTimeout(() => start(loaded), Math.max(0, blankTime - (performance.now() - openedAt)));
    });
  }
})();
