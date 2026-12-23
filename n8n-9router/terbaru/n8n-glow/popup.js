const DEFAULTS = {
  enabled: true, color: "#2bff88", intensity: 100, mode: "flow",
  allEdges: true, reverse: false, speed: 1.4, custom: [], rgb: "",
  subDir: "up", check: true, checkFollow: true, checkColor: "#22a565", arrows: true, ring: true, nonstop: true, routerFx: "all", pulse: true,
};
const PRESETS = ["#2bff88", "#ff3fb4", "#ffffff", "#22d3ff", "#a970ff", "#ffd23f", "#ff7a2f", "#ff4560"];
const MAX_CUSTOM = 8;
const SPEED_SUM = 3.6; // the slider shows speed, storage keeps duration
const SWITCHES = ["enabled", "allEdges", "reverse", "check", "checkFollow", "arrows", "ring", "nonstop", "pulse"];
const $ = (id) => document.getElementById(id);
let site = "n8n";
let stored = {};

/** Writes settings for the selected site only. The saved palette is shared. */
function save(patch) {
  const entries = Object.entries(patch).map(([key, value]) => [
    key === "custom" ? key : `${site}.${key}`,
    value,
  ]);
  const scoped = Object.fromEntries(entries);
  Object.assign(stored, scoped);
  chrome.storage.local.set(scoped);
}

const read = (key) => stored[`${site}.${key}`] ?? stored[key] ?? DEFAULTS[key];
let color = DEFAULTS.color;
let custom = [];
let rgb = "";
let accentCycle;

function setRgb(key) {
  rgb = key;
  accentCycle?.cancel();
  const preset = RGB_PRESETS[key];
  if (preset) {
    const frames = [...preset.colors, preset.colors[0]].map((c) => ({ "--accent": c }));
    accentCycle = document.documentElement.animate(frames, { duration: 4200, iterations: Infinity });
  }
  renderRgb();
  renderPalette();
}

function renderRgb() {
  $("rgb").replaceChildren(
    ...Object.entries(RGB_PRESETS).map(([key, { label, colors }]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.style.setProperty("--stops", [...colors, colors[0]].join(", "));
      button.setAttribute("aria-pressed", key === rgb);
      button.onclick = () => {
        const next = key === rgb ? "" : key;
        save({ rgb: next });
        setRgb(next);
      };
      return button;
    }),
  );
}

function hslToHex(h, l) {
  const a = Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function hexToHueLight(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [Math.round(h * 60), Math.round(((max + min) / 2) * 100)];
}

function renderPalette() {
  $("palette").replaceChildren(
    ...[...PRESETS, ...custom].map((value, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.title = value;
      button.style.setProperty("--c", value);
      button.setAttribute("aria-pressed", !rgb && value === color);
      button.onclick = () => pickColor(value);
      if (i >= PRESETS.length) {
        button.oncontextmenu = (e) => {
          e.preventDefault();
          custom = custom.filter((c) => c !== value);
          save({ custom });
          renderPalette();
        };
      }
      return button;
    }),
  );
}

/** A solid color chosen by the person turns the RGB cycle off. */
function pickColor(value, from) {
  if (rgb) {
    save({ rgb: "" });
    setRgb("");
  }
  setColor(value, from);
}

/** `from` names the control being used, so it is not overwritten mid-drag. */
function setColor(value, from) {
  color = value.toLowerCase();
  const [hue, light] = hexToHueLight(color);
  if (from !== "slider") {
    $("hue").value = hue;
    $("light").value = light;
  }
  if (from !== "hex") $("hex").value = color;
  document.documentElement.style.setProperty("--accent", color);
  document.documentElement.style.setProperty("--hue", $("hue").value);
  if (from !== "load") save({ color });
  renderPalette();
}

const showIntensity = () => ($("intensityValue").textContent = `${$("intensity").value}%`);

function showSite(name) {
  site = name;
  for (const id of SWITCHES) $(id).checked = read(id);
  for (const radio of document.querySelectorAll("[name=mode]")) {
    radio.checked = radio.value === read("mode");
  }
  for (const key of ["subDir", "routerFx"]) {
    for (const radio of document.querySelectorAll(`[name=${key}]`)) {
      radio.checked = radio.value === read(key);
    }
  }
  $("routerOptions").hidden = site !== "router";
  $("allEdgesRow").hidden = $("n8nOptions").hidden = site === "router";
  $("checkColor").value = read("checkColor");
  $("checkColorRow").hidden = read("checkFollow");
  $("intensity").value = read("intensity");
  showIntensity();
  $("speed").value = SPEED_SUM - read("speed");
  rgb = "";
  setColor(read("color"), "load");
  setRgb(read("rgb"));
}

function bindControls() {
  for (const id of SWITCHES) {
    $(id).onchange = (e) => {
      save({ [id]: e.target.checked });
      if (id === "checkFollow") $("checkColorRow").hidden = e.target.checked;
    };
  }
  $("checkColor").oninput = (e) => save({ checkColor: e.target.value });
  for (const radio of document.querySelectorAll("[name=mode]")) {
    radio.onchange = () => save({ mode: radio.value });
  }
  for (const key of ["subDir", "routerFx"]) {
    for (const radio of document.querySelectorAll(`[name=${key}]`)) {
      radio.onchange = () => save({ [key]: radio.value });
    }
  }
  for (const radio of document.querySelectorAll("[name=site]")) {
    radio.onchange = () => showSite(radio.value);
  }

  const fromSliders = () => pickColor(hslToHex(+$("hue").value, +$("light").value / 100), "slider");
  $("hue").oninput = fromSliders;
  $("light").oninput = fromSliders;
  $("hex").oninput = (e) => {
    const value = e.target.value.trim().replace(/^#?/, "#");
    if (/^#[0-9a-f]{6}$/i.test(value)) pickColor(value, "hex");
  };
  $("addColor").onclick = () => {
    if (PRESETS.includes(color) || custom.includes(color)) return;
    custom = [...custom, color].slice(-MAX_CUSTOM);
    save({ custom });
    renderPalette();
  };
  $("intensity").oninput = () => {
    showIntensity();
    save({ intensity: +$("intensity").value });
  };
  $("speed").onchange = (e) => save({ speed: SPEED_SUM - Number(e.target.value) });
}

chrome.storage.local.get(null, (all) => {
  stored = all;
  custom = all.custom ?? [];
  bindControls();
  // Open on the tab for the site currently being viewed.
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    const name = tab?.url?.startsWith("https://9router.") ? "router" : "n8n";
    document.querySelector(`[name=site][value=${name}]`).checked = true;
    showSite(name);
  });
});
