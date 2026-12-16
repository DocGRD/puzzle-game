/* Solver and generator checks for Crown Garden.
   Run from the repo root: node test/rules.test.js */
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
  Error: Error,
  globalThis: {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "..", "engine.js"), "utf8"),
  sandbox,
  { filename: "engine.js" }
);
var engine = sandbox.CrownEngine;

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

function componentsOf(regions) {
  var n = regions.length;
  var seen = [];
  var count = [];
  for (var g = 0; g < n; g++) count.push(0);
  function id(r, c) { return regions[r][c]; }
  for (var r = 0; r < n; r++) {
    for (var c = 0; c < n; c++) {
      var key = r + "," + c;
      if (seen.indexOf(key) >= 0) continue;
      var bed = id(r, c);
      count[bed]++;
      var stack = [[r, c]];
      seen.push(key);
      while (stack.length) {
        var cur = stack.pop();
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var d = 0; d < dirs.length; d++) {
          var rr = cur[0] + dirs[d][0];
          var cc = cur[1] + dirs[d][1];
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          var next = rr + "," + cc;
          if (seen.indexOf(next) >= 0 || id(rr, cc) !== bed) continue;
          seen.push(next);
          stack.push([rr, cc]);
        }
      }
    }
  }
  return count;
}

function sizesOf(regions) {
  var n = regions.length;
  var sizes = [];
  for (var g = 0; g < n; g++) sizes.push(0);
  for (var r = 0; r < n; r++) {
    for (var c = 0; c < n; c++) sizes[regions[r][c]]++;
  }
  return sizes;
}

function sameSolution(cells, survivor, n) {
  if (!survivor || !cells || cells.length !== n) return false;
  var mark = {};
  for (var i = 0; i < cells.length; i++) mark[cells[i]] = true;
  for (var r = 0; r < n; r++) if (!mark[r * n + survivor[r]]) return false;
  return true;
}

function assertRules(regions, level) {
  var n = regions.length;
  var cap = Math.floor(n * n * 0.30);
  var sizes = sizesOf(regions);
  var comps = componentsOf(regions);
  var ones = 0;
  for (var g = 0; g < n; g++) {
    assert(sizes[g] >= 1, "missing bed");
    assert(sizes[g] <= cap, "bed " + g + " is " + sizes[g] + ", over 30% of " + (n * n));
    if (sizes[g] === 1) ones++;
    if (level === "easy" || level === "medium") {
      assert(comps[g] === 1, level + " bed " + g + " is split (" + comps[g] + " pieces)");
    }
  }
  if (level === "easy") assert(ones <= 1, "easy has " + ones + " single-cell beds");
  else assert(ones === 0, level + " has a single-cell bed");
  var solved = engine.solve(regions, { maxRank: 6 });
  var counted = engine.countSolutions(regions);
  assert(solved, "logic solver could not finish without guessing");
  assert(counted.left === 1, "expected one solution, found " + counted.left);
  assert(sameSolution(solved.cells, counted.survivor, n), "solver solution is not the unique placement");
  var below = level === "easy" ? 0 : level === "medium" ? 2 : 3;
  if (below) {
    assert(!engine.solve(regions, { maxRank: below }), level + " is solvable with easier techniques only");
  }
  assert(engine.grade(regions) === level, "grade drifted");
  assert(engine.keeps(regions, level), "keeps rejected a " + level + " puzzle");
}

function findPuzzle(size, level) {
  var attempts = size >= 8 ? 50 : size >= 7 ? 40 : 30;
  var seeds = size >= 8 ? 12 : 8;
  for (var seed = 1; seed <= seeds; seed++) {
    var made = engine.puzzleFromSeed(seed, size, level, attempts);
    if (made) return made;
  }
  return null;
}

var GUIDE_IDS = ["single", "one-cell", "touch", "confined", "subset", "wipeout", "split"];

