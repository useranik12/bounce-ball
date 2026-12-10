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
// An action on a player: the same commands as the buttons and keys, with the errors an action
// reports (a browser that blocks playing says so, a bad number is named).
function playerFail(code, message) { return { code: code, message: message }; }
function playStrict(media) {
  return Promise.resolve().then(function () { return media.play(); }).catch(function (e) {
    if (e && e.name === "AbortError") return;
    if (e && e.name === "NotAllowedError") throw playerFail("blocked", "The browser blocked playing until the visitor clicks the page.");
    throw playerFail("play-failed", "The file could not be played.");
  });
}
function playerRun(player, name, params) {
  mount(player);
  var media = mediaOf(player);
  if (!media) throw playerFail("no-media", "This player has no media element.");
  var duration = isFinite(media.duration) ? media.duration : 0;
  function seekTo(seconds) {
    media.currentTime = clamp(seconds, 0, duration > 0 ? duration : Math.max(seconds, 0));
  }
  var mode = params.mode || "toggle";
  if (name === "play") return playStrict(media);
  if (name === "pause") { media.pause(); return null; }
  if (name === "toggle") return media.paused || media.ended ? playStrict(media) : (media.pause(), null);
  if (name === "stop") {
    media.pause();
    media.currentTime = startOf(player);
    player.dispatchEvent(new CustomEvent("player-stopped", { bubbles: true }));
    return null;
  }
  if (name === "seek") {
    var value = Number(params.value);
    if (!isFinite(value) || value < 0) throw playerFail("bad-time", "Seek needs a number of zero or more.");
    if (params.mode === "percent") {
      if (duration <= 0) throw playerFail("not-ready", "The length is not known yet.");
      seekTo((clamp(value, 0, 100) / 100) * duration);
    } else seekTo(value);
    return null;
  }
  if (name === "skip") {
    var seconds = Number(params.seconds);
    if (!isFinite(seconds)) throw playerFail("bad-time", "Skip needs a number.");
    seekTo(media.currentTime + seconds);
    return null;
  }
  if (name === "volume") {
    var level = Number(params.level);
    if (!isFinite(level)) throw playerFail("bad-volume", "Volume needs a number.");
    media.volume = clamp(level, 0, 100) / 100;
    media.muted = level <= 0;
    return null;
  }
  if (name === "mute") { media.muted = wanted(mode, media.muted, ["mute"], ["unmute"]); return null; }
  if (name === "speed") {
    var speed = Number(params.speed);
    if (!isFinite(speed) || speed <= 0) throw playerFail("bad-speed", "Speed needs a number above zero.");
    media.playbackRate = clamp(speed, 0.0625, 16);
    return null;
  }
  if (name === "loop") { media.loop = wanted(mode, media.loop, ["on"], ["off"]); return null; }
  if (name === "controls") {
    if (wanted(mode, !player.hasAttribute("data-controls-off"), ["show"], ["hide"])) player.removeAttribute("data-controls-off");
    else player.setAttribute("data-controls-off", "");
    return null;
  }
  if (name === "captions") {
    var track = captionTrack(media);
    if (!track) throw playerFail("no-captions", "This video has no captions file.");
    track.mode = wanted(mode, track.mode === "showing", ["show"], ["hide"]) ? "showing" : "hidden";
    return null;
  }
  if (name === "fullscreen") {
    var nowFull = document.fullscreenElement === player;
    var goFull = wanted(mode, nowFull, ["on"], ["off"]);
    if (goFull === nowFull) return null;
    if (!goFull) return document.exitFullscreen();
    if (!player.requestFullscreen) throw playerFail("no-fullscreen", "This browser cannot show it full screen.");
    return player.requestFullscreen().catch(function () { throw playerFail("blocked", "The browser blocked full screen until the visitor clicks."); });
  }
  if (name === "pip") {
    if (!document.pictureInPictureEnabled || typeof media.requestPictureInPicture !== "function") throw playerFail("no-pip", "This browser cannot open Picture in Picture.");
    var nowPip = document.pictureInPictureElement === media;
    var goPip = wanted(mode, nowPip, ["on"], ["off"]);
    if (goPip === nowPip) return null;
    return goPip ? media.requestPictureInPicture() : document.exitPictureInPicture();
  }
  if (name === "source") {
    var src = safeUrl(params.src || "");
    if (src === "") throw playerFail("no-source", "The source must be an http(s) address or a path of this site.");
    media.src = src;
    if (params.poster !== undefined && "poster" in media) media.poster = safeUrl(params.poster);
    media.load();
    return params.play === "true" ? playStrict(media) : null;
  }
  throw playerFail("unknown-command", "The player has no such command.");
}
function playersOf(id) {
  return Array.prototype.filter.call(document.querySelectorAll('[data-nxt-media][data-nid="' + id.replace(/["\\]/g, "") + '"]'), function (player) { return mediaOf(player) !== null; });
}
function playerAction(name, params) {
  var id = (params.element || "").trim();
  if (id === "") throw playerFail("no-element", "Choose the player.");
  var players = playersOf(id);
  if (players.length === 0) throw playerFail("no-element", "The player is not on the page.");
  // A player that sits in a query loop appears once per row: all of them obey.
  return players.reduce(function (chain, player) {
    return chain.then(function () { return playerRun(player, name, params); });
  }, Promise.resolve());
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
// The values an expression reads from state, typed as the builder types them (a number, a true or false, or text).
function withState(scope) {
  return stateApi ? Object.assign({}, scope, { state: stateApi.typed("state"), app: stateApi.typed("app") }) : scope;
}
function toText(value) {
  if (value === null || value === undefined) return "";
  if (value === true) return "true";
  if (value === false) return "false";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
function valueOf(path, scope) {
  // A variable of state, as the page shows it.
  if (path[0] === "@") return stateApi ? stateApi.read([path[1], path[2]]) : "";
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
    if (typeof part === "number") return toText(fx[part](withState(scope)));
    return toText(valueOf(part, scope));
  }).join("");
}
var groupHolds = (function () {
const lower = (text) => text.trim().toLowerCase();
const truthy = (text) => ["true", "1", "yes", "on"].includes(lower(text));
const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

const TEXT_OPS = ["equals", "notEquals", "contains", "notContains", "startsWith", "endsWith", "isEmpty", "isNotEmpty", "isTrue", "isFalse"];
const isTyped = (operand) => operand.length === 1 && typeof operand[0] !== "string" && operand[0][0] === "val";
const operandValue = (operand, valueOf) => (isTyped(operand) ? valueOf(operand[0]) : operandText(operand, valueOf));

function testHolds(test, valueOf, judge) {
  if (judge && (!TEXT_OPS.includes(test.o) || isTyped(test.l) || isTyped(test.r)))
    return judge(test.o, operandValue(test.l, valueOf), operandValue(test.r, valueOf));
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
function groupHolds(group, valueOf, judge) {
  if (group.i.length === 0) return true;
  const test = (item) => ("m" in item ? groupHolds(item, valueOf, judge) : testHolds(item, valueOf, judge));
  return group.m === "all" ? group.i.every(test) : group.i.some(test);
}


  return groupHolds;
})();
function holds(c, scope) {
  return groupHolds(c.g, function (path) {
    if (path[0] === "flow") return toText(valueOf(path[1].split("."), scope));
    if (path[0] === "fx") return toText(fx[Number(path[1])](withState(scope)));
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

var CLASS_NAME = new RegExp("^-?[_a-zA-Z][_a-zA-Z0-9-]*$");
var HTML_ID = new RegExp("^[A-Za-z][A-Za-z0-9_:.-]*$");
var BOOLEAN_ATTRS = ["required","disabled","readonly","checked","selected","multiple","hidden","autofocus"];
var URL_ATTRS = ["href", "src", "poster", "action", "formaction"];
var SETTABLE = ["title","role","tabindex","lang","dir","alt","name","type","value","placeholder","for","href","target","rel","src","srcset","sizes","loading","download","width","height","autocomplete","required","disabled","readonly","checked","selected","multiple","min","max","step","pattern","maxlength","minlength","rows","cols","colspan","rowspan","hidden","draggable","contenteditable","spellcheck","autofocus","inputmode","enterkeyhint","accesskey","translate"];
var BLOCKED_ATTRS = ["id", "class", "style", "srcdoc", "data-nid"];
function attributeAllowed(name) {
  if (!/^[a-z][a-z0-9-]*$/.test(name) || name.length > 64 || BLOCKED_ATTRS.indexOf(name) >= 0) return false;
  if (name.indexOf("on") === 0) return false;
  return /^(aria|data)-[a-z0-9-]+$/.test(name) || SETTABLE.indexOf(name) >= 0;
}
var edits = {};
var editCount = 0;
function editOf(id) {
  if (!edits[id]) {
    if (editCount >= 200) throw problemOf("too-many", "Too many elements were edited on this page.");
    editCount += 1;
    edits[id] = { add: [], remove: [], id: undefined, attrs: {} };
  }
  return edits[id];
}
function writeAttribute(el, name, value) {
  if (BOOLEAN_ATTRS.indexOf(name) >= 0) {
    if (value === "false") el.removeAttribute(name); else el.setAttribute(name, "true");
  } else if (URL_ATTRS.indexOf(name) >= 0) {
    var link = safeUrl(value);
    if (link === "") el.removeAttribute(name); else el.setAttribute(name, link);
  } else el.setAttribute(name, value);
}
function safeUrl(raw) {
  var link = raw.trim();
  if (link === "") return "";
  return SAFE_LINK.test(link) || !/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : "";
}
function editTargets(p) {
  var id = (p.element || "").trim();
  if (id === "") throw problemOf("no-element", "Choose the element to change.");
  var els = Array.prototype.slice.call(document.querySelectorAll('[data-nid="' + id.replace(/["\\]/g, "") + '"]'));
  if (els.length === 0) throw problemOf("no-element", "The element is not on the page.");
  return { id: id, els: els };
}
// A part of the page the state draws again comes back as the page first wrote it: the changes these
// actions made to its elements are written onto it again.
function reapplyEdits(rootNode) {
  if (!edits) return;
  Object.keys(edits).forEach(function (id) {
    var edit = edits[id];
    var found = rootNode.querySelectorAll ? rootNode.querySelectorAll('[data-nid="' + id + '"]') : [];
    Array.prototype.forEach.call(found, function (el) {
      edit.add.forEach(function (name) { el.classList.add(name); });
      edit.remove.forEach(function (name) { el.classList.remove(name); });
      if (edit.id === null) el.removeAttribute("id"); else if (edit.id !== undefined) el.id = edit.id;
      Object.keys(edit.attrs).forEach(function (name) {
        if (edit.attrs[name] === null) el.removeAttribute(name); else writeAttribute(el, name, edit.attrs[name]);
      });
    });
  });
}
function editClass(mode, p) {
  var name = (p.className || "").trim();
  if (!CLASS_NAME.test(name)) throw problemOf("bad-class", '"' + name + '" is not a valid class name.');
  var t = editTargets(p);
  var on = mode === "toggle" ? !t.els[0].classList.contains(name) : mode === "add";
  t.els.forEach(function (el) { el.classList.toggle(name, on); });
  var edit = editOf(t.id);
  if (on) {
    edit.remove = edit.remove.filter(function (n) { return n !== name; });
    if (edit.add.indexOf(name) < 0) edit.add.push(name);
  } else {
    edit.add = edit.add.filter(function (n) { return n !== name; });
    if (edit.remove.indexOf(name) < 0) edit.remove.push(name);
  }
}
function editAttributeName(p) {
  var name = (p.name || "").trim().toLowerCase();
  if (!attributeAllowed(name)) throw problemOf("bad-attribute", 'The attribute "' + name + '" cannot be set.');
  return name;
}
function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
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

// Date, time and color pickers: the browser's own picker on a hidden input (only right after a click).
var openPicker = null;
function pickValue(request) {
  if (openPicker) openPicker();
  return new Promise(function (resolve, reject) {
    var input = document.createElement("input");
    input.type = request.type;
    if (request.value) input.value = request.value;
    if (request.min) input.min = request.min;
    if (request.max) input.max = request.max;
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    input.style.cssText = "position:fixed;left:50%;top:50%;width:1px;height:1px;opacity:0;pointer-events:none";
    var done = false;
    var timer = 0;
    function finish(value) {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (openPicker === cancel) openPicker = null;
      input.remove();
      resolve(value);
    }
    function cancel() { finish(null); }
    openPicker = cancel;
    input.addEventListener("change", function () { finish(input.value || null); });
    input.addEventListener("cancel", cancel);
    if (request.type !== "color") input.addEventListener("blur", function () { window.setTimeout(function () { if (!done) cancel(); }, 250); });
    timer = window.setTimeout(cancel, 600000);
    document.body.append(input);
    try {
      input.focus({ preventScroll: true });
      input.showPicker();
    } catch (e) {
      done = true;
      window.clearTimeout(timer);
      input.remove();
      reject(problemOf("picker-blocked", "The browser only opens a picker right after a click. Put this action first in a click flow."));
    }
  });
}
function two(n) { return String(n).length < 2 ? "0" + n : String(n); }
function pickerInputValue(mode, text) {
  var t = (text || "").trim();
  if (t === "") return "";
  if (mode === "time") {
    var m = /^(\d{1,2}):(\d{2})/.exec(t);
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? two(Number(m[1])) + ":" + m[2] : "";
  }
  var d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(t + "T00:00") : new Date(t);
  if (isNaN(d.getTime())) return "";
  var date = d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  return mode === "date" ? date : date + "T" + two(d.getHours()) + ":" + two(d.getMinutes());
}
function coordinateOf(value, label, limit) {
  var n = Number((value || "").trim());
  if ((value || "").trim() === "" || !isFinite(n) || Math.abs(n) > limit)
    throw problemOf("bad-coordinates", label + " must be a number between -" + limit + " and " + limit + ".");
  return String(n);
}
function mapUrlOf(p) {
  var byAddress = p.mode !== "coordinates";
  var provider = p.provider || "google";
  var where, lat = "", lng = "";
  if (byAddress) {
    where = (p.address || "").trim();
    if (where === "") throw problemOf("no-address", "Write the address to show.");
  } else {
    lat = coordinateOf(p.latitude, "Latitude", 90);
    lng = coordinateOf(p.longitude, "Longitude", 180);
    where = lat + "," + lng;
  }
  if (provider === "apple") return "https://maps.apple.com/" + queryOf(byAddress ? { q: where } : { ll: where });
  if (provider === "osm")
    return byAddress ? "https://www.openstreetmap.org/search" + queryOf({ query: where })
      : "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lng + "#map=16/" + lat + "/" + lng;
  return "https://www.google.com/maps/search/" + queryOf({ api: "1", query: where });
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
  } else if (type === "launchMap") {
    window.open(mapUrlOf(p), "_blank", "noopener,noreferrer");
  } else if (type === "share") {
    if (typeof navigator.share !== "function") throw problemOf("not-supported", "This browser cannot open a share sheet.");
    var shared = (p.url || "").trim();
    var link = shared === "" ? undefined : linkOf(shared, "The URL");
    return navigator.share({ title: p.title || undefined, text: p.text || undefined, url: link }).catch(function (error) {
      // Closing the share sheet is a choice, not a failure.
      if (error && error.name === "AbortError") return null;
      throw problemOf("share-failed", "The share sheet could not open.");
    });
  } else if (type === "picker.date") {
    var mode = p.mode || "date";
    if (mode !== "date" && mode !== "time" && mode !== "datetime") throw problemOf("bad-mode", "Choose date, time or date and time.");
    var min = pickerInputValue(mode, p.min);
    var max = pickerInputValue(mode, p.max);
    var request = { type: mode === "datetime" ? "datetime-local" : mode, value: pickerInputValue(mode, p.initial) };
    if (min) request.min = min;
    if (max) request.max = max;
    return pickValue(request).then(function (raw) {
      if (raw === null) return null;
      if (mode !== "datetime") return raw;
      var at = new Date(raw);
      return isNaN(at.getTime()) ? raw : at.toISOString();
    });
  } else if (type === "picker.color") {
    var initial = (p.initial || "").trim();
    return pickValue({ type: "color", value: /^#[0-9a-f]{6}$/i.test(initial) ? initial : "#000000" }).then(function (raw) {
      return raw === null ? null : raw.toLowerCase();
    });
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
  } else if (type === "class.add" || type === "class.remove" || type === "class.toggle") {
    editClass(type.slice(6), p);
  } else if (type === "id.set") {
    var newId = (p.id || "").trim();
    if (!HTML_ID.test(newId) || newId.length > 64) throw problemOf("bad-id", '"' + newId + '" is not a valid ID.');
    var idSet = editTargets(p);
    idSet.els.forEach(function (el) { el.id = newId; });
    editOf(idSet.id).id = newId;
  } else if (type === "id.remove") {
    var idGone = editTargets(p);
    idGone.els.forEach(function (el) { el.removeAttribute("id"); });
    editOf(idGone.id).id = null;
  } else if (type === "attribute.set") {
    var attrName = editAttributeName(p);
    var attrValue = p.value || "";
    var attrSet = editTargets(p);
    attrSet.els.forEach(function (el) { writeAttribute(el, attrName, attrValue); });
    editOf(attrSet.id).attrs[attrName] = attrValue;
  } else if (type === "attribute.remove") {
    var attrGone = editAttributeName(p);
    var attrOff = editTargets(p);
    attrOff.els.forEach(function (el) { el.removeAttribute(attrGone); });
    editOf(attrOff.id).attrs[attrGone] = null;
  } else if (type.indexOf("video.") === 0 || type.indexOf("audio.") === 0) {
    if (typeof playerAction !== "function") throw problemOf("no-element", "The player is not on the page.");
    return playerAction(type.slice(6), p);
  } else if (type === "wait") {
    return sleep(Math.max(0, numberOf(p.durationMs, 0)));
  } else if (type === "debug.log") {
    // Debug Log writes in preview and Test runs only, never on the live site.
    return null;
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

// What a filled bound value must look like (the builder's own rules; an empty value keeps the saved setting).
function boundProblem(key, text) {
  var t = text.trim();
  if (t === "") return null;
  var n = Number(t);
  var whole = Number.isInteger(n);
  if (key === "limit") return whole && n >= 0 && n <= 1000 ? null : "Rows must be a whole number from 0 to 1000, 0 for all (got \"" + text + "\").";
  if (key === "offset") return whole && n >= 0 && n <= 100000 ? null : "Offset must be a whole number from 0 to 100000 (got \"" + text + "\").";
  if (key === "orderColumn") return /^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(t) ? null : "\"" + text + "\" is not a column name.";
  return /^(asc|desc)$/i.test(t) ? null : "Direction must be asc or desc (got \"" + text + "\").";
}
// Refresh Query: asks the page again for the rows of one loop with the query the action saved, and swaps them in.
async function refreshLoop(step, scope) {
  var loop = document.querySelector('[data-nx-loop="' + step.id + '"]');
  var values = null;
  if (step.vals) {
    values = step.vals.map(function (t) { return fill(t, scope); });
    step.chk.forEach(function (c) {
      var problem = boundProblem(c[1], values[c[0]] || "");
      if (problem) throw { code: "bad-value", message: problem };
    });
    if (values.some(function (v) { return v.indexOf("{{") >= 0; })) throw { code: "bad-value", message: "A query value cannot hold {{ }}." };
  }
  if (!loop) throw { code: "no-query", message: "That query loop is not on this page, or it is inside another loop." };
  var headers = { "x-nx-loop": step.id, "x-nx-refresh": step.nd };
  if (values) headers["x-nx-values"] = encodeURIComponent(JSON.stringify(values));
  if ((headers["x-nx-values"] || "").length > 7000) throw { code: "bad-value", message: "The values are too long to send." };
  loop.setAttribute("aria-busy", "true");
  try {
    var response = await fetch(location.href, { headers: headers, cache: "no-store", credentials: "same-origin" });
    if (!response.ok || response.redirected) throw { code: "no-query", message: "That query loop is not on this page, or it is inside another loop." };
    loop.innerHTML = await response.text();
    // A later reload of the loop (a change of its table) runs the same refresh.
    loop.setAttribute("data-nx-refresh", step.nd);
    if (values) loop.setAttribute("data-nx-values", headers["x-nx-values"]); else loop.removeAttribute("data-nx-values");
  } finally {
    loop.removeAttribute("aria-busy");
  }
}
// Rebuild Page and Rebuild Element: the loops are drawn again by the page; everything else on it already follows state.
async function reloadLoop(loop) {
  var headers = { "x-nx-loop": loop.getAttribute("data-nx-loop") };
  if (loop.hasAttribute("data-nx-refresh")) headers["x-nx-refresh"] = loop.getAttribute("data-nx-refresh");
  if (loop.hasAttribute("data-nx-values")) headers["x-nx-values"] = loop.getAttribute("data-nx-values");
  loop.setAttribute("aria-busy", "true");
  try {
    var response = await fetch(location.href, { headers: headers, cache: "no-store", credentials: "same-origin" });
    if (response.ok && !response.redirected) loop.innerHTML = await response.text();
  } finally {
    loop.removeAttribute("aria-busy");
  }
}
async function rebuild(step) {
  if (step.el === "") {
    await Promise.all(list("[data-nx-loop]").map(reloadLoop));
    return;
  }
  var el = document.querySelector('[data-nid="' + step.el + '"]');
  if (!el || (el.parentElement && el.parentElement.closest("[data-nx-loop]")))
    throw { code: "not-redrawable", message: "This element is not on the page, or it is inside a query loop (rebuild the loop instead)." };
  if (el.hasAttribute("data-nx-loop")) await reloadLoop(el);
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
      if (stateApi) stateApi.update(step.g, step.ups.map(function (u) { return { n: u.n, op: u.op, value: fill(u.value, scope) }; }));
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
      var answered = await browserAction(step.type, given2);
      if (step.r) scope[step.r] = answered === undefined ? null : answered;
    } else if (step.t === "f") {
      var kept = await fileAction(step, scope);
      if (step.r) scope[step.r] = kept;
      if (step.keep && step.r) keepResult(step.r, kept);
    } else if (step.t === "text") {
      var els = list('[data-nid="' + step.el + '"]');
      if (els.length === 0) throw { code: "no-element", message: "The element is not on the page." };
      var text = fill(step.text, scope);
      els.forEach(function (el) { el.textContent = text; });
    } else if (step.t === "rf") {
      await refreshLoop(step, scope);
    } else if (step.t === "rb") {
      await rebuild(step);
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
    announce(hit.field, control, "input");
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
// Field triggers: what one edit of a field fires depends on how the field holds its value.
var FIELD_SHAPES = ["text", "check", "one", "many", "pin", "number", "date"];
function shapeOf(field) {
  var kind = attr(field, "data-nxt-kind") || "text";
  return FIELD_SHAPES.indexOf(kind) >= 0 ? kind : "text";
}
function pinFull(field) {
  var cells = controlsOf(field);
  return cells.length > 0 && cells.every(function (c) { return c.value !== ""; });
}
function editTriggers(field, control, via, wasFull) {
  var shape = shapeOf(field);
  var range = control instanceof HTMLInputElement && control.type === "range";
  if (shape === "number") {
    if (range) return via === "change" ? ["field.selected"] : [];
    return via === "input" ? ["field.countChange"] : [];
  }
  if (via === "change") return [];
  if (shape === "text") return ["field.change"];
  if (shape === "check") {
    if (field.hasAttribute("data-nxt-provider")) return control instanceof HTMLInputElement && control.checked ? ["field.verified"] : [];
    if (control instanceof HTMLInputElement && control.getAttribute("role") === "switch") return ["field.change"];
    return [control instanceof HTMLInputElement && control.checked ? "field.checked" : "field.unchecked"];
  }
  if (shape === "pin") return pinFull(field) && !wasFull ? ["field.change", "field.complete"] : ["field.change"];
  return ["field.selected"];
}
var pinWas = new WeakMap();
list('[data-nxt-kind="pin"]').forEach(function (field) { pinWas.set(field, pinFull(field)); });
function announce(field, control, via) {
  var was = pinWas.get(field) || false;
  if (shapeOf(field) === "pin") pinWas.set(field, pinFull(field));
  var owner = field.closest("[data-nid]");
  var id = owner ? attr(owner, "data-nid") : "";
  editTriggers(field, control, via, was).forEach(function (trigger) {
    if (id && Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id][trigger]) start(flowData.flows[id][trigger], owner, trigger);
  });
}
document.addEventListener("input", function (e) {
  var hit = fieldOf(e.target);
  if (!hit || !isControl(e.target)) return;
  syncClear(hit.field);
  var when = attr(hit.form, "data-nxt-validate-on") || "blurThenChange";
  if (when === "change" || (when === "blurThenChange" && touched.has(hit.field))) checkField(hit.form, hit.field, true);
  announce(hit.field, e.target, "input");
});
document.addEventListener("change", function (e) {
  var hit = fieldOf(e.target);
  if (hit && isControl(e.target)) announce(hit.field, e.target, "change");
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
crossing("focusin", "field.focus");
crossing("focusout", "field.blur");
// Image triggers: load and error do not bubble, so they are caught on the way down; an image that
// finished before this script ran is reported once, here.
function imageHit(img, name) {
  var id = attr(img, "data-nid");
  return id && Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id][name] ? flowData.flows[id][name] : null;
}
[["load", "image.loaded"], ["error", "image.loadError"]].forEach(function (pair) {
  document.addEventListener(pair[0], function (e) {
    if (!(e.target instanceof HTMLImageElement)) return;
    var steps = imageHit(e.target, pair[1]);
    if (steps) start(steps);
  }, true);
});
list("img[data-nid]").forEach(function (img) {
  if (!img.complete || !img.getAttribute("src")) return;
  var steps = imageHit(img, img.naturalWidth > 0 ? "image.loaded" : "image.loadError");
  if (steps) start(steps);
});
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
// Video and audio triggers: media events do not bubble, so they are caught on the way down.
function playerHit(target, name) {
  var player = target instanceof Element ? target.closest("[data-nxt-media]") : null;
  var id = player ? attr(player, "data-nid") : "";
  var key = player ? (attr(player, "data-kind") || "video") + "." + name : "";
  return player && id && Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id][key] ? { el: player, id: id, key: key, steps: flowData.flows[id][key] } : null;
}
[["loadedmetadata", "loaded"], ["play", "played"], ["pause", "paused"], ["ended", "ended"], ["seeked", "seeked"], ["error", "loadError"]].forEach(function (pair) {
  document.addEventListener(pair[0], function (e) {
    if (!(e.target instanceof HTMLMediaElement)) return;
    // A file that plays to the end also pauses; only the end is reported then.
    if (pair[0] === "pause" && e.target.ended) return;
    var hit = playerHit(e.target, pair[1]);
    if (hit) start(hit.steps, hit.el, hit.key);
  }, true);
});
document.addEventListener("player-stopped", function (e) {
  var hit = playerHit(e.target, "stopped");
  if (hit) start(hit.steps, hit.el, hit.key);
}, true);
var reachedLength = new WeakSet();
document.addEventListener("timeupdate", function (e) {
  var media = e.target;
  if (!(media instanceof HTMLMediaElement)) return;
  var hit = playerHit(media, "playedLength");
  if (!hit) return;
  if (media.currentTime < numSetting(hit.id, hit.key, "seconds", 0)) reachedLength.delete(media);
  else if (!reachedLength.has(media)) { reachedLength.add(media); start(hit.steps, hit.el, hit.key); }
}, true);
document.addEventListener("submit", function (e) {
  if (e.target instanceof Element && e.target.closest("form[data-nxt-form]")) e.preventDefault();
}, true);
})();
