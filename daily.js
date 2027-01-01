/* Crown Garden Daily and shareable seeds.
   No server: the date in America/New_York picks today's garden, and a short
   code names the same board on another phone. Size stays 5 through 8.
   The play page loads this file on its own so Daily can be left out later. */
(function (root) {
  "use strict";

  var TZ = "America/New_York";
  var ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  var LEVEL_LETTER = { easy: "E", medium: "M", hard: "H" };
  var LETTER_LEVEL = { E: "easy", M: "medium", H: "hard" };
  var SIZES = [5, 6, 7, 8];
  var LEVELS = ["easy", "medium", "hard"];
  var STORE_KEY = "crown-garden-daily";

  function hash32(text) {
    var h = 2166136261;
    var s = String(text || "");
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function dateKey(now, timeZone) {
    var date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    if (isNaN(date.getTime())) date = new Date();
    var tz = timeZone || TZ;
    try {
      var parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(date);
      var map = {};
      for (var i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
      if (map.year && map.month && map.day) return map.year + "-" + map.month + "-" + map.day;
    } catch (e) { /* fall through to UTC only if the zone is missing */ }
    var y = date.getUTCFullYear();
    var m = String(date.getUTCMonth() + 1).padStart(2, "0");
    var d = String(date.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function toCode(seed) {
    var n = seed >>> 0;
    var out = "";
    for (var i = 0; i < 7; i++) {
      out = ALPHABET[n & 31] + out;
      n = Math.floor(n / 32);
    }
    return out;
  }

  function fromCode(text) {
    var s = String(text || "").toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
    if (!s) return null;
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var v = ALPHABET.indexOf(s.charAt(i));
      if (v < 0) return null;
      n = n * 32 + v;
      if (n > 0xFFFFFFFF) return null;
    }
    return n >>> 0;
  }

  function encode(spec) {
    if (!spec) return "";
    var size = spec.size | 0;
    var level = spec.level;
    if (SIZES.indexOf(size) < 0 || !LEVEL_LETTER[level]) return "";
    return size + LEVEL_LETTER[level] + "-" + toCode(spec.seed);
  }

  function decode(text) {
    var raw = String(text || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (raw.indexOf("CG") === 0) raw = raw.slice(2);
    var match = raw.match(/^([5-8])([EMH])([0-9A-Z]{7})$/);
    if (!match) return null;
    var seed = fromCode(match[3]);
    if (seed == null) return null;
    return {
      size: match[1] | 0,
      level: LETTER_LEVEL[match[2]],
      seed: seed,
      code: match[1] + match[2] + "-" + toCode(seed)
    };
  }

  function dailySpec(day) {
    var key = day || dateKey();
    var h = hash32("crown-garden-daily:" + key);
    var size = SIZES[h % 4];
    var level = LEVELS[(h >>> 8) % 3];
    var seed = ((h >>> 2) ^ hash32(key + ":seed")) >>> 0;
    if (!seed) seed = 1;
    var spec = { kind: "daily", date: key, size: size, level: level, seed: seed };
    spec.code = encode(spec);
    return spec;
  }

  function attemptsFor(size) {
    if (size >= 8) return 80;
    if (size >= 7) return 60;
    return 48;
  }

  function uniqueBoard(engine, regions, level) {
    if (!engine || !regions) return false;
    if (!engine.keeps(regions, level)) return false;
    var counted = engine.countSolutions(regions);
    return counted && counted.left === 1;
  }

  function grow(engine, spec) {
    if (!engine || !spec) return null;
    var size = spec.size | 0;
    var level = spec.level;
    if (SIZES.indexOf(size) < 0 || LEVELS.indexOf(level) < 0) return null;
    var attempts = attemptsFor(size);
    var start = spec.seed >>> 0;
    for (var bump = 0; bump < 32; bump++) {
      var seed = (start + bump) >>> 0;
      var made = engine.puzzleFromSeed(seed, size, level, attempts);
      if (!made) continue;
      var regions = engine.cleanRegions(made.regions, size);
      if (!uniqueBoard(engine, regions, level)) continue;
      var board = {
        kind: spec.kind || "seed",
        date: spec.date || null,
        size: size,
        level: level,
        seed: made.seed >>> 0,
        regions: regions
      };
      board.code = encode(board);
      return board;
    }
    return null;
  }

  function today(engine, now) {
    return grow(engine, dailySpec(dateKey(now)));
  }

  function fromShare(engine, text) {
    var spec = decode(text);
    if (!spec) return null;
    spec.kind = "seed";
    return grow(engine, spec);
  }

  root.CrownDaily = {
    TZ: TZ,
    STORE_KEY: STORE_KEY,
    SIZES: SIZES,
    dateKey: dateKey,
    hash32: hash32,
    encode: encode,
    decode: decode,
    dailySpec: dailySpec,
    attemptsFor: attemptsFor,
    grow: grow,
    today: today,
    fromShare: fromShare
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
