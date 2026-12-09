(function () {
"use strict";

var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function list(selector) {
  try { return Array.prototype.slice.call(document.querySelectorAll(selector)); } catch (e) { return []; }
}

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
var stateApi = null; })();
