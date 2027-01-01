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

function linByte(c) {
  c = c / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function labOf(hex, kind) {
  var rgb = hexRgb(hex);
  var r = rgb[0];
  var g = rgb[1];
  var b = rgb[2];
  var mats = {
    protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]
  };
  if (kind && mats[kind]) {
    var R = linByte(r);
    var G = linByte(g);
    var B = linByte(b);
    var m = mats[kind];
    var R2 = Math.min(1, Math.max(0, m[0][0] * R + m[0][1] * G + m[0][2] * B));
    var G2 = Math.min(1, Math.max(0, m[1][0] * R + m[1][1] * G + m[1][2] * B));
    var B2 = Math.min(1, Math.max(0, m[2][0] * R + m[2][1] * G + m[2][2] * B));
    var comp = function (c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; };
    r = Math.round(comp(R2) * 255);
    g = Math.round(comp(G2) * 255);
    b = Math.round(comp(B2) * 255);
  }
  var rl = linByte(r);
  var gl = linByte(g);
  var bl = linByte(b);
  var x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  var y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  var z = rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041;
  var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  var fy = f(y);
  return [116 * fy - 16, 500 * (f(x / 0.95047) - fy), 200 * (fy - f(z / 1.08883))];
}

function minDelta(fills, kind) {
  var labs = [];
  for (var i = 0; i < fills.length; i++) labs.push(labOf(fills[i], kind));
  var worst = 1e9;
  for (var a = 0; a < labs.length; a++) {
    for (var b = a + 1; b < labs.length; b++) {
      var d = Math.hypot(labs[a][0] - labs[b][0], labs[a][1] - labs[b][1], labs[a][2] - labs[b][2]);
      if (d < worst) worst = d;
    }
  }
  return worst;
}

function contrast(a, b) {
  function lum(hex) {
    var rgb = hexRgb(hex);
    return 0.2126 * linByte(rgb[0]) + 0.7152 * linByte(rgb[1]) + 0.0722 * linByte(rgb[2]);
  }
  var L1 = Math.max(lum(a), lum(b));
  var L2 = Math.min(lum(a), lum(b));
  return (L1 + 0.05) / (L2 + 0.05);
}

test("each palette has eight clearly distinct colors", function () {
  assert(engine.PALETTES.length >= 5, "expected several palettes");
  assert(engine.PALETTES[0].id === "okabe", "color-blind safe stays the default");
  assert(engine.paletteById("missing").id === "okabe", "unknown choice falls back to the default");
  var seen = {};
  for (var p = 0; p < engine.PALETTES.length; p++) {
    var palette = engine.PALETTES[p];
    assert(!seen[palette.id], "duplicate palette " + palette.id);
    seen[palette.id] = true;
    assert(palette.colors.length === 8, palette.id + " needs 8 colors");
    var fills = [];
    var used = {};
    for (var i = 0; i < palette.colors.length; i++) {
      var fill = palette.colors[i].fill;
      var ink = palette.colors[i].ink;
      assert(!used[fill], palette.id + " repeats " + fill);
      used[fill] = true;
      fills.push(fill);
      assert(contrast(fill, ink) >= 3, palette.id + " pattern ink is too close to " + fill);
      var crown = Math.max(contrast(fill, palette.crown), contrast(fill, palette.crownInk));
      var note = Math.max(contrast(fill, palette.note), contrast(fill, palette.noteHalo));
      assert(crown >= 3, palette.id + " crown is hard to read on " + fill);
      assert(note >= 3, palette.id + " notes are hard to read on " + fill);
    }
    var apart = minDelta(fills, null);
    assert(apart >= 20, palette.id + " colors are only " + apart.toFixed(1) + " apart");
    if (palette.cvd) {
      assert(minDelta(fills, "protan") >= 15, palette.id + " collapses under protanopia");
      assert(minDelta(fills, "deutan") >= 15, palette.id + " collapses under deuteranopia");
    }
  }
});

