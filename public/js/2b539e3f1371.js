(function () {
"use strict";

var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function list(selector) {
  try { return Array.prototype.slice.call(document.querySelectorAll(selector)); } catch (e) { return []; }
}
// The elements of content drawn later: the content itself when it matches, and what is inside it.
function within(root, selector) {
  var found = root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll(selector)) : [];
  if (root.matches && root.matches(selector)) found.unshift(root);
  return found;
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

function pixels(text) {
  text = String(text).trim();
  if (text === "") return null;
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return Number(text);
  var probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;height:0;width:" + text;
  document.body.appendChild(probe);
  var width = probe.getBoundingClientRect().width;
  var valid = probe.style.width !== "";
  probe.remove();
  return isFinite(width) && valid ? width : null;
}
list("[data-nxt-sticky]").forEach(function (outer) {
  var inner = outer.firstElementChild;
  var s;
  try { s = JSON.parse(outer.getAttribute("data-nxt-sticky") || ""); } catch (e) { return; }
  if (!s || typeof s.animation !== "string" || !(inner instanceof HTMLElement)) return;
  var after = typeof s.after === "string" ? s.after : "0px";
  var slideAfter = typeof s.slideAfter === "string" ? s.slideAfter : "";
  var ms = calm ? 0 : typeof s.duration === "number" ? s.duration : 300;
  var name = "nxt-anim-" + s.animation;
  var stuck = false;
  var hidden = false;
  var last = scrollY;
  var frame = 0;
  function stick(next) {
    if (next === stuck) return;
    stuck = next;
    if (next) {
      outer.style.minHeight = inner.offsetHeight + "px";
      inner.classList.add("nxt-sticky-fixed");
    } else {
      inner.classList.remove("nxt-sticky-fixed");
      outer.style.minHeight = "";
    }
  }
  function hide(next, now) {
    if (next === hidden) return;
    hidden = next;
    inner.toggleAttribute("inert", next);
    if (now) { inner.style.animation = ""; return; }
    inner.style.animation = name + " " + ms + "ms ease " + (next ? "" : "reverse ") + "both";
  }
  inner.addEventListener("animationend", function () { if (!hidden) inner.style.animation = ""; });
  function update() {
    frame = 0;
    var y = scrollY;
    var from = pixels(after) || 0;
    var slide = pixels(slideAfter);
    stick(y > from);
    var h = hidden;
    if (!stuck || slide === null || y <= slide) h = false;
    else if (s.onScroll !== true) h = true;
    else if (y > last) h = true;
    else if (y < last) h = false;
    last = y;
    hide(h, !stuck);
  }
  function later() { if (frame === 0) frame = requestAnimationFrame(update); }
  addEventListener("scroll", later, { passive: true });
  addEventListener("resize", later);
  update();
});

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

// Players drawn after the page loaded (a template opened, rows redrawn, a part turned on) are wired the same way.
function mountPlayers(root) {
  within(root, PLAYER).forEach(mount);
}
mountPlayers(document);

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

var flowData = {"flows":{"21bd1b71-0211-4024-8598-fdd60983ad13":{"click":[{"t":"c","node":"4752bf5446640eac","slots":[],"run":true,"r":"fetched_models_btnVAR","keep":true},{"t":"if","cases":[{"g":{"m":"all","i":[{"o":"isNotEmpty","l":[["fx","0"]],"r":[]}]},"s":false,"then":[{"t":"b","type":"toast","p":{"title":["Total Models Fetched ",1],"showButton":["false"],"borderStyle":["solid"],"hideAfterMs":["5000"],"hidePrevious":["false"]}}]}],"other":[]}]},"a860ffd6-5611-4f0a-a57c-f9219b86491f":{"click":[{"t":"c","node":"2e29eede3a7f10dd","slots":[],"out":[]}]}},"roots":["0fdfcb42-7417-4210-89e0-65bdb8cb5283","d2d9f7af-ca26-435d-9fca-f3ef33413929"],"endpoint":"/api/auth","run":"/api/run"};
var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var DEFAULTS = {
  required: "This field is required.",
  type: "Enter {type}.",
  length: "Use {length} characters.",
  pattern: "This does not match the expected format.",
  match: "The values do not match.",
  range: "Enter {range}.",
  selection: "Choose {range}."
};
var TYPE_WORDS = { email: "a valid email address", url: "a valid web address", number: "a number" };
function say(rules, key, words) {
  var messages = rules.messages || {};
  var text = (typeof messages[key] === "string" && messages[key]) || DEFAULTS[key];
  return text.replace(/{(type|length|range)}/g, function (all, name) { return words && words[name] !== undefined ? words[name] : all; });
}
function urlOk(value) {
  try { var u = new URL(value); return u.protocol === "http:" || u.protocol === "https:"; } catch (e) { return false; }
}
function selectionProblem(items, rules) {
  if (items.length === 0) return rules.required === true ? say(rules, "required") : null;
  var least = typeof rules.minSelected === "number" ? rules.minSelected : null;
  var most = typeof rules.maxSelected === "number" ? rules.maxSelected : null;
  if (least !== null && items.length < least) return say(rules, "selection", { range: "at least " + least });
  if (most !== null && items.length > most) return say(rules, "selection", { range: "at most " + most });
  return null;
}
var DATE_WORDS = { date: "a valid date", time: "a valid time", datetime: "a valid date and time" };
function dateProblem(value, rules, mode) {
  var text = normalizeDate(mode, value);
  if (text === "") return say(rules, "type", { type: DATE_WORDS[mode] });
  var min = typeof rules.minDate === "string" ? rules.minDate : "";
  var max = typeof rules.maxDate === "string" ? rules.maxDate : "";
  if (min !== "" && text < min) return say(rules, "range", { range: min + " or later" });
  if (max !== "" && text > max) return say(rules, "range", { range: max + " or earlier" });
  return null;
}
function problem(value, rules, other) {
  if (rules.kind === "check") return value === "true" || rules.required !== true ? null : say(rules, "required");
  if (rules.kind === "many") return selectionProblem(parseList(value), rules);
  if (value.trim() === "") return rules.required === true ? say(rules, "required") : null;
  if (DATE_MODES.indexOf(rules.dateMode) >= 0) return dateProblem(value, rules, rules.dateMode);
  var words = { type: TYPE_WORDS[rules.type] || "a valid value" };
  if (rules.type === "email" && !EMAIL.test(value)) return say(rules, "type", words);
  if (rules.type === "url" && !urlOk(value)) return say(rules, "type", words);
  if (rules.type === "number") {
    var n = Number(value);
    if (!isFinite(n)) return say(rules, "type", words);
    if (typeof rules.min === "number" && n < rules.min) return say(rules, "range", { range: rules.min + " or more" });
    if (typeof rules.max === "number" && n > rules.max) return say(rules, "range", { range: rules.max + " or less" });
  }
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
var touched = new WeakSet();
function attr(el, name) { return el.getAttribute(name) || ""; }
function controlsOf(field) { return Array.prototype.slice.call(field.querySelectorAll("[data-nxt-control]")); }
function fieldsOf(form) { return Array.prototype.slice.call(form.querySelectorAll("[data-nxt-field]")); }
function formNamed(name) {
  return list("form[data-nxt-form]:not([data-nxt-inactive])").filter(function (f) { return attr(f, "data-nxt-form") === name; })[0] || null;
}
var NUMBER_FIELD = '[data-nxt-field][data-nxt-kind="number"]';
function numberFromText(text) {
  if (text.trim() === "") return null;
  var n = Number(text);
  return isFinite(n) ? n : null;
}
function decimalsOf(n) {
  if (!isFinite(n) || Math.floor(n) === n) return 0;
  var text = String(n);
  if (text.indexOf("e-") >= 0) return Number(text.split("e-")[1]);
  var part = text.split(".")[1];
  return part ? part.length : 0;
}
function roundTo(n, decimals) { return Number(n.toFixed(Math.min(decimals, 12))); }
function specDecimals(spec) { return Math.max(decimalsOf(spec.step), decimalsOf(spec.min === null ? 0 : spec.min)); }
function holdNumber(value, spec) {
  var n = value === null ? (spec.min === null ? 0 : spec.min) : value;
  if (spec.min !== null && n < spec.min) n = spec.min;
  if (spec.max !== null && n > spec.max) n = spec.max;
  return roundTo(n, Math.max(specDecimals(spec), decimalsOf(n)));
}
function stepNumber(value, spec, times) { return holdNumber(roundTo(value + spec.step * times, specDecimals(spec) + 2), spec); }
function specOf(field) {
  var step = numberFromText(attr(field, "data-nxt-step-size"));
  var min = numberFromText(attr(field, "data-nxt-min"));
  var max = numberFromText(attr(field, "data-nxt-max"));
  if (min !== null && max !== null && max < min) max = null;
  return { min: min, max: max, step: step !== null && step > 0 ? step : 1 };
}
function numberControl(field) { return field.querySelector("[data-nxt-control]"); }
function syncNumberField(field) {
  var control = numberControl(field);
  if (!control) return;
  var spec = specOf(field);
  var value = holdNumber(numberFromText(control.value), spec);
  control.setAttribute("aria-valuenow", String(value));
  Array.prototype.slice.call(field.querySelectorAll("[data-nxt-step]")).forEach(function (button) {
    var down = Number(button.getAttribute("data-nxt-step")) < 0;
    var atLimit = down ? spec.min !== null && value <= spec.min : spec.max !== null && value >= spec.max;
    button.disabled = control.disabled || atLimit;
  });
  var range = field.querySelector("[data-nxt-range]");
  if (range) {
    var fraction = spec.min === null || spec.max === null || spec.max === spec.min ? 0 : (value - spec.min) / (spec.max - spec.min);
    range.style.setProperty("--nxt-p", String(fraction));
  }
  var readout = field.querySelector("[data-nxt-value]");
  if (readout) {
    var text = (readout.getAttribute("data-prefix") || "") + String(value) + (readout.getAttribute("data-suffix") || "");
    readout.textContent = text;
    if (control.type === "range") control.setAttribute("aria-valuetext", text);
  }
}
function writeNumber(field, text) {
  var control = numberControl(field);
  if (!control) return;
  control.value = String(holdNumber(numberFromText(text), specOf(field)));
  syncNumberField(field);
}
function nudge(field, times) {
  var control = numberControl(field);
  if (!control || control.disabled) return;
  var spec = specOf(field);
  var next = stepNumber(holdNumber(numberFromText(control.value), spec), spec, times);
  if (String(next) === control.value) return;
  control.value = String(next);
  syncNumberField(field);
  control.dispatchEvent(new Event("input", { bubbles: true }));
}
function numberFieldOf(target) { return target instanceof Element ? target.closest(NUMBER_FIELD) : null; }
function startNumbers() {
  list(NUMBER_FIELD).forEach(syncNumberField);
  document.addEventListener("click", function (e) {
    var button = e.target instanceof Element ? e.target.closest("[data-nxt-step]") : null;
    var field = numberFieldOf(button);
    if (button && field) nudge(field, Number(button.getAttribute("data-nxt-step")));
  });
  document.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var control = e.target instanceof Element ? e.target.closest("[data-nxt-count]") : null;
    var field = numberFieldOf(control);
    if (!control || !field) return;
    var spec = specOf(field);
    var jump = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
    var times = jump[e.key];
    if (times !== undefined) { e.preventDefault(); nudge(field, times); }
    else if (e.key === "Home" && spec.min !== null) { e.preventDefault(); nudge(field, -Infinity); }
    else if (e.key === "End" && spec.max !== null) { e.preventDefault(); nudge(field, Infinity); }
  });
  document.addEventListener("input", function (e) {
    var field = numberFieldOf(e.target);
    if (field && e.target instanceof HTMLInputElement && e.target.type === "range") syncNumberField(field);
  }, true);
}

var PIN_CLASSES = { numeric: "[0-9]", letters: "\\p{L}", alphanumeric: "[\\p{L}\\p{N}]" };
function pinCharset(field) { var c = attr(field, "data-nxt-charset"); return PIN_CLASSES[c] || c === "any" ? c : "numeric"; }
function pinAccepts(charset, ch) {
  var cls = PIN_CLASSES[charset];
  return cls ? new RegExp("^" + cls + "$", "u").test(ch) : ch.trim() !== "";
}
function pinFill(boxes, from, text, charset) {
  var chars = Array.from(text).filter(function (ch) { return pinAccepts(charset, ch); });
  var next = boxes.slice();
  if (chars.length === 0) return { boxes: next, focus: Math.min(from, next.length - 1) };
  var start = chars.length >= next.length ? 0 : from;
  var last = start;
  chars.slice(0, next.length - start).forEach(function (ch, i) { next[start + i] = ch; last = start + i; });
  return { boxes: next, focus: Math.min(last + 1, next.length - 1) };
}
function pinBoxes(field) { return Array.prototype.slice.call(field.querySelectorAll("[data-nxt-cell]")); }
function markFilled(box) { box.toggleAttribute("data-filled", box.value !== ""); }
function pinHit(target) {
  var box = target instanceof HTMLInputElement && target.matches("[data-nxt-cell]") ? target : null;
  var field = box ? box.closest('[data-nxt-field][data-nxt-kind="pin"]') : null;
  if (!box || !field) return null;
  var boxes = pinBoxes(field);
  return { box: box, field: field, boxes: boxes, index: boxes.indexOf(box), charset: pinCharset(field) };
}
function pinSpread(hit, text, typed) {
  var filled = pinFill(hit.boxes.map(function (b, i) { return typed && i === hit.index ? "" : b.value; }), hit.index, text, hit.charset);
  hit.boxes.forEach(function (b, i) { b.value = filled.boxes[i] === undefined ? "" : filled.boxes[i]; markFilled(b); });
  if (hit.boxes[filled.focus]) hit.boxes[filled.focus].focus();
}
function startPins() {
  var announcing = false;
  document.addEventListener("beforeinput", function (e) {
    var hit = pinHit(e.target);
    if (!hit || e.inputType !== "insertText" || !e.data) return;
    if (Array.from(e.data).length === 1 && !pinAccepts(hit.charset, e.data)) e.preventDefault();
  });
  document.addEventListener("input", function (e) {
    var hit = pinHit(e.target);
    if (!hit || announcing) return;
    var typed = e instanceof InputEvent && e.data ? e.data : hit.box.value;
    if (typed === "") { hit.box.value = ""; markFilled(hit.box); return; }
    pinSpread(hit, typed, true);
  }, true);
  document.addEventListener("keydown", function (e) {
    var hit = pinHit(e.target);
    if (!hit || e.ctrlKey || e.metaKey || e.altKey) return;
    function go(index) {
      e.preventDefault();
      var box = hit.boxes[Math.max(0, Math.min(hit.boxes.length - 1, index))];
      if (box) box.focus();
    }
    if (e.key === "Backspace") {
      if (hit.box.value === "" && hit.index > 0) {
        e.preventDefault();
        var previous = hit.boxes[hit.index - 1];
        if (!previous) return;
        previous.value = "";
        markFilled(previous);
        previous.focus();
        announcing = true;
        previous.dispatchEvent(new Event("input", { bubbles: true }));
        announcing = false;
      }
    } else if (e.key === "ArrowLeft") go(hit.index - 1);
    else if (e.key === "ArrowRight") go(hit.index + 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(hit.boxes.length - 1);
  });
  document.addEventListener("paste", function (e) {
    var hit = pinHit(e.target);
    if (!hit) return;
    e.preventDefault();
    pinSpread(hit, e.clipboardData ? e.clipboardData.getData("text") : "", false);
    announcing = true;
    hit.box.dispatchEvent(new Event("input", { bubbles: true }));
    announcing = false;
  });
  document.addEventListener("focusin", function (e) { var hit = pinHit(e.target); if (hit) hit.box.select(); });
}

var SELECT_FIELD = '[data-nxt-field][data-nxt-variant="select"]';
var SEL_ROWS = "[data-nxt-popover] [data-nxt-choice]";
var selOpen = null;
function selTrigger(f) { return f.querySelector("[data-nxt-trigger]"); }
function selPopover(f) { return f.querySelector("[data-nxt-popover]"); }
function selSearch(f) { return f.querySelector("[data-nxt-search]"); }
function selRows(f) { return Array.prototype.slice.call(f.querySelectorAll(SEL_ROWS)); }
function selInput(row) { return row.querySelector("[data-nxt-control]"); }
function selMultiple(f) { return f.hasAttribute("data-nxt-multiple"); }
function selIsOpen(f) { var p = selPopover(f); return !!p && !p.hasAttribute("hidden"); }
function selLabel(row) { var n = row.querySelector("[data-nxt-name]"); return n && n.textContent ? n.textContent.trim() : ""; }
function selText(row) { var s = row.querySelector("[data-nxt-sub]"); return selLabel(row) + " " + (s ? s.textContent : ""); }
function selUsable(row) { return !row.hidden && row.getAttribute("aria-disabled") !== "true"; }
function selField(target) { return target instanceof Element ? target.closest(SELECT_FIELD) : null; }
function selMake(tag, attrs) {
  var el = document.createElement(tag);
  Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
  for (var i = 2; i < arguments.length; i += 1) el.append(arguments[i]);
  return el;
}
function searchKey(text) {
  return text.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}
function matchesSearch(text, query) {
  var words = searchKey(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  var hay = searchKey(text);
  return words.every(function (w) { return hay.indexOf(w) >= 0; });
}
function selChosen(f) {
  var out = [];
  selRows(f).forEach(function (row) {
    var input = selInput(row);
    if (input && input.checked) out.push({ value: input.value, label: selLabel(row) || input.value });
  });
  return out;
}
function selClosed(f, chosen) {
  if (chosen.length === 0) return [selMake("span", { "data-nxt-placeholder": "" }, selTrigger(f).getAttribute("data-placeholder") || "")];
  if (!selMultiple(f)) return [selMake("span", { "data-nxt-value": "" }, chosen[0].label)];
  var display = attr(f, "data-nxt-display");
  if (display === "text") return [selMake("span", { "data-nxt-value": "" }, chosen.map(function (c) { return c.label; }).join(", "))];
  if (display === "count") return [selMake("span", { "data-nxt-value": "" }, (attr(f, "data-nxt-count-text") || "{count} selected").replace(/{count}/g, String(chosen.length)))];
  var maxRaw = attr(f, "data-nxt-max-chips");
  var maxNum = Number(maxRaw);
  var max = maxRaw.trim() !== "" && Math.floor(maxNum) === maxNum && maxNum >= 1 && maxNum <= 20 ? maxNum : 3;
  var shown = chosen.slice(0, max);
  var rest = chosen.length - shown.length;
  var chips = shown.map(function (c) {
    return selMake("span", { "data-nxt-chip": "", "data-v": c.value }, selMake("span", { "data-nxt-chip-label": "" }, c.label), selMake("span", { "data-nxt-chip-x": "", "aria-hidden": "true" }, "×"));
  });
  if (rest > 0) chips.push(selMake("span", { "data-nxt-more": "" }, "+" + rest));
  return [selMake.apply(null, ["span", { "data-nxt-values": "" }].concat(chips))];
}
function paintSelect(f) {
  var listbox = f.querySelector("[data-nxt-listbox]");
  var seen = {};
  selRows(f).forEach(function (row, i) {
    if (listbox && listbox.id && (!row.id || seen[row.id])) row.id = listbox.id + "-o" + i;
    seen[row.id] = true;
    var input = selInput(row);
    row.setAttribute("aria-selected", input && input.checked ? "true" : "false");
  });
  var box = selTrigger(f);
  if (!box) return;
  if (!box.hasAttribute("data-placeholder")) {
    var ph = box.querySelector("[data-nxt-placeholder]");
    box.setAttribute("data-placeholder", ph && ph.textContent ? ph.textContent : "");
  }
  var chosen = selChosen(f);
  box.replaceChildren.apply(box, selClosed(f, chosen));
  box.toggleAttribute("data-empty", chosen.length === 0);
}
function selActive(f, row) {
  Array.prototype.slice.call(f.querySelectorAll("[data-active]")).forEach(function (o) { o.removeAttribute("data-active"); });
  var holder = selSearch(f) && selIsOpen(f) ? selSearch(f) : selTrigger(f);
  if (row) {
    row.setAttribute("data-active", "");
    if (holder) holder.setAttribute("aria-activedescendant", row.id);
    if (row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
  } else if (holder) holder.removeAttribute("aria-activedescendant");
}
function selFilter(f, query) {
  var shown = 0;
  selRows(f).forEach(function (row) {
    var match = matchesSearch(selText(row), query);
    row.toggleAttribute("hidden", !match);
    if (match) shown += 1;
  });
  var none = f.querySelector("[data-nxt-empty]");
  if (none) none.toggleAttribute("hidden", shown > 0);
  var rows = selRows(f).filter(selUsable);
  var pick = null;
  for (var i = 0; i < rows.length && pick === null; i += 1) { var inp = selInput(rows[i]); if (inp && inp.checked && query === "") pick = rows[i]; }
  selActive(f, pick || rows[0] || null);
}
function selPlace(panel, f) {
  panel.removeAttribute("data-placement");
  panel.removeAttribute("data-align");
  var box = f.querySelector("[data-nxt-box]") || f;
  var at = panel.getBoundingClientRect();
  if (at.right > window.innerWidth) panel.setAttribute("data-align", "end");
  var anchor = box.getBoundingClientRect();
  if (at.bottom > window.innerHeight && anchor.top > window.innerHeight - anchor.bottom) panel.setAttribute("data-placement", "top");
}
function selClose(f, giveFocusBack) {
  var panel = selPopover(f);
  if (!panel || panel.hasAttribute("hidden")) return;
  panel.setAttribute("hidden", "");
  selActive(f, null);
  if (selTrigger(f)) selTrigger(f).setAttribute("aria-expanded", "false");
  if (selOpen === f) selOpen = null;
  if (giveFocusBack && selTrigger(f)) selTrigger(f).focus();
}
function selShow(f) {
  var panel = selPopover(f);
  var box = selTrigger(f);
  if (!panel || !box || box.getAttribute("aria-disabled") === "true") return;
  if (selOpen && selOpen !== f) selClose(selOpen, false);
  panel.removeAttribute("hidden");
  box.setAttribute("aria-expanded", "true");
  selOpen = f;
  selPlace(panel, f);
  var input = selSearch(f);
  if (input) input.value = "";
  selFilter(f, "");
  (input || box).focus({ preventScroll: true });
}
function selChanged(f, input) {
  paintSelect(f);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
function selChoose(f, row) {
  var input = selInput(row);
  if (!input || input.disabled || !selUsable(row)) return;
  var before = input.checked;
  input.checked = selMultiple(f) ? !before : true;
  if (input.checked !== before) selChanged(f, input);
  if (!selMultiple(f) || !f.hasAttribute("data-nxt-keep-open")) selClose(f, true);
  else selActive(f, row);
}
function selRemove(f, pick) {
  var inputs = selRows(f).map(selInput).filter(function (i) { return i && i.checked && pick(i); });
  var input = inputs[inputs.length - 1];
  if (!input) return;
  input.checked = false;
  selChanged(f, input);
}
function selMove(f, to) {
  var rows = selRows(f).filter(selUsable);
  if (rows.length === 0) return;
  var at = -1;
  rows.forEach(function (row, i) { if (at < 0 && row.hasAttribute("data-active")) at = i; });
  var index = to === "first" ? 0 : to === "last" ? rows.length - 1 : Math.min(Math.max(at + (to === "next" ? 1 : -1), 0), rows.length - 1);
  selActive(f, rows[index] || null);
}
var selTyped = { text: "", at: 0 };
function selTypeahead(f, key) {
  var now = performance.now();
  selTyped = { text: now - selTyped.at > 700 ? key : selTyped.text + key, at: now };
  var hit = selRows(f).filter(selUsable).filter(function (row) { return selLabel(row).toLocaleLowerCase().indexOf(selTyped.text.toLocaleLowerCase()) === 0; })[0];
  if (hit) selActive(f, hit);
}
function startSelects() {
  list(SELECT_FIELD).forEach(paintSelect);
  document.addEventListener("click", function (e) {
    var target = e.target instanceof Element ? e.target : null;
    var f = selField(target);
    if (!target || !f) return;
    if (target.closest("[data-nxt-clear]")) { selClose(f, false); return; }
    var chip = target.closest("[data-nxt-chip-x]");
    if (chip) {
      var holder = chip.closest("[data-nxt-chip]");
      var v = holder ? holder.getAttribute("data-v") || "" : "";
      selRemove(f, function (i) { return i.value === v; });
      return;
    }
    var row = target.closest(SEL_ROWS);
    if (row) { selChoose(f, row); return; }
    if (target.closest("[data-nxt-box]")) { if (selIsOpen(f)) selClose(f, false); else selShow(f); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && selOpen) { e.preventDefault(); e.stopPropagation(); selClose(selOpen, true); return; }
    var target = e.target instanceof Element ? e.target : null;
    var f = selField(target);
    if (!target || !f || e.ctrlKey || e.metaKey || e.altKey) return;
    var onSearch = target.matches("[data-nxt-search]");
    if (!onSearch && !target.closest("[data-nxt-trigger]")) return;
    var key = e.key;
    if (!selIsOpen(f)) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") { e.preventDefault(); selShow(f); }
      else if (key === "Backspace" && selMultiple(f)) selRemove(f, function () { return true; });
      return;
    }
    var moves = { ArrowDown: "next", ArrowUp: "previous" };
    if (!onSearch) { moves.Home = "first"; moves.End = "last"; }
    var step = moves[key];
    if (step) { e.preventDefault(); selMove(f, step); }
    else if (key === "Enter" || (key === " " && !onSearch)) {
      e.preventDefault();
      var active = f.querySelector(SEL_ROWS + "[data-active]");
      if (active) selChoose(f, active);
    } else if (key === "Tab") selClose(f, false);
    else if (key === "Backspace" && onSearch && selSearch(f).value === "" && selMultiple(f)) selRemove(f, function () { return true; });
    else if (!onSearch && key.length === 1) selTypeahead(f, key);
  }, true);
  document.addEventListener("input", function (e) {
    var input = e.target instanceof HTMLInputElement ? e.target : null;
    var f = selField(input);
    if (input && input.matches("[data-nxt-search]") && f) selFilter(f, input.value);
  });
  document.addEventListener("mousedown", function (e) {
    var target = e.target instanceof Element ? e.target : null;
    if (target && target.closest(SEL_ROWS + ",[data-nxt-chip-x],[data-nxt-empty]") && selField(target)) e.preventDefault();
  });
  document.addEventListener("mouseover", function (e) {
    var target = e.target instanceof Element ? e.target : null;
    var row = target ? target.closest(SEL_ROWS) : null;
    var f = selField(row);
    if (row && f && selUsable(row) && !row.hasAttribute("data-active")) selActive(f, row);
  });
  document.addEventListener("pointerdown", function (e) {
    if (!selOpen) return;
    var picker = selOpen.querySelector("[data-nxt-picker]");
    if (e.target instanceof Node && picker && picker.contains(e.target)) return;
    selClose(selOpen, false);
  }, true);
  document.addEventListener("focusout", function (e) {
    var f = selField(e.target);
    if (!f || (e.target instanceof Element && e.target.matches("[data-nxt-control]"))) return;
    if (e.relatedTarget instanceof Node && f.contains(e.relatedTarget)) return;
    if (selIsOpen(f)) selClose(f, false);
    var control = f.querySelector("[data-nxt-control]");
    if (control) control.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

var DATE_FIELD = '[data-nxt-field][data-nxt-kind="date"]';
var DATE_MODES = ["date", "time", "datetime"];
function dtPad(n, width) { return String(n).padStart(width || 2, "0"); }
function dateOfParts(p) { return dtPad(p.y, 4) + "-" + dtPad(p.m) + "-" + dtPad(p.d); }
function timeOfParts(p) { return dtPad(p.h) + ":" + dtPad(p.min); }
function daysInMonth(y, m) {
  var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
}
function weekdayOf(p) { return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); }
function parseDate(text) {
  var hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!hit) return null;
  var y = Number(hit[1]), m = Number(hit[2]), d = Number(hit[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m) ? { y: y, m: m, d: d } : null;
}
function parseTime(text) {
  var hit = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(text.trim());
  if (!hit) return null;
  var h = Number(hit[1]), min = Number(hit[2]);
  return h <= 23 && min <= 59 ? { h: h, min: min } : null;
}
function parseValue(mode, text) {
  var value = text.trim();
  if (mode === "date") { var date = parseDate(value); return date ? { date: date, time: null } : null; }
  if (mode === "time") { var time = parseTime(value); return time ? { date: null, time: time } : null; }
  var bits = value.split(/[T ]/);
  if (!bits[0] || !bits[1] || bits.length > 2) return null;
  var d2 = parseDate(bits[0]);
  var t2 = parseTime(bits[1]);
  return d2 && t2 ? { date: d2, time: t2 } : null;
}
function formatValue(mode, value) {
  var date = value.date ? dateOfParts(value.date) : "";
  var time = value.time ? timeOfParts(value.time) : "";
  return mode === "date" ? date : mode === "time" ? time : date + "T" + time;
}
function normalizeDate(mode, text) { var v = parseValue(mode, text); return v ? formatValue(mode, v) : ""; }
function dateModeOf(text) { return DATE_MODES.indexOf(text) >= 0 ? text : "date"; }
function addDays(day, count) {
  var moved = new Date(Date.UTC(day.y, day.m - 1, day.d + count));
  return { y: moved.getUTCFullYear(), m: moved.getUTCMonth() + 1, d: moved.getUTCDate() };
}
function addMonths(day, count) {
  var index = day.y * 12 + (day.m - 1) + count;
  var y = Math.floor(index / 12);
  var m = (index % 12) + 1;
  return { y: y, m: m, d: Math.min(day.d, daysInMonth(y, m)) };
}
function monthGrid(y, m, weekStart) {
  var lead = (weekdayOf({ y: y, m: m, d: 1 }) - weekStart + 7) % 7;
  var first = addDays({ y: y, m: m, d: 1 }, -lead);
  var out = [];
  for (var i = 0; i < 42; i += 1) {
    var day = addDays(first, i);
    out.push({ y: day.y, m: day.m, d: day.d, iso: dateOfParts(day), inMonth: day.m === m && day.y === y });
  }
  return out;
}
function datePartOf(mode, text) { var v = parseValue(mode, text); return v && v.date ? dateOfParts(v.date) : ""; }
function dayInLimits(iso, min, max) { return (min === "" || iso >= min) && (max === "" || iso <= max); }
function valueInLimits(value, min, max) { return (min === "" || value >= min) && (max === "" || value <= max); }
function clampValue(value, min, max) {
  if (value === "") return "";
  if (min !== "" && value < min) return min;
  if (max !== "" && value > max) return max;
  return value;
}
function snapTime(time, step) { return { h: time.h, min: Math.min(59, Math.floor(time.min / step) * step) }; }
function dtFormatter(locale, options) {
  try { return new Intl.DateTimeFormat(locale === "" ? undefined : locale, options); }
  catch (e) { return new Intl.DateTimeFormat(undefined, options); }
}
function showValue(mode, text, options) {
  var value = parseValue(mode, text);
  if (!value) return "";
  var parts = { timeZone: "UTC" };
  if (value.date) {
    if (options.style === "short") parts.dateStyle = "short";
    else if (options.style === "long") parts.dateStyle = "full";
    else parts.dateStyle = "medium";
  }
  if (value.time) {
    parts.timeStyle = "short";
    if (options.hour12 !== null) parts.hour12 = options.hour12;
  }
  var at = value.date || { y: 1970, m: 1, d: 1 };
  var clock = value.time || { h: 0, min: 0 };
  return dtFormatter(options.locale, parts).format(new Date(Date.UTC(at.y, at.m - 1, at.d, clock.h, clock.min)));
}
function monthTitle(y, m, locale) {
  return dtFormatter(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}
function weekdayNames(locale, weekStart) {
  var short = dtFormatter(locale, { weekday: "short", timeZone: "UTC" });
  var long = dtFormatter(locale, { weekday: "long", timeZone: "UTC" });
  var out = [];
  for (var i = 0; i < 7; i += 1) {
    var day = new Date(Date.UTC(2023, 0, 1 + ((weekStart + i) % 7)));
    out.push({ short: short.format(day), long: long.format(day) });
  }
  return out;
}
function dayName(day, locale) {
  return dtFormatter(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(Date.UTC(day.y, day.m - 1, day.d)));
}
function dtConfig(field) {
  var mode = dateModeOf(attr(field, "data-nxt-mode"));
  var min = normalizeDate(mode, attr(field, "data-nxt-min"));
  var max = normalizeDate(mode, attr(field, "data-nxt-max"));
  var style = attr(field, "data-nxt-style");
  var step = Number(attr(field, "data-nxt-minute-step"));
  return {
    mode: mode, min: min, max: max,
    minDay: datePartOf(mode, min), maxDay: datePartOf(mode, max),
    weekStart: Number(attr(field, "data-nxt-week-start")) % 7 || 0,
    clock: attr(field, "data-nxt-clock") === "24" ? "24" : "12",
    step: step >= 1 && step <= 30 ? step : 5,
    style: style === "short" || style === "long" ? style : "medium",
    locale: attr(field, "data-nxt-locale") || document.documentElement.lang || (typeof navigator === "undefined" ? "" : navigator.language) || "en-US"
  };
}
function dtControl(field) { return field.querySelector("[data-nxt-control]"); }
function dtTrigger(field) { return field.querySelector("[data-nxt-trigger]"); }
function dtPopover(field) { return field.querySelector("[data-nxt-popover]"); }
function dtToday() { var now = new Date(); return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }; }
function dtNowTime(step) { var now = new Date(); return snapTime({ h: now.getHours(), min: now.getMinutes() }, step); }
function dtAllowedToday(c) {
  var today = dateOfParts(dtToday());
  if (c.minDay !== "" && today < c.minDay) return parseDate(c.minDay) || dtToday();
  if (c.maxDay !== "" && today > c.maxDay) return parseDate(c.maxDay) || dtToday();
  return dtToday();
}
var dtViews = new WeakMap();
var dtOpen = null;
var dtClosedByPress = null;
function dtViewFor(field, c, value) {
  var known = dtViews.get(field);
  if (known) return known;
  var parsed = parseValue(c.mode, value);
  var day = parsed && parsed.date ? parsed.date : dtAllowedToday(c);
  return { y: day.y, m: day.m };
}
function dtPaintMonth(field, c, value, focusIso) {
  var view = dtViewFor(field, c, value);
  var parsed = parseValue(c.mode, value);
  var picked = parsed ? parsed.date : null;
  var pickedIso = picked ? dateOfParts(picked) : "";
  var todayIso = dateOfParts(dtToday());
  var grid = monthGrid(view.y, view.m, c.weekStart);
  var inMonth = grid.filter(function (cell) { return cell.inMonth; });
  var stop = focusIso;
  if (stop === null) {
    stop = [pickedIso, todayIso].filter(function (iso) { return inMonth.some(function (cell) { return cell.iso === iso; }); })[0] || (inMonth[0] ? inMonth[0].iso : "");
  }
  Array.prototype.slice.call(field.querySelectorAll("[data-nxt-day]")).forEach(function (el, i) {
    var cell = grid[i];
    if (!cell) return;
    el.textContent = String(cell.d);
    el.setAttribute("data-date", cell.iso);
    el.toggleAttribute("data-outside", !cell.inMonth);
    el.toggleAttribute("data-today", cell.iso === todayIso);
    el.setAttribute("aria-selected", cell.iso === pickedIso ? "true" : "false");
    if (dayInLimits(cell.iso, c.minDay, c.maxDay)) el.removeAttribute("aria-disabled");
    else el.setAttribute("aria-disabled", "true");
    el.setAttribute("aria-label", dayName(cell, c.locale));
    el.tabIndex = cell.iso === stop ? 0 : -1;
  });
  var title = monthTitle(view.y, view.m, c.locale);
  var heading = field.querySelector("[data-nxt-title]");
  if (heading) heading.textContent = title;
  var gridEl = field.querySelector('[role="grid"]');
  if (gridEl) gridEl.setAttribute("aria-label", title);
  var names = weekdayNames(c.locale, c.weekStart);
  Array.prototype.slice.call(field.querySelectorAll("[data-nxt-weekday]")).forEach(function (el, i) {
    el.textContent = names[i] ? names[i].short : "";
    el.setAttribute("aria-label", names[i] ? names[i].long : "");
  });
  var before = dateOfParts(addDays({ y: view.y, m: view.m, d: 1 }, -1));
  var after = dateOfParts(addMonths({ y: view.y, m: view.m, d: 1 }, 1));
  Array.prototype.slice.call(field.querySelectorAll("[data-nxt-nav]")).forEach(function (button) {
    var back = Number(button.getAttribute("data-nxt-nav")) < 0;
    button.disabled = back ? c.minDay !== "" && before < c.minDay : c.maxDay !== "" && after > c.maxDay;
  });
}
function dtWithOption(c, base, el) {
  var kind = el.getAttribute("data-nxt-time");
  var v = Number(el.getAttribute("data-v"));
  if (!isFinite(v)) return null;
  if (kind === "minute") return { h: base.h, min: v };
  if (kind === "meridiem") return { h: (base.h % 12) + (v === 1 ? 12 : 0), min: base.min };
  if (kind === "hour") return c.clock === "12" ? { h: (v % 12) + (base.h >= 12 ? 12 : 0), min: base.min } : { h: v, min: base.min };
  return null;
}
function dtValueWithTime(c, value, time) {
  if (c.mode === "time") return timeOfParts(time);
  var parsed = parseValue(c.mode, value);
  var day = parsed && parsed.date ? parsed.date : dtAllowedToday(c);
  return dateOfParts(day) + "T" + timeOfParts(time);
}
function dtIsSelected(c, time, el) {
  var kind = el.getAttribute("data-nxt-time");
  var v = Number(el.getAttribute("data-v"));
  if (kind === "minute") return time.min === v;
  if (kind === "meridiem") return (time.h >= 12 ? 1 : 0) === v;
  if (kind === "hour") return c.clock === "12" ? time.h % 12 === v % 12 : time.h === v;
  return false;
}
function dtPaintTimes(field, c, value) {
  var parsed = parseValue(c.mode, value);
  var base = parsed && parsed.time ? parsed.time : dtNowTime(c.step);
  Array.prototype.slice.call(field.querySelectorAll("[data-nxt-timecol]")).forEach(function (column) {
    var options = Array.prototype.slice.call(column.querySelectorAll("[data-nxt-time]"));
    var stop;
    options.forEach(function (el) {
      var candidate = dtWithOption(c, base, el);
      var selected = parsed && parsed.time ? dtIsSelected(c, parsed.time, el) : false;
      el.setAttribute("aria-selected", selected ? "true" : "false");
      el.disabled = candidate ? !valueInLimits(dtValueWithTime(c, value, candidate), c.min, c.max) : false;
      if (selected) stop = el;
    });
    if (!stop) stop = options.filter(function (el) { return !el.disabled; })[0] || options[0];
    options.forEach(function (el) { el.tabIndex = el === stop ? 0 : -1; });
  });
}
function syncDateField(field) {
  var control = dtControl(field);
  if (!control) return;
  var c = dtConfig(field);
  var value = normalizeDate(c.mode, control.value);
  var trigger = dtTrigger(field);
  if (trigger) {
    var shown = value ? showValue(c.mode, value, { locale: c.locale, style: c.style, hour12: c.clock === "12" }) : "";
    trigger.textContent = shown || trigger.getAttribute("data-placeholder") || "";
    trigger.toggleAttribute("data-empty", shown === "");
  }
  var clear = field.querySelector("[data-nxt-clear]");
  if (clear) clear.toggleAttribute("hidden", value === "");
  if (c.mode !== "time") dtPaintMonth(field, c, value, null);
  if (c.mode !== "date") dtPaintTimes(field, c, value);
}
function writeDate(field, text) {
  var control = dtControl(field);
  if (!control) return;
  var c = dtConfig(field);
  control.value = normalizeDate(c.mode, text);
  dtViews.delete(field);
  syncDateField(field);
}
function dtCommit(field, c, text) {
  var control = dtControl(field);
  if (!control) return;
  var next = clampValue(normalizeDate(c.mode, text), c.min, c.max);
  var changed = control.value !== next;
  control.value = next;
  dtViews.delete(field);
  syncDateField(field);
  if (changed) control.dispatchEvent(new Event("input", { bubbles: true }));
}
function dtClose(field, giveFocusBack) {
  var popover = dtPopover(field);
  if (!popover || popover.hasAttribute("hidden")) return;
  popover.setAttribute("hidden", "");
  var trigger = dtTrigger(field);
  if (trigger) trigger.setAttribute("aria-expanded", "false");
  if (dtOpen === field) dtOpen = null;
  if (giveFocusBack && trigger) trigger.focus();
}
function dtShow(field) {
  var popover = dtPopover(field);
  var trigger = dtTrigger(field);
  var control = dtControl(field);
  if (!popover || !trigger || !control || trigger.hasAttribute("disabled")) return;
  if (dtOpen && dtOpen !== field) dtClose(dtOpen, false);
  dtViews.delete(field);
  syncDateField(field);
  popover.removeAttribute("hidden");
  trigger.setAttribute("aria-expanded", "true");
  dtOpen = field;
  selPlace(popover, field);
  Array.prototype.slice.call(popover.querySelectorAll("[data-nxt-timecol]")).forEach(function (column) {
    var chosen = column.querySelector('[aria-selected="true"]');
    if (chosen) column.scrollTop = chosen.offsetTop - (column.clientHeight - chosen.offsetHeight) / 2;
  });
  var first = popover.querySelector('[data-nxt-day][tabindex="0"]') || popover.querySelector('[data-nxt-time][tabindex="0"]') || popover.querySelector("button");
  if (first) first.focus();
}
function dtShowMonth(field, c, day) {
  var control = dtControl(field);
  dtViews.set(field, { y: day.y, m: day.m });
  dtPaintMonth(field, c, control ? control.value : "", dateOfParts(day));
}
function dtFocusDay(field, c, day) {
  var iso = dateOfParts(day);
  var css = '[data-nxt-day][data-date="' + iso + '"]:not([data-outside])';
  if (!field.querySelector(css)) dtShowMonth(field, c, day);
  else { var control = dtControl(field); dtPaintMonth(field, c, control ? control.value : "", iso); }
  var el = field.querySelector(css);
  if (el) el.focus();
}
function dtPickDay(field, c, iso) {
  var control = dtControl(field);
  var value = normalizeDate(c.mode, control ? control.value : "");
  if (c.mode === "date") { dtCommit(field, c, iso); dtClose(field, true); return; }
  var parsed = parseValue(c.mode, value);
  var time = parsed && parsed.time ? parsed.time : dtNowTime(c.step);
  dtCommit(field, c, iso + "T" + timeOfParts(time));
}
function dtPickTime(field, c, el) {
  var control = dtControl(field);
  var value = normalizeDate(c.mode, control ? control.value : "");
  var parsed = parseValue(c.mode, value);
  var base = parsed && parsed.time ? parsed.time : dtNowTime(c.step);
  var time = dtWithOption(c, base, el);
  if (time) dtCommit(field, c, dtValueWithTime(c, value, time));
}
function dtPickToday(field, c) {
  var day = dateOfParts(dtAllowedToday(c));
  var time = timeOfParts(dtNowTime(c.step));
  dtCommit(field, c, c.mode === "date" ? day : c.mode === "time" ? time : day + "T" + time);
  if (c.mode === "date") dtClose(field, true);
}
function dtTrapTab(popover, event) {
  var stops = Array.prototype.slice.call(popover.querySelectorAll("button")).filter(function (b) { return !b.disabled && b.tabIndex >= 0 && b.getClientRects().length > 0; });
  if (stops.length === 0) return;
  var at = stops.indexOf(document.activeElement);
  var next = (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
  event.preventDefault();
  stops[at < 0 ? 0 : next].focus();
}
function dtDayKey(field, c, el, event) {
  var day = parseDate(el.getAttribute("data-date") || "");
  if (!day) return;
  var lead = (weekdayOf(day) - c.weekStart + 7) % 7;
  var moves = {
    ArrowLeft: addDays(day, -1), ArrowRight: addDays(day, 1), ArrowUp: addDays(day, -7), ArrowDown: addDays(day, 7),
    PageUp: addMonths(day, event.shiftKey ? -12 : -1), PageDown: addMonths(day, event.shiftKey ? 12 : 1),
    Home: addDays(day, -lead), End: addDays(day, 6 - lead)
  };
  var next = moves[event.key];
  if (!next) return;
  event.preventDefault();
  dtFocusDay(field, c, next);
}
function dtTimeKey(el, event) {
  var column = el.closest("[data-nxt-timecol]");
  if (!column) return;
  var options = Array.prototype.slice.call(column.querySelectorAll("[data-nxt-time]")).filter(function (o) { return !o.disabled; });
  var at = options.indexOf(el);
  var moves = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: options.length - 1 };
  var to = moves[event.key];
  if (to === undefined || at < 0) return;
  event.preventDefault();
  var next = options[Math.min(Math.max(to, 0), options.length - 1)];
  if (!next) return;
  Array.prototype.slice.call(column.querySelectorAll("[data-nxt-time]")).forEach(function (o) { o.tabIndex = -1; });
  next.tabIndex = 0;
  next.focus();
}
function dtField(target) { return target instanceof Element ? target.closest(DATE_FIELD) : null; }
function startDates() {
  list(DATE_FIELD).forEach(syncDateField);
  document.addEventListener("click", function (event) {
    var target = event.target instanceof Element ? event.target : null;
    var field = dtField(target);
    if (!target || !field) return;
    var c = dtConfig(field);
    if (target.closest("[data-nxt-trigger]")) {
      var popover = dtPopover(field);
      var forwarded = dtClosedByPress && dtClosedByPress.field === field && performance.now() - dtClosedByPress.at < 500;
      dtClosedByPress = null;
      if (forwarded) return;
      if (popover && popover.hasAttribute("hidden")) dtShow(field); else dtClose(field, false);
      return;
    }
    if (target.closest("[data-nxt-clear]")) { dtClose(field, false); return; }
    var nav = target.closest("[data-nxt-nav]");
    if (nav) {
      var control = dtControl(field);
      var view = dtViewFor(field, c, control ? control.value : "");
      dtShowMonth(field, c, addMonths({ y: view.y, m: view.m, d: 1 }, Number(nav.getAttribute("data-nxt-nav"))));
      return;
    }
    var day = target.closest("[data-nxt-day]");
    if (day) { if (day.getAttribute("aria-disabled") !== "true") dtPickDay(field, c, day.getAttribute("data-date") || ""); return; }
    var option = target.closest("[data-nxt-time]");
    if (option) { dtPickTime(field, c, option); return; }
    if (target.closest("[data-nxt-today-btn]")) dtPickToday(field, c);
    else if (target.closest("[data-nxt-done]")) dtClose(field, true);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && dtOpen) { event.preventDefault(); event.stopPropagation(); dtClose(dtOpen, true); return; }
    var target = event.target instanceof Element ? event.target : null;
    var field = dtField(target);
    if (!target || !field || event.ctrlKey || event.metaKey) return;
    var popover = dtPopover(field);
    if (target.closest("[data-nxt-trigger]")) {
      if (event.key === "ArrowDown" && popover && popover.hasAttribute("hidden")) { event.preventDefault(); dtShow(field); }
      return;
    }
    if (!popover || popover.hasAttribute("hidden") || !popover.contains(target)) return;
    if (event.key === "Tab") { dtTrapTab(popover, event); return; }
    var c = dtConfig(field);
    var day = target.closest("[data-nxt-day]");
    if (day) dtDayKey(field, c, day, event);
    else if (target.closest("[data-nxt-time]")) dtTimeKey(target.closest("[data-nxt-time]"), event);
  }, true);
  document.addEventListener("pointerdown", function (event) {
    if (!dtOpen) return;
    var picker = dtOpen.querySelector("[data-nxt-picker]");
    if (event.target instanceof Node && picker && picker.contains(event.target)) return;
    dtClosedByPress = { field: dtOpen, at: performance.now() };
    dtClose(dtOpen, false);
  }, true);
  document.addEventListener("focusout", function (event) {
    var field = dtField(event.target);
    if (!field || (event.target instanceof Element && event.target.matches("[data-nxt-control]"))) return;
    if (event.relatedTarget instanceof Node && field.contains(event.relatedTarget)) return;
    if (dtOpen === field && dtPopover(field) && dtPopover(field).contains(event.target)) return;
    var control = dtControl(field);
    if (control) control.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

// Captcha: hand-ported from the builder's form/captcha.ts. The provider's token stays in memory (never in the page,
// a tag or a log); the server of the site checks it. The honeypot is a hidden trap and the time since the field showed.
var CAPTCHA_FIELD = "[data-nxt-field][data-nxt-provider]";
var captchaWidgets = new WeakMap();
var captchaLoading = {};
var CAPTCHA_SCRIPT = {
  turnstile: function () { return "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; },
  recaptcha: function (key, v3) { return v3 ? "https://www.google.com/recaptcha/api.js?render=" + encodeURIComponent(key) : "https://www.google.com/recaptcha/api.js?render=explicit"; }
};
function captchaApi(provider) { return (provider === "turnstile" ? window.turnstile : window.grecaptcha) || null; }
function captchaProvider(field) {
  var p = field.getAttribute("data-nxt-provider");
  return p === "recaptcha" || p === "honeypot" ? p : "turnstile";
}
function captchaV3(provider) { return provider === "recaptcha" && flowData.captcha && flowData.captcha.recaptcha.version === "v3"; }
function captchaLoad(src) {
  if (captchaLoading[src]) return captchaLoading[src];
  captchaLoading[src] = new Promise(function (resolve, reject) {
    var tag = document.createElement("script");
    tag.src = src;
    tag.async = true;
    tag.defer = true;
    tag.onload = function () { resolve(); };
    tag.onerror = function () { delete captchaLoading[src]; reject(new Error("The captcha could not be loaded.")); };
    document.head.appendChild(tag);
  });
  return captchaLoading[src];
}
function captchaStatus(field, text) {
  var note = field.querySelector("[data-nxt-cstatus]");
  if (note) note.textContent = text;
}
function captchaVerified(field, on) {
  var box = field.querySelector('input[type="checkbox"][data-nxt-control]');
  if (!box || box.checked === on) return;
  box.checked = on;
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
function captchaTrap(field) {
  if (field.querySelector("[data-nxt-trap]")) return;
  var name = flowData.captcha ? flowData.captcha.honeypot.fieldName : "website_url";
  var wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.cssText = "position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden";
  var label = document.createElement("label");
  label.textContent = name;
  var input = document.createElement("input");
  input.type = "text";
  input.name = name;
  input.tabIndex = -1;
  input.autocomplete = "off";
  input.setAttribute("data-nxt-trap", "");
  label.appendChild(input);
  wrap.appendChild(label);
  field.appendChild(wrap);
}
async function captchaDraw(field) {
  if (captchaWidgets.has(field)) return;
  var provider = captchaProvider(field);
  var widget = { id: null, token: "", pass: "", since: Date.now() };
  captchaWidgets.set(field, widget);
  if (provider === "honeypot") { captchaTrap(field); return; }
  var box = field.querySelector("[data-nxt-captcha]");
  var cfg = flowData.captcha;
  if (!box || !cfg) return;
  var key = provider === "turnstile" ? cfg.turnstile.siteKey : cfg.recaptcha.siteKey;
  var v3 = captchaV3(provider);
  if (!key) { captchaStatus(field, "The captcha has no site key yet."); return; }
  try {
    await captchaLoad(CAPTCHA_SCRIPT[provider](key, v3));
    var lib = captchaApi(provider);
    if (!lib) throw new Error("The captcha did not start.");
    await new Promise(function (resolve) { if (lib.ready) lib.ready(resolve); else resolve(); });
    if (v3) { captchaStatus(field, ""); captchaVerified(field, true); return; }
    captchaStatus(field, "");
    widget.id = lib.render(box, {
      sitekey: key,
      theme: box.getAttribute("data-theme") || "auto",
      size: box.getAttribute("data-size") || "normal",
      callback: function (token) { widget.token = token; widget.pass = ""; captchaVerified(field, true); },
      "expired-callback": function () { widget.token = ""; captchaVerified(field, false); },
      "error-callback": function () { widget.token = ""; captchaVerified(field, false); captchaStatus(field, "The captcha failed. Try again."); }
    });
  } catch (e) {
    captchaStatus(field, e instanceof Error ? e.message : "The captcha could not be loaded.");
  }
}
function startCaptchas() { list(CAPTCHA_FIELD).forEach(function (field) { captchaDraw(field); }); }
function resetCaptcha(field) {
  var widget = captchaWidgets.get(field);
  if (!widget) return;
  widget.token = "";
  widget.pass = "";
  var provider = captchaProvider(field);
  var v3 = captchaV3(provider);
  if (provider !== "honeypot" && !v3 && widget.id !== null) { var lib = captchaApi(provider); if (lib) lib.reset(widget.id); }
  var box = field.querySelector('input[type="checkbox"][data-nxt-control]');
  if (box && provider !== "honeypot" && !v3) box.checked = false;
}
function resetCaptchas() { list(CAPTCHA_FIELD).forEach(resetCaptcha); }
async function checkCaptcha(field) {
  var widget = captchaWidgets.get(field);
  if (!widget) return false;
  var provider = captchaProvider(field);
  if (provider === "honeypot" || widget.pass || widget.token) return true;
  var lib = captchaApi("recaptcha");
  if (!captchaV3(provider) || !lib || !lib.execute) return false;
  var box = field.querySelector("[data-nxt-captcha]");
  try {
    widget.token = await lib.execute(flowData.captcha.recaptcha.siteKey, { action: (box && box.getAttribute("data-action")) || "submit" });
  } catch (e) { return false; }
  return widget.token !== "";
}
function rememberCaptchaPass(id, pass) {
  list(CAPTCHA_FIELD).forEach(function (field) {
    if (field.getAttribute("data-nid") !== id) return;
    var widget = captchaWidgets.get(field);
    if (!widget) return;
    widget.pass = pass;
    widget.token = "";
  });
}
async function collectCaptchaProofs() {
  var proofs = [];
  var fields = list(CAPTCHA_FIELD);
  for (var i = 0; i < fields.length; i += 1) {
    var field = fields[i];
    var id = field.getAttribute("data-nid") || "";
    var widget = captchaWidgets.get(field);
    if (!id || !widget) continue;
    var provider = captchaProvider(field);
    var proof = { id: id, elapsedMs: Date.now() - widget.since };
    if (provider === "honeypot") {
      var trap = field.querySelector("[data-nxt-trap]");
      proof.trap = trap ? trap.value : "";
    } else if (widget.pass) proof.pass = widget.pass;
    else if (widget.token) proof.token = widget.token;
    else if (captchaV3(provider)) {
      var lib = captchaApi("recaptcha");
      if (lib && lib.execute) {
        try {
          var box = field.querySelector("[data-nxt-captcha]");
          proof.token = await lib.execute(flowData.captcha.recaptcha.siteKey, { action: (box && box.getAttribute("data-action")) || "submit" });
        } catch (e) { /* no token: the server refuses the request */ }
      }
    }
    proofs.push(proof);
  }
  return proofs;
}

// How a field holds its value (hand-ported from the builder's form runtime and tested against it).
var VALUE_TYPES = ["string", "int", "float", "boolean"];
function valueTypeOf(field) { var t = attr(field, "data-nxt-value-type"); return VALUE_TYPES.indexOf(t) >= 0 ? t : "string"; }
function parseList(value) {
  try {
    var parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(function (i) { return ["string", "number", "boolean"].indexOf(typeof i) >= 0; }).map(function (i) { return String(i); });
  } catch (e) { return []; }
}
function listText(items, type) {
  return JSON.stringify(items.map(function (item) {
    if (type === "int" || type === "float") { var n = Number(item); return item.trim() !== "" && isFinite(n) ? n : item; }
    return type === "boolean" && (item === "true" || item === "false") ? item === "true" : item;
  }));
}
function checkedOf(controls) { return controls.filter(function (c) { return c instanceof HTMLInputElement && c.checked; }); }
function readField(field) {
  var controls = controlsOf(field);
  var shape = shapeOf(field);
  if (shape === "check") return checkedOf(controls).length > 0 ? "true" : "false";
  if (shape === "one") return checkedOf(controls)[0] ? checkedOf(controls)[0].value : "";
  if (shape === "many") return listText(checkedOf(controls).map(function (c) { return c.value; }), valueTypeOf(field));
  if (shape === "pin") return controls.map(function (c) { return c.value; }).join("");
  return controls[0] ? controls[0].value : "";
}
function writeField(field, value) {
  // An action that writes a Captcha field starts it over; the proof is never written, only reset.
  if (field.hasAttribute("data-nxt-provider")) resetCaptcha(field);
  var controls = controlsOf(field);
  var shape = shapeOf(field);
  if (shape === "check") controls.forEach(function (c) { if (c instanceof HTMLInputElement) c.checked = value === "true"; });
  else if (shape === "one") { controls.forEach(function (c) { if (c instanceof HTMLInputElement) c.checked = c.value === value; }); if (field.matches(SELECT_FIELD)) paintSelect(field); }
  else if (shape === "many") {
    var chosen = parseList(value);
    controls.forEach(function (c) { if (c instanceof HTMLInputElement) c.checked = chosen.indexOf(c.value) >= 0; });
    if (field.matches(SELECT_FIELD)) paintSelect(field);
  } else if (shape === "pin") {
    var chars = Array.from(value);
    controls.forEach(function (c, i) { c.value = chars[i] === undefined ? "" : chars[i]; c.toggleAttribute("data-filled", c.value !== ""); });
  } else if (shape === "number") writeNumber(field, value);
  else if (shape === "date") writeDate(field, value);
  else if (controls[0]) controls[0].value = value;
}
function defaultOf(field) {
  var controls = controlsOf(field);
  var started = controls.filter(function (c) { return c instanceof HTMLInputElement && c.defaultChecked; });
  var shape = shapeOf(field);
  if (shape === "check") return started.length > 0 ? "true" : "false";
  if (shape === "one") return started[0] ? started[0].value : "";
  if (shape === "many") return listText(started.map(function (c) { return c.value; }), valueTypeOf(field));
  if (shape === "pin") return controls.map(function (c) { return c.defaultValue; }).join("");
  return controls[0] ? controls[0].defaultValue : "";
}
function isEmptyField(field) {
  var value = readField(field);
  var shape = shapeOf(field);
  if (shape === "check") return value !== "true";
  if (shape === "many") return parseList(value).length === 0;
  return value.trim() === "";
}
function focusTarget(field) {
  var controls = controlsOf(field);
  var shape = shapeOf(field);
  if ((shape === "one" || shape === "many") && field.matches(SELECT_FIELD)) return field.querySelector("[data-nxt-trigger]");
  if (shape === "one" || shape === "many") return checkedOf(controls)[0] || controls.filter(function (c) { return !c.disabled; })[0] || null;
  if (shape === "pin") return controls.filter(function (c) { return c.value === ""; })[0] || controls[0] || null;
  if (shape === "date") return field.querySelector("[data-nxt-trigger]") || controls[0] || null;
  return controls[0] || null;
}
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

function syncClear(field) {
  var clear = field.querySelector("[data-nxt-clear]");
  if (clear) clear.toggleAttribute("hidden", isEmptyField(field));
}
function rulesOf(field) {
  var raw = {};
  try { raw = JSON.parse(attr(field, "data-nxt-rules") || "{}") || {}; } catch (e) { raw = {}; }
  return raw;
}
function showError(field, message, mark) {
  var error = field.querySelector("[data-nxt-error]");
  if (error) { error.textContent = message || ""; error.toggleAttribute("hidden", !message); }
  controlsOf(field).forEach(function (c) { c.setAttribute("aria-invalid", message ? "true" : "false"); });
  var visible = field.querySelector("[data-nxt-trigger]");
  if (visible) visible.setAttribute("aria-invalid", message ? "true" : "false");
  field.toggleAttribute("data-invalid", !!message);
  var success = field.querySelector("[data-nxt-success]");
  var valid = mark && !message && !isEmptyField(field);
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
  if (first) { var c = focusTarget(first); if (c) c.focus(); }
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
  // Switches outside every form are read as one group named switches.
  var bare = {};
  var any = false;
  list("[data-nxt-field]").forEach(function (field) {
    if (!isBareSwitch(field) || controlsOf(field).length === 0) return;
    bare[attr(field, "data-nxt-field")] = readField(field);
    any = true;
  });
  if (any) out.switches = bare;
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
/** A number or a date as a number to compare; null when it is neither (the builder's rule, on text). */
const measure = (text) => {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (Number.isFinite(n)) return n;
  // Only a written-out ISO date: other date texts are read differently by each engine.
  const d = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(t) ? Date.parse(t) : NaN;
  return Number.isFinite(d) ? d : null;
};
const truthy = (text) => ["true", "1", "yes", "on"].includes(lower(text));
const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

const TEXT_OPS = ["equals", "notEquals", "contains", "notContains", "startsWith", "endsWith", "isEmpty", "isNotEmpty", "isTrue", "isFalse"];
const isTyped = (operand) => operand.length === 1 && typeof operand[0] !== "string" && (operand[0][0] === "val" || operand[0][0] === "rv" || operand[0][0] === "orv");
const operandValue = (operand, valueOf) => (isTyped(operand) ? valueOf(operand[0]) : operandText(operand, valueOf));

/** Whether the element a flow condition names has the class, ID or attribute (the browser only). */
function elementHolds(test, valueOf) {
  const name = operandText(test.l, valueOf);
  let found = false;
  const el = typeof document === "undefined" ? null : document.querySelector('[data-nid="' + test.e.t.replace(/[^A-Za-z0-9_-]/g, "") + '"]');
  if (el && name !== "") {
    if (test.e.k === "class") found = el.classList.contains(name);
    else if (test.e.k === "id") found = el.id === name;
    else if (!["class", "id", "data-nid"].includes(name.toLowerCase())) {
      const value = el.getAttribute(name);
      const wanted = operandText(test.r, valueOf);
      found = value !== null && (wanted === "" || lower(value) === lower(wanted));
    }
  }
  return test.o === "notHas" ? !found : found;
}

function testHolds(test, valueOf, judge) {
  if (test.e) return elementHolds(test, valueOf);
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
    case "greaterThan":
    case "lessThan": {
      const a = measure(left);
      const b = measure(right);
      if (a === null || b === null) return false;
      return test.o === "greaterThan" ? a > b : a < b;
    }
    default:
      return false;
  }
}

/** Whether a condition group holds (an empty group holds). */
function groupHolds(group, valueOf, judge) {
  if (group.i.length === 0) return true;
  const test = (item) => ("m" in item ? groupHolds(item, valueOf, judge) : testHolds(item, valueOf, judge));
  const held = group.m === "all" ? group.i.every(test) : group.i.some(test);
  return group.n ? !held : held;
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
/** Navigate To with values: they fill the address of the page, the others go in the query string. */
function addressOf(step, scope) {
  var path = step.a.map(function (part) {
    if (typeof part === "string") return "/" + part;
    var value = fill(part.v, scope).trim();
    var pieces = part.r ? value.split("/").filter(Boolean) : [value];
    if (value === "" || pieces.length === 0 || pieces.some(function (p) { return p === "." || p === ".."; }))
      throw { code: "no-address", message: "A value for the address of the page is missing." };
    return "/" + pieces.map(function (p) { return encodeURIComponent(p); }).join("/");
  }).join("") || "/";
  var query = new URLSearchParams();
  step.q.forEach(function (row) { query.append(row[0], fill(row[1], scope)); });
  var text = query.toString();
  return path + (text ? "?" + text : "");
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
      body: JSON.stringify({ node: step.node, values: values, search: location.search, captcha: flowData.captcha ? await collectCaptchaProofs() : undefined }),
      credentials: "same-origin"
    });
  } catch (e) {
    throw { code: "network", message: "The request could not be sent." };
  }
  var body = null;
  try { body = await response.json(); } catch (e) { body = null; }
  if (!response.ok || !body || body.error) {
    var error = body && body.error ? body.error : {};
    // A refused proof is spent or wrong: start every captcha over.
    if (error.code === "captcha") resetCaptchas();
    throw { code: typeof error.code === "string" ? error.code : "unknown", message: typeof error.message === "string" ? error.message : "The request failed." };
  }
  if (body.captcha && typeof body.captcha.id === "string" && typeof body.captcha.pass === "string") rememberCaptchaPass(body.captcha.id, body.captcha.pass);
  if (body.after && (typeof body.after.redirect === "string" || body.after.redirect === null)) after = body.after;
  // The provider's sign-in page: leave now (the flow goes on, but a page that navigated is not sent on).
  if (typeof body.go === "string" && /^(https?:[/][/]|[/](?![/]))/i.test(body.go)) {
    if (body.tab) window.open(body.go, "_blank", "noopener");
    else open(body.go, false);
  }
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
  var link = raw.replace(/\p{Cc}/gu, "").trim();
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
    var found = within(rootNode, '[data-nid="' + id + '"]');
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
  var url = text.replace(/\p{Cc}/gu, "").trim();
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
function showToast(p, onButton) {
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
    button.addEventListener("click", function () {
      if (onButton) onButton();
      close();
    });
    el.append(button);
  }
  var closeButton = toastLine("button", "flex:none;cursor:pointer;border:0;background:none;padding:0 2px;font-size:18px;line-height:1;color:" + (p.messageColor || "#71717a"), "×");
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
function partOf(id, selector, what) {
  var root = document.querySelector('[data-nid="' + id + '"]');
  var found = root && root.matches(selector) ? root : root && root.querySelector(selector);
  if (!found) throw problemOf("no-element", "The " + what + " is not on the page.");
  return found;
}
function placeOf(value, limit, name) {
  var text = String(value || "").trim();
  var n = Number(text);
  if (!text || !isFinite(n) || Math.abs(n) > limit) throw problemOf("bad-place", "The " + name + " must be a number from -" + limit + " to " + limit + ".");
  return n;
}
function browserAction(type, p, onButton) {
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
  } else if (type === "modal.show" || type === "modal.close" || type === "modal.toggle" || type === "bottomSheet.show" || type === "bottomSheet.dismiss") {
    overlayAction(type, p);
  } else if (type === "gsap.start" || type === "gsap.stop") {
    var tlId = p.timeline || "";
    var running = typeof tlById !== "undefined" && Object.prototype.hasOwnProperty.call(tlById, tlId) ? tlById[tlId] : null;
    if (!running) throw problemOf("no-timeline", "That timeline is not running on this page.");
    if (type === "gsap.start") {
      if (p.fromStart === "false") running.play(); else running.restart();
    } else {
      running.pause();
      if (p.reset === "true") running.progress(0);
    }
  } else if (type === "theme.set") {
    var themeId = p.theme || "";
    if (themeId === "") throw problemOf("no-theme", "Choose the theme to switch to.");
    var themes = flowData.themes || [];
    if (themes.length === 0) throw problemOf("no-themes", "This page cannot switch themes. Turn on Follow the primary theme for another active theme.");
    var chosen = themes.filter(function (t) { return t.id === themeId; })[0];
    if (!chosen) throw problemOf("theme-gone", "That theme is off, or does not follow the primary theme.");
    var html = document.documentElement;
    var modeNow = html.getAttribute("data-nxt-mode") || "";
    html.setAttribute("data-nxt-theme", chosen.slug);
    if (chosen.modes.indexOf(modeNow) < 0) html.setAttribute("data-nxt-mode", chosen.defaultMode);
    document.cookie = "nxt-theme=" + chosen.slug + ";path=/;max-age=31536000;SameSite=Lax" + (window.location.protocol === "https:" ? ";Secure" : "");
  } else if (type === "toast") {
    showToast(p, onButton);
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
  } else if (type === "page.meta") {
    var address = (p.address || "").trim();
    if (address && !/^[?#]/.test(address)) throw problemOf("bad-address", "What follows the page address starts with ? or #.");
    if (p.title) document.title = p.title;
    if (address) window.history.replaceState(window.history.state, "", location.pathname + address);
  } else if (type === "captcha.check") {
    var asked = partOf(p.element, "[data-nxt-provider]", "captcha");
    return typeof checkCaptcha === "function" ? checkCaptcha(asked) : false;
  } else if (type === "captcha.reset") {
    var cleared = partOf(p.element, "[data-nxt-provider]", "captcha");
    if (typeof resetCaptcha === "function") resetCaptcha(cleared);
  } else if (type === "map.move") {
    var mapBox = partOf(p.element, "[data-nxt-map]", "map");
    if (!mapBox.hasAttribute("data-ready")) throw problemOf("no-map", "The map has not been drawn yet.");
    var wantedZoom = Number(String(p.zoom || "").trim() || NaN);
    mapBox.dispatchEvent(new CustomEvent("place-map", { detail: {
      lat: placeOf(p.latitude, 90, "latitude"), lng: placeOf(p.longitude, 180, "longitude"),
      zoom: isFinite(wantedZoom) ? Math.min(20, Math.max(0, wantedZoom)) : null,
      marker: p.marker || "", smooth: p.smooth !== "false" } }));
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


var overlayOpen = [];
var overlayCount = 0;
var overlayScrollWas = null;
var OVERLAY_FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function overlayEscape(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function overlayCss(id) {
  var found = document.head.querySelector('style[data-nx-overlay-css="' + id + '"]');
  if (found) return found;
  var style = document.createElement("style");
  style.setAttribute("data-nx-overlay-css", id);
  document.head.appendChild(style);
  return style;
}
function overlayTop() {
  return overlayOpen.slice().sort(function (a, b) { return Number(a.root.style.zIndex) - Number(b.root.style.zIndex); }).pop();
}
function overlayKey(e) {
  var current = overlayTop();
  if (!current) return;
  if (e.key === "Escape") {
    e.preventDefault();
    current.close();
    return;
  }
  if (e.key !== "Tab") return;
  var items = Array.prototype.slice.call(current.root.querySelectorAll(OVERLAY_FOCUSABLE));
  var content = current.root.querySelector("[data-nx-overlay-content]");
  if (items.length === 0) {
    e.preventDefault();
    if (content) content.focus();
    return;
  }
  var first = items[0];
  var last = items[items.length - 1];
  var active = document.activeElement;
  if (e.shiftKey && (active === first || active === content)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
function overlayRemove(entry) {
  var at = overlayOpen.indexOf(entry);
  if (at < 0) return;
  overlayOpen.splice(at, 1);
  entry.root.remove();
  var css = document.head.querySelector('style[data-nx-overlay-css="' + entry.id + '"]');
  if (css) css.remove();
  var anim = document.head.querySelector('style[data-nx-overlay-anim="' + entry.id + '"]');
  if (anim) anim.remove();
  if (overlayOpen.length === 0) {
    document.removeEventListener("keydown", overlayKey, true);
    document.body.style.overflow = overlayScrollWas === null ? "" : overlayScrollWas;
    overlayScrollWas = null;
  }
  if (entry.restoreFocus instanceof HTMLElement) entry.restoreFocus.focus();
}
function overlayDrag(content, close) {
  var startY = 0;
  var startAt = 0;
  var offset = 0;
  var pressed = false;
  var dragging = false;
  content.addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest("input,textarea,select,[contenteditable]")) return;
    pressed = true;
    dragging = false;
    startY = e.clientY;
    startAt = e.timeStamp;
    offset = 0;
  });
  content.addEventListener("pointermove", function (e) {
    if (!pressed) return;
    offset = Math.max(0, e.clientY - startY);
    if (!dragging && offset > 4) {
      dragging = true;
      content.setPointerCapture(e.pointerId);
      content.style.transition = "none";
    }
    if (dragging) content.style.transform = "translateY(" + offset + "px)";
  });
  function release(e) {
    if (!pressed) return;
    pressed = false;
    if (!dragging) return;
    content.addEventListener("click", function (c) { c.stopPropagation(); }, { capture: true, once: true });
    var quick = offset / Math.max(1, e.timeStamp - startAt) > 0.5 && offset > 40;
    content.style.transition = "transform 200ms ease";
    if (offset > content.offsetHeight * 0.3 || quick) {
      content.style.transform = "translateY(100%)";
      window.setTimeout(close, 200);
    } else {
      content.style.transform = "";
    }
  }
  content.addEventListener("pointerup", release);
  content.addEventListener("pointercancel", release);
}
function overlayShow(id, def, given, options) {
  var again = overlayOpen.filter(function (o) { return o.id === id; })[0];
  if (again) overlayRemove(again);
  var sheet = def.type === "bottom-sheet";
  var disabled = options.disabled === undefined ? def.disabled : options.disabled;
  var color = options.color || def.color;
  var opacity = options.opacity === undefined ? def.opacity : options.opacity;
  if (overlayOpen.length === 0) {
    overlayScrollWas = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", overlayKey, true);
  }
  overlayCount += 1;
  var html = def.segs.map(function (seg) {
    if (typeof seg === "string") return seg;
    var given1 = given[def.names[seg]];
    return overlayEscape(given1 === undefined ? def.defs[seg] : given1);
  }).join("");
  var root = document.createElement("div");
  root.setAttribute("data-nx-overlay", def.type);
  root.setAttribute("data-nx-overlay-id", id);
  root.style.cssText = "position:fixed;inset:0;max-width:100vw;max-height:100dvh;overflow:hidden;display:flex;justify-content:center;align-items:" + (sheet ? "flex-end" : "center") + ";z-index:" + (def.z + Math.min(overlayCount, 99));
  var backdrop = document.createElement("div");
  backdrop.setAttribute("data-nx-overlay-backdrop", "");
  backdrop.style.cssText = "position:absolute;inset:0";
  if (!disabled) {
    backdrop.style.background = color;
    backdrop.style.opacity = String(opacity);
  }
  var content = document.createElement("div");
  content.setAttribute("data-nx-overlay-content", "");
  content.setAttribute("role", "dialog");
  content.setAttribute("aria-modal", "true");
  content.tabIndex = -1;
  content.style.cssText = "position:relative;max-width:100vw;max-height:100dvh;overflow:auto;display:flex;flex-direction:column;align-items:" + (sheet ? "stretch" : "center") + ";" + (sheet ? "width:100%;" : "");
  content.appendChild(document.createRange().createContextualFragment(html));
  root.appendChild(backdrop);
  root.appendChild(content);
  overlayCss(id).textContent = '[data-nx-overlay-id="' + id + '"] [data-nx-overlay-content]>*{flex:none}' + def.css;
  var entry = { id: id, type: def.type, root: root, restoreFocus: document.activeElement, close: function () { overlayRemove(entry); } };
  overlayOpen.push(entry);
  if (!options.noDismiss) backdrop.addEventListener("click", entry.close);
  if (sheet) {
    if (def.frames) {
      var style = document.createElement("style");
      style.setAttribute("data-nx-overlay-anim", id);
      style.textContent = def.frames;
      document.head.appendChild(style);
      content.style.animation = def.anim + " " + def.ms + "ms ease " + def.delay + "ms both";
      content.addEventListener("animationend", function () { content.style.animation = "none"; }, { once: true });
    }
    if (!options.noDrag) {
      var scrollable = content.scrollHeight > content.clientHeight;
      document.body.appendChild(root);
      if (!scrollable) content.style.touchAction = "none";
      overlayDrag(content, entry.close);
      content.focus({ preventScroll: true });
      onOverlayInsert(content);
      return;
    }
  }
  document.body.appendChild(root);
  content.focus({ preventScroll: true });
  onOverlayInsert(content);
}
function overlayClose(type, id) {
  var target = id
    ? overlayOpen.filter(function (o) { return o.id === id; })[0]
    : overlayOpen.filter(function (o) { return o.type === type; }).sort(function (a, b) { return Number(a.root.style.zIndex) - Number(b.root.style.zIndex); }).pop();
  if (target) overlayRemove(target);
}
function overlayAction(action, p) {
  var type = action.indexOf("modal.") === 0 ? "modal" : "bottom-sheet";
  var id = (p.template || "").trim();
  if (action === "modal.close" || action === "bottomSheet.dismiss") return overlayClose(type, id);
  if (action === "modal.toggle" && id !== "" && overlayOpen.some(function (o) { return o.id === id; })) return overlayClose(type, id);
  if (id === "") throw problemOf("no-template", "Choose the template to show.");
  var overlays = flowData.overlays || {};
  var def = Object.prototype.hasOwnProperty.call(overlays, id) ? overlays[id] : null;
  if (!def) throw problemOf("no-template", "The template cannot be shown.");
  if (def.type !== type) throw problemOf("wrong-template", "That template is the wrong type.");
  var given = {};
  def.names.forEach(function (name) {
    if (Object.prototype.hasOwnProperty.call(p, "param:" + name)) given[name] = p["param:" + name];
  });
  function flag(text) { return text === undefined || text === "" ? undefined : text === "true"; }
  function number(text) {
    if (text === undefined || text === "") return undefined;
    var t = String(text).trim();
    var n = Number(t);
    return t !== "" && isFinite(n) ? n : 0;
  }
  overlayShow(id, def, given, {
    disabled: flag(p.overlayDisabled),
    color: p.overlayColor || undefined,
    opacity: number(p.overlayOpacity),
    noDismiss: p.noOverlayDismiss === "true",
    noDrag: p.noDrag === "true"
  });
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
/** The project's own storage: the site's server takes the file, checks it and keeps it. */
async function ownFile(step, scope, file) {
  var values = step.slots.map(function (t) { return fill(t, scope); });
  var headers = { "content-type": file.type || "application/octet-stream", "x-nx-values": encodeURIComponent(JSON.stringify(values)) };
  if (flowData.captcha) headers["x-nx-captcha"] = encodeURIComponent(JSON.stringify(await collectCaptchaProofs()));
  var response;
  try {
    response = await fetch("/api/file?node=" + encodeURIComponent(step.node) + "&name=" + encodeURIComponent(file.name), { method: "POST", headers: headers, body: file, credentials: "same-origin" });
  } catch (e) {
    throw { code: "upload-failed", message: "The file could not be sent." };
  }
  var body = null;
  try { body = await response.json(); } catch (e) { body = null; }
  if (!response.ok || !body || !body.data) throw { code: "upload-failed", message: body && body.error && body.error.message ? body.error.message : "The upload failed." };
  return body.data;
}
/** Asks the site's server for a signed upload address, then sends the bytes straight to Supabase. */
async function storeFile(step, scope, file) {
  if (step.own) return await ownFile(step, scope, file);
  var signed = await ask({ node: step.node, slots: step.bucketT ? [step.folder, [file.name], step.bucketT] : [step.folder, [file.name]], run: true }, scope);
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
  return { name: file.name, size: file.size, type: file.type, bucket: step.bucketT ? fill(step.bucketT, scope) : step.bucket, path: signed.path };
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
// Fields drawn into the page after it loaded (a query loop that was refreshed) get what startX() gave the first ones.
function syncFields(root) {
  function all(selector) { return within(root, selector); }
  all("[data-nxt-field]").forEach(syncClear);
  all(NUMBER_FIELD).forEach(syncNumberField);
  all(SELECT_FIELD).forEach(paintSelect);
  all(DATE_FIELD).forEach(syncDateField);
  all(CAPTCHA_FIELD).forEach(captchaDraw);
  if (typeof mountPlayers === "function") mountPlayers(root);
  if (typeof putOsmMaps === "function") putOsmMaps(root);
  if (typeof putGoogleMaps === "function") putGoogleMaps(root);
}
// The rows of a loop that is a field's options sit between two comments, among the field's other markup.
function rowsRange(loop) {
  var key = loop.getAttribute("data-nx-loop");
  var walker = document.createTreeWalker(loop, NodeFilter.SHOW_COMMENT);
  var from = null;
  var to = null;
  while (walker.nextNode()) {
    if (walker.currentNode.data === "nxf:" + key) from = walker.currentNode;
    else if (walker.currentNode.data === "/nxf:" + key) to = walker.currentNode;
  }
  return from && to ? [from, to] : null;
}
function fieldAround(node) { return node && node.closest ? node.closest("[data-nxt-field]") : null; }
// A live reload of a field's options keeps what was chosen where the option is still there.
window.nxKeep = function (loop) {
  if (!loop.hasAttribute("data-nxt-field") || isEmptyField(loop)) return null;
  var value = readField(loop);
  return function () { writeField(loop, value); };
};
function swapLoop(loop, html) {
  var range = rowsRange(loop);
  if (!range) {
    loop.innerHTML = html;
    syncFields(loop);
    return;
  }
  // What was chosen stays chosen where the option is still there.
  var kept = loop.hasAttribute("data-nxt-field") && !isEmptyField(loop) ? readField(loop) : null;
  for (var node = range[0].nextSibling; node && node !== range[1]; node = range[0].nextSibling) node.remove();
  var box = document.createElement("template");
  box.innerHTML = html;
  range[1].parentNode.insertBefore(box.content, range[1]);
  if (kept !== null) writeField(loop, kept);
  syncFields(loop);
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
  if (step.keep) return;
  if (!loop || step.none) throw { code: "no-query", message: "That query loop is not on this page, or it is inside another loop." };
  var headers = { "x-nx-loop": step.id, "x-nx-refresh": step.nd };
  if (values) headers["x-nx-values"] = encodeURIComponent(JSON.stringify(values));
  if ((headers["x-nx-values"] || "").length > 7000) throw { code: "bad-value", message: "The values are too long to send." };
  loop.setAttribute("aria-busy", "true");
  try {
    var response = await fetch(location.href, { headers: headers, cache: "no-store", credentials: "same-origin" });
    if (!response.ok || response.redirected) throw { code: "no-query", message: "That query loop is not on this page, or it is inside another loop." };
    swapLoop(loop, await response.text());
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
    if (response.ok && !response.redirected) swapLoop(loop, await response.text());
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
// A step list runs in order. It ends early with "b" (break) or "c" (continue) when one is reached, passed up
// through if and try to the loop around it; everything else answers nothing.
// What a value is as the builder reads it: a lone tag keeps its type (a list, a number), anything else is text.
function typedOf(template, scope) {
  if (template.length === 0) return "";
  if (template.length > 1) return fill(template, scope);
  var part = template[0];
  if (typeof part === "string") return part;
  try {
    return typeof part === "number" ? fx[part](withState(scope)) : valueOf(part, scope);
  } catch (e) {
    return undefined;
  }
}
function loopNumber(value, fallback) {
  var t = toText(value).trim();
  var n = typeof value === "number" ? value : Number(t);
  return t === "" || !isFinite(n) ? fallback : n;
}
async function loopStep(step, scope) {
  if (!step.each) {
    for (var round = 0; round < step.cap; round += 1) {
      if (!step.cond || !holds(step.cond, scope)) return;
      if ((await run(step.body, scope)) === "b") return;
    }
    return;
  }
  var each = step.each;
  var list = typedOf(each.list, scope);
  if (!Array.isArray(list)) throw { code: "not-a-list", message: "The loop's list is not a list." };
  var by = Math.trunc(loopNumber(typedOf(each.step, scope), 1));
  if (by === 0) throw { code: "bad-step", message: "The loop's step size cannot be 0." };
  var last = list.length - 1;
  var from = Math.trunc(loopNumber(typedOf(each.start, scope), by > 0 ? 0 : last));
  var to = Math.trunc(loopNumber(typedOf(each.end, scope), by > 0 ? last : 0));
  var rounds = 0;
  for (var at = from; by > 0 ? at <= to : at >= to; at += by) {
    if (at < 0 || at > last) continue;
    if (rounds >= step.cap) return;
    rounds += 1;
    scope[each.item] = { item: list[at], index: at };
    if ((await run(step.body, scope)) === "b") return;
  }
}
// An Action Block call: the parameters are read as typed values, the block sees only them (and the page's
// base names), and its returned value is kept under the call's output name. Blocks may call blocks, to a depth of 20.
async function callBlock(step, scope) {
  var block = step.key === "" ? null : (flowData.blocks || {})[step.key];
  if (!block) throw { code: "missing-block", message: "The Action Block no longer exists." };
  var depth = scope.__depth || 0;
  if (depth >= 20) throw { code: "too-deep", message: "Action Blocks call each other too deeply." };
  var params = {};
  Object.keys(step.args).forEach(function (name) { params[name] = typedOf(step.args[name], scope); });
  var inner = Object.assign({}, scope, { params: params, __depth: depth + 1 });
  await run(block.body, inner);
  if (step.out) scope[step.out] = block.ret ? typedOf(block.ret, inner) : undefined;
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
      if (step.dlt) download(answer, fill(step.dlt, scope));
      else if (typeof step.dl === "string") download(answer, step.dl);
      if (step.out) clearSaved(step.out);
    } else if (step.t === "st") {
      if (stateApi) stateApi.update(step.g, step.ups.map(function (u) { return { n: u.n, op: u.op, value: fill(u.value, scope) }; }));
    } else if (step.t === "try") {
      var tried;
      try { tried = await run(step.body, scope); }
      catch (error) {
        var seen = error && typeof error === "object" ? error : { message: String(error) };
        var inner = Object.assign({}, scope);
        inner[step.err] = { code: toText(seen.code) || "unknown", message: toText(seen.message) };
        tried = await run(step.fail, inner);
      }
      if (tried) return tried;
    } else if (step.t === "if") {
      var chosen = null;
      for (var k = 0; k < step.cases.length && chosen === null; k += 1) if (holds(step.cases[k], scope)) chosen = step.cases[k].then;
      var branch = await run(chosen === null ? step.other : chosen, scope);
      if (branch) return branch;
    } else if (step.t === "fm") {
      var target = formNamed(step.form);
      if (!target) throw { code: "no-form", message: 'The form "' + step.form + '" is not on the page or is not active.' };
      var given = {};
      step.values.forEach(function (row) { given[row.n] = fill(row.v, scope); });
      fieldsOf(target).forEach(function (field) {
        if (step.op !== "set") { touched.delete(field); showError(field, null, false); }
        if (controlsOf(field).length === 0) return;
        if (step.op === "reset") writeField(field, defaultOf(field));
        else if (step.op === "clear") writeField(field, "");
        else if (Object.prototype.hasOwnProperty.call(given, attr(field, "data-nxt-field"))) writeField(field, given[attr(field, "data-nxt-field")]);
        syncClear(field);
      });
    } else if (step.t === "b") {
      var given2 = {};
      Object.keys(step.p).forEach(function (key) { given2[key] = fill(step.p[key], scope); });
      // Show Toast: its button runs the steps held in the action, with the names the flow has by then.
      var held = step.slot;
      var onButton = held ? function () { run(held, Object.assign({}, scope)).catch(function () {}); } : null;
      var answered = await browserAction(step.type, given2, onButton);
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
    } else if (step.t === "blk") {
      await callBlock(step, scope);
    } else if (step.t === "lp") {
      await loopStep(step, scope);
    } else if (step.t === "brk") {
      return "b";
    } else if (step.t === "cnt") {
      return "c";
    } else if (step.t === "par") {
      await Promise.all(step.lanes.map(function (lane) { return run(lane, scope); }));
    } else if (step.t === "rf") {
      await refreshLoop(step, scope);
    } else if (step.t === "rb") {
      await rebuild(step);
    } else if (step.t === "go") {
      open(step.a ? addressOf(step, scope) : step.href, step.replace);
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
function isBareSwitch(field) {
  return !field.closest("form[data-nxt-form]") && !!field.querySelector('input[role="switch"]');
}
function fieldOf(target) {
  var el = target instanceof Element ? target : null;
  var field = el ? el.closest("[data-nxt-field]") : null;
  var form = field ? field.closest("form[data-nxt-form]:not([data-nxt-inactive])") : null;
  if (field && !form && isBareSwitch(field)) return { field: field, form: null };
  return field && form ? { field: field, form: form } : null;
}
function isControl(target) { return target instanceof Element && target.matches("[data-nxt-control]"); }
list("[data-nxt-field]").forEach(syncClear);
startNumbers();
startPins();
startSelects();
startDates();
startCaptchas();
document.addEventListener("click", function (e) {
  var clicked = hitOf(e.target, "click");
  if (clicked) start(clicked.steps, clicked.el, "click");
  var el = e.target instanceof Element ? e.target : null;
  var hit = fieldOf(el);
  var toggle = el && hit ? el.closest("[data-nxt-toggle]") : null;
  var control = hit ? controlsOf(hit.field)[0] : null;
  if (el && hit && control && el.closest("[data-nxt-clear]")) {
    writeField(hit.field, "");
    syncClear(hit.field);
    var target = focusTarget(hit.field);
    if (target) target.focus();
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
  if (e.key !== "Enter" || e.isComposing || !hit || !(e.target instanceof HTMLInputElement) || !isControl(e.target) || shapeOf(hit.field) !== "text" || e.target.disabled) return;
  var el = hit.field.closest("[data-nid]");
  var id = el ? attr(el, "data-nid") : "";
  if (el && Object.prototype.hasOwnProperty.call(flowData.flows, id) && flowData.flows[id].submit) start(flowData.flows[id].submit, el, "submit");
});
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
  if (hit.form) {
    var when = attr(hit.form, "data-nxt-validate-on") || "blurThenChange";
    if (when === "change" || (when === "blurThenChange" && touched.has(hit.field))) checkField(hit.form, hit.field, true);
  }
  announce(hit.field, e.target, "input");
});
document.addEventListener("change", function (e) {
  var hit = fieldOf(e.target);
  if (hit && isControl(e.target)) announce(hit.field, e.target, "change");
});
// A result painted while the mouse is down moves what is being clicked, so it waits for the click.
var pressing = false;
var waiting = [];
document.addEventListener("mousedown", function (e) { if (e.button === 0) pressing = true; }, true);
document.addEventListener("mouseup", function () {
  if (!pressing) return;
  pressing = false;
  setTimeout(function () { waiting.splice(0).forEach(function (paint) { paint(); }); }, 0);
}, true);
document.addEventListener("focusout", function (e) {
  var hit = fieldOf(e.target);
  if (!hit || !hit.form || !isControl(e.target)) return;
  if (e.relatedTarget instanceof Node && hit.field.contains(e.relatedTarget)) return;
  touched.add(hit.field);
  var when = attr(hit.form, "data-nxt-validate-on") || "blurThenChange";
  if (when !== "blur" && when !== "blurThenChange") return;
  var paint = function () { checkField(hit.form, hit.field, true); };
  if (pressing) waiting.push(paint);
  else paint();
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
// Content a modal or bottom sheet opened with: its fields, edits and element triggers start as the page's did.
function onOverlayInsert(content) {
  syncFields(content);
  reapplyEdits(content);
  within(content, '[data-nxt-kind="pin"]').forEach(function (field) { pinWas.set(field, pinFull(field)); });
  within(content, "[data-nid]").forEach(function (el) {
    var id = attr(el, "data-nid");
    if (!Object.prototype.hasOwnProperty.call(flowData.flows, id)) return;
    var entry = flowData.flows[id];
    if (entry.load) start(entry.load);
    if (entry.enterViewport) watchViewport(el, id, "enterViewport");
    if (entry.leaveViewport) watchViewport(el, id, "leaveViewport");
    if (entry.resized) watchResize(el, id);
    if (el instanceof HTMLImageElement && el.complete && el.getAttribute("src")) {
      var steps = imageHit(el, el.naturalWidth > 0 ? "image.loaded" : "image.loadError");
      if (steps) start(steps);
    }
  });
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

// What the page's scripts wire on content drawn after load, one element or part at a time.
function wireDrawn(root) {
  if (typeof onOverlayInsert === "function") onOverlayInsert(root);
  else if (typeof mountPlayers === "function") mountPlayers(root);
}
function wireAdded(nodes) {
  nodes.forEach(function (node) { if (node.nodeType === 1) wireDrawn(node); });
}
window.nxWire = function (root) {
  if (typeof syncFields === "function") syncFields(root);
  else if (typeof mountPlayers === "function") mountPlayers(root);
};
})();
