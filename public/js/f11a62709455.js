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

var data = [{"id":"default-404-code","name":"nxt-anim-fade-in-up","entrance":true,"duration":0.6,"delay":0,"once":false,"self":true,"target":"","trigger":"load","when":"","offset":0},{"id":"default-404-title","name":"nxt-anim-fade-in-up","entrance":true,"duration":0.6,"delay":80,"once":false,"self":true,"target":"","trigger":"load","when":"","offset":0},{"id":"default-404-text","name":"nxt-anim-fade-in-up","entrance":true,"duration":0.6,"delay":160,"once":false,"self":true,"target":"","trigger":"load","when":"","offset":0},{"id":"default-404-home","name":"nxt-anim-fade-in-up","entrance":true,"duration":0.6,"delay":240,"once":false,"self":true,"target":"","trigger":"load","when":"","offset":0}];
function ran(key) {
  try { return sessionStorage.getItem("ran:" + key) !== null; } catch (e) { return false; }
}
function remember(key) {
  try { sessionStorage.setItem("ran:" + key, "1"); } catch (e) {}
}
function start(el, a) {
  el.style.opacity = "";
  el.style.animation = "none";
  void el.offsetWidth;
  el.style.animation = a.name + " " + a.duration + "s ease " + a.delay + "ms both";
}
data.forEach(function (a) {
  var own = list('[data-nid="' + a.id + '"]')[0];
  if (!own) return;
  var starters = a.when ? list(a.when) : [own];
  function targets() {
    return (a.self ? [own] : list(a.target)).filter(function (el) { return el instanceof HTMLElement; });
  }
  if (a.entrance && !calm && !(a.once && ran(a.id))) {
    targets().forEach(function (el) { el.style.opacity = "0"; });
  }
  if (calm || starters.length === 0) return;
  function fire() {
    if (a.once) {
      if (ran(a.id)) return;
      remember(a.id);
    }
    targets().forEach(function (el) { start(el, a); });
  }
  function on(el, type) { el.addEventListener(type, fire); }
  if (a.trigger === "load") fire();
  else if (a.trigger === "click") starters.forEach(function (el) { on(el, "click"); });
  else if (a.trigger === "hover") starters.forEach(function (el) { on(el, "mouseenter"); });
  else if (a.trigger === "focus") starters.forEach(function (el) { on(el, "focusin"); });
  else if (a.trigger === "scroll") {
    var past = false;
    var check = function () {
      var now = scrollY >= a.offset;
      if (now && !past) fire();
      past = now;
    };
    addEventListener("scroll", check);
    check();
  } else {
    var entering = a.trigger === "enter-view";
    var inside = new Map();
    var watcher = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var was = inside.get(entry.target);
        inside.set(entry.target, entry.isIntersecting);
        if (entering ? entry.isIntersecting : was === true && !entry.isIntersecting) fire();
      });
    });
    starters.forEach(function (el) { watcher.observe(el); });
  }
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