test("feedback link prefills the garden and leaves the note blank", function () {
  var details = "Crown Garden 2026-12-16\nEasy 5x5 seed 3\nColor-blind safe, patterns on\n2 hearts, 4 pts, hints 1\n2/5 crowns\nTestBrowser\n2026-12-16";
  var url = engine.feedbackUrl(details);
  assert(url.indexOf("https://docs.google.com/forms/d/e/1FAIpQLSe94n7gpWkolnTlb8_arCroLg_vMDzn7NQ5FditHEEzutGnmw/viewform?") === 0, "form url");
  assert(url.indexOf("usp=pp_url") >= 0, "prefill flag");
  assert(url.indexOf("entry.1869797515=") >= 0, "feedback field present");
  assert(url.indexOf("entry.1869797515=&") >= 0 || url.slice(-"entry.1869797515=".length) === "entry.1869797515=", "feedback left blank");
  assert(url.indexOf(encodeURIComponent("Easy 5x5 seed 3")) >= 0, "game details encoded");
  assert(url.indexOf(encodeURIComponent("2 hearts, 4 pts, hints 1")) >= 0, "progress encoded");
  assert(url.indexOf("entry.160968786") < 0, "kind of feedback is not prefilled");
  var long = engine.feedbackUrl(new Array(800).join("a"));
  assert(long.length < 1800, "url stays short (" + long.length + ")");
  assert(engine.feedbackUrl("").indexOf("entry.619070059=") >= 0, "empty details still open the form");
});

