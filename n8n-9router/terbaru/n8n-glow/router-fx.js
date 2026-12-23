// "Electric" effect for the 9Router topology: fast orbs, sparks and node heartbeat.
const RouterFx = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  // "combo" is the random-agent effect over a background of glowing dots.
  const REROLL_MS = { all: 2800, random: 1300, combo: 1300 };
  const MAX_RANDOM = 3;
  const picks = new Map(); // edge id -> direction (1: to agent, -1: to router)
  const beats = new Map(); // node element -> heartbeat animation
  let timer = 0;
  let timerMode = "";

  const randomDirection = () => (Math.random() < 0.5 ? -1 : 1);
  const edgeElements = () => [...document.querySelectorAll(".react-flow__edge")];

  /** Active and error edges keep 9Router's own status style. */
  const hasStatus = (el) =>
    Boolean(el.querySelector(".topology-edge-electric")) ||
    [...el.querySelectorAll(":scope > path.react-flow__edge-path")].some(
      (p) => parseFloat(p.style.strokeWidth) > 1.5,
    );

  function reroll(mode) {
    const ids = edgeElements().filter((el) => !hasStatus(el)).map((el) => el.dataset.id);
    picks.clear();
    if (mode !== "all") {
      ids.sort(() => Math.random() - 0.5);
      ids.length = Math.min(ids.length, 1 + Math.floor(Math.random() * MAX_RANDOM));
    }
    for (const id of ids) picks.set(id, randomDirection());
  }

  function svg(name, attributes) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  }

  function createOverlay(d, direction, scale) {
    const group = svg("g", { class: "routerfx" });
    const lines = ["halo", "plasma", "core"].map((name) => svg("path", { class: name, d }));
    group.append(...lines);

    const motion = (seconds, begin) =>
      svg("animateMotion", {
        path: d,
        dur: `${seconds * scale}s`,
        begin: `${-begin}s`,
        repeatCount: "indefinite",
        calcMode: "linear",
        keyPoints: direction > 0 ? "0;1" : "1;0",
        keyTimes: "0;1",
      });
    [5, 3, 4].forEach((r, i) => {
      const orb = svg("circle", { class: "orb", r });
      orb.appendChild(motion(0.55 + i * 0.12, i * 0.23));
      group.appendChild(orb);
    });
    [0, 1].forEach((i) => {
      const spark = svg("circle", { class: "spark", r: 1.8 });
      spark.appendChild(motion(0.32 + i * 0.07, i * 0.17));
      group.appendChild(spark);
    });
    return { group, lines };
  }

  function animateLines([halo, plasma, core], direction, scale) {
    const flow = (path, distance, ms) =>
      path.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -distance * direction }], {
        duration: ms * scale,
        iterations: Infinity,
      });
    flow(plasma, 40, 200);
    flow(core, 28, 120);
    halo.animate([{ opacity: 0.2 }, { opacity: 0.55 }, { opacity: 0.3 }, { opacity: 0.5 }], {
      duration: 420 * scale,
      direction: "alternate",
      iterations: Infinity,
    });
  }

  /** Glowing dots toward the agent, shown while an edge is not picked. */
  function syncDots(el, speed, cycleColor) {
    const path = el.querySelector(":scope > path.react-flow__edge-path");
    const overlay = el.querySelector(":scope > g.routerfx");
    if (!path || hasStatus(el)) return overlay?.remove();

    const d = path.getAttribute("d");
    const key = ["dots", d, speed].join("|");
    if (overlay?.dataset.key === key) return;
    overlay?.remove();
    const group = svg("g", { class: "routerfx dots" });
    for (const name of ["halo", "core"]) {
      const dots = group.appendChild(svg("path", { class: name, d }));
      dots.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -16 }], {
        duration: 600 * (speed / 1.4),
        iterations: Infinity,
      }).startTime = 0;
    }
    group.dataset.key = key;
    el.appendChild(group);
    cycleColor(group);
  }

  function syncEdge(el, speed, cycleColor) {
    const path = el.querySelector(":scope > path.react-flow__edge-path");
    let overlay = el.querySelector(":scope > g.routerfx");
    const direction = picks.get(el.dataset.id);
    if (!path || !direction || hasStatus(el)) return overlay?.remove();

    const d = path.getAttribute("d");
    const key = [d, direction, speed].join("|");
    if (overlay?.dataset.key === key) return;
    overlay?.remove();
    const scale = speed / 1.4;
    const { group, lines } = createOverlay(d, direction, scale);
    group.dataset.key = key;
    el.appendChild(group);
    animateLines(lines, direction, scale);
    group.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    cycleColor(group);
  }

  /** A slow breath. `scale` leaves React Flow's positioning transform untouched. */
  function beat(card, strong, speed) {
    const glow = (px) => `drop-shadow(0 0 ${px}px var(--n8nglow-color))`;
    return card.animate(
      [
        { scale: "1", filter: glow(2) },
        { scale: strong ? "1.04" : "1.025", filter: glow(9) },
      ],
      {
        duration: 900 * (speed / 1.4),
        direction: "alternate",
        easing: "ease-in-out",
        iterations: Infinity,
      },
    );
  }

  function syncNodes(speed, pulse, cycleColor) {
    const busy = new Set(
      (pulse ? edgeElements() : [])
        .filter((el) => picks.has(el.dataset.id) || el.querySelector(".topology-edge-electric"))
        .map((el) => el.dataset.id.replace(/^e-/, "")),
    );
    if (busy.size) busy.add("router");

    const cards = new Set();
    for (const node of document.querySelectorAll(".react-flow__node")) {
      const card = node.firstElementChild;
      if (!card || !busy.has(node.dataset.id)) continue;
      cards.add(card);
      if (beats.get(card)?.speed === speed) continue;
      beats.get(card)?.animation.cancel();
      beats.set(card, { speed, animation: beat(card, node.dataset.id === "router", speed) });
      cycleColor(card);
    }
    for (const [card, { animation }] of beats) {
      if (cards.has(card)) continue;
      animation.cancel();
      beats.delete(card);
    }
  }

  function clear() {
    clearInterval(timer);
    timerMode = "";
    picks.clear();
    document.querySelectorAll("g.routerfx").forEach((el) => el.remove());
    beats.forEach(({ animation }) => animation.cancel());
    beats.clear();
  }

  /** `refresh` asks the page script to sync again after a new random pick. */
  function sync({ mode, speed, pulse }, refresh, cycleColor) {
    if (timerMode !== mode) {
      clear();
      timerMode = mode;
      reroll(mode);
      timer = setInterval(() => {
        reroll(mode);
        refresh();
      }, REROLL_MS[mode]);
    }
    // Edges that appear later join the "all" mode right away.
    if (mode === "all") {
      for (const el of edgeElements()) {
        if (!hasStatus(el) && !picks.has(el.dataset.id)) picks.set(el.dataset.id, randomDirection());
      }
    } else if (!picks.size) {
      reroll(mode);
    }
    edgeElements().forEach((el) => {
      const background = mode === "combo" && !picks.has(el.dataset.id);
      (background ? syncDots : syncEdge)(el, speed, cycleColor);
    });
    syncNodes(speed, pulse, cycleColor);
  }

  return { sync, clear };
})();