test("eight bed colors and the guide techniques", function () {
  assert(engine.BEDS.length === 8, "largest board needs 8 beds");
  var names = {};
  var patterns = {};
  for (var i = 0; i < engine.BEDS.length; i++) {
    assert(!names[engine.BEDS[i].name], "duplicate color name");
    assert(!patterns[engine.BEDS[i].pattern], "duplicate pattern");
    names[engine.BEDS[i].name] = true;
    patterns[engine.BEDS[i].pattern] = true;
  }
  assert(engine.GUIDE.length === GUIDE_IDS.length, "guide length");
  for (var g = 0; g < GUIDE_IDS.length; g++) {
    assert(engine.GUIDE[g].id === GUIDE_IDS[g], "guide order");
  }
});

test("bed cap is 30 percent and the even band sits inside it", function () {
  var sizes = [5, 6, 7, 8];
  for (var i = 0; i < sizes.length; i++) {
    var n = sizes[i];
    var lim = engine.limits(n);
    var cap = Math.floor(n * n * 0.30);
    assert(lim.cap === cap, "cap");
    assert(lim.max <= cap, "even max above 30%");
    assert(lim.min >= 2, "min");
    assert(lim.min * n <= n * n, "mins fit");
    assert(lim.max * n >= n * n, "maxes cover the board");
  }
});

test("a bed over 30 percent is rejected", function () {
  var regions = [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 1],
    [0, 0, 1, 1, 1],
    [2, 2, 2, 3, 3],
    [2, 4, 4, 4, 3]
  ];
  var sizes = sizesOf(regions);
  assert(sizes[0] > Math.floor(25 * 0.30), "fixture should exceed 30%");
  var shape = engine.checkShape(regions, "easy");
  assert(!shape.ok, "oversized bed was accepted");
});

test("only easy may have a single-cell bed", function () {
  var regions = [
    [0, 1, 1, 1, 1],
    [1, 1, 2, 2, 2],
    [2, 2, 2, 3, 3],
    [3, 3, 3, 3, 4],
    [4, 4, 4, 4, 4]
  ];
  assert(sizesOf(regions)[0] === 1, "fixture");
  assert(engine.checkShape(regions, "easy").ok, "easy should allow one single cell");
  assert(!engine.checkShape(regions, "medium").ok, "medium allowed a single cell");
  assert(!engine.checkShape(regions, "hard").ok, "hard allowed a single cell");
});

test("split beds are rejected on easy and medium", function () {
  var regions = [
    [0, 1, 1, 1, 1],
    [1, 1, 2, 2, 2],
    [2, 2, 2, 3, 3],
    [3, 3, 3, 3, 4],
    [1, 4, 4, 4, 4]
  ];
  var comps = componentsOf(regions);
  assert(comps[1] === 2, "fixture should split bed 1");
  assert(!engine.checkShape(regions, "easy").ok, "easy allowed a split");
  assert(!engine.checkShape(regions, "medium").ok, "medium allowed a split");
  var hard = engine.checkShape(regions, "hard");
  assert(hard.ok || hard.reason !== "split bed", "hard rejected the split itself");
});

test("an ambiguous coloring is not a puzzle", function () {
  var regions = [];
  for (var r = 0; r < 5; r++) {
    var row = [];
    for (var c = 0; c < 5; c++) row.push(r);
    regions.push(row);
  }
  var counted = engine.countSolutions(regions);
  assert(counted.left > 1, "row beds should have many solutions");
  assert(engine.solve(regions) === null, "solver guessed an ambiguous board");
  assert(engine.grade(regions) === null, "ambiguous board was graded");
});

test("a unique board that needs a guess is rejected", function () {
  var regions = [
    [0, 0, 0, 0, 1],
    [2, 2, 3, 3, 1],
    [2, 2, 2, 3, 1],
    [2, 4, 3, 3, 3],
    [2, 4, 4, 4, 3]
  ];
  var counted = engine.countSolutions(regions);
  assert(counted.left === 1, "fixture should be unique, found " + counted.left);
  assert(engine.solve(regions) === null, "solver finished a board that should need a guess");
  assert(engine.grade(regions) === null, "guess board was graded");
  assert(!engine.keeps(regions, "easy") && !engine.keeps(regions, "medium") && !engine.keeps(regions, "hard"), "guess board was kept");
});

