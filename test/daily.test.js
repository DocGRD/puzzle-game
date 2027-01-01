/* Daily date, share codes, and seed determinism.
   Run from the repo root: node test/daily.test.js */
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var sandbox = {
  console: console,
  performance: require("perf_hooks").performance,
  Uint8Array: Uint8Array,
  Int8Array: Int8Array,
  Uint16Array: Uint16Array,
  Math: Math,
  Array: Array,
  Object: Object,
  String: String,
  Date: Date,
  Intl: Intl,
  Error: Error,
  globalThis: {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "engine.js"), "utf8"), sandbox, { filename: "engine.js" });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "daily.js"), "utf8"), sandbox, { filename: "daily.js" });
var engine = sandbox.CrownEngine;
var daily = sandbox.CrownDaily;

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

test("daily date uses America/New_York, not UTC", function () {
  assert(daily.TZ === "America/New_York", "daily zone");
  assert(daily.dateKey(new Date("2027-01-01T04:30:00Z")) === "2026-12-31", "late evening in New York is still the previous date");
  assert(daily.dateKey(new Date("2027-01-01T05:30:00Z")) === "2027-01-01", "after midnight in New York the date rolls");
  assert(daily.dateKey(new Date("2027-07-01T03:30:00Z")) === "2027-06-30", "summer offset still uses New York");
});

test("the same date always names the same daily spec", function () {
  var a = daily.dailySpec("2027-01-01");
  var b = daily.dailySpec("2027-01-01");
  var c = daily.dailySpec("2027-01-02");
  assert(a.size === b.size && a.level === b.level && a.seed === b.seed && a.code === b.code, "same date drifted");
  assert(a.size >= 5 && a.size <= 8, "daily size stays in 5 through 8");
  assert(["easy", "medium", "hard"].indexOf(a.level) >= 0, "daily level");
  assert(a.code === daily.encode(a), "daily code matches the spec");
  assert(c.code !== a.code || c.seed !== a.seed, "the next day should usually change");
});

test("share codes round-trip and reject oversized boards", function () {
  var spec = { size: 7, level: "hard", seed: 0xA1B2C3D4 };
  var code = daily.encode(spec);
  var parsed = daily.decode(code);
  assert(parsed && parsed.size === 7 && parsed.level === "hard" && parsed.seed === spec.seed, "round trip");
  assert(daily.decode("cg " + code.toLowerCase()).seed === spec.seed, "forgiving parse");
  assert(daily.decode("9E-0000001") == null, "size 9 is out");
  assert(daily.decode("4E-0000001") == null, "size 4 is out");
  assert(daily.encode({ size: 9, level: "easy", seed: 1 }) === "", "cannot encode a larger board");
});

test("the same seed grows the same unique board twice", function () {
  var spec = daily.dailySpec("2027-03-14");
  var first = daily.grow(engine, spec);
  var second = daily.grow(engine, spec);
  assert(first && second, "daily board missing");
  assert(first.size === spec.size && first.level === spec.level, "daily kept its size and level");
  assert(engine.regionKey(first.regions) === engine.regionKey(second.regions), "daily board drifted");
  assert(engine.keeps(first.regions, first.level), "daily board failed the logic check");
  assert(engine.countSolutions(first.regions).left === 1, "daily board is not unique");
  var again = daily.today(engine, new Date("2027-03-14T16:00:00Z"));
  assert(again && engine.regionKey(again.regions) === engine.regionKey(first.regions), "today() drifted from the date spec");
});

test("a typed seed rebuilds the same board on another visit", function () {
  var made = daily.grow(engine, { size: 6, level: "medium", seed: 17 });
  assert(made, "seeded board missing");
  var copy = daily.fromShare(engine, made.code);
  assert(copy, "share code did not grow");
  assert(copy.size === 6 && copy.level === "medium", "share kept size and level");
  assert(engine.regionKey(copy.regions) === engine.regionKey(made.regions), "typed seed grew a different board");
  var other = daily.fromShare(engine, daily.encode({ size: 6, level: "medium", seed: 18 }));
  assert(other && engine.regionKey(other.regions) !== engine.regionKey(made.regions), "a different seed should change the board");
});

test("play page keeps Daily and seeds in their own helper", function () {
  var html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert(html.indexOf('src="daily.js"') >= 0, "play page loads daily.js");
  assert(html.indexOf('id="daily-btn"') >= 0, "Daily button");
  assert(html.indexOf('id="seed-code"') >= 0, "shareable seed");
  assert(html.indexOf('id="seed-input"') >= 0, "typed seed");
  assert(html.indexOf("America/New_York") >= 0 || html.indexOf("CrownDaily") >= 0, "Daily helper is used");
  assert(html.indexOf("data-size=\"9\"") < 0, "no boards larger than 8");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
