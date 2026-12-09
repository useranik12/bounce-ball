(function () {
"use strict";

var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function list(selector) {
  try { return Array.prototype.slice.call(document.querySelectorAll(selector)); } catch (e) { return []; }
}

var xBad = ["__proto__", "prototype", "constructor", "__defineGetter__", "__lookupGetter__"];
function xP(o, k) {
  if (o === null || o === undefined) return undefined;
  if (typeof k === "string" && xBad.indexOf(k) >= 0) return undefined;
  if (typeof o === "string") return k === "length" ? o.length : undefined;
  if (Array.isArray(o)) {
    if (k === "length") return o.length;
    var i = typeof k === "number" ? k : /^\d+$/.test(k) ? Number(k) : NaN;
    return Number.isInteger(i) ? o[i] : undefined;
  }
  if (typeof o === "object") return Object.prototype.hasOwnProperty.call(o, String(k)) ? o[String(k)] : undefined;
  return undefined;
}
function xT(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "function") return "";
  return JSON.stringify(v);
}
function xE(v, f) {
  var empty = v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0) ||
    (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
  return empty ? f : v;
}
function xI(c, a, b) { return c ? a : b; }
function xPlus(l, r) {
  if (typeof l === "number" && typeof r === "number") return l + r;
  var out = xT(l) + xT(r);
  if (out.length > 100000) throw new Error("The text is too long.");
  return out;
}
function xQ(l, r) {
  return l === r || (l != null && r != null && typeof l !== "object" && typeof r !== "object" && String(l) === String(r));
}

var keptResults = {};
function keepResult(name, value) {
  var text;
  try { text = JSON.stringify(value); } catch (e) { text = undefined; }
  if (text !== undefined && text.length > 10000000) throw { code: "result-too-large", message: "The result is too large to keep on the page." };
  keptResults[name] = value === undefined ? null : value;
  if (typeof stateApi !== "undefined" && stateApi) stateApi.results(name);
}
var rx = {};
(function (k, f) { k.forEach(function (s, i) { rx[s] = f[i]; }); })([], []);

var PLAYER = "[data-nxt-media]";
var IDLE_MS = 2500;
function mediaOf(player) { return player.querySelector("[data-nxt-el]"); }
function playerOf(el) { return el instanceof Element ? el.closest(PLAYER) : null; }
function num(value, fallback) {
  var n = Number(value);
  return value !== null && value !== "" && isFinite(n) ? n : fallback;
}
function clamp(n, low, high) { return Math.min(high, Math.max(low, n)); }
function fraction(el, name, value) {
  if (el) el.style.setProperty(name, String(clamp(value, 0, 1)));
}
function press(player, kind, on) {
  Array.prototype.forEach.call(player.querySelectorAll('[data-nxt-btn="' + kind + '"]'), function (b) {
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
function clock(seconds) {
  var total = isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  var h = Math.floor(total / 3600);
  var m = Math.floor((total % 3600) / 60);
  var s = String(total % 60).padStart(2, "0");
  return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
}
function startOf(player) { return num(player.getAttribute("data-start"), 0); }
function captionTrack(media) {
  var tracks = Array.prototype.slice.call(media.textTracks);
  for (var i = 0; i < tracks.length; i++)
    if (tracks[i].kind === "captions" || tracks[i].kind === "subtitles") return tracks[i];
  return null;
}
function sync(player) {
  var media = mediaOf(player);
  if (!media) return;
  var duration = isFinite(media.duration) ? media.duration : 0;
  var state = media.ended ? "ended" : media.paused ? "paused" : "playing";
  player.setAttribute("data-state", state);
  player.toggleAttribute("data-muted", media.muted || media.volume === 0);
  player.toggleAttribute("data-loop", media.loop);
  player.toggleAttribute("data-fullscreen", document.fullscreenElement === player);
  player.toggleAttribute("data-buffering", !media.paused && media.readyState < 3);
  var seek = player.querySelector("[data-nxt-seek]");
  fraction(seek, "--nxt-p", duration > 0 ? media.currentTime / duration : 0);
  if (seek && media.buffered.length > 0 && duration > 0)
    fraction(seek, "--nxt-b", media.buffered.end(media.buffered.length - 1) / duration);
  var seekInput = seek ? seek.querySelector("input") : null;
  if (seekInput && !seekInput.hasAttribute("data-dragging")) {
    seekInput.value = String(duration > 0 ? Math.round((media.currentTime / duration) * 1000) : 0);
    seekInput.setAttribute("aria-valuetext", clock(media.currentTime) + " of " + clock(duration));
  }
  var current = player.querySelector("[data-nxt-current]");
  if (current) current.textContent = clock(media.currentTime);
  var length = player.querySelector("[data-nxt-duration]");
  if (length) length.textContent = clock(duration);
  var level = media.muted ? 0 : media.volume;
  var vol = player.querySelector("[data-nxt-vol]");
  fraction(vol, "--nxt-p", level);
  var volInput = vol ? vol.querySelector("input") : null;
  if (volInput) volInput.value = String(Math.round(level * 100));
  press(player, "play", state === "playing");
  press(player, "mute", media.muted || media.volume === 0);
  press(player, "loop", media.loop);
  press(player, "fullscreen", document.fullscreenElement === player);
  var track = captionTrack(media);
  press(player, "captions", !!track && track.mode === "showing");
  var speed = player.querySelector("[data-nxt-btn='speed']");
  if (speed) speed.textContent = Number(media.playbackRate.toFixed(3)) + "x";
}
function mount(player) {
  var media = mediaOf(player);
  if (!media || player.hasAttribute("data-nxt-ready")) return;
  if (player.getAttribute("data-controls") === "custom") media.removeAttribute("controls");
  media.playbackRate = num(player.getAttribute("data-speed"), 1);
  var track = captionTrack(media);
  if (track) track.mode = "hidden";
  var start = startOf(player);
  if (start > 0) {
    var seekToStart = function () { if (media.currentTime < start) media.currentTime = start; };
    if (media.readyState >= 1) seekToStart();
    else media.addEventListener("loadedmetadata", seekToStart, { once: true });
  }
  player.setAttribute("data-nxt-ready", "");
  sync(player);
}
function play(media) { return media.play(); }
function wanted(mode, now, yes, no) {
  if (yes.indexOf(mode) >= 0) return true;
  if (no.indexOf(mode) >= 0) return false;
  return !now;
}
function nextSpeed(player, current) {
  var speeds = (player.getAttribute("data-speeds") || "").split(",").map(Number).filter(function (n) {
    return isFinite(n) && n > 0;
  });
  if (speeds.length === 0) return 1;
  for (var i = 0; i < speeds.length; i++) if (speeds[i] > current + 0.001) return speeds[i];
  return speeds[0];
}
function command(player, name, params) {
  var media = mediaOf(player);
  if (!media) return null;
  var duration = isFinite(media.duration) ? media.duration : 0;
  function seekTo(seconds) {
    media.currentTime = clamp(seconds, 0, duration > 0 ? duration : Math.max(seconds, 0));
  }
  if (name === "play") return play(media);
  if (name === "toggle") return media.paused || media.ended ? play(media) : media.pause();
  if (name === "skip") {
    var seconds = Number(params.seconds);
    if (isFinite(seconds)) seekTo(media.currentTime + seconds);
    return null;
  }
  if (name === "seek") {
    var value = Number(params.value);
    if (isFinite(value) && value >= 0 && duration > 0) seekTo((clamp(value, 0, 100) / 100) * duration);
    return null;
  }
  if (name === "mute") { media.muted = wanted("toggle", media.muted, ["mute"], ["unmute"]); return null; }
  if (name === "nextSpeed") { media.playbackRate = nextSpeed(player, media.playbackRate); return null; }
  if (name === "loop") { media.loop = wanted("toggle", media.loop, ["on"], ["off"]); return null; }
  if (name === "captions") {
    var track = captionTrack(media);
    if (track) track.mode = wanted("toggle", track.mode === "showing", ["show"], ["hide"]) ? "showing" : "hidden";
    return null;
  }
  if (name === "fullscreen") {
    var now = document.fullscreenElement === player;
    if (wanted("toggle", now, ["on"], ["off"]) === now) return null;
    if (now) return document.exitFullscreen();
    return player.requestFullscreen ? player.requestFullscreen() : null;
  }
  if (name === "pip") {
    if (!document.pictureInPictureEnabled || typeof media.requestPictureInPicture !== "function") return null;
    return document.pictureInPictureElement === media ? document.exitPictureInPicture() : media.requestPictureInPicture();
  }
  return null;
}
function run(player, name, params) {
  var result = null;
  try { result = command(player, name, params || {}); } catch (e) { result = null; }
  Promise.resolve(result).catch(function () {}).then(function () { sync(player); });
}
function isEditable(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

Array.prototype.forEach.call(document.querySelectorAll(PLAYER), mount);

var timers = new WeakMap();
function wake(player) {
  player.removeAttribute("data-idle");
  window.clearTimeout(timers.get(player));
  if (player.hasAttribute("data-autohide"))
    timers.set(player, window.setTimeout(function () { player.setAttribute("data-idle", ""); }, IDLE_MS));
}
["pointermove", "pointerdown", "keydown", "focusin"].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var player = playerOf(e.target);
    if (player) wake(player);
  });
});
["loadedmetadata", "durationchange", "timeupdate", "progress", "play", "playing", "pause", "ended", "seeking", "seeked", "waiting", "canplay", "volumechange", "ratechange", "emptied", "enterpictureinpicture", "leavepictureinpicture"].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var player = playerOf(e.target);
    if (!player || e.target !== mediaOf(player)) return;
    sync(player);
    if (e.type === "playing") wake(player);
  }, true);
});
document.addEventListener("fullscreenchange", function () {
  Array.prototype.forEach.call(document.querySelectorAll(PLAYER), sync);
});
document.addEventListener("pointerout", function (e) {
  var player = playerOf(e.target);
  var into = e.relatedTarget;
  if (player && player.hasAttribute("data-autohide") && !(into instanceof Node && player.contains(into)))
    player.setAttribute("data-idle", "");
});
document.addEventListener("click", function (e) {
  var player = playerOf(e.target);
  if (!player || !(e.target instanceof Element)) return;
  var button = e.target.closest("[data-nxt-btn]");
  if (button && player.contains(button)) {
    var kind = button.getAttribute("data-nxt-btn") || "";
    if (kind === "big") run(player, "play");
    else if (kind === "play") run(player, "toggle");
    else if (kind === "mute") run(player, "mute");
    else if (kind === "loop") run(player, "loop");
    else if (kind === "captions") run(player, "captions");
    else if (kind === "pip") run(player, "pip");
    else if (kind === "fullscreen") run(player, "fullscreen");
    else if (kind === "speed") run(player, "nextSpeed");
    else if (kind === "back" || kind === "forward") {
      var seconds = Number(button.getAttribute("data-skip")) || 10;
      run(player, "skip", { seconds: String(kind === "back" ? -seconds : seconds) });
    }
    return;
  }
  if (player.hasAttribute("data-click") && e.target.matches("[data-nxt-el]")) run(player, "toggle");
});
document.addEventListener("dblclick", function (e) {
  var player = playerOf(e.target);
  if (player && player.getAttribute("data-kind") === "video" && e.target instanceof Element && e.target.matches("[data-nxt-el]"))
    run(player, "fullscreen");
});
document.addEventListener("input", function (e) {
  var input = e.target;
  if (!(input instanceof HTMLInputElement) || !input.matches("[data-nxt-slider]")) return;
  var player = playerOf(input);
  var media = player && mediaOf(player);
  if (!player || !media) return;
  var value = Number(input.value);
  if (input.getAttribute("data-nxt-slider") === "seek") {
    if (isFinite(media.duration)) media.currentTime = (value / 1000) * media.duration;
  } else {
    media.volume = value / 100;
    media.muted = value === 0;
  }
  sync(player);
});
document.addEventListener("pointerdown", function (e) {
  if (e.target instanceof HTMLInputElement && e.target.matches("[data-nxt-slider]")) e.target.setAttribute("data-dragging", "");
});
document.addEventListener("pointerup", function () {
  Array.prototype.forEach.call(document.querySelectorAll("[data-dragging]"), function (el) { el.removeAttribute("data-dragging"); });
});
document.addEventListener("pointermove", function (e) {
  var seek = e.target instanceof Element ? e.target.closest("[data-nxt-seek]") : null;
  var player = playerOf(seek);
  var media = player && mediaOf(player);
  var tip = seek ? seek.querySelector("[data-nxt-tip]") : null;
  if (!seek || !media || !tip || !isFinite(media.duration)) return;
  var box = seek.getBoundingClientRect();
  var x = Math.min(box.width, Math.max(0, e.clientX - box.left));
  tip.style.setProperty("--nxt-tip-x", x + "px");
  tip.textContent = clock((x / (box.width || 1)) * media.duration);
});
document.addEventListener("keydown", function (e) {
  var player = playerOf(e.target);
  if (!player || !player.hasAttribute("data-keys") || e.ctrlKey || e.altKey || e.metaKey) return;
  var target = e.target;
  var onControl = target instanceof HTMLElement && target.matches("button,a,[data-nxt-slider]");
  if (isEditable(target) && !target.matches("[data-nxt-slider]")) return;
  var skip = Number(player.getAttribute("data-skip")) || 10;
  var key = e.key;
  var handled = true;
  if ((key === " " || key === "Enter") && onControl) handled = false;
  else if (key === " " || key === "k") run(player, "toggle");
  else if (key === "ArrowLeft" && !target.matches("[data-nxt-slider]")) run(player, "skip", { seconds: String(-skip) });
  else if (key === "ArrowRight" && !target.matches("[data-nxt-slider]")) run(player, "skip", { seconds: String(skip) });
  else if (key === "m") run(player, "mute");
  else if (key === "f" && player.getAttribute("data-kind") === "video") run(player, "fullscreen");
  else if (key === "c" && player.getAttribute("data-kind") === "video") run(player, "captions");
  else if (key === "Home") run(player, "seek", { value: "0" });
  else if (key === "End") run(player, "seek", { value: "100" });
  else if ("0123456789".indexOf(key) >= 0 && key.length === 1) run(player, "seek", { value: String(Number(key) * 10) });
  else handled = false;
  if (handled) e.preventDefault();
});
var stateApi = null; var fx = [function(s){return xP(s,"fetched_models_btnVAR")},function(s){return xE(xP(xP(s,"fetched_models_btnVAR"),"length"),"Unknown")}];