test("every kept puzzle is unique, logical, and shaped for its level", function () {
  var sizes = [5, 6, 7, 8];
  var levels = ["easy", "medium", "hard"];
  for (var s = 0; s < sizes.length; s++) {
    for (var i = 0; i < levels.length; i++) {
      var made = findPuzzle(sizes[s], levels[i]);
      assert(made, "no " + levels[i] + " " + sizes[s] + " puzzle");
      assert(made.level === levels[i] && made.size === sizes[s], "metadata");
      assertRules(made.regions, levels[i]);
      var again = engine.puzzleFromSeed(made.seed, made.size, made.level, sizes[s] >= 8 ? 50 : sizes[s] >= 7 ? 40 : 30);
      assert(again && engine.regionKey(again.regions) === engine.regionKey(made.regions), "seed drifted");
    }
  }
});

test("hard can split a bed, and easier levels do not", function () {
  var sawSplit = false;
  for (var seed = 1; seed <= 6 && !sawSplit; seed++) {
    var made = engine.puzzleFromSeed(seed, 5, "hard", 20);
    if (made && componentsOf(made.regions).some(function (count) { return count > 1; })) sawSplit = true;
  }
  assert(sawSplit, "no hard puzzle used a split bed");
  for (var level = 0; level < 2; level++) {
    var name = level === 0 ? "easy" : "medium";
    for (var s2 = 1; s2 <= 4; s2++) {
      var board = engine.puzzleFromSeed(s2, 6, name, 30);
      if (!board) continue;
      var comps = componentsOf(board.regions);
      for (var g = 0; g < comps.length; g++) assert(comps[g] === 1, name + " split");
    }
  }
});

test("hints use guide steps and finish the garden", function () {
  var levels = ["easy", "medium", "hard"];
  for (var i = 0; i < levels.length; i++) {
    var made = findPuzzle(5, levels[i]);
    assert(made, "missing " + levels[i]);
    var solved = engine.solve(made.regions);
    var crowns = [];
    var cleared = [];
    var seen = {};
    var guard = 0;
    while (guard++ < 40) {
      var step = engine.nextStep(made.regions, crowns, cleared);
      if (!step) break;
      assert(GUIDE_IDS.indexOf(step.technique) >= 0, "unknown technique " + step.technique);
      assert(step.guide === step.technique, "guide link");
      assert(step.texts && step.texts.look && step.texts.reason && step.texts.move, "teaching text");
      var key = step.technique + "|" + (step.place || []).join(",") + "|" + (step.clear || []).join(",");
      assert(!seen[key], "hint repeated " + key);
      seen[key] = true;
      var p = 0;
      if (step.place) {
        for (p = 0; p < step.place.length; p++) {
          assert(solved.cells.indexOf(step.place[p]) >= 0, "hint placed off the solution");
          crowns.push(step.place[p]);
        }
      }
      if (step.clear) {
        for (p = 0; p < step.clear.length; p++) {
          assert(solved.cells.indexOf(step.clear[p]) < 0, "hint crossed out a crown");
          cleared.push(step.clear[p]);
        }
      }
    }
    assert(crowns.length === 5, levels[i] + " hints stopped at " + crowns.length + " crowns");
  }
});

test("a solved placement from the grower matches the only solution", function () {
  var checked = 0;
  for (var seed = 1; seed <= 25 && checked < 8; seed++) {
    var grown = engine.growSample(5, seed, "free");
    if (!grown) continue;
    checked++;
    var solved = engine.solve(grown.regions, { maxRank: 6 });
    var counted = engine.countSolutions(grown.regions);
    if (!solved) {
      assert(counted.left !== 1 || engine.grade(grown.regions) === null, "unsolved unique board was graded");
      continue;
    }
    assert(counted.left === 1, "solver finished a board that is not unique");
    assert(sameSolution(solved.cells, counted.survivor, 5), "solver disagreed with the enumeration");
  }
  assert(checked >= 4, "not enough samples");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
