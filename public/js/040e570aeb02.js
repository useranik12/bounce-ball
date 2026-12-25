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
var stateApi = null; 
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
