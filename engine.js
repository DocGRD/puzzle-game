/* Crown Garden puzzle engine.
   The solver may use only the techniques on the logic guide, in this order:
   one crown per row, column, and bed; a one-cell bed; crowns cannot touch;
   a bed confined to one line; N beds confined to N lines; a cell that would
   strand another bed; split-bed reasoning. It never guesses. A board it
   cannot finish is rejected. Difficulty is the hardest technique required:
   Easy stops at touch, Medium needs a bed confined to one line, Hard needs
   a group of beds, a stranding, or a split bed. */
(function (root) {
  "use strict";

  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var GUIDE = [
    { id: "single", title: "One crown in each line and bed" },
    { id: "one-cell", title: "A one-cell bed" },
    { id: "touch", title: "Crowns cannot touch" },
    { id: "confined", title: "A bed in one line" },
    { id: "subset", title: "Several beds in the same lines" },
    { id: "wipeout", title: "Do not strand a bed" },
    { id: "split", title: "Split beds" }
  ];
  var BASE_RANK = {
    single: 1,
    "one-cell": 1,
    touch: 2,
    confined: 3,
    subset: 5,
    wipeout: 5,
    split: 6
  };
  var LEVEL_CAP = { easy: 2, medium: 3, hard: 6 };
  var LEVEL_BELOW = { easy: 0, medium: 2, hard: 3 };
  var BEDS = [
    { name: "orange", pattern: "striped" },
    { name: "sky", pattern: "dotted" },
    { name: "green", pattern: "lined" },
    { name: "yellow", pattern: "slanted" },
    { name: "blue", pattern: "hatched" },
    { name: "coral", pattern: "crosshatched" },
    { name: "plum", pattern: "checked" },
    { name: "stone", pattern: "wavy" }
  ];
  /* Eight fills, in bed order, so a hint can still say "the orange striped bed"
     on every palette. Inks are the pattern marks. cvd palettes are also checked
     under protanopia and deuteranopia. */
  var MARKS_LIGHT = {
    crown: "#f3c84a",
    crownInk: "#2a2118",
    note: "#2a2118",
    noteHalo: "#fffaf3",
    edge: "#241c16",
    hairline: "#fffaf3",
    line: "rgba(36,28,22,0.72)"
  };
  var MARKS_NIGHT = {
    crown: "#f3c84a",
    crownInk: "#1a1612",
    note: "#f6f1e8",
    noteHalo: "#1a1612",
    edge: "#f4efe4",
    hairline: "#1a1612",
    line: "rgba(244,239,228,0.78)"
  };
  function palette(id, name, blurb, cvd, marks, fills, inks) {
    var colors = [];
    for (var i = 0; i < fills.length; i++) colors.push({ fill: fills[i], ink: inks[i] });
    return {
      id: id,
      name: name,
      blurb: blurb,
      cvd: cvd,
      crown: marks.crown,
      crownInk: marks.crownInk,
      note: marks.note,
      noteHalo: marks.noteHalo,
      edge: marks.edge,
      hairline: marks.hairline,
      line: marks.line,
      colors: colors
    };
  }
  var PALETTES = [
    palette("okabe", "Color-blind safe", "Okabe–Ito. The default.", true, MARKS_LIGHT,
      ["#E69F00", "#56B4E9", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7", "#3A3532"],
      ["#6a3d00", "#0b4e72", "#e9fff7", "#6a5600", "#e8f5ff", "#4d1e00", "#5c2042", "#f4efe4"]),
    palette("contrast", "High contrast", "Strong color, wide lightness steps.", false, MARKS_LIGHT,
      ["#F59E0B", "#38BDF8", "#059669", "#FDE047", "#1D4ED8", "#E11D48", "#A21CAF", "#111827"],
      ["#3f2200", "#083044", "#e8fff5", "#3f3200", "#e8f1ff", "#3f0610", "#fff0fb", "#f8fafc"]),
    palette("garden", "Soft garden", "Quieter pastels, with one deep neutral.", false, MARKS_LIGHT,
      ["#F0C36A", "#9ED4F2", "#3D8F78", "#FFF3B0", "#7FA0D8", "#F0B8A8", "#E4C4DC", "#5C5954"],
      ["#5c3a08", "#0c3c58", "#e9fff6", "#5c4c10", "#1a2448", "#5c2820", "#4a2040", "#f4efe4"]),
    palette("tol", "Red-green safe", "A second color-blind set, for deuteranopia and protanopia.", true, MARKS_LIGHT,
      ["#E8940A", "#4EB4E8", "#0E8A72", "#F5DC62", "#1A4E9A", "#D4531B", "#A84D93", "#E6E1D8"],
      ["#3f2400", "#062838", "#e7fffb", "#3f3200", "#e8f2ff", "#3a1200", "#fff0f6", "#3a342c"]),
    palette("night", "Night", "Dark beds, light pattern marks.", false, MARKS_NIGHT,
      ["#A86520", "#2F6F90", "#0E5A3C", "#E2BE55", "#234E86", "#A34A30", "#8A4570", "#2C2926"],
      ["#ffe6c8", "#f4fbff", "#e7fff4", "#2A2208", "#e7f1ff", "#ffe8e0", "#ffe6f2", "#f6f1e8"])
  ];
  function paletteById(id) {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === id) return PALETTES[i];
    return PALETTES[0];
  }
  var FEEDBACK_FORM = "https://docs.google.com/forms/d/e/1FAIpQLSe94n7gpWkolnTlb8_arCroLg_vMDzn7NQ5FditHEEzutGnmw/viewform";
  function feedbackUrl(details) {
    var text = String(details || "");
    if (text.length > 500) text = text.slice(0, 497) + "...";
    return FEEDBACK_FORM + "?usp=pp_url&entry.1869797515=&entry.619070059=" + encodeURIComponent(text);
  }

  /* Completion finale. Times are milliseconds. The fireworks fuse lights on
     the finishing crown's square, then burns outward and splits at each join.
     Notes pop when a line beside them burns. Crowns go after the fuse. */
  function finaleKey(axis, r, c) {
    return axis + ":" + (axis === "h" ? r : c) + ":" + (axis === "h" ? c : r);
  }

  function finaleVertex(x, y) {
    return x + "," + y;
  }

  function addFinaleSegment(list, adj, axis, r, c, outer, ax, ay, bx, by) {
    var seg = {
      axis: axis,
      r: r,
      c: c,
      outer: outer,
      ax: ax,
      ay: ay,
      bx: bx,
      by: by,
      burns: []
    };
    var index = list.length;
    list.push(seg);
    var a = finaleVertex(ax, ay);
    var b = finaleVertex(bx, by);
    if (!adj[a]) adj[a] = [];
    if (!adj[b]) adj[b] = [];
    adj[a].push(index);
    adj[b].push(index);
    return index;
  }

  function buildFinaleGrid(n) {
    var segments = [];
    var adj = {};
    var r;
    var c;
    for (r = 0; r <= n; r++) {
      for (c = 0; c < n; c++) addFinaleSegment(segments, adj, "h", r, c, r === 0 || r === n, c, r, c + 1, r);
    }
    for (c = 0; c <= n; c++) {
      for (r = 0; r < n; r++) addFinaleSegment(segments, adj, "v", r, c, c === 0 || c === n, c, r, c, r + 1);
    }
    return { segments: segments, adj: adj };
  }

  function segmentBurnEnd(seg) {
    var end = 0;
    var i;
    if (!seg.burns.length) return 0;
    if (seg.burns.length === 1) return seg.burns[0].t1;
    var first = seg.burns[0];
    var second = seg.burns[1];
    if (second.t0 >= first.t1) return first.t1;
    if (first.t0 >= second.t1) return second.t1;
    var meet = (first.t0 + second.t0 + (first.t1 - first.t0)) / 2;
    if (first.from === "mid" || second.from === "mid") meet = Math.max(first.t1, second.t1);
    return meet;
  }

  function branchFuse(n, finish) {
    var grid = buildFinaleGrid(n);
    var segments = grid.segments;
    var adj = grid.adj;
    var cell = finish;
    if ((cell | 0) !== cell || cell < 0 || cell >= n * n) cell = 0;
    var fr = (cell / n) | 0;
    var fc = cell % n;
    var reach = {};
    var queue = [];
    var i;
    function visit(key, time) {
      if (reach[key] != null && reach[key] <= time) return;
      reach[key] = time;
      queue.push({ key: key, time: time });
    }
    function startEdge(axis, r, c) {
      for (i = 0; i < segments.length; i++) {
        var seg = segments[i];
        if (seg.axis !== axis || seg.r !== r || seg.c !== c) continue;
        seg.burns.push({ from: "mid", toward: "a", t0: 0, t1: 0.5 });
        seg.burns.push({ from: "mid", toward: "b", t0: 0, t1: 0.5 });
        visit(finaleVertex(seg.ax, seg.ay), 0.5);
        visit(finaleVertex(seg.bx, seg.by), 0.5);
        return;
      }
    }
    startEdge("h", fr, fc);
    startEdge("h", fr + 1, fc);
    startEdge("v", fr, fc);
    startEdge("v", fr, fc + 1);
    var q = 0;
    while (q < queue.length) {
      var item = queue[q++];
      var links = adj[item.key] || [];
      for (i = 0; i < links.length; i++) {
        var seg = segments[links[i]];
        var fromA = finaleVertex(seg.ax, seg.ay) === item.key;
        var already = false;
        var b;
        for (b = 0; b < seg.burns.length; b++) {
          if (seg.burns[b].from === (fromA ? "a" : "b") || seg.burns[b].from === "mid") already = true;
        }
        if (already) continue;
        if (segmentBurnEnd(seg) && segmentBurnEnd(seg) <= item.time) continue;
        seg.burns.push({ from: fromA ? "a" : "b", t0: item.time, t1: item.time + 1 });
        var other = fromA ? finaleVertex(seg.bx, seg.by) : finaleVertex(seg.ax, seg.ay);
        visit(other, item.time + 1);
      }
    }
    var maxT = 0.5;
    for (i = 0; i < segments.length; i++) {
      var doneAt = segmentBurnEnd(segments[i]);
      if (!doneAt) doneAt = 0.5;
      segments[i].unitEnd = doneAt;
      if (doneAt > maxT) maxT = doneAt;
    }
    return { segments: segments, maxT: maxT, finish: cell };
  }

  function finaleScript(spec) {
    var n = spec && spec.size | 0;
    if (n < 2) n = 2;
    var mode = spec && spec.mode === "fade" ? "fade" : "fireworks";
    var fuseEnd = mode === "fade" ? 1000 : 3400;
    var duration = mode === "fade" ? 3000 : 5600;
    var timed = [];
    var when = {};
    var i;
    var finish = spec && spec.finish;
    if (mode === "fade") {
      var grid = buildFinaleGrid(n);
      for (i = 0; i < grid.segments.length; i++) {
        var plain = grid.segments[i];
        timed.push({
          axis: plain.axis, r: plain.r, c: plain.c, outer: plain.outer,
          ax: plain.ax, ay: plain.ay, bx: plain.bx, by: plain.by,
          t0: 0, t1: fuseEnd, burns: []
        });
        when[finaleKey(plain.axis, plain.r, plain.c)] = fuseEnd;
      }
    } else {
      var branched = branchFuse(n, finish);
      var scale = branched.maxT ? fuseEnd / branched.maxT : fuseEnd;
      finish = branched.finish;
      for (i = 0; i < branched.segments.length; i++) {
        var raw = branched.segments[i];
        var burns = [];
        var t0 = fuseEnd;
        var b;
        for (b = 0; b < raw.burns.length; b++) {
          var burn = {
            from: raw.burns[b].from,
            toward: raw.burns[b].toward || null,
            t0: raw.burns[b].t0 * scale,
            t1: raw.burns[b].t1 * scale
          };
          burns.push(burn);
          if (burn.t0 < t0) t0 = burn.t0;
        }
        var t1 = raw.unitEnd * scale;
        timed.push({
          axis: raw.axis, r: raw.r, c: raw.c, outer: raw.outer,
          ax: raw.ax, ay: raw.ay, bx: raw.bx, by: raw.by,
          t0: t0, t1: t1, burns: burns
        });
        var key = finaleKey(raw.axis, raw.r, raw.c);
        if (when[key] == null || t1 < when[key]) when[key] = t1;
      }
    }
    var xs = [];
    var xList = (spec && spec.xs) || [];
    for (i = 0; i < xList.length; i++) {
      var index = xList[i] | 0;
      var row = (index / n) | 0;
      var col = index % n;
      var pop = fuseEnd;
      function sooner(k) { if (when[k] != null && when[k] < pop) pop = when[k]; }
      if (row > 0) sooner("h:" + row + ":" + col);
      if (row + 1 < n) sooner("h:" + (row + 1) + ":" + col);
      if (col > 0) sooner("v:" + col + ":" + row);
      if (col + 1 < n) sooner("v:" + (col + 1) + ":" + row);
      if (mode === "fade") pop = 1000;
      xs.push({ index: index, at: pop });
    }
    var crowns = [];
    var crownList = (spec && spec.crowns) || [];
    var span = Math.max(0, duration - fuseEnd - (mode === "fade" ? 0 : 400));
    for (i = 0; i < crownList.length; i++) {
      var at = mode === "fade" ? 2000 : fuseEnd + ((i + 1) / crownList.length) * span;
      crowns.push({ index: crownList[i] | 0, at: at });
    }
    return {
      mode: mode,
      duration: duration,
      fuseEnd: fuseEnd,
      lines: timed.length,
      segments: timed,
      xs: xs,
      crowns: crowns,
      finish: mode === "fade" ? null : finish
    };
  }

  function finaleFrame(script, t) {
    if (!script) return { done: true, linesLeft: 0, xsLeft: 0, crownsLeft: 0 };
    var time = t < 0 ? 0 : t;
    var done = time >= script.duration;
    var linesLeft = 0;
    var i;
    if (done || (script.mode === "fade" && time >= script.fuseEnd)) linesLeft = 0;
    else if (script.mode === "fade") linesLeft = script.lines;
    else {
      for (i = 0; i < script.segments.length; i++) if (script.segments[i].t1 > time) linesLeft++;
    }
    var xsLeft = 0;
    for (i = 0; i < script.xs.length; i++) {
      var xGone = script.mode === "fade" ? time >= 2000 : time >= script.xs[i].at;
      if (!done && !xGone) xsLeft++;
    }
    var crownsLeft = 0;
    for (i = 0; i < script.crowns.length; i++) {
      var cGone = script.mode === "fade" ? time >= script.duration : time >= script.crowns[i].at;
      if (!done && !cGone) crownsLeft++;
    }
    if (done) { linesLeft = 0; xsLeft = 0; crownsLeft = 0; }
    var lineAlpha = 1;
    var xAlpha = 1;
    var crownAlpha = 1;
    if (script.mode === "fade" && !done) {
      lineAlpha = time >= 1000 ? 0 : 1 - time / 1000;
      xAlpha = time < 1000 ? 1 : time >= 2000 ? 0 : 1 - (time - 1000) / 1000;
      crownAlpha = time < 2000 ? 1 : 1 - (time - 2000) / 1000;
    }
    return {
      done: done,
      linesLeft: linesLeft,
      xsLeft: xsLeft,
      crownsLeft: crownsLeft,
      lineAlpha: done ? 0 : lineAlpha,
      xAlpha: done ? 0 : xAlpha,
      crownAlpha: done ? 0 : crownAlpha
    };
  }
  var PACKS = {};
  var DEFAULT_ATTEMPTS = 20;

  function limits(n) {
    var cells = n * n;
    var cap = Math.floor(cells * 0.30);
    return {
      cap: cap,
      max: Math.min(cap, Math.ceil(n * 1.5)),
      min: Math.max(2, Math.round(n * 0.5))
    };
  }

  function Rng(seed) { this.a = seed >>> 0; }
  Rng.prototype.next = function () {
    this.a = (this.a + 0x6D2B79F5) >>> 0;
    var t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Rng.prototype.int = function (n) { return (this.next() * n) | 0; };

  function mixSeed(seed, size, level) {
    var tag = level === "medium" ? 0x85EBCA6B : level === "hard" ? 0xC2B2AE35 : 0x27D4EB2F;
    var x = ((seed >>> 0) ^ Math.imul(size, 0x9E3779B1) ^ tag) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x7FEB352D) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x846CA68B) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  }

  function buildPack(n) {
    if (PACKS[n]) return PACKS[n];
    var list = [];
    var used = new Uint8Array(n);
    var cols = new Array(n);
    (function rec(row) {
      if (row === n) { list.push(cols.slice()); return; }
      for (var c = 0; c < n; c++) {
        if (used[c] || (row && Math.abs(cols[row - 1] - c) < 2)) continue;
        used[c] = 1;
        cols[row] = c;
        rec(row + 1);
        used[c] = 0;
      }
    })(0);
    var byCell = Array.from({ length: n * n }, function () { return []; });
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      for (var r = 0; r < n; r++) byCell[r * n + p[r]].push(k);
    }
    PACKS[n] = { n: n, list: list, byCell: byCell };
    return PACKS[n];
  }

  function flatten(regions) {
    if (!regions || !regions.length) return null;
    var n = regions.length;
    var grid = new Int8Array(n * n);
    for (var r = 0; r < n; r++) {
      var row = regions[r];
      if (!row || row.length !== n) return null;
      for (var c = 0; c < n; c++) {
        var id = row[c];
        if ((id | 0) !== id || id < 0 || id >= n) return null;
        grid[r * n + c] = id;
      }
    }
    return grid;
  }

  function toRegions(grid, n) {
    var regions = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) row.push(grid[r * n + c]);
      regions.push(row);
    }
    return regions;
  }

  function componentCounts(grid, n) {
    var cells = n * n;
    var seen = new Uint8Array(cells);
    var count = Array(n).fill(0);
    for (var i = 0; i < cells; i++) {
      if (seen[i]) continue;
      var bed = grid[i];
      count[bed]++;
      var stack = [i];
      seen[i] = 1;
      while (stack.length) {
        var k = stack.pop();
        var r = (k / n) | 0;
        var c = k % n;
        for (var d = 0; d < 4; d++) {
          var rr = r + DIRS[d][0];
          var cc = c + DIRS[d][1];
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          var j = rr * n + cc;
          if (seen[j] || grid[j] !== bed) continue;
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    return count;
  }

  function analyze(regions) {
    var grid = flatten(regions);
    if (!grid) return null;
    var n = regions.length;
    var sizes = Array(n).fill(0);
    for (var i = 0; i < grid.length; i++) sizes[grid[i]]++;
    var components = componentCounts(grid, n);
    var split = false;
    for (var g = 0; g < n; g++) if (components[g] > 1) split = true;
    return { sizes: sizes, components: components, split: split };
  }

  function checkShape(regions, level) {
    var info = analyze(regions);
    if (!info) return { ok: false, reason: "bad regions" };
    var n = regions.length;
    var lim = limits(n);
    var ones = 0;
    var minMany = 99;
    var maxSize = 0;
    for (var g = 0; g < n; g++) {
      var size = info.sizes[g];
      if (!size) return { ok: false, reason: "missing bed" };
      if (size > lim.cap) return { ok: false, reason: "bed over 30 percent" };
      if (size > lim.max) return { ok: false, reason: "bed uneven" };
      if (size > maxSize) maxSize = size;
      if (size === 1) ones++;
      else if (size < minMany) minMany = size;
      if (size !== 1 && size < lim.min) return { ok: false, reason: "bed too small" };
      if (info.components[g] > 1 && level !== "hard") return { ok: false, reason: "split bed" };
    }
    if (level === "easy" && ones > 1) return { ok: false, reason: "too many single cells" };
    if (level !== "easy" && ones > 0) return { ok: false, reason: "single cell bed" };
    if (minMany < 99 && maxSize > minMany * 3) return { ok: false, reason: "beds uneven" };
    return { ok: true, reason: "" };
  }

  function countSolutions(regions) {
    var grid = flatten(regions);
    if (!grid) return { left: 0, survivor: null };
    var n = regions.length;
    var pack = buildPack(n);
    var left = 0;
    var survivor = null;
    for (var k = 0; k < pack.list.length; k++) {
      var seen = 0;
      var bad = false;
      var place = pack.list[k];
      for (var r = 0; r < n; r++) {
        var bit = 1 << grid[r * n + place[r]];
        if (seen & bit) { bad = true; break; }
        seen |= bit;
      }
      if (!bad) { left++; survivor = place; }
    }
    return { left: left, survivor: survivor };
  }

  function sameSolution(cells, survivor, n) {
    if (!survivor || !cells || cells.length !== n) return false;
    var mark = new Uint8Array(n * n);
    for (var i = 0; i < cells.length; i++) mark[cells[i]] = 1;
    for (var r = 0; r < n; r++) if (!mark[r * n + survivor[r]]) return false;
    return true;
  }

  function bedPhrase(id) {
    var bed = BEDS[id] || { name: "colored", pattern: "patterned" };
    return "the " + bed.name + " " + bed.pattern + " bed";
  }

  function cellPhrase(i, n) {
    return "row " + (((i / n) | 0) + 1) + ", column " + ((i % n) + 1);
  }

  function listPhrase(items) {
    if (!items.length) return "";
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  function linePhrase(kind, indexes) {
    var single = kind === "col" ? "column" : "row";
    var plural = kind === "col" ? "columns" : "rows";
    var nums = [];
    for (var i = 0; i < indexes.length; i++) nums.push(String(indexes[i] + 1));
    if (nums.length === 1) return single + " " + nums[0];
    if (nums.length === 2) return plural + " " + nums[0] + " and " + nums[1];
    return plural + " " + nums.slice(0, -1).join(", ") + ", and " + nums[nums.length - 1];
  }

  function cap(text) {
    if (!text) return text;
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function describe(step, n) {
    var tech = step.technique;
    var because = step.because || tech;
    var bed = step.bed;
    var beds = step.beds;
    var look = "";
    var reason = "";
    var move = "";
    if (tech === "one-cell") {
      look = "Look at " + bedPhrase(bed) + ". It is a single square. This is the one-cell bed step.";
      reason = "Every bed holds one crown. With only one square in the bed, the crown has nowhere else to go.";
      move = "Place the crown on " + cellPhrase(step.place[0], n) + ". The rest of that row, that column, and every touching square can take an ×.";
    } else if (tech === "single" && step.row != null) {
      look = "Look at row " + (step.row + 1) + ". Only one square there can still hold a crown. This is the one-crown-per-line step.";
      reason = "That row still needs its crown, and every other square in it is already ruled out. The open square is the crown.";
      move = "Place the crown on " + cellPhrase(step.place[0], n) + ".";
    } else if (tech === "single" && step.col != null) {
      look = "Look at column " + (step.col + 1) + ". Only one square there can still hold a crown. This is the one-crown-per-line step.";
      reason = "That column still needs its crown, and every other square in it is already ruled out. The open square is the crown.";
      move = "Place the crown on " + cellPhrase(step.place[0], n) + ".";
    } else if (tech === "single") {
      look = "Look at " + bedPhrase(bed) + ". Only one of its squares is still open. This is the one-crown-per-bed step.";
      reason = "The bed still needs a crown, and its other squares cannot hold one. The last open square is the crown.";
      move = "Place the crown on " + cellPhrase(step.place[0], n) + ".";
    } else if (tech === "touch") {
      var many = step.clear && step.clear.length > 1;
      look = "Look at " + bedPhrase(bed) + ". A crown in that bed would touch " + (many ? "these squares" : "this square") + " no matter where it sits. This is the crowns-cannot-touch step.";
      reason = "Crowns cannot touch, even at a corner. If every open square of a bed would touch a square, that square cannot hold a crown.";
      move = many
        ? "Mark those squares with an ×. " + bedPhrase(bed) + " rules them out."
        : "Mark " + cellPhrase(step.clear[0], n) + " with an ×.";
    } else if (tech === "confined") {
      var line = step.row != null ? "row " + (step.row + 1) : "column " + (step.col + 1);
      var kind = step.row != null ? "row" : "column";
      look = "Look at " + line + ". " + bedPhrase(bed) + " fits only in this " + kind + ". This is the bed-in-one-line step.";
      reason = "The bed's crown has to sit in that " + kind + ", so the " + kind + "'s crown belongs to this bed. Every other bed is out of the " + kind + ".";
      move = "Mark the other open squares in " + line + " with an ×.";
    } else if (tech === "subset") {
      var names = [];
      for (var b = 0; b < beds.length; b++) names.push(bedPhrase(beds[b]));
      var lines = linePhrase(step.axis, step.lines);
      look = "Look at " + lines + ". " + cap(listPhrase(names)) + " fit only inside them. This is the several-beds step.";
      reason = "When the same number of beds and lines lock together, those lines belong to those beds. Other beds leave the lines, and these beds leave every square outside them.";
      move = "Mark the squares this rules out with an ×.";
    } else if (tech === "wipeout") {
      look = "Look at " + cellPhrase(step.clear[0], n) + ". A crown there would leave " + bedPhrase(bed) + " with nowhere to go. This is the do-not-strand-a-bed step.";
      reason = "Placing a crown rules out its row, its column, and every touching square. If that would wipe out another bed, the crown cannot go there.";
      move = "Mark " + cellPhrase(step.clear[0], n) + " with an ×.";
    } else {
      look = "Look at " + bedPhrase(bed) + ". The pieces are separate, and they still share one crown. This is the split-bed step.";
      if (because === "single" || because === "one-cell") {
        reason = "Count the pieces as one bed. The other squares are already out, so the crown is in the last open square. A lone piece is not its own bed.";
        move = "Place the crown on " + cellPhrase(step.place[0], n) + ".";
      } else if (because === "confined") {
        var splitLine = step.row != null ? "row " + (step.row + 1) : "column " + (step.col + 1);
        reason = "Taken together, the pieces sit in " + splitLine + ". That line's crown belongs to this bed, so every other bed leaves the line.";
        move = "Mark the other open squares in " + splitLine + " with an ×.";
      } else if (because === "touch") {
        reason = "Every open square of the split bed, in every piece, would touch this spot. The crown of the bed would bump it no matter which piece it sits in.";
        move = "Mark the touched squares with an ×.";
      } else if (because === "wipeout") {
        reason = "A crown on this square would rule out every open square of the split bed, both pieces included. That would strand the bed, so the crown cannot go there.";
        move = "Mark " + cellPhrase(step.clear[0], n) + " with an ×.";
      } else {
        reason = "Treat the pieces as one bed. The lines they share belong to them, and a crown outside those lines would leave the bed short.";
        move = step.place
          ? "Place the crown on " + cellPhrase(step.place[0], n) + "."
          : "Mark the squares this rules out with an ×.";
      }
    }
    return { look: look, reason: reason, move: move };
  }

  function solve(regions, opts) {
    opts = opts || {};
    var maxRank = opts.maxRank == null ? 6 : opts.maxRank;
    var oneStep = !!opts.oneStep;
    var withText = !!opts.withText;
    var grid = flatten(regions);
    if (!grid) return null;
    var n = regions.length;
    var cells = n * n;
    var open = new Uint8Array(cells);
    open.fill(1);
    var crown = new Uint8Array(cells);
    var totalSize = Array(n).fill(0);
    for (var i = 0; i < cells; i++) totalSize[grid[i]]++;
    var comps = componentCounts(grid, n);
    var split = Array(n).fill(false);
    for (var g0 = 0; g0 < n; g0++) split[g0] = comps[g0] > 1;
    var cleared = opts.cleared || [];
    for (var c = 0; c < cleared.length; c++) {
      var ci = cleared[c];
      if ((ci | 0) !== ci || ci < 0 || ci >= cells) return null;
      open[ci] = 0;
    }
    var crowns = 0;
    var step = null;

    function labelFor(tech, bed) {
      if (bed != null && split[bed]) return "split";
      return tech;
    }
    function allowed(tech, bed) {
      return BASE_RANK[labelFor(tech, bed)] <= maxRank;
    }
    function sees(a, b) {
      if (a === b) return false;
      var ra = (a / n) | 0;
      var ca = a % n;
      var rb = (b / n) | 0;
      var cb = b % n;
      if (ra === rb || ca === cb) return true;
      if (grid[a] === grid[b]) return true;
      return Math.max(Math.abs(ra - rb), Math.abs(ca - cb)) === 1;
    }
    function touchOnly(a, b) {
      if (a === b) return false;
      var ra = (a / n) | 0;
      var ca = a % n;
      var rb = (b / n) | 0;
      var cb = b % n;
      return Math.max(Math.abs(ra - rb), Math.abs(ca - cb)) === 1;
    }
    function emit(tech, info) {
      step = {
        technique: tech,
        because: info.because || tech,
        place: info.place || null,
        clear: info.clear || [],
        focus: info.focus || [],
        bed: info.bed == null ? null : info.bed,
        beds: info.beds || null,
        row: info.row == null ? null : info.row,
        col: info.col == null ? null : info.col,
        axis: info.axis || null,
        lines: info.lines || null,
        guide: tech
      };
      if (withText) step.texts = describe(step, n);
      return true;
    }
    function commitPlace(i, tech, info) {
      if (crown[i]) return true;
      if (!open[i]) return false;
      var clear = [];
      for (var k = 0; k < cells; k++) {
        if (k === i || !sees(i, k)) continue;
        if (crown[k]) return false;
        if (open[k]) clear.push(k);
      }
      crown[i] = 1;
      open[i] = 0;
      crowns++;
      for (var z = 0; z < clear.length; z++) open[clear[z]] = 0;
      info.place = [i];
      info.clear = clear;
      info.because = info.because || tech;
      emit(tech, info);
      return true;
    }
    function commitClear(list, tech, info) {
      var clear = [];
      for (var z = 0; z < list.length; z++) {
        var i = list[z];
        if (open[i] && !crown[i]) clear.push(i);
      }
      if (!clear.length) return false;
      for (var w = 0; w < clear.length; w++) open[clear[w]] = 0;
      info.place = null;
      info.clear = clear;
      info.because = info.because || tech;
      emit(tech, info);
      return true;
    }
    function forcePlace(i) {
      if (crown[i] || !open[i]) return false;
      for (var k = 0; k < cells; k++) {
        if (k !== i && crown[k] && sees(i, k)) return false;
      }
      crown[i] = 1;
      open[i] = 0;
      crowns++;
      for (var j = 0; j < cells; j++) {
        if (j !== i && open[j] && sees(i, j)) open[j] = 0;
      }
      return true;
    }

    var given = opts.crowns || [];
    for (var p = 0; p < given.length; p++) {
      if (!forcePlace(given[p])) return null;
    }

    function bedHasCrown(g) {
      for (var i = 0; i < cells; i++) if (crown[i] && grid[i] === g) return true;
      return false;
    }
    function lineHasCrown(axis, line) {
      for (var i = 0; i < n; i++) {
        var cell = axis === "col" ? i * n + line : line * n + i;
        if (crown[cell]) return true;
      }
      return false;
    }
    function openBeds(g, into) {
      var list = into || [];
      if (into) list.length = 0;
      for (var i = 0; i < cells; i++) if (open[i] && !crown[i] && grid[i] === g) list.push(i);
      return list;
    }
    function focusBed(g) {
      var list = [];
      for (var i = 0; i < cells; i++) if (grid[i] === g) list.push(i);
      return list;
    }
    function focusLine(axis, line) {
      var list = [];
      for (var i = 0; i < n; i++) list.push(axis === "col" ? i * n + line : line * n + i);
      return list;
    }

    function doSingles() {
      for (var pass = 0; pass < 3; pass++) {
        for (var g = 0; g < n; g++) {
          var count = 0;
          var only = -1;
          var has = false;
          if (pass === 2 && bedHasCrown(g)) continue;
          if (pass === 0 && lineHasCrown("row", g)) continue;
          if (pass === 1 && lineHasCrown("col", g)) continue;
          for (var i = 0; i < cells; i++) {
            var match = pass === 0 ? ((i / n) | 0) === g : pass === 1 ? (i % n) === g : grid[i] === g;
            if (!match) continue;
            if (crown[i]) has = true;
            else if (open[i]) { only = i; count++; }
          }
          if (has) continue;
          if (!count) return "bad";
          if (count !== 1) continue;
          var tech = pass === 2 && totalSize[g] === 1 ? "one-cell" : "single";
          var bed = pass === 2 ? g : null;
          if (!allowed(tech, bed)) continue;
          var info = {
            bed: bed,
            because: tech,
            row: pass === 0 ? g : null,
            col: pass === 1 ? g : null,
            focus: pass === 2 ? focusBed(g) : focusLine(pass === 1 ? "col" : "row", g)
          };
          if (!commitPlace(only, labelFor(tech, bed), info)) return "bad";
          return "progress";
        }
      }
      return "ok";
    }

    function doTouch() {
      var mine = [];
      for (var g = 0; g < n; g++) {
        if (bedHasCrown(g)) continue;
        if (!allowed("touch", g)) continue;
        openBeds(g, mine);
        if (!mine.length) continue;
        var clear = [];
        for (var i = 0; i < cells; i++) {
          if (!open[i] || crown[i] || grid[i] === g) continue;
          var covered = true;
          for (var m = 0; m < mine.length; m++) {
            if (!touchOnly(i, mine[m])) { covered = false; break; }
          }
          if (covered) clear.push(i);
        }
        if (!clear.length) continue;
        var info = { bed: g, because: "touch", focus: focusBed(g).concat(clear) };
        if (!commitClear(clear, labelFor("touch", g), info)) continue;
        return "progress";
      }
      return "ok";
    }

    function doConfined() {
      var mine = [];
      for (var g = 0; g < n; g++) {
        if (bedHasCrown(g)) continue;
        if (!allowed("confined", g)) continue;
        openBeds(g, mine);
        if (!mine.length) continue;
        var row = (mine[0] / n) | 0;
        var col = mine[0] % n;
        var sameRow = true;
        var sameCol = true;
        for (var m = 1; m < mine.length; m++) {
          if (((mine[m] / n) | 0) !== row) sameRow = false;
          if ((mine[m] % n) !== col) sameCol = false;
        }
        if (sameRow) {
          var clearR = [];
          for (var c = 0; c < n; c++) {
            var cell = row * n + c;
            if (open[cell] && !crown[cell] && grid[cell] !== g) clearR.push(cell);
          }
          if (clearR.length) {
            var infoR = { bed: g, because: "confined", row: row, focus: focusLine("row", row) };
            if (!commitClear(clearR, labelFor("confined", g), infoR)) return "bad";
            return "progress";
          }
        }
        if (sameCol) {
          var clearC = [];
          for (var r = 0; r < n; r++) {
            var cellC = r * n + col;
            if (open[cellC] && !crown[cellC] && grid[cellC] !== g) clearC.push(cellC);
          }
          if (clearC.length) {
            var infoC = { bed: g, because: "confined", col: col, focus: focusLine("col", col) };
            if (!commitClear(clearC, labelFor("confined", g), infoC)) return "bad";
            return "progress";
          }
        }
      }
      return "ok";
    }

    function lineIndexes(seen) {
      var lines = [];
      for (var i = 0; i < n; i++) if (seen[i]) lines.push(i);
      return lines;
    }

    function doSubset() {
      var beds = [];
      var mine = [];
      for (var g = 0; g < n; g++) {
        if (bedHasCrown(g)) continue;
        openBeds(g, mine);
        if (mine.length) beds.push(g);
      }
      var m = beds.length;
      if (m >= 2) {
        for (var mask = 1; mask < (1 << m); mask++) {
          var chosen = [];
          var k = 0;
          var involvesSplit = false;
          for (var b = 0; b < m; b++) {
            if ((mask & (1 << b)) === 0) continue;
            chosen.push(beds[b]);
            k++;
            if (split[beds[b]]) involvesSplit = true;
          }
          if (k < 2) continue;
          if (involvesSplit && maxRank < 6) continue;
          for (var axis = 0; axis < 2; axis++) {
            var seen = Array(n).fill(false);
            var lines = 0;
            for (var cb = 0; cb < chosen.length; cb++) {
              openBeds(chosen[cb], mine);
              for (var t = 0; t < mine.length; t++) {
                var line = axis === 0 ? (mine[t] / n) | 0 : mine[t] % n;
                if (!seen[line]) { seen[line] = true; lines++; }
              }
            }
            if (lines !== k) continue;
            var clear = [];
            for (var i = 0; i < cells; i++) {
              if (!open[i] || crown[i]) continue;
              var at = axis === 0 ? (i / n) | 0 : i % n;
              if (!seen[at]) continue;
              if (chosen.indexOf(grid[i]) >= 0) continue;
              clear.push(i);
            }
            if (!clear.length) continue;
            var focus = [];
            for (var fb = 0; fb < chosen.length; fb++) focus = focus.concat(focusBed(chosen[fb]));
            var info = {
              bed: chosen[0],
              beds: chosen.slice(),
              because: "subset",
              axis: axis === 0 ? "row" : "col",
              lines: lineIndexes(seen),
              focus: focus
            };
            if (!commitClear(clear, involvesSplit ? "split" : "subset", info)) return "bad";
            return "progress";
          }
        }
      }
      for (var axis2 = 0; axis2 < 2; axis2++) {
        var openLines = [];
        for (var line = 0; line < n; line++) {
          if (!lineHasCrown(axis2 === 0 ? "row" : "col", line)) openLines.push(line);
        }
        var lm = openLines.length;
        if (lm < 2) continue;
        for (var mask2 = 1; mask2 < (1 << lm); mask2++) {
          var picked = [];
          var k2 = 0;
          var inLine = Array(n).fill(false);
          for (var b2 = 0; b2 < lm; b2++) {
            if ((mask2 & (1 << b2)) === 0) continue;
            picked.push(openLines[b2]);
            inLine[openLines[b2]] = true;
            k2++;
          }
          if (k2 < 2) continue;
          var used = [];
          var usedMark = Array(n).fill(false);
          var involves = false;
          for (var i2 = 0; i2 < cells; i2++) {
            if (!open[i2] || crown[i2]) continue;
            var at2 = axis2 === 0 ? (i2 / n) | 0 : i2 % n;
            if (!inLine[at2]) continue;
            var id = grid[i2];
            if (!usedMark[id]) { usedMark[id] = true; used.push(id); if (split[id]) involves = true; }
          }
          if (used.length !== k2) continue;
          if (involves && maxRank < 6) continue;
          var outside = [];
          for (var u = 0; u < used.length; u++) {
            openBeds(used[u], mine);
            for (var t2 = 0; t2 < mine.length; t2++) {
              var at3 = axis2 === 0 ? (mine[t2] / n) | 0 : mine[t2] % n;
              if (!inLine[at3]) outside.push(mine[t2]);
            }
          }
          if (!outside.length) continue;
          var focus2 = [];
          for (var ub = 0; ub < used.length; ub++) focus2 = focus2.concat(focusBed(used[ub]));
          var info2 = {
            bed: used[0],
            beds: used.slice(),
            because: "subset",
            axis: axis2 === 0 ? "row" : "col",
            lines: picked.slice(),
            focus: focus2
          };
          if (!commitClear(outside, involves ? "split" : "subset", info2)) return "bad";
          return "progress";
        }
      }
      return "ok";
    }

    function doWipeout() {
      var mine = [];
      for (var i = 0; i < cells; i++) {
        if (!open[i] || crown[i]) continue;
        for (var g = 0; g < n; g++) {
          if (g === grid[i] || bedHasCrown(g)) continue;
          if (!allowed("wipeout", g)) continue;
          openBeds(g, mine);
          if (!mine.length) continue;
          var survivor = false;
          for (var m = 0; m < mine.length; m++) {
            if (!sees(i, mine[m])) { survivor = true; break; }
          }
          if (survivor) continue;
          var info = {
            bed: g,
            because: "wipeout",
            focus: focusBed(g).concat([i])
          };
          if (!commitClear([i], labelFor("wipeout", g), info)) continue;
          return "progress";
        }
      }
      return "ok";
    }

    var guard = cells * 3;
    while (guard--) {
      if (crowns === n) break;
      var result = doSingles();
      if (result === "bad") return null;
      if (result === "progress") { if (oneStep) return step; continue; }
      result = doTouch();
      if (result === "bad") return null;
      if (result === "progress") { if (oneStep) return step; continue; }
      if (maxRank >= 3) {
        result = doConfined();
        if (result === "bad") return null;
        if (result === "progress") { if (oneStep) return step; continue; }
      }
      if (maxRank >= 5) {
        result = doSubset();
        if (result === "bad") return null;
        if (result === "progress") { if (oneStep) return step; continue; }
        result = doWipeout();
        if (result === "bad") return null;
        if (result === "progress") { if (oneStep) return step; continue; }
      }
      break;
    }
    if (oneStep) return crowns === n ? null : step;
    if (crowns !== n) return null;
    var found = [];
    for (var f = 0; f < cells; f++) if (crown[f]) found.push(f);
    return { cells: found };
  }

  function nextStep(regions, crowns, cleared) {
    return solve(regions, {
      maxRank: 6,
      oneStep: true,
      withText: true,
      crowns: crowns || [],
      cleared: cleared || []
    });
  }

  function keeps(regions, level) {
    if (!LEVEL_CAP[level]) return false;
    if (!checkShape(regions, level).ok) return false;
    var below = LEVEL_BELOW[level];
    if (below && solve(regions, { maxRank: below })) return false;
    var solved = solve(regions, { maxRank: LEVEL_CAP[level] });
    if (!solved) return false;
    var counted = countSolutions(regions);
    if (counted.left !== 1 || !sameSolution(solved.cells, counted.survivor, regions.length)) return false;
    return true;
  }

  function grade(regions) {
    if (keeps(regions, "easy")) return "easy";
    if (keeps(regions, "medium")) return "medium";
    if (keeps(regions, "hard")) return "hard";
    return null;
  }

  function staysConnected(grid, n, cell) {
    var bed = grid[cell];
    var cells = n * n;
    var start = -1;
    var left = 0;
    for (var i = 0; i < cells; i++) {
      if (i !== cell && grid[i] === bed) { left++; if (start < 0) start = i; }
    }
    if (!left) return false;
    var seen = new Uint8Array(cells);
    var stack = [start];
    seen[start] = 1;
    var got = 0;
    while (stack.length) {
      var k = stack.pop();
      got++;
      var r = (k / n) | 0;
      var c = k % n;
      for (var d = 0; d < 4; d++) {
        var rr = r + DIRS[d][0];
        var cc = c + DIRS[d][1];
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        var j = rr * n + cc;
        if (j === cell || seen[j] || grid[j] !== bed) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    return got === left;
  }

  function nearBed(grid, n, cell, bed) {
    var r = (cell / n) | 0;
    var c = cell % n;
    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        var rr = r + dr;
        var cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        if (grid[rr * n + cc] === bed) return true;
      }
    }
    return false;
  }

  function fillUnique(n, rng) {
    var pack = buildPack(n);
    var cells = n * n;
    var bedMax = Math.max(8, Math.round(cells * 0.40));
    var target = pack.list[rng.int(pack.list.length)];
    var grid = new Int8Array(cells);
    grid.fill(-1);
    var size = new Uint8Array(n);
    for (var r = 0; r < n; r++) {
      grid[r * n + target[r]] = r;
      size[r] = 1;
    }
    var alive = new Uint8Array(pack.list.length);
    alive.fill(1);
    var mask = new Uint16Array(pack.list.length);
    var left = pack.list.length;
    for (var k = 0; k < pack.list.length; k++) {
      var bits = 0;
      var dead = false;
      var place = pack.list[k];
      for (var rr = 0; rr < n; rr++) {
        var id = grid[rr * n + place[rr]];
        if (id < 0) continue;
        var bit0 = 1 << id;
        if (bits & bit0) { dead = true; break; }
        bits |= bit0;
      }
      if (dead) { alive[k] = 0; left--; }
      else mask[k] = bits;
    }
    for (var step = 0; step < cells - n; step++) {
      var best = -1e9;
      var moves = [];
      var unique = left === 1;
      for (var i = 0; i < cells; i++) {
        if (grid[i] !== -1) continue;
        var row = (i / n) | 0;
        var col = i % n;
        var neigh = 0;
        for (var d = 0; d < 4; d++) {
          var nr = row + DIRS[d][0];
          var nc = col + DIRS[d][1];
          if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
          var ng = grid[nr * n + nc];
          if (ng !== -1 && size[ng] < bedMax) neigh |= 1 << ng;
        }
        if (!neigh) continue;
        var who = pack.byCell[i];
        for (var g = 0; g < n; g++) {
          if ((neigh & (1 << g)) === 0) continue;
          var killed = 0;
          var bit = 1 << g;
          for (var u = 0; u < who.length; u++) {
            var pk = who[u];
            if (alive[pk] && (mask[pk] & bit)) killed++;
          }
          if (unique && killed) continue;
          var score = unique ? (100 - size[g]) : killed;
          if (score > best) best = score;
          moves.push(i, g, score);
        }
      }
      if (!moves.length) return null;
      var pool = [];
      for (var m = 0; m < moves.length; m += 3) if (moves[m + 2] === best) pool.push(m);
      var pick = pool[rng.int(pool.length)];
      var cell = moves[pick];
      var bed = moves[pick + 1];
      var paintBit = 1 << bed;
      var owners = pack.byCell[cell];
      for (var w = 0; w < owners.length; w++) {
        var key = owners[w];
        if (!alive[key]) continue;
        if (mask[key] & paintBit) { alive[key] = 0; left--; }
        else mask[key] |= paintBit;
      }
      grid[cell] = bed;
      size[bed]++;
      if (!left) return null;
    }
    if (left !== 1) return null;
    return { grid: grid, target: target, alive: alive, mask: mask, left: left, pack: pack };
  }

  function bandPenalty(size, minS, maxS, allowOne) {
    var pen = 0;
    var spared = false;
    for (var g = 0; g < size.length; g++) {
      if (size[g] > maxS) pen += size[g] - maxS;
      else if (size[g] < minS) {
        if (allowOne && size[g] === 1 && !spared) { spared = true; continue; }
        pen += minS - size[g];
      }
    }
    return pen;
  }

  function walkSizes(board, n, rng, minS, maxS, allowOne) {
    var pack = board.pack;
    var grid = board.grid;
    var alive = board.alive;
    var mask = board.mask;
    var left = board.left;
    var cells = n * n;
    var size = Array(n).fill(0);
    for (var i = 0; i < cells; i++) size[grid[i]]++;
    var target = board.target;
    function remask(cell) {
      var who = pack.byCell[cell];
      for (var u = 0; u < who.length; u++) {
        var k = who[u];
        var place = pack.list[k];
        var bits = 0;
        var dead = false;
        for (var r = 0; r < n; r++) {
          var id = grid[r * n + place[r]];
          var bit = 1 << id;
          if (bits & bit) { dead = true; break; }
          bits |= bit;
        }
        if (dead) { if (alive[k]) { alive[k] = 0; left--; } }
        else { if (!alive[k]) { alive[k] = 1; left++; } mask[k] = bits; }
      }
    }
    var pen = bandPenalty(size, minS, maxS, allowOne);
    var steps = n * 48;
    for (var s = 0; s < steps && pen; s++) {
      var applied = false;
      for (var t = 0; t < 28; t++) {
        var cell = rng.int(cells);
        var row = (cell / n) | 0;
        var col = cell % n;
        if (col === target[row]) continue;
        var donor = grid[cell];
        if (size[donor] <= 1) continue;
        var neigh = [];
        for (var d = 0; d < 4; d++) {
          var rr = row + DIRS[d][0];
          var cc = col + DIRS[d][1];
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          var nb = grid[rr * n + cc];
          if (nb !== donor) neigh.push(nb);
        }
        if (!neigh.length) continue;
        var to = neigh[rng.int(neigh.length)];
        var trial = size.slice();
        trial[donor]--;
        trial[to]++;
        var nextPen = bandPenalty(trial, minS, maxS, allowOne);
        if (nextPen > pen) continue;
        if (nextPen === pen && rng.next() > 0.3) continue;
        if (!staysConnected(grid, n, cell)) continue;
        grid[cell] = to;
        remask(cell);
        if (left !== 1) {
          grid[cell] = donor;
          remask(cell);
          continue;
        }
        size[donor]--;
        size[to]++;
        pen = nextPen;
        applied = true;
        break;
      }
      if (!applied && s > steps - 8) break;
    }
    board.left = left;
    return pen === 0;
  }

  function grow(n, rng, mode) {
    var filled = fillUnique(n, rng);
    if (!filled) { lastFail = "fill"; return null; }
    var lim = limits(n);
    var allowOne = mode === "easy";
    if (!walkSizes(filled, n, rng, lim.min, lim.max, allowOne)) { lastFail = "walk"; return null; }
    for (var r = 0; r < n; r++) {
      if (filled.grid[r * n + filled.target[r]] !== r) { lastFail = "crown"; return null; }
    }
    return { regions: toRegions(filled.grid, n), target: filled.target.slice(), grid: filled.grid };
  }

  var lastFail = "";

  function seekSplit(grown, n, rng) {
    var grid = grown.grid;
    var target = grown.target;
    var lim = limits(n);
    var sizes = Array(n).fill(0);
    var cells = n * n;
    for (var i = 0; i < cells; i++) sizes[grid[i]]++;
    var candidates = [];
    for (var cell = 0; cell < cells; cell++) {
      var row = (cell / n) | 0;
      var col = cell % n;
      if (col === target[row]) continue;
      var donor = grid[cell];
      if (sizes[donor] - 1 < lim.min) continue;
      if (!staysConnected(grid, n, cell)) continue;
      for (var bed = 0; bed < n; bed++) {
        if (bed === donor) continue;
        if (sizes[bed] + 1 > lim.max) continue;
        if (nearBed(grid, n, cell, bed)) continue;
        candidates.push(cell, bed);
      }
    }
    var trials = Math.min(8, candidates.length / 2);
    for (var t = 0; t < trials; t++) {
      var pick = rng.int(candidates.length / 2) * 2;
      var next = new Int8Array(grid);
      next[candidates[pick]] = candidates[pick + 1];
      var regions = toRegions(next, n);
      if (keeps(regions, "hard") && analyze(regions).split) return { regions: regions };
    }
    return null;
  }

  function attemptLevel(n, rng, level) {
    var mode = level === "medium" ? "medium" : level === "easy" ? "easy" : "free";
    var grown = grow(n, rng, mode);
    if (!grown) return null;
    if (level === "hard") {
      if (rng.next() < 0.85) {
        var split = seekSplit(grown, n, rng);
        if (split) return split;
      }
      if (keeps(grown.regions, "hard")) return { regions: grown.regions };
      return null;
    }
    if (keeps(grown.regions, level)) return { regions: grown.regions };
    return null;
  }

  function puzzleFromSeed(seed, size, level, attempts) {
    var n = size | 0;
    if (n < 5 || n > 8) return null;
    if (!LEVEL_CAP[level]) return null;
    var cap = attempts || DEFAULT_ATTEMPTS;
    var rng = new Rng(mixSeed(seed, n, level));
    for (var i = 0; i < cap; i++) {
      var made = attemptLevel(n, rng, level);
      if (made) {
        return {
          seed: seed >>> 0,
          size: n,
          level: level,
          regions: made.regions
        };
      }
    }
    return null;
  }

  function regionKey(regions) {
    var parts = [];
    for (var r = 0; r < regions.length; r++) parts.push(regions[r].join(","));
    return parts.join(";");
  }

  function cleanRegions(regions, size) {
    var n = size;
    if (!Array.isArray(regions) || regions.length !== n) return null;
    var tally = Array(n).fill(0);
    var out = [];
    for (var r = 0; r < n; r++) {
      var row = regions[r];
      if (!Array.isArray(row) || row.length !== n) return null;
      var copy = [];
      for (var c = 0; c < n; c++) {
        var id = row[c];
        if ((id | 0) !== id || id < 0 || id >= n) return null;
        copy.push(id);
        tally[id]++;
      }
      out.push(copy);
    }
    for (var g = 0; g < n; g++) if (!tally[g]) return null;
    return out;
  }

  var api = {
    GUIDE: GUIDE,
    BEDS: BEDS,
    PALETTES: PALETTES,
    paletteById: paletteById,
    feedbackUrl: feedbackUrl,
    finaleScript: finaleScript,
    finaleFrame: finaleFrame,
    BASE_RANK: BASE_RANK,
    limits: limits,
    analyze: analyze,
    checkShape: checkShape,
    countSolutions: countSolutions,
    solve: solve,
    nextStep: nextStep,
    keeps: keeps,
    grade: grade,
    puzzleFromSeed: puzzleFromSeed,
    growSample: function (n, seed, mode) {
      return grow(n, new Rng(seed >>> 0), mode || "free");
    },
    lastFail: function () { return lastFail; },
    regionKey: regionKey,
    cleanRegions: cleanRegions,
    buildPack: buildPack
  };
  root.CrownEngine = api;

  var inWorker = typeof WorkerGlobalScope !== "undefined"
    && typeof self !== "undefined"
    && self instanceof WorkerGlobalScope;
  if (inWorker) {
    self.onmessage = function (event) {
      var msg = event.data || {};
      if (msg.op !== "roll") return;
      var made = null;
      try { made = puzzleFromSeed(msg.seed, msg.size, msg.level, msg.attempts || DEFAULT_ATTEMPTS); }
      catch (e) { made = null; }
      self.postMessage({
        op: "roll",
        id: msg.id,
        made: made ? {
          seed: made.seed,
          size: made.size,
          level: made.level,
          regions: made.regions
        } : null
      });
    };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
