/* Settings defaults and migration from older saved visits.
   Run from the repo root: node test/settings.test.js */
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var sandbox = {
  console: console,
  Math: Math,
  Array: Array,
  Object: Object,
  JSON: JSON,
  Error: Error,
  globalThis: {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "settings.js"), "utf8"), sandbox, { filename: "settings.js" });
var settingsLib = sandbox.CrownSettings;

var failed = 0;
var passed = 0;

function assert(cond, message) {
  if (!cond) throw new Error(message || "assertion failed");
}

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok  " + name);
  } catch (error) {
    failed++;
    console.error("FAIL " + name);
    console.error("  " + (error && error.stack ? error.stack : error));
  }
}

function memoryStore(start) {
  var data = start || {};
  return {
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem: function (key, value) { data[key] = String(value); },
    data: data
  };
}

test("a fresh visit starts with the agreed defaults", function () {
  var fresh = settingsLib.defaults();
  assert(fresh.patterns === false, "patterns start off");
  assert(fresh.patternsRev === 2, "patterns revision");
  assert(fresh.forbidMarks === false, "ruled-out highlights start off");
  assert(fresh.pictureMode === "all", "new players start on all available pictures");
  assert(fresh.palette === "okabe", "color-blind safe default");
  assert(fresh.finale === "fireworks", "fireworks default");
  assert(fresh.pinnedId == null, "no pinned picture");
});

test("older saved choices survive the grouped settings page", function () {
  var migrated = settingsLib.migrate({
    patterns: true,
    patternsRev: 2,
    forbidMarks: true,
    pictureMode: "off",
    pinnedId: 4,
    palette: "night",
    finale: "fade"
  });
  assert(migrated.patterns === true, "patterns stay on when the player turned them on");
  assert(migrated.forbidMarks === true, "ruled-out highlight stays on");
  assert(migrated.pictureMode === "off", "an existing no-picture choice stays");
  var curated = settingsLib.migrate({ pictureMode: "commons" });
  assert(curated.pictureMode === "commons", "curated pictures stay selected");
  assert(migrated.pinnedId === 4, "pinned picture id stays");
  assert(migrated.palette === "night", "palette stays");
  assert(migrated.finale === "fade", "simple fade stays");
});

test("an older patterns-on default migrates to off", function () {
  var migrated = settingsLib.migrate({
    patterns: true,
    pictureMode: "random",
    palette: "garden",
    finale: "fireworks"
  });
  assert(migrated.patterns === false, "legacy patterns-on becomes off");
  assert(migrated.patternsRev === 2, "revision is written");
  assert(migrated.pictureMode === "random", "picture mode stays");
  assert(migrated.palette === "garden", "palette stays");
});

test("unknown values fall back without dropping known ones", function () {
  var migrated = settingsLib.migrate({
    patternsRev: 2,
    patterns: false,
    pictureMode: "random-commons",
    palette: "neon",
    finale: "sparkle",
    forbidMarks: "yes"
  });
  assert(migrated.pictureMode === "off", "unknown picture mode");
  assert(migrated.palette === "okabe", "unknown palette");
  assert(migrated.finale === "fireworks", "unknown finale");
  assert(migrated.forbidMarks === false, "ruled-out highlight stays a boolean");
});

test("load and save keep the same storage key and values", function () {
  var store = memoryStore();
  store.setItem(settingsLib.KEY, JSON.stringify({
    patterns: true,
    patternsRev: 2,
    forbidMarks: true,
    pictureMode: "pinned",
    pinnedId: 9,
    palette: "tol",
    finale: "fade"
  }));
  var loaded = settingsLib.load(store);
  assert(loaded.palette === "tol" && loaded.pictureMode === "pinned" && loaded.pinnedId === 9, "load kept choices");
  loaded.palette = "contrast";
  settingsLib.save(store, loaded);
  var again = settingsLib.load(store);
  assert(again.palette === "contrast", "save wrote the new palette");
  assert(again.forbidMarks === true && again.finale === "fade" && again.patterns === true, "save kept the rest");
});

test("play page groups settings and still names every old control", function () {
  var html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert(html.indexOf('src="settings.js"') >= 0, "play page loads settings.js");
  assert(html.indexOf(">Pictures</h3>") >= 0, "Pictures group");
  assert(html.indexOf(">Appearance</h3>") >= 0, "Appearance group");
  assert(html.indexOf(">Play aids</h3>") >= 0, "Play aids group");
  assert(html.indexOf(">Finish animation</h3>") >= 0, "Finish animation group");
  assert(html.indexOf(">Help and feedback</h3>") >= 0, "Help and feedback group");
  assert(html.indexOf('id="patterns"') >= 0, "patterns control");
  assert(html.indexOf('id="forbid-marks"') >= 0, "ruled-out control");
  assert(html.indexOf('name="picture-mode"') >= 0, "picture mode");
  assert(html.indexOf('name="finale"') >= 0, "finale choice");
  assert(html.indexOf("Random from curated pictures") >= 0, "curated pictures stay");
  assert(html.indexOf("Random from all available pictures") >= 0, "combined picture mode is on the play page");
  assert(html.indexOf("Crown Garden") >= 0, "name stays");
  assert(html.indexOf('src="icon-192.png"') >= 0, "original icon is on the home screen");
  assert(html.indexOf("home-art") < 0, "decorative color strip is gone");
  assert(html.indexOf('class="title-links"') >= 0, "Feedback and Settings stay in the header");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
