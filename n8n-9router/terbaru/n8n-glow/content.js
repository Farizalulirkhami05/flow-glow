(() => {
  const DEFAULTS = { enabled: true, color: "#2bff88", intensity: 100, mode: "flow", allEdges: true, rgb: "", reverse: false, speed: 1.4,
    subDir: "up", check: true, checkFollow: true, checkColor: "#22a565", arrows: true, ring: true, nonstop: true, routerFx: "all", pulse: true };
  const SVG_NS = "http://www.w3.org/2000/svg";
  const PULSE = 26; // pulse length, percent of the edge
  const CHECK_LAG = 700; // ms the border glows before the check appears
  const BEAD_GAP = 16; // px, must match the bead stroke-dasharray
  let settings = { ...DEFAULTS };
  let scheduled = false;
  const colorCycles = new WeakMap();

  // A registered <color> lets the custom property fade instead of jumping.
  const registration = document.createElement("style");
  registration.textContent =
    '@property --n8nglow-color { syntax: "<color>"; inherits: true; initial-value: #2bff88; }';
  document.head.appendChild(registration);

  /** Offsetting each stage makes the colors travel along the workflow. */
  function cycleColor(el, stage, total) {
    colorCycles.get(el)?.cancel();
    const preset = RGB_PRESETS[settings.rgb];
    if (!preset) return;
    const frames = [...preset.colors, preset.colors[0]].map((c) => ({ "--n8nglow-color": c }));
    const animation = el.animate(frames, {
      duration: settings.speed * 3000,
      iterations: Infinity,
      iterationStart: 1 - stage / total,
    });
    animation.startTime = 0;
    colorCycles.set(el, animation);
  }


  const isLive = () => settings.enabled && settings.mode !== "off";

  const isDashed = (path) => Boolean(path.style.strokeDasharray);

  // 9Router draws its topology with React Flow, from the router to each provider.
  const isRouter = location.hostname.startsWith("9router.");
  const SITE = isRouter ? "router" : "n8n"; // each site keeps its own settings
  const slotMs = () => settings.speed * (isRouter ? 500 : 1000);

  /** Active and error edges are thicker; they keep 9Router's own status style. */
  function readRouterEdges() {
    return [...document.querySelectorAll(".react-flow__edge")].map((el) => {
      const paths = [...el.querySelectorAll(":scope > path.react-flow__edge-path")];
      const status =
        el.querySelector(".topology-edge-electric") ||
        paths.some((p) => parseFloat(p.style.strokeWidth) > 1.5);
      return { el, paths: status ? [] : paths, sub: false };
    });
  }

  function readEdges() {
    return [...document.querySelectorAll('g[data-test-id="edge"]')].map((el) => {
      const paths = [...el.querySelectorAll("path.vue-flow__edge-path")];
      return {
        el,
        paths,
        source: el.dataset.sourceNodeName,
        target: el.dataset.targetNodeName,
        sub: paths.some(isDashed), // model / memory / tool connection
      };
    });
  }

  /** Orders edges as the workflow runs: input, then sub-nodes, then output. */
  function computeStages(edges) {
    const main = edges.filter((e) => !e.sub);
    const level = new Map();
    // Longest path from the trigger. The pass limit keeps loops finite.
    for (let pass = 0; pass < main.length; pass++) {
      let changed = false;
      for (const { source, target } of main) {
        const next = (level.get(source) ?? 0) + 1;
        if (next > (level.get(target) ?? 0)) {
          level.set(target, next);
          changed = true;
        }
      }
      if (!changed) break;
    }
    const parent = new Map(edges.filter((e) => e.sub).map((e) => [e.source, e.target]));
    const levelOf = (node, seen = new Set()) => {
      if (level.has(node) || !parent.has(node) || seen.has(node)) return level.get(node) ?? 0;
      return levelOf(parent.get(node), seen.add(node));
    };
    const raw = edges.map((e) => (e.sub ? 2 * levelOf(e.target) - 1 : 2 * levelOf(e.source)));
    const ranks = [...new Set(raw)].sort((a, b) => a - b);
    return { stages: raw.map((r) => ranks.indexOf(r)), total: ranks.length };
  }

  /** Request edges get a double slot, so both legs keep the normal speed. */
  function buildTimeline(edges, stages, total) {
    const weights = Array(total).fill(1);
    edges.forEach((edge, i) => {
      if (isRequest(edge) && stages[i] >= 0) weights[stages[i]] = 2;
    });
    const units = weights.reduce((sum, w) => sum + w, 0) || 1;
    let used = 0;
    const windows = weights.map((w) => [used / units, (used += w) / units]);
    // Reverse direction mirrors the whole timeline.
    return { units, windows: settings.reverse ? windows.map(([a, b]) => [1 - b, 1 - a]) : windows };
  }

  const isRequest = (edge) => !isRouter && edge.sub && settings.subDir === "round";

  /** 1 runs source -> target. Sub-node paths start below and end at the agent. */
  function directionOf(edge) {
    if (!isRouter && edge.sub) return settings.subDir === "down" ? -1 : 1;
    return settings.reverse ? -1 : 1;
  }

  /** One leg per travel direction. Paths run from the sub-node to the agent. */
  function legsFor([start, end], request, dir) {
    if (!request) return [{ start, end, dir }];
    const middle = (start + end) / 2;
    return [
      { start, end: middle, dir: -1 }, // request: agent -> sub-node
      { start: middle, end, dir: 1 }, // response: sub-node -> agent
    ];
  }

  /** The pulse is off the path at both ends of a leg, so switching is invisible. */
  function pulseFrames(legs) {
    const frames = [{ offset: 0, strokeDashoffset: PULSE, opacity: 0 }];
    for (const { start, end, dir } of legs) {
      const [from, to] = dir > 0 ? [PULSE, -100] : [-100, PULSE];
      frames.push(
        { offset: start, strokeDashoffset: from, opacity: 0 },
        { offset: start, strokeDashoffset: from, opacity: 1 },
        { offset: end, strokeDashoffset: to, opacity: 1 },
        { offset: end, strokeDashoffset: to, opacity: 0 },
      );
    }
    frames.push({ offset: 1, strokeDashoffset: PULSE, opacity: 0 });
    return frames;
  }

  /**
   * Beads never stop: they run forward and turn back only during a request leg.
   * Each segment travels a whole number of gaps, so the loop has no visible seam.
   */
  function beadFrames(legs, duration, idle) {
    const speed = (2 * BEAD_GAP) / slotMs(); // px per ms
    const marks = [...new Set([0, 1, ...legs.flatMap((l) => [l.start, l.end])])].sort((a, b) => a - b);
    let position = 0;
    const frames = [{ offset: 0, strokeDashoffset: 0 }];
    for (let i = 1; i < marks.length; i++) {
      const middle = (marks[i - 1] + marks[i]) / 2;
      const dir = legs.find((l) => middle > l.start && middle < l.end)?.dir ?? idle;
      const gaps = Math.max(1, Math.round(((marks[i] - marks[i - 1]) * duration * speed) / BEAD_GAP));
      position -= dir * gaps * BEAD_GAP;
      frames.push({ offset: marks[i], strokeDashoffset: position });
    }
    return frames;
  }

  /** Keeps an edge bright only during its turn in the workflow sequence. */
  function turnFrames([start, end]) {
    return [
      { offset: 0, opacity: 0.8 },
      { offset: start, opacity: 0.8 },
      { offset: start, opacity: 1 },
      { offset: end, opacity: 1 },
      { offset: end, opacity: 0.8 },
      { offset: 1, opacity: 0.8 },
    ];
  }

  function edgeTiming(edge, window, units) {
    const request = isRequest(edge);
    const sequenced = !settings.nonstop && settings.mode === "flow" || settings.mode === "combo";
    // Without a sequence every edge loops on its own, all at the same time.
    const legs = legsFor(sequenced ? window : [0, 1], request, directionOf(edge));
    const duration = slotMs() * (sequenced ? units : request ? 2 : 1);
    return { legs, duration };
  }

  /** Repeating dashes over a whole path length: no empty moment, no seam. */
  function streamFrames(request, dir) {
    const offsets = request ? [0, 100, 0] : [0, -100 * dir];
    return offsets.map((strokeDashoffset) => ({ strokeDashoffset }));
  }

  function animatePath(path, edge, window, units) {
    const request = isRequest(edge);
    const dir = directionOf(edge);
    const bead = path.classList.contains("bead");
    const { legs, duration } = edgeTiming(edge, window, units);
    const stream = settings.nonstop && !bead;
    path.classList.toggle("stream", stream);
    const frames = bead ? beadFrames(legs, duration, dir) : stream ? streamFrames(request, dir) : pulseFrames(legs);
    const timing = { duration, iterations: Infinity };
    // A shared start time keeps every edge in step, even ones added later.
    path.animate(frames, timing).startTime = 0;
    if (!settings.nonstop && settings.mode === "combo" && bead) path.animate(turnFrames(window), timing).startTime = 0;
  }

  /** A looping animation whose first keyframe happens at `time` (0..1). */
  function loopAt(el, frames, time, duration) {
    const timing = { duration, iterations: Infinity, iterationStart: (1 - time) % 1 };
    el.animate(frames, timing).startTime = 0;
  }

  /** The arrow flashes when the pulse head reaches it, then stays softly lit. */
  function createArrow(atStart, leg, duration) {
    const holder = document.createElementNS(SVG_NS, "g");
    holder.classList.add("n8nglow-arrow");
    holder.dataset.end = atStart ? "start" : "end";
    const shape = document.createElementNS(SVG_NS, "path");
    shape.setAttribute("d", "M-9 -7L4 0L-9 7Z");
    holder.appendChild(shape);
    if (settings.nonstop) {
      shape.animate(
        [{ opacity: 0.7, transform: "scale(1)" }, { opacity: 1, transform: "scale(1.3)" }],
        { duration: slotMs() / 2, direction: "alternate", iterations: Infinity, easing: "ease-in-out" },
      ).startTime = 0;
    } else if (leg) {
      // The head covers the 100 path units in 100 of the 126 units travelled.
      const arrive = leg.start + (leg.end - leg.start) * (100 / (100 + PULSE));
      const fade = Math.min(0.5, (slotMs() * 0.7) / duration);
      loopAt(
        shape,
        [
          { offset: 0, opacity: 1, transform: "scale(1.5)" },
          { offset: fade, opacity: 0.8, transform: "scale(1)" },
          { offset: 0.95, opacity: 0.8, transform: "scale(1)" },
          { offset: 1, opacity: 1, transform: "scale(1.5)" },
        ],
        arrive % 1,
        duration,
      );
    }
    return holder;
  }

  function addArrows(overlays, edge, window, units) {
    const { legs, duration } = edgeTiming(edge, window, units);
    const towardEnd = legs.find((l) => l.dir > 0);
    const towardStart = legs.find((l) => l.dir < 0);
    // A reversed main edge has no leg toward the end, only toward the start.
    if (towardEnd || !towardStart) {
      overlays[overlays.length - 1].appendChild(createArrow(false, towardEnd, duration));
    }
    if (towardStart) overlays[0].appendChild(createArrow(true, towardStart, duration));
  }

  /** Arrows sit just inside the path ends and follow them when a node moves. */
  function placeArrow(holder, path) {
    const length = path.getTotalLength();
    const atStart = holder.dataset.end === "start";
    const inset = Math.min(10, length / 2);
    const tip = atStart ? inset : length - inset;
    const tail = atStart ? tip + 1 : tip - 1;
    const a = path.getPointAtLength(tail);
    const b = path.getPointAtLength(tip);
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    holder.setAttribute("transform", `translate(${b.x} ${b.y}) rotate(${angle})`);
  }

  function createOverlay() {
    const group = document.createElementNS(SVG_NS, "g");
    group.classList.add("n8nglow");
    const comet = ["halo", "mid", "core", "spark"];
    const beads = ["halo bead", "core bead"];
    // Flow and comet get faint beads underneath, so the line never looks stopped.
    const layers =
      { dots: beads, combo: [...beads, ...comet] }[settings.mode] ?? ["ambient bead", ...comet];
    for (const name of layers) {
      const path = document.createElementNS(SVG_NS, "path");
      path.classList.add(...name.split(" "));
      group.appendChild(path);
    }
    return group;
  }

  function syncEdge(edge, stage, total, timeline) {
    const { el, paths, sub } = edge;
    const active = isLive() && paths.length > 0 && (isRouter || settings.allEdges || sub);
    const window = timeline.windows[stage];
    let overlays = el.querySelectorAll(":scope > g.n8nglow");
    el.classList.toggle("n8nglow-on", active);
    el.classList.toggle("n8nglow-arrows", active && !isRouter && settings.arrows);

    const key = active ? [settings.mode, settings.speed, settings.reverse, settings.rgb, settings.subDir, settings.arrows, settings.nonstop, stage, total, window, timeline.units].join("|") : "";
    const stale = el.dataset.n8nglow !== key || overlays.length !== (active ? paths.length : 0);
    if (stale) {
      overlays.forEach((o) => o.remove());
      if (active) paths.forEach(() => el.appendChild(createOverlay()));
      el.dataset.n8nglow = key;
      if (active) cycleColor(el, stage, total);
      else colorCycles.get(el)?.cancel();
      overlays = el.querySelectorAll(":scope > g.n8nglow");
      if (active && !isRouter && settings.arrows) addArrows(overlays, edge, window, timeline.units);
    }

    overlays.forEach((overlay, i) => {
      const d = paths[i].getAttribute("d");
      for (const holder of overlay.querySelectorAll(":scope > .n8nglow-arrow")) {
        placeArrow(holder, paths[i]);
      }
      for (const path of overlay.querySelectorAll(":scope > path")) {
        if (path.getAttribute("d") !== d) path.setAttribute("d", d);
        if (!stale) continue;
        if (!path.classList.contains("bead")) path.setAttribute("pathLength", "100");
        animatePath(path, edge, window, timeline.units);
      }
    });
  }

  /** When each node counts as passed, as a fraction of the loop. */
  function passTimes(edges, stages, timeline) {
    const times = new Map();
    const subTargets = new Map(); // agent -> moment all its sub-nodes answered
    const at = (t) => (settings.reverse ? 1 - t : t);
    edges.forEach((edge, i) => {
      if (stages[i] < 0) return;
      const window = timeline.windows[stages[i]];
      const [a, b] = settings.reverse ? [1 - window[1], 1 - window[0]] : window;
      if (edge.sub) {
        times.set(edge.source, at(isRequest(edge) ? (a + b) / 2 : a));
        subTargets.set(edge.target, at(b));
      } else {
        if (!times.has(edge.source)) times.set(edge.source, at(a));
        times.set(edge.target, at(b));
      }
    });
    // An agent is done only after its sub-nodes have replied.
    for (const [node, time] of subTargets) times.set(node, time);
    return times;
  }

  /**
   * The check pops when the flow passes and stays for almost a whole loop. It
   * fades just before the next pass, so nodes never reset all at once.
   */
  function animateCheck(mark, time, duration) {
    const lag = settings.ring ? CHECK_LAG : 0;
    if (settings.nonstop) {
      // Plays once, in workflow order, then the check stays.
      const intro = { delay: time * duration + lag, fill: "backwards" };
      mark.animate([{ opacity: 0 }, { opacity: 1 }], { ...intro, duration: 200 });
      mark.firstElementChild.animate(
        [{ transform: "scale(0.3)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }],
        { ...intro, duration: 400 },
      );
      return;
    }
    const gap = Math.min(lag / duration, 0.3);
    const timing = { duration, iterations: Infinity, iterationStart: (1 - time - gap + 1) % 1 };
    const fade = Math.min(0.12, 500 / duration);
    const pop = Math.min(0.06, 280 / duration);
    mark.animate(
      [
        { offset: 0, opacity: 0 },
        { offset: pop, opacity: 1 },
        { offset: 1 - gap - fade, opacity: 1 },
        { offset: 1 - gap, opacity: 0 },
        { offset: 1, opacity: 0 },
      ],
      timing,
    ).startTime = 0;
    mark.firstElementChild.animate(
      [
        { offset: 0, transform: "scale(0.3)" },
        { offset: pop, transform: "scale(1.25)" },
        { offset: pop * 2, transform: "scale(1)" },
        { offset: 1, transform: "scale(1)" },
      ],
      timing,
    ).startTime = 0;
  }

  function createCheck() {
    const mark = document.createElement("span");
    mark.className = "n8nglow-check";
    mark.innerHTML = '<b><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></b>';
    return mark;
  }

  /** Spinning light on the border: bright on arrival, gone a moment later. */
  function animateRing(ring, time, duration) {
    if (settings.nonstop) {
      const delay = time * duration;
      ring.style.opacity = 1;
      ring.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay, fill: "backwards" });
      ring.lastElementChild.animate(
        [{ opacity: 0.9, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.18)" }],
        { duration: slotMs(), iterations: Infinity, delay },
      );
      return;
    }
    const at = (ms) => Math.min(ms / duration, 0.9);
    const hold = at(slotMs() * 0.9);
    loopAt(
      ring,
      [
        { offset: 0, opacity: 0 },
        { offset: at(120), opacity: 1 },
        { offset: hold, opacity: 1 },
        { offset: Math.min(hold + at(slotMs()), 0.98), opacity: 0 },
        { offset: 1, opacity: 0 },
      ],
      time,
      duration,
    );
    // Shockwave that expands from the border once.
    loopAt(
      ring.lastElementChild,
      [
        { offset: 0, opacity: 1, transform: "scale(1)" },
        { offset: at(600), opacity: 0, transform: "scale(1.22)" },
        { offset: 1, opacity: 0, transform: "scale(1.22)" },
      ],
      time,
      duration,
    );
  }

  function createRing() {
    const ring = document.createElement("span");
    ring.className = "n8nglow-ring";
    ring.innerHTML = "<i></i><em></em>";
    return ring;
  }

  /** Adds, keeps or removes one node effect. */
  function syncEffect(shape, className, create, play, time, duration) {
    let effect = shape.querySelector(`:scope > .${className}`);
    if (time === undefined) return effect?.remove();
    const follow = className === "n8nglow-ring" || settings.checkFollow;
    const key = [time, duration, follow, settings.rgb, settings.speed, settings.nonstop, settings.ring].join("|");
    if (effect?.dataset.key === key) return;
    effect?.remove();
    effect = create();
    effect.dataset.key = key;
    shape.appendChild(effect);
    play(effect, time, duration);
    if (follow) cycleColor(effect, 0, 1);
  }

  function syncNodes(times, timeline) {
    const duration = slotMs() * timeline.units;
    for (const node of document.querySelectorAll('[data-test-id="canvas-node"]')) {
      const shape = node.querySelector('[data-test-id^="canvas-"][data-test-id$="-node"]');
      if (!shape) continue;
      const time = isLive() ? times.get(node.dataset.nodeName) : undefined;
      const when = (on) => (on ? time : undefined);
      syncEffect(shape, "n8nglow-check", createCheck, animateCheck, when(settings.check), duration);
      syncEffect(shape, "n8nglow-ring", createRing, animateRing, when(settings.ring), duration);
    }
  }

  function syncAll() {
    scheduled = false;
    if (isRouter) {
      if (isLive() && settings.routerFx !== "off") {
        const none = { windows: [], units: 1 };
        readRouterEdges().forEach((edge) => syncEdge({ ...edge, paths: [] }, 0, 1, none));
        const options = { mode: settings.routerFx, speed: settings.speed, pulse: settings.pulse };
        RouterFx.sync(options, schedule, (el) => cycleColor(el, 0, 1));
        return;
      }
      RouterFx.clear();
      // No execution order here, so providers take turns one after another.
      const edges = readRouterEdges();
      const total = edges.filter((e) => e.paths.length).length;
      let turn = 0;
      const timeline = buildTimeline([], [], total || 1);
      edges.forEach((edge) => syncEdge(edge, edge.paths.length ? turn++ : 0, total, timeline));
      return;
    }
    const edges = readEdges();
    const visible = edges.filter((e) => settings.allEdges || e.sub);
    const { stages, total } = computeStages(edges);
    // Skipped edges must not leave an empty time slot in the sequence.
    const used = [...new Set(visible.map((e) => stages[edges.indexOf(e)]))].sort((a, b) => a - b);
    // -1 marks an edge that is not animated.
    const slots = stages.map((stage) => used.indexOf(stage));
    const count = used.length || total || 1;
    const timeline = buildTimeline(edges, slots, count);
    edges.forEach((edge, i) => syncEdge(edge, Math.max(slots[i], 0), count, timeline));
    syncNodes(passTimes(edges, slots, timeline), timeline);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(syncAll);
  }

  function applySettings() {
    const root = document.documentElement;
    root.style.setProperty("--n8nglow-color", settings.color);
    root.style.setProperty("--n8nglow-intensity", settings.intensity / 100);
    root.dataset.n8nglowMode = settings.mode;
    if (settings.checkFollow) root.style.removeProperty("--n8nglow-check");
    else root.style.setProperty("--n8nglow-check", settings.checkColor);
    schedule();
  }

  chrome.storage.local.get(null, (stored) => {
    // Unprefixed keys are settings saved by earlier versions.
    for (const key of Object.keys(DEFAULTS)) {
      settings[key] = stored[`${SITE}.${key}`] ?? stored[key] ?? DEFAULTS[key];
    }
    applySettings();
    new MutationObserver(schedule).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["d", "style"],
    });
  });

  chrome.storage.onChanged.addListener((changes) => {
    let changed = false;
    for (const [name, { newValue }] of Object.entries(changes)) {
      const [site, key] = name.split(".");
      if (site !== SITE) continue;
      settings[key] = newValue;
      changed = true;
    }
    if (changed) applySettings();
  });
})();