var flowData = {"flows":{"21bd1b71-0211-4024-8598-fdd60983ad13":{"click":[{"t":"c","node":"4752bf5446640eac","slots":[],"run":true,"r":"fetched_models_btnVAR","keep":true},{"t":"if","cases":[{"g":{"m":"all","i":[{"o":"isNotEmpty","l":[["fx","0"]],"r":[]}]},"s":false,"then":[{"t":"b","type":"toast","p":{"title":["Total Models Fetched ",1],"showButton":["false"],"borderStyle":["solid"],"hideAfterMs":["5000"],"hidePrevious":["false"]}}]}],"other":[]}]},"a860ffd6-5611-4f0a-a57c-f9219b86491f":{"click":[{"t":"c","node":"2e29eede3a7f10dd","slots":[],"out":[]}]}},"roots":["0fdfcb42-7417-4210-89e0-65bdb8cb5283"],"endpoint":"/api/auth","run":"/api/run"};
var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var DEFAULTS = {
  required: "This field is required.",
  type: "Enter {type}.",
  length: "Use {length} characters.",
  pattern: "This does not match the expected format.",
  match: "The values do not match."
};
var touched = new WeakSet();
function attr(el, name) { return el.getAttribute(name) || ""; }
function controlsOf(field) { return Array.prototype.slice.call(field.querySelectorAll("[data-nxt-control]")); }
function fieldsOf(form) { return Array.prototype.slice.call(form.querySelectorAll("[data-nxt-field]")); }
function formNamed(name) {
  return list("form[data-nxt-form]:not([data-nxt-inactive])").filter(function (f) { return attr(f, "data-nxt-form") === name; })[0] || null;
}
function readField(field) { var c = controlsOf(field)[0]; return c ? c.value : ""; }
function syncClear(field) {
  var clear = field.querySelector("[data-nxt-clear]");
  if (clear) clear.toggleAttribute("hidden", readField(field).trim() === "");
}
function rulesOf(field) {
  var raw = {};
  try { raw = JSON.parse(attr(field, "data-nxt-rules") || "{}") || {}; } catch (e) { raw = {}; }
  return raw;
}
function say(rules, key, words) {
  var messages = rules.messages || {};
  var text = (typeof messages[key] === "string" && messages[key]) || DEFAULTS[key];
  return text.replace(/{(type|length)}/g, function (all, name) { return words && words[name] !== undefined ? words[name] : all; });
}
function problem(value, rules, other) {
  if (value.trim() === "") return rules.required === true ? say(rules, "required") : null;
  if (rules.type === "email" && !EMAIL.test(value)) return say(rules, "type", { type: "a valid email address" });
  if (typeof rules.minLength === "number" && value.length < rules.minLength) return say(rules, "length", { length: "at least " + rules.minLength });
  if (typeof rules.maxLength === "number" && value.length > rules.maxLength) return say(rules, "length", { length: "at most " + rules.maxLength });
  if (rules.pattern) {
    var ok = true;
    try { ok = new RegExp(rules.pattern, "u").test(value); } catch (e) { ok = true; }
    if (!ok) return say(rules, "pattern");
  }
  if (other !== null && value !== other) return say(rules, "match");
  return null;
}
function showError(field, message, mark) {
  var error = field.querySelector("[data-nxt-error]");
  if (error) { error.textContent = message || ""; error.toggleAttribute("hidden", !message); }
  controlsOf(field).forEach(function (c) { c.setAttribute("aria-invalid", message ? "true" : "false"); });
  field.toggleAttribute("data-invalid", !!message);
  var success = field.querySelector("[data-nxt-success]");
  var valid = mark && !message && readField(field).trim() !== "";
  field.toggleAttribute("data-valid", valid);
  if (success) success.toggleAttribute("hidden", !valid || !success.textContent);
}
function checkField(form, field, show) {
  var controls = controlsOf(field);
  if (controls.length === 0) return null;
  if (controls.every(function (c) { return c.disabled; })) { if (show) showError(field, null, false); return null; }
  var rules = rulesOf(field);
  var other = null;
  if (rules.matchField) {
    var match = fieldsOf(form).filter(function (f) { return attr(f, "data-nxt-field") === rules.matchField; })[0];
    if (match) other = readField(match);
  }
  var message = problem(readField(field), rules, other);
  if (show) showError(field, message, true);
  return message;
}
function validateForm(name) {
  var form = formNamed(name);
  if (!form) throw { code: "no-form", message: 'The form "' + name + '" is not on the page or is not active.' };
  var first = null;
  fieldsOf(form).forEach(function (field) {
    touched.add(field);
    if (checkField(form, field, true) && !first) first = field;
  });
  if (first) { var c = controlsOf(first)[0]; if (c) c.focus(); }
  return first === null;
}
function formValues() {
  var out = {};
  list("form[data-nxt-form]:not([data-nxt-inactive])").forEach(function (form) {
    var values = {};
    fieldsOf(form).forEach(function (field) {
      if (controlsOf(field).length > 0) values[attr(field, "data-nxt-field")] = readField(field);
    });
    out[attr(form, "data-nxt-form")] = values;
  });
  return out;
}
function toText(value) {
  if (value === null || value === undefined) return "";
  if (value === true) return "true";
  if (value === false) return "false";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
function valueOf(path, scope) {
  var value = scope;
  for (var i = 0; i < path.length; i += 1) {
    if (value === null || typeof value !== "object" || !Object.prototype.hasOwnProperty.call(value, path[i])) return undefined;
    value = value[path[i]];
  }
  return value;
}
function fill(template, scope) {
  return template.map(function (part) {
    if (typeof part === "string") return part;
    if (typeof part === "number") return toText(fx[part](scope));
    return toText(valueOf(part, scope));
  }).join("");
}
var groupHolds = (function () {
const lower = (text) => text.trim().toLowerCase();
const truthy = (text) => ["true", "1", "yes", "on"].includes(lower(text));
const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

function testHolds(test, valueOf) {
  const left = operandText(test.l, valueOf);
  const right = operandText(test.r, valueOf);
  switch (test.o) {
    case "isEmpty":
      return left.trim() === "";
    case "isNotEmpty":
      return left.trim() !== "";
    case "isTrue":
      return truthy(left);
    case "isFalse":
      return !truthy(left);
    case "equals":
      return lower(left) === lower(right);
    case "notEquals":
      return lower(left) !== lower(right);
    case "contains":
      return lower(left).includes(lower(right));
    case "notContains":
      return !lower(left).includes(lower(right));
    case "startsWith":
      return lower(left).startsWith(lower(right));
    case "endsWith":
      return lower(left).endsWith(lower(right));
    default:
      return false;
  }
}

/** Whether a condition group holds (an empty group holds). */
function groupHolds(group, valueOf) {
  if (group.i.length === 0) return true;
  const test = (item) => ("m" in item ? groupHolds(item, valueOf) : testHolds(item, valueOf));
  return group.m === "all" ? group.i.every(test) : group.i.some(test);
}


  return groupHolds;
})();
function holds(c, scope) {
  return groupHolds(c.g, function (path) {
    if (path[0] === "flow") return toText(valueOf(path[1].split("."), scope));
    if (path[0] === "fx") return toText(fx[Number(path[1])](scope));
    return stateApi ? stateApi.read(path) : "";
  });
}
var navigated = false;
var after = null;
function open(href, replace) {
  navigated = true;
  if (replace) location.replace(href); else location.assign(href);
}
/** Download File: a link click on the signed address the server answered with. */
function download(answer, name) {
  var url = answer && typeof answer === "object" ? answer.url : null;
  if (typeof url !== "string") throw { code: "no-url", message: "The file could not be found." };
  var link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
}
async function ask(step, scope) {
  var values = step.slots.map(function (t) { return fill(t, scope); });
  var response;
  try {
    response = await fetch(step.run ? flowData.run : flowData.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ node: step.node, values: values, search: location.search }),
      credentials: "same-origin"
    });
  } catch (e) {
    throw { code: "network", message: "The request could not be sent." };
  }
  var body = null;
  try { body = await response.json(); } catch (e) { body = null; }
  if (!response.ok || !body || body.error) {
    var error = body && body.error ? body.error : {};
    throw { code: typeof error.code === "string" ? error.code : "unknown", message: typeof error.message === "string" ? error.message : "The request failed." };
  }
  if (body.after && (typeof body.after.redirect === "string" || body.after.redirect === null)) after = body.after;
  // The provider's sign-in page: leave now (the flow goes on, but a page that navigated is not sent on).
  if (typeof body.go === "string" && /^https?:[/][/]/i.test(body.go)) open(body.go, false);
  return body.data === undefined ? null : body.data;
}
/** After signing out: every value the page saved in this browser goes, except those kept after logout. */
function clearSaved(keep) {
  try {
    var store = window.localStorage;
    var drop = [];
    for (var i = 0; i < store.length; i += 1) {
      var key = store.key(i);
      if (key && key.indexOf("nx:s:") === 0 && keep.indexOf(key.slice(5)) < 0) drop.push(key);
    }
    drop.forEach(function (key) { store.removeItem(key); });
  } catch (e) { /* storage is blocked */ }
}