test("finale burns the lines, then the marks, and skip clears the board", function () {
  var fireworks = engine.finaleScript({ size: 5, xs: [1, 7], crowns: [0, 8, 12, 16, 24], mode: "fireworks", finish: 12 });
  assert(fireworks.duration >= 5000 && fireworks.duration <= 6000, "fireworks length " + fireworks.duration);
  assert(fireworks.lines === 2 * 5 * (5 + 1), "line count");
  assert(fireworks.fuseEnd < fireworks.duration, "fuse before the end");
  assert(fireworks.finish === 12, "fuse starts from the finishing crown");
  var vertical = fireworks.segments.filter(function (seg) { return seg.axis === "v" && seg.c === 2 && seg.r === 2; })[0];
  assert(vertical && vertical.ax === 2 && vertical.ay === 2 && vertical.bx === 2 && vertical.by === 3, "vertical lines keep row and column");
  var start = engine.finaleFrame(fireworks, 0);
  assert(!start.done && start.linesLeft === fireworks.lines && start.xsLeft === 2 && start.crownsLeft === 5, "starts intact");
  var lit = 0;
  var branched = 0;
  var i;
  for (i = 0; i < fireworks.segments.length; i++) {
    var seg = fireworks.segments[i];
    assert(seg.t1 > 0 && seg.t1 <= fireworks.fuseEnd + 0.01, "every line burns by the fuse end");
    if (seg.t0 === 0) lit++;
    if (seg.burns && seg.burns.length > 1) branched++;
  }
  assert(lit === 4, "the finishing crown lights its four sides first, lit " + lit);
  assert(branched >= 4, "the fuse splits at joins");
  var early = engine.finaleFrame(fireworks, fireworks.fuseEnd * 0.2);
  var burning = 0;
  for (i = 0; i < fireworks.segments.length; i++) {
    if (fireworks.segments[i].t0 <= fireworks.fuseEnd * 0.2 && fireworks.segments[i].t1 > fireworks.fuseEnd * 0.2) burning++;
  }
  assert(burning > 1, "more than one fuse front burns at once");
  assert(early.linesLeft < fireworks.lines && early.linesLeft > 0, "the fuse is underway");
  var mid = engine.finaleFrame(fireworks, fireworks.fuseEnd);
  assert(mid.linesLeft === 0 && mid.xsLeft === 0 && mid.crownsLeft === 5, "fuse clears lines and notes before crowns");
  for (i = 0; i < fireworks.xs.length; i++) assert(fireworks.xs[i].at <= fireworks.fuseEnd, "notes pop as the fuse passes");
  for (var c = 0; c < fireworks.crowns.length; c++) assert(fireworks.crowns[c].at >= fireworks.fuseEnd, "crowns wait for the fuse");
  var skipped = engine.finaleFrame(fireworks, fireworks.duration);
  assert(skipped.done && skipped.linesLeft === 0 && skipped.xsLeft === 0 && skipped.crownsLeft === 0, "skip reaches the clear end");
  var fade = engine.finaleScript({ size: 6, xs: [3], crowns: [4, 10], mode: "fade" });
  assert(fade.duration === 3000, "fade length");
  assert(engine.finaleFrame(fade, 500).lineAlpha < 1 && engine.finaleFrame(fade, 500).xAlpha === 1, "fade starts with the lines");
  assert(engine.finaleFrame(fade, 1500).linesLeft === 0 && engine.finaleFrame(fade, 1500).xsLeft === 1, "notes follow the lines");
  assert(engine.finaleFrame(fade, 3000).done && engine.finaleFrame(fade, 3000).crownsLeft === 0, "fade ends clear");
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

test("play page can close a hint, keep one settled message, and hide settled patterns", function () {
  var html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert(html.indexOf('id="hint-dismiss"') >= 0, "hint card needs a close control");
  assert(html.indexOf("function dismissHint") >= 0, "dismissHint missing");
  assert(html.indexOf('hint-dismiss").addEventListener("click", dismissHint)') >= 0, "close control is not wired");
  assert(html.indexOf("else if (hint) dismissHint()") >= 0, "Escape should close an open hint");
  assert(html.indexOf("if (!hint || isSolved()) return { focus: focus, move: move };") >= 0, "solved boards should drop hint marks");
  assert(html.indexOf('setStatus(currentPhoto ? "Settled. The picture is open."') < 0, "status line still repeats the settled picture message");
  assert(html.indexOf('winText.textContent = hasPhoto ? "Settled. The picture is open." : "Settled."') >= 0, "settled banner copy");
  assert(html.indexOf(".board.is-settled .cell { background-image: none !important; }") >= 0, "settled boards should hide bed patterns");
  assert(html.indexOf('boardEl.classList.toggle("is-settled", solved && !finaleShowMarks)') >= 0, "paint should mark a settled board");
  assert(html.indexOf('src="settings.js"') >= 0, "settings helper is loaded");
  var settingsJs = fs.readFileSync(path.join(__dirname, "..", "settings.js"), "utf8");
  assert(settingsJs.indexOf("patterns: false, patternsRev: 2, forbidMarks: false") >= 0, "patterns and ruled-out highlights start off");
  assert(html.indexOf('id="patterns" type="checkbox">') >= 0, "patterns checkbox starts unchecked");
  assert(html.indexOf('id="forbid-marks" type="checkbox">') >= 0, "ruled-out toggle starts unchecked");
  assert(html.indexOf("function ruledSquares") >= 0, "ruled-out squares are computed");
  assert(html.indexOf('opacity="0.38"') >= 0, "patterns are softened");
  assert(html.indexOf("finish: finishCrown") >= 0, "finale uses the finishing crown");
  assert(html.indexOf('value="commons"> Random from curated pictures') >= 0, "curated picture mode is on the play page");
  assert(html.indexOf('value="all" checked> Random from all available pictures') >= 0, "combined picture mode is the default choice");
  assert(html.indexOf('id="credit"') >= 0 && html.indexOf("function paintCredit") >= 0, "settled credit is on the play page");
  assert(html.indexOf('src="commons.js"') >= 0, "commons helper is loaded");
  assert(html.indexOf("curated.json") >= 0, "play page loads the curated list");
  assert(html.indexOf("pickCandidateRoot") < 0 && html.indexOf("gatherCommonsCandidates") < 0, "play page no longer fetches random Commons pictures");
  assert(html.indexOf("curate.html") < 0, "play page does not link to the curate tool");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