var SAFE_LINK = /^(https?:|mailto:|tel:|\/|#|\.\/|\.\.\/)/i;
var sounds = {};
function problemOf(code, message) { return { code: code, message: message }; }
function linkOf(text, what) {
  var url = text.trim();
  var ok = url !== "" && (SAFE_LINK.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url));
  if (!ok) throw problemOf("bad-url", what + " must be an http(s), mailto or tel link.");
  return url;
}
function queryOf(pairs) {
  var parts = Object.keys(pairs).filter(function (key) { return pairs[key] !== ""; })
    .map(function (key) { return key + "=" + encodeURIComponent(pairs[key]); });
  return parts.length > 0 ? "?" + parts.join("&") : "";
}
function numberOf(value, fallback) {
  var text = (value === undefined ? "" : value).trim();
  var n = Number(text);
  return text === "" || !isFinite(n) ? fallback : n;
}
function phoneOf(value) {
  var number = (value || "").replace(/[^\d+*#,;]/g, "");
  if (number === "") throw problemOf("no-number", "Write the phone number.");
  return number;
}
function liveRegion(politeness) {
  var found = document.querySelector('[data-nx-live="' + politeness + '"]');
  if (found) return found;
  var el = document.createElement("div");
  el.dataset.nxLive = politeness;
  el.setAttribute("role", politeness === "assertive" ? "alert" : "status");
  el.setAttribute("aria-live", politeness);
  el.setAttribute("aria-atomic", "true");
  el.style.cssText = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";
  document.body.append(el);
  return el;
}
function applyMode(mode) {
  var root = document.documentElement;
  var current = root.getAttribute("data-nxt-mode") || "light";
  var systemDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false;
  var next = mode === "toggle" ? (current === "dark" ? "light" : "dark") : mode === "system" ? (systemDark ? "dark" : "light") : mode;
  if (next !== "light" && next !== "dark") throw problemOf("bad-mode", "Choose light, dark, system or toggle.");
  root.setAttribute("data-nxt-mode", next);
  try {
    if (mode === "system") localStorage.removeItem("nxt-mode"); else localStorage.setItem("nxt-mode", next);
  } catch (e) { /* storage blocked: the mode still applies until the page closes */ }
}
var toasts = [];
var toastHost = null;
function toastHostEl() {
  if (toastHost && toastHost.isConnected) return toastHost;
  toastHost = document.createElement("div");
  toastHost.setAttribute("data-nx-toasts", "");
  toastHost.style.cssText = "position:fixed;right:16px;bottom:16px;max-width:calc(100vw - 32px);display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;z-index:20000";
  document.body.append(toastHost);
  return toastHost;
}
function toastLine(tag, css, text) {
  var el = document.createElement(tag);
  el.style.cssText = css;
  el.textContent = text;
  return el;
}
function showToast(p) {
  if ((p.title || "").trim() === "") throw problemOf("no-title", "Write the title of the toast.");
  if (p.hidePrevious === "true") toasts.slice().forEach(function (t) { t.close(); });
  var el = document.createElement("div");
  el.setAttribute("data-nx-toast", "");
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  var border = ["none", "solid", "dashed", "dotted"].indexOf(p.borderStyle || "") >= 0 ? p.borderStyle : "solid";
  var width = (p.borderWidth === "" || p.borderWidth === undefined) ? undefined : numberOf(p.borderWidth, 0);
  var radius = (p.borderRadius === "" || p.borderRadius === undefined) ? undefined : numberOf(p.borderRadius, 0);
  el.style.cssText = "pointer-events:auto;box-sizing:border-box;width:356px;max-width:100%;display:flex;align-items:flex-start;gap:12px;padding:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgb(0 0 0 / 0.16);";
  el.style.background = p.backgroundColor || "#ffffff";
  el.style.borderStyle = border;
  el.style.borderWidth = (border === "none" ? 0 : (width === undefined ? 1 : width)) + "px";
  el.style.borderColor = p.borderColor || "rgb(17 17 17 / 0.15)";
  el.style.borderRadius = (radius === undefined ? 12 : radius) + "px";
  var body = document.createElement("div");
  body.style.cssText = "flex:1;min-width:0";
  body.append(toastLine("p", "margin:0;font-weight:500;color:" + (p.titleColor || "#11181c") + ";overflow-wrap:anywhere", p.title));
  if (p.message) body.append(toastLine("p", "margin:2px 0 0;color:" + (p.messageColor || "#71717a") + ";overflow-wrap:anywhere", p.message));
  el.append(body);
  var timer = 0;
  function close() {
    window.clearTimeout(timer);
    var at = -1;
    toasts.forEach(function (t, i) { if (t.el === el) at = i; });
    if (at >= 0) toasts.splice(at, 1);
    el.remove();
  }
  if (p.showButton === "true" && p.buttonText) {
    var button = toastLine("button", "flex:none;cursor:pointer;border:0;border-radius:8px;padding:4px 10px;font:inherit;font-weight:500;background:" + (p.buttonColor || "#006fee") + ";color:" + (p.buttonTextColor || "#ffffff"), p.buttonText);
    button.addEventListener("click", close);
    el.append(button);
  }
  var closeButton = toastLine("button", "flex:none;cursor:pointer;border:0;background:none;padding:0 2px;font-size:18px;line-height:1;color:" + (p.messageColor || "#71717a"), "\u00D7");
  closeButton.setAttribute("aria-label", "Dismiss");
  closeButton.addEventListener("click", close);
  el.append(closeButton);
  toastHostEl().append(el);
  toasts.push({ el: el, close: close });
  var hide = numberOf(p.hideAfterMs, 5000);
  if (hide > 0) timer = window.setTimeout(close, hide);
}
function browserAction(type, p) {
  if (type === "scrollTo") {
    var target = p.element ? document.querySelector('[data-nid="' + p.element + '"]') : null;
    if (!target) throw problemOf("no-element", "The element is not on the page.");
    var rect = target.getBoundingClientRect();
    var base = p.position === "center" ? rect.top - (window.innerHeight - rect.height) / 2
      : p.position === "end" ? rect.bottom - window.innerHeight : rect.top;
    var reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
    window.scrollTo({ top: window.scrollY + base - numberOf(p.offset, 0), behavior: p.smooth !== "false" && !reduced ? "smooth" : "auto" });
  } else if (type === "launchUrl") {
    var url = linkOf(p.url || "", "The URL");
    if (p.newTab === "true") window.open(url, "_blank", "noopener,noreferrer"); else open(url, false);
  } else if (type === "mailto") {
    var to = (p.to || "").trim();
    if (to === "") throw problemOf("no-recipient", "Write who the email is for.");
    var recipients = to.split(",").map(function (address) { return encodeURIComponent(address.trim()); });
    open("mailto:" + recipients.join(",") + queryOf({ cc: p.cc || "", bcc: p.bcc || "", subject: p.subject || "", body: p.body || "" }), false);
  } else if (type === "tel") {
    open("tel:" + phoneOf(p.number), false);
  } else if (type === "sms") {
    open("sms:" + phoneOf(p.number) + queryOf({ body: p.body || "" }), false);
  } else if (type === "clipboard.copy") {
    var write = null;
    try { write = navigator.clipboard.writeText(p.text || ""); } catch (e) { write = Promise.reject(e); }
    return write.catch(function () { throw problemOf("clipboard-blocked", "The browser did not allow copying."); });
  } else if (type === "sound.play") {
    var src = linkOf(p.src || "", "The sound URL");
    if (sounds[src]) sounds[src].pause();
    var audio = new Audio(src);
    audio.volume = Math.min(100, Math.max(0, numberOf(p.volume, 100))) / 100;
    audio.loop = p.loop === "true";
    sounds[src] = audio;
    audio.addEventListener("ended", function () { delete sounds[src]; }, { once: true });
    return Promise.resolve().then(function () { return audio.play(); }).catch(function () {
      delete sounds[src];
      throw problemOf("sound-blocked", "The browser did not allow the sound to play.");
    });
  } else if (type === "sound.stop") {
    var given = (p.src || "").trim();
    var only = given === "" ? null : linkOf(given, "The sound URL");
    Object.keys(sounds).forEach(function (key) {
      if (only !== null && key !== only) return;
      sounds[key].pause();
      sounds[key].currentTime = 0;
      delete sounds[key];
    });
  } else if (type === "a11y.announce") {
    var message = (p.message || "").trim();
    if (message === "") throw problemOf("no-message", "Write the message to announce.");
    var region = liveRegion(p.politeness === "assertive" ? "assertive" : "polite");
    region.textContent = "";
    window.setTimeout(function () { region.textContent = message; }, 50);
  } else if (type === "uiMode.set") {
    applyMode(p.mode || "toggle");
  } else if (type === "toast") {
    showToast(p);
  } else if (type === "toast.dismiss") {
    if (p.which === "all") toasts.slice().forEach(function (t) { t.close(); });
    else if (toasts.length > 0) toasts[toasts.length - 1].close();
  } else if (type === "navigateBack") {
    navigated = true;
    window.history.back();
  }
  return null;
}


var pickedFiles = {};
var pickCount = 0;
var MAX_UPLOAD = 50 * 1024 * 1024;
function fileAccepted(accept, name, type) {
  var rules = accept.split(",").map(function (r) { return r.trim().toLowerCase(); }).filter(function (r) { return r !== ""; });
  if (rules.length === 0) return true;
  var lowerName = name.toLowerCase();
  var lowerType = type.toLowerCase();
  return rules.some(function (rule) {
    return rule.charAt(0) === "." ? lowerName.slice(-rule.length) === rule
      : rule.slice(-2) === "/*" ? lowerType.indexOf(rule.slice(0, -1)) === 0
      : lowerType === rule;
  });
}
function fileProblem(file, accept, maxMb) {
  var max = Math.min(MAX_UPLOAD, maxMb * 1024 * 1024);
  if (file.size > max) return file.name + " is larger than " + Math.round(max / 1024 / 1024 * 10) / 10 + " MB.";
  if (!fileAccepted(accept, file.name, file.type)) return file.name + " is not an accepted kind of file.";
  return null;
}
function chooseFiles(multiple, accept) {
  return new Promise(function (resolve) {
    var input = document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    if (accept) input.accept = accept;
    input.style.display = "none";
    function done(files) { input.remove(); resolve(files); }
    input.addEventListener("change", function () { done(Array.prototype.slice.call(input.files || [])); });
    input.addEventListener("cancel", function () { done([]); });
    document.body.append(input);
    input.click();
  });
}
function keepFile(file) {
  pickCount += 1;
  var id = "nxf-" + Date.now().toString(36) + "-" + pickCount;
  pickedFiles[id] = file;
  return { id: id, name: file.name, size: file.size, type: file.type };
}
function pickedIds(text) {
  var data = text;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { return []; } }
  var items = Array.isArray(data) ? data : [data];
  return items.filter(function (item) { return item && typeof item === "object" && typeof item.id === "string"; }).map(function (item) { return item.id; });
}
function filesOf(text) {
  var ids = pickedIds(text);
  if (ids.length === 0) throw { code: "no-files", message: "Choose the files from a Pick File(s) action." };
  return ids.map(function (id) {
    var file = pickedFiles[id];
    if (!file) throw { code: "file-gone", message: "A picked file is no longer kept in the browser." };
    return file;
  });
}
/** Asks the site's server for a signed upload address, then sends the bytes straight to Supabase. */
async function storeFile(step, scope, file) {
  var signed = await ask({ node: step.node, slots: [step.folder, [file.name]], run: true }, scope);
  if (!signed || typeof signed.url !== "string" || typeof signed.path !== "string") throw { code: "upload-failed", message: "The upload address could not be made." };
  var body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  var answer;
  try {
    answer = await fetch(signed.url, { method: "PUT", headers: { "x-upsert": step.upsert ? "true" : "false" }, body: body });
  } catch (e) {
    throw { code: "upload-failed", message: "The file could not be sent to the storage." };
  }
  if (!answer.ok) throw { code: "upload-failed", message: "The storage answered " + answer.status + "." };
  return { name: file.name, size: file.size, type: file.type, bucket: step.bucket, path: signed.path };
}
async function fileAction(step, scope) {
  var kind = step.k;
  if (kind === "pick") {
    var multiple = step.multiple;
    var accept = fill(step.accept, scope);
    var maxMb = Math.max(1, numberOf(fill(step.maxMb, scope), 10));
    var chosen = await chooseFiles(multiple, accept);
    if (chosen.length === 0) return multiple ? [] : null;
    var most = multiple ? Math.max(1, numberOf(fill(step.max, scope), 100)) : 1;
    if (chosen.length > most) throw { code: "too-many", message: "Choose at most " + most + " files." };
    chosen.forEach(function (file) {
      var problem = fileProblem(file, accept, maxMb);
      if (problem) throw { code: "bad-file", message: problem };
    });
    if (!step.node) {
      var kept = chosen.map(keepFile);
      return multiple ? kept : kept[0];
    }
    var stored = [];
    for (var i = 0; i < chosen.length; i += 1) stored.push(await storeFile(step, scope, chosen[i]));
    return multiple ? stored : stored[0];
  }
  if (kind === "upload") {
    var all = filesOf(fill(step.files, scope));
    var out = [];
    for (var j = 0; j < all.length; j += 1) out.push(await storeFile(step, scope, all[j]));
    return out;
  }
  if (kind === "clear") {
    pickedIds(fill(step.files, scope)).forEach(function (id) { delete pickedFiles[id]; });
    return null;
  }
  var url = fill(step.url, scope);
  var target;
  try { target = new URL(url); } catch (e) { throw { code: "bad-url", message: "The presigned URL is not a web address." }; }
  if (target.protocol !== "https:" && target.protocol !== "http:") throw { code: "bad-url", message: "The presigned URL is not a web address." };
  var file = filesOf(fill(step.file, scope))[0];
  var method = fill(step.method, scope) === "POST" ? "POST" : "PUT";
  var contentType = fill(step.type, scope) || file.type || "application/octet-stream";
  var sent;
  try {
    sent = await fetch(target.href, { method: method, body: file, headers: { "content-type": contentType } });
  } catch (e) {
    throw { code: "s3-failed", message: "The file could not be sent to the storage." };
  }
  if (!sent.ok) throw { code: "s3-failed", message: "The storage answered " + sent.status + "." };
  return { status: sent.status, etag: sent.headers.get("etag") || "" };
}

async function run(steps, scope) {
  for (var i = 0; i < steps.length; i += 1) {
    var step = steps[i];
    if (step.t === "v") {
      var ok = validateForm(step.form);
      if (step.out) scope[step.out] = ok;
    } else if (step.t === "c") {
      var answer = await ask(step, scope);
      if (step.r) scope[step.r] = answer;
      if (step.keep && step.r) keepResult(step.r, answer);
      if (typeof step.dl === "string") download(answer, step.dl);
      if (step.out) clearSaved(step.out);
    } else if (step.t === "st") {
      if (stateApi) stateApi.update(step.g, step.ups);
    } else if (step.t === "try") {
      try { await run(step.body, scope); }
      catch (error) {
        var seen = error && typeof error === "object" ? error : { message: String(error) };
        var inner = Object.assign({}, scope);
        inner[step.err] = { code: toText(seen.code) || "unknown", message: toText(seen.message) };
        await run(step.fail, inner);
      }
    } else if (step.t === "if") {
      var chosen = null;
      for (var k = 0; k < step.cases.length && chosen === null; k += 1) if (holds(step.cases[k], scope)) chosen = step.cases[k].then;
      await run(chosen === null ? step.other : chosen, scope);
    } else if (step.t === "fm") {
      var target = formNamed(step.form);
      if (!target) throw { code: "no-form", message: 'The form "' + step.form + '" is not on the page or is not active.' };
      var given = {};
      step.values.forEach(function (row) { given[row.n] = fill(row.v, scope); });
      fieldsOf(target).forEach(function (field) {
        var control = controlsOf(field)[0];
        if (step.op !== "set") { touched.delete(field); showError(field, null, false); }
        if (!control) return;
        if (step.op === "reset") control.value = control.defaultValue;
        else if (step.op === "clear") control.value = "";
        else if (Object.prototype.hasOwnProperty.call(given, attr(field, "data-nxt-field"))) control.value = given[attr(field, "data-nxt-field")];
        syncClear(field);
      });
    } else if (step.t === "b") {
      var given2 = {};
      Object.keys(step.p).forEach(function (key) { given2[key] = fill(step.p[key], scope); });
      await browserAction(step.type, given2);
    } else if (step.t === "f") {
      var kept = await fileAction(step, scope);
      if (step.r) scope[step.r] = kept;
      if (step.keep && step.r) keepResult(step.r, kept);
    } else if (step.t === "text") {
      var els = list('[data-nid="' + step.el + '"]');
      if (els.length === 0) throw { code: "no-element", message: "The element is not on the page." };
      var text = fill(step.text, scope);
      els.forEach(function (el) { el.textContent = text; });
    } else if (step.t === "go") {
      open(step.href, step.replace);
    } else if (step.t === "reload") {
      navigated = true;
      setTimeout(function () { location.reload(); }, step.wait);
    }
  }
}
var busyRuns = new WeakMap();
// A button that uses the loading state shows its loading icon while an action runs on it. Several
// runs at once keep it busy until the last one ends; an error clears it too.
function markBusy(el) {
  if (!el || !el.hasAttribute("data-nxt-has-loading")) return function () {};
  busyRuns.set(el, (busyRuns.get(el) || 0) + 1);
  el.setAttribute("data-nxt-busy", "");
  el.setAttribute("aria-busy", "true");
  return function () {
    var left = (busyRuns.get(el) || 1) - 1;
    busyRuns.set(el, left);
    if (left > 0) return;
    el.removeAttribute("data-nxt-busy");
    el.removeAttribute("aria-busy");
  };
}
var inflight = new WeakMap();
// One trigger of one element runs once at a time: while it is still running, the same trigger on
// that element is ignored (no stacked requests from rapid clicks). Other triggers and elements run.
function claim(el, key) {
  var held = inflight.get(el);
  if (!held) { held = {}; inflight.set(el, held); }
  if (held[key]) return null;
  held[key] = true;
  return function () { delete held[key]; };
}
function start(steps, el, key) {
  var free = el && key ? claim(el, key) : function () {};
  if (!free) return;
  navigated = false;
  after = null;
  var scope = { form: formValues(), results: keptResults };
  var done = markBusy(el);
  run(steps, scope).then(function () {
    done();
    free();
    var next = after;
    after = null;
    if (!next || navigated) return;
    if (next.redirect === null) location.reload(); else open(next.redirect, false);
  }, function () { done(); free(); });
}
function nearest(target, key) {
  var el = target instanceof Element ? target.closest("[data-nid]") : null;
  while (el) {
    var id = attr(el, "data-nid");
    if (Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id][key]) return flowData.flows[id][key];
    el = el.parentElement ? el.parentElement.closest("[data-nid]") : null;
  }
  return null;
}
function fieldOf(target) {
  var el = target instanceof Element ? target : null;
  var field = el ? el.closest("[data-nxt-field]") : null;
  var form = field ? field.closest("form[data-nxt-form]:not([data-nxt-inactive])") : null;
  return field && form ? { field: field, form: form } : null;
}
function isControl(target) { return target instanceof Element && target.matches("[data-nxt-control]"); }
list("[data-nxt-field]").forEach(syncClear);
document.addEventListener("click", function (e) {
  var clicked = hitOf(e.target, "click");
  if (clicked) start(clicked.steps, clicked.el, "click");
  var el = e.target instanceof Element ? e.target : null;
  var hit = fieldOf(el);
  var toggle = el && hit ? el.closest("[data-nxt-toggle]") : null;
  var control = hit ? controlsOf(hit.field)[0] : null;
  if (el && hit && control && el.closest("[data-nxt-clear]")) {
    control.value = "";
    syncClear(hit.field);
    control.focus();
  }
  if (toggle && control instanceof HTMLInputElement) {
    var show = control.type === "password";
    control.type = show ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(show));
    toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  }
});
document.addEventListener("keydown", function (e) {
  var hit = fieldOf(e.target);
  if (e.key !== "Enter" || e.isComposing || !hit || !(e.target instanceof HTMLInputElement) || !isControl(e.target) || e.target.disabled) return;
  var el = hit.field.closest("[data-nid]");
  var id = el ? attr(el, "data-nid") : "";
  if (el && Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id].submit) start(flowData.flows[id].submit, el, "submit");
});
document.addEventListener("input", function (e) {
  var hit = fieldOf(e.target);
  if (!hit || !isControl(e.target)) return;
  syncClear(hit.field);
  var when = attr(hit.form, "data-nxt-validate-on") || "blurThenChange";
  if (when === "change" || (when === "blurThenChange" && touched.has(hit.field))) checkField(hit.form, hit.field, true);
});
document.addEventListener("focusout", function (e) {
  var hit = fieldOf(e.target);
  if (!hit || !isControl(e.target)) return;
  touched.add(hit.field);
  var when = attr(hit.form, "data-nxt-validate-on") || "blurThenChange";
  if (when === "blur" || when === "blurThenChange") checkField(hit.form, hit.field, true);
});
function hitOf(target, key) {
  var el = target instanceof Element ? target.closest("[data-nid]") : null;
  while (el) {
    var id = attr(el, "data-nid");
    if (Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id][key]) return { el: el, id: id, steps: flowData.flows[id][key] };
    el = el.parentElement ? el.parentElement.closest("[data-nid]") : null;
  }
  return null;
}
function settingOf(id, key, name) {
  var set = flowData.flows[id] && flowData.flows[id].set;
  var value = set && set[key] ? set[key][name] : undefined;
  return typeof value === "string" ? value : "";
}
function numSetting(id, key, name, fallback) {
  var raw = settingOf(id, key, name);
  var n = Number(raw);
  return raw !== "" && isFinite(n) ? n : fallback;
}
function textSetting(id, key, name, fallback) { return settingOf(id, key, name) || fallback; }
document.addEventListener("dblclick", function (e) { var hit = hitOf(e.target, "doubleClick"); if (hit) start(hit.steps, hit.el, "doubleClick"); });
document.addEventListener("contextmenu", function (e) {
  var hit = hitOf(e.target, "secondaryClick");
  if (!hit) return;
  e.preventDefault();
  start(hit.steps, hit.el, "secondaryClick");
});
var holdTimer = 0;
document.addEventListener("pointerdown", function (e) {
  window.clearTimeout(holdTimer);
  var hit = e.button === 0 ? hitOf(e.target, "clickHold") : null;
  if (hit) holdTimer = window.setTimeout(function () { start(hit.steps, hit.el, "clickHold"); }, numSetting(hit.id, "clickHold", "holdMs", 500));
});
["pointerup", "pointercancel", "pointerleave"].forEach(function (type) {
  document.addEventListener(type, function () { window.clearTimeout(holdTimer); });
});
function crossing(type, key) {
  document.addEventListener(type, function (e) {
    var hit = hitOf(e.target, key);
    var related = e.relatedTarget;
    if (hit && !(related instanceof Node && hit.el.contains(related))) start(hit.steps, hit.el, key);
  });
}
crossing("mouseover", "hoverStart");
crossing("mouseout", "hoverEnd");
crossing("focusin", "focus");
crossing("focusout", "blur");
function watchViewport(el, id, key) {
  if (typeof IntersectionObserver !== "function") return;
  var amount = Math.min(100, Math.max(0, numSetting(id, key, "amount", 0))) / 100;
  var once = textSetting(id, key, "repeat", "once") === "once";
  var wasIn = false;
  var observer = new IntersectionObserver(function (entries) {
    var entry = entries[0];
    var isIn = Boolean(entry && entry.isIntersecting) && (entry ? entry.intersectionRatio : 0) >= amount;
    var fires = key === "enterViewport" ? isIn && !wasIn : !isIn && wasIn;
    wasIn = isIn;
    if (!fires) return;
    start(flowData.flows[id][key]);
    if (once) observer.disconnect();
  }, { rootMargin: textSetting(id, key, "margin", "0px"), threshold: [0, amount || 0.0001, 1] });
  observer.observe(el);
}
function watchResize(el, id) {
  if (typeof ResizeObserver !== "function") return;
  var first = true;
  new ResizeObserver(function () {
    if (first) first = false; else start(flowData.flows[id].resized);
  }).observe(el);
}
function typingIn(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
function keyMatches(spec, e) {
  var parts = spec.split("+").map(function (p) { return p.trim().toLowerCase(); });
  var key = parts.pop() || "";
  var mods = parts;
  return e.key.toLowerCase() === key && e.ctrlKey === (mods.indexOf("ctrl") >= 0) && e.altKey === (mods.indexOf("alt") >= 0) &&
    e.shiftKey === (mods.indexOf("shift") >= 0) && e.metaKey === (mods.indexOf("meta") >= 0 || mods.indexOf("cmd") >= 0);
}
Object.keys(flowData.flows).forEach(function (id) {
  var entry = flowData.flows[id];
  var els = list('[data-nid="' + id + '"]');
  els.forEach(function (el) {
    if (entry.load) start(entry.load);
    if (entry.enterViewport) watchViewport(el, id, "enterViewport");
    if (entry.leaveViewport) watchViewport(el, id, "leaveViewport");
    if (entry.resized) watchResize(el, id);
  });
  if (els.length === 0 && entry.load && flowData.roots.indexOf(id) >= 0) start(entry.load);
  if (flowData.roots.indexOf(id) < 0) return;
  if (entry.keyPress) {
    document.addEventListener("keydown", function (e) {
      if (!typingIn(e.target) && keyMatches(textSetting(id, "keyPress", "key", ""), e)) start(entry.keyPress);
    });
  }
  if (entry.timer) {
    var every = Math.max(100, numSetting(id, "timer", "intervalMs", 1000));
    if (textSetting(id, "timer", "repeat", "true") === "true") window.setInterval(function () { start(entry.timer); }, every);
    else window.setTimeout(function () { start(entry.timer); }, every);
  }
  [["pagehide", "pageLeave"], ["online", "online"], ["offline", "offline"]].forEach(function (pair) {
    if (entry[pair[1]]) window.addEventListener(pair[0], function () { start(entry[pair[1]]); });
  });
});
document.addEventListener("submit", function (e) {
  if (e.target instanceof Element && e.target.closest("form[data-nxt-form]")) e.preventDefault();
}, true);
})();
