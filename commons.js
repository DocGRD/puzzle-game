/* Crown Garden free-image helper.
   Candidate pictures come from Wikimedia Commons Featured Picture and Quality
   image categories that stay on landscapes, animals, plants, and space. The
   MediaWiki API is called with origin=* and no key. Search is not used:
   category membership is the allowlist. The game itself shows only the
   curated list in curated.json. */
(function (root) {
  "use strict";

  var API = "https://commons.wikimedia.org/w/api.php";
  var CACHE_CAP = 8;
  var STOCK_TARGET = 4;
  var THUMB_WIDTH = 1280;
  var FILE_LIMIT = 24;
  var ROOTS = [
    { id: "landscapes", title: "Category:Featured pictures of landscapes", topic: "landscapes" },
    { id: "sunsets", title: "Category:Featured pictures of sunsets", topic: "landscapes" },
    { id: "clouds", title: "Category:Featured pictures of clouds", topic: "landscapes" },
    { id: "flowers", title: "Category:Featured pictures of flowers", topic: "plants" },
    { id: "plants", title: "Category:Featured pictures of plants", topic: "plants" },
    { id: "animals", title: "Category:Featured pictures of animals", topic: "animals" },
    { id: "birds", title: "Category:Featured pictures of birds", topic: "animals" },
    { id: "mammals", title: "Category:Featured pictures of mammals", topic: "animals" },
    { id: "astronomy", title: "Category:Featured pictures of astronomy", topic: "space" },
    { id: "galaxies", title: "Category:Featured pictures of galaxies", topic: "space" }
  ];
  var ALLOWED_MIME = { "image/jpeg": true, "image/png": true, "image/webp": true };
  var BLOCKED = /\b(nude|naked|nsfw|porn|erotic|sexual|lingerie|corpse|carcass|gore|slaughter|autopsy|beheading|weapon|rifle|pistol|shotgun|nazi|swastika)\b/i;
  var BLOCKED_CAT = /\b(people|person|human|nude|naked|erotic|war|weapon|military|anatomy|sexual|porn)\b/i;
  var QUALITY_ROOTS = [
    { id: "q-landscapes", title: "Category:Quality images of landscapes", topic: "landscapes" },
    { id: "q-sunsets", title: "Category:Quality images of sunsets", topic: "landscapes" },
    { id: "q-clouds", title: "Category:Quality images of clouds", topic: "landscapes" },
    { id: "q-flowers", title: "Category:Quality images of flowers", topic: "plants" },
    { id: "q-plants", title: "Category:Quality images of plants", topic: "plants" },
    { id: "q-animals", title: "Category:Quality images of animals", topic: "animals" },
    { id: "q-birds", title: "Category:Quality images of birds", topic: "animals" },
    { id: "q-mammals", title: "Category:Quality images of mammals", topic: "animals" }
  ];
  var CANDIDATE_ROOTS = ROOTS.concat(QUALITY_ROOTS);
  var PREFIXES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");
  var CURATED_KEY = "crown-garden-curated-v1";
  var SHOWN_KEY = "crown-garden-shown-curated";
  var SHOWN_ALL_KEY = "crown-garden-shown-all";

  function apiUrl(params) {
    var parts = ["origin=*"];
    var key;
    params = params || {};
    for (key in params) {
      if (!Object.prototype.hasOwnProperty.call(params, key) || params[key] == null || params[key] === "") continue;
      parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key])));
    }
    return API + "?" + parts.join("&");
  }

  function filesQuery(category, prefix, cont) {
    return apiUrl({
      action: "query",
      format: "json",
      generator: "categorymembers",
      gcmtitle: category,
      gcmtype: "file",
      gcmlimit: FILE_LIMIT,
      gcmstartsortkeyprefix: prefix || "",
      gcmcontinue: cont || "",
      prop: "imageinfo",
      iiprop: "url|mime|size|extmetadata",
      iiurlwidth: THUMB_WIDTH
    });
  }

  function subcatsQuery(category) {
    return apiUrl({
      action: "query",
      format: "json",
      list: "categorymembers",
      cmtitle: category,
      cmtype: "subcat",
      cmlimit: 50
    });
  }

  function stripHtml(value) {
    var text = String(value == null ? "" : value);
    text = text.replace(/<style[\s\S]*?<\/style>/gi, " ");
    text = text.replace(/<script[\s\S]*?<\/script>/gi, " ");
    text = text.replace(/<[^>]+>/g, " ");
    text = text.replace(/&nbsp;/gi, " ");
    text = text.replace(/&amp;/gi, "&");
    text = text.replace(/&quot;/gi, '"');
    text = text.replace(/&#39;|&apos;/gi, "'");
    text = text.replace(/&lt;/gi, "<");
    text = text.replace(/&gt;/gi, ">");
    text = text.replace(/\s+/g, " ").trim();
    return text;
  }

  function metaValue(ext, key) {
    if (!ext || !ext[key]) return "";
    var raw = ext[key].value != null ? ext[key].value : ext[key];
    return stripHtml(raw);
  }

  function cleanTitle(title) {
    var text = String(title || "");
    if (text.indexOf("File:") === 0) text = text.slice(5);
    text = text.replace(/\.[a-z0-9]{2,5}$/i, "");
    text = text.replace(/_/g, " ").replace(/\s+/g, " ").trim();
    return text;
  }

  function pageUrlFor(title) {
    return "https://commons.wikimedia.org/wiki/" + encodeURIComponent(String(title || "").replace(/ /g, "_")).replace(/%3A/g, ":").replace(/%2F/g, "/");
  }

  function ratioOk(width, height) {
    var w = width | 0;
    var h = height | 0;
    if (w < 640 || h < 480) return false;
    var ratio = w / h;
    return ratio >= 0.45 && ratio <= 2.4;
  }

  function landscapeOk(width, height) {
    var w = width | 0;
    var h = height | 0;
    if (w < 800 || h < 500) return false;
    var ratio = w / h;
    return ratio >= 1.05 && ratio <= 2.2;
  }

  function nearSquareOk(width, height) {
    var w = width | 0;
    var h = height | 0;
    if (w < 800 || h < 640) return false;
    var ratio = w / h;
    return ratio >= 0.9 && ratio < 1.05;
  }

  function backdropOk(width, height) {
    return landscapeOk(width, height) || nearSquareOk(width, height);
  }

  function parseFilePage(page, topic) {
    if (!page || page.missing != null) return null;
    var info = page.imageinfo && page.imageinfo[0];
    if (!info) return null;
    var mime = String(info.mime || "").toLowerCase();
    if (!ALLOWED_MIME[mime]) return null;
    var title = page.title || "";
    var ext = info.extmetadata || {};
    var display = metaValue(ext, "ObjectName") || cleanTitle(title);
    var author = metaValue(ext, "Artist") || metaValue(ext, "Credit") || metaValue(ext, "Attribution") || "Unknown author";
    var license = metaValue(ext, "LicenseShortName") || metaValue(ext, "License");
    var description = metaValue(ext, "ImageDescription");
    var haystack = [title, display, author, description].join(" ");
    if (!license) return null;
    if (BLOCKED.test(haystack)) return null;
    var width = info.thumbwidth || info.width;
    var height = info.thumbheight || info.height;
    if (!ratioOk(info.width || width, info.height || height) && !ratioOk(width, height)) return null;
    var imageUrl = info.thumburl || info.url;
    if (!imageUrl || imageUrl.indexOf("https://") !== 0) return null;
    var pageUrl = info.descriptionurl || pageUrlFor(title);
    if (pageUrl.indexOf("https://commons.wikimedia.org/") !== 0) return null;
    var item = {
      id: "c" + (page.pageid || title),
      pageid: page.pageid || 0,
      title: display,
      fileTitle: title,
      author: author,
      license: license,
      pageUrl: pageUrl,
      imageUrl: imageUrl,
      mime: mime,
      topic: topic || "",
      width: width | 0,
      height: height | 0
    };
    item.attribution = creditLine(item);
    return item;
  }

  function parseQuery(json, topic) {
    var pages = json && json.query && json.query.pages;
    var list = [];
    var key;
    if (!pages) return list;
    for (key in pages) {
      if (!Object.prototype.hasOwnProperty.call(pages, key)) continue;
      var item = parseFilePage(pages[key], topic);
      if (item) list.push(item);
    }
    return list;
  }

  function parseSubcats(json, kind) {
    var members = json && json.query && json.query.categorymembers;
    var list = [];
    var i;
    var prefix = kind === "quality" ? "Category:Quality images" : "Category:Featured pictures";
    if (!members) return list;
    for (i = 0; i < members.length; i++) {
      var title = members[i] && members[i].title;
      if (!title || title.indexOf(prefix) !== 0) continue;
      if (BLOCKED_CAT.test(title) || BLOCKED.test(title)) continue;
      if (/\bby user\b/i.test(title)) continue;
      list.push(title);
    }
    return list;
  }

  function creditLine(item) {
    if (!item) return "";
    var title = item.title || "Picture";
    var author = item.author || "Unknown author";
    var license = item.license || "See Commons";
    return title + " · " + author + " · " + license;
  }

  function pickIndex(length, rng) {
    if (!length) return -1;
    var n = typeof rng === "function" ? rng() : Math.random();
    if (!(n >= 0) || n >= 1) n = 0;
    return (n * length) | 0;
  }

  function pickRoot(rng) {
    return ROOTS[pickIndex(ROOTS.length, rng)];
  }

  function pickCandidateRoot(rng) {
    var n = typeof rng === "function" ? rng() : Math.random();
    var landscapes = [];
    var i;
    for (i = 0; i < CANDIDATE_ROOTS.length; i++) {
      if (CANDIDATE_ROOTS[i].topic === "landscapes") landscapes.push(CANDIDATE_ROOTS[i]);
    }
    if (n < 0.7 && landscapes.length) return landscapes[pickIndex(landscapes.length, rng)];
    return CANDIDATE_ROOTS[pickIndex(CANDIDATE_ROOTS.length, rng)];
  }

  function pickPrefix(rng) {
    return PREFIXES[pickIndex(PREFIXES.length, rng)];
  }

  function pickFrom(list, rng, avoid) {
    if (!list || !list.length) return null;
    var skip = avoid || {};
    var pool = [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (!skip[list[i].id]) pool.push(list[i]);
    }
    if (!pool.length) pool = list.slice();
    return pool[pickIndex(pool.length, rng)];
  }

  function trimCache(items, cap) {
    var max = cap == null ? CACHE_CAP : cap;
    var copy = (items || []).slice();
    copy.sort(function (a, b) {
      var au = a.lastUsed || a.created || 0;
      var bu = b.lastUsed || b.created || 0;
      return au - bu;
    });
    while (copy.length > max) copy.shift();
    return copy;
  }

  function knownIds(items) {
    var ids = {};
    var i;
    for (i = 0; i < (items || []).length; i++) ids[items[i].id] = true;
    return ids;
  }

  function chooseSource(spec) {
    spec = spec || {};
    var mode = spec.mode || "off";
    var photos = spec.photos || [];
    var commons = spec.commons || [];
    var online = spec.online !== false;
    if (mode === "off") return { kind: "none", fallback: false };
    if (mode === "pinned") {
      var i;
      for (i = 0; i < photos.length; i++) {
        if (photos[i].id === spec.pinnedId) return { kind: "device", photo: photos[i], fallback: false };
      }
      return { kind: "none", fallback: false };
    }
    if (mode === "random") {
      if (!photos.length) return { kind: "none", fallback: false };
      return { kind: "device", photo: pickFrom(photos, spec.rng), fallback: false };
    }
    if (mode === "commons") {
      if (commons.length) {
        if (spec.seen) {
          var next = pickUnseen(commons, spec.seen, spec.rng);
          return { kind: "commons", photo: next.photo, seen: next.seen, reset: next.reset, fallback: false };
        }
        return { kind: "commons", photo: pickFrom(commons, spec.rng, spec.avoid), fallback: false };
      }
      var curatedCount = spec.curatedCount;
      if (online && (curatedCount == null || curatedCount > 0)) return { kind: "pending", fallback: false };
      if (photos.length) {
        var local = modePinnedOrRandom(photos, spec);
        return { kind: "device", photo: local, fallback: true };
      }
      return { kind: "none", fallback: true };
    }
    if (mode === "all") {
      var pool = combinedPool(commons, photos);
      if (pool.length) {
        var mixed = pickUnseen(pool, spec.seen || {}, spec.rng);
        var chosen = mixed.photo;
        return {
          kind: chosen.kind,
          photo: chosen.photo,
          seen: mixed.seen,
          reset: mixed.reset,
          fallback: false
        };
      }
      if (online && spec.curatedCount > 0) return { kind: "pending", fallback: false };
      return { kind: "none", fallback: false };
    }
    return { kind: "none", fallback: false };
  }

  function combinedPool(commons, photos) {
    var list = [];
    var i;
    for (i = 0; i < (commons || []).length; i++) {
      if (!commons[i] || commons[i].id == null) continue;
      list.push({ id: "commons:" + commons[i].id, kind: "commons", photo: commons[i] });
    }
    for (i = 0; i < (photos || []).length; i++) {
      if (!photos[i] || photos[i].id == null) continue;
      list.push({ id: "device:" + photos[i].id, kind: "device", photo: photos[i] });
    }
    return list;
  }

  function modePinnedOrRandom(photos, spec) {
    if (spec.pinnedId != null) {
      var i;
      for (i = 0; i < photos.length; i++) if (photos[i].id === spec.pinnedId) return photos[i];
    }
    return pickFrom(photos, spec.rng);
  }

  function isAllowedRoot(title) {
    var i;
    for (i = 0; i < ROOTS.length; i++) if (ROOTS[i].title === title) return true;
    return false;
  }

  function isAllowedCandidateRoot(title) {
    var i;
    for (i = 0; i < CANDIDATE_ROOTS.length; i++) if (CANDIDATE_ROOTS[i].title === title) return true;
    return false;
  }

  function isSafeCategory(title) {
    if (!title || String(title).indexOf("Category:Featured pictures") !== 0) return false;
    if (BLOCKED_CAT.test(title) || BLOCKED.test(title)) return false;
    return true;
  }

  function isSafeQualityCategory(title) {
    if (!title || String(title).indexOf("Category:Quality images") !== 0) return false;
    if (BLOCKED_CAT.test(title) || BLOCKED.test(title)) return false;
    if (/\bby user\b/i.test(title)) return false;
    return true;
  }

  function pictureRecord(item) {
    if (!item || !item.id) return null;
    var pageUrl = String(item.pageUrl || "");
    var imageUrl = String(item.imageUrl || "");
    if (pageUrl && pageUrl.indexOf("https://commons.wikimedia.org/") !== 0) return null;
    if (imageUrl && imageUrl.indexOf("https://") !== 0) return null;
    var record = {
      id: String(item.id),
      pageid: item.pageid || 0,
      title: item.title || "Picture",
      fileTitle: item.fileTitle || "",
      author: item.author || "Unknown author",
      license: item.license || "See Commons",
      pageUrl: pageUrl,
      imageUrl: imageUrl,
      mime: item.mime || "image/jpeg",
      topic: item.topic || "",
      width: item.width | 0,
      height: item.height | 0
    };
    record.attribution = item.attribution || creditLine(record);
    return record;
  }

  function emptyCurated() {
    return { version: 1, updated: "", pictures: [], discarded: [] };
  }

  function parseCurated(data) {
    var out = emptyCurated();
    var seen = {};
    var discarded = {};
    var i;
    if (!data || typeof data !== "object") return out;
    out.version = 1;
    out.updated = data.updated ? String(data.updated) : "";
    var pictures = Array.isArray(data.pictures) ? data.pictures : [];
    for (i = 0; i < pictures.length; i++) {
      var record = pictureRecord(pictures[i]);
      if (!record || seen[record.id]) continue;
      seen[record.id] = true;
      out.pictures.push(record);
    }
    var gone = Array.isArray(data.discarded) ? data.discarded : [];
    for (i = 0; i < gone.length; i++) {
      var id = String(gone[i] || "");
      if (!id || discarded[id] || seen[id]) continue;
      discarded[id] = true;
      out.discarded.push(id);
    }
    return out;
  }

  function serializeCurated(state) {
    var parsed = parseCurated(state);
    parsed.updated = (state && state.updated) || new Date().toISOString();
    return parsed;
  }

  function mergeCurated(base, overlay) {
    var left = parseCurated(base);
    var right = parseCurated(overlay);
    var newer = right.updated && (!left.updated || right.updated >= left.updated) ? right : left;
    var older = newer === right ? left : right;
    var pictures = [];
    var seen = {};
    var discarded = {};
    var i;
    for (i = 0; i < newer.pictures.length; i++) {
      pictures.push(newer.pictures[i]);
      seen[newer.pictures[i].id] = true;
    }
    for (i = 0; i < older.pictures.length; i++) {
      if (seen[older.pictures[i].id]) continue;
      if (newer.discarded.indexOf(older.pictures[i].id) >= 0) continue;
      pictures.push(older.pictures[i]);
      seen[older.pictures[i].id] = true;
    }
    var gone = newer.discarded.concat(older.discarded);
    var discardedList = [];
    for (i = 0; i < gone.length; i++) {
      if (!gone[i] || discarded[gone[i]] || seen[gone[i]]) continue;
      discarded[gone[i]] = true;
      discardedList.push(gone[i]);
    }
    return {
      version: 1,
      updated: newer.updated || older.updated || "",
      pictures: pictures,
      discarded: discardedList
    };
  }

  function newerCurated(a, b) {
    var left = parseCurated(a);
    var right = parseCurated(b);
    if (!left.updated) return right;
    if (!right.updated) return left;
    return right.updated >= left.updated ? right : left;
  }

  function skipIds(state) {
    var skip = {};
    var parsed = parseCurated(state);
    var i;
    for (i = 0; i < parsed.pictures.length; i++) skip[parsed.pictures[i].id] = true;
    for (i = 0; i < parsed.discarded.length; i++) skip[parsed.discarded[i]] = true;
    return skip;
  }

  function filterCandidates(files, state, opts) {
    opts = opts || {};
    var skip = skipIds(state);
    var preferLandscape = opts.landscape !== false;
    var list = [];
    var scenic = [];
    var fallback = [];
    var i;
    for (i = 0; i < (files || []).length; i++) {
      var item = files[i];
      if (!item || skip[item.id]) continue;
      if (preferLandscape && landscapeOk(item.width, item.height)) {
        list.push(item);
        if (item.topic === "landscapes") scenic.push(item);
      } else if (backdropOk(item.width, item.height)) fallback.push(item);
      else if (!preferLandscape && ratioOk(item.width, item.height)) fallback.push(item);
    }
    if (scenic.length) return scenic;
    if (opts.strict) return list;
    return list.length ? list : fallback;
  }

  function keepPicture(state, item) {
    var next = parseCurated(state);
    var record = pictureRecord(item);
    if (!record) return next;
    next.pictures = next.pictures.filter(function (row) { return row.id !== record.id; });
    next.pictures.push(record);
    next.discarded = next.discarded.filter(function (id) { return id !== record.id; });
    next.updated = new Date().toISOString();
    return next;
  }

  function discardPicture(state, id) {
    var next = parseCurated(state);
    var key = String(id || "");
    if (!key) return next;
    next.pictures = next.pictures.filter(function (row) { return row.id !== key; });
    if (next.discarded.indexOf(key) < 0) next.discarded.push(key);
    next.updated = new Date().toISOString();
    return next;
  }

  function removeKept(state, id) {
    return discardPicture(state, id);
  }

  function pickUnseen(list, seen, rng) {
    var shown = seen || {};
    var unseen = [];
    var i;
    for (i = 0; i < (list || []).length; i++) {
      if (!shown[list[i].id]) unseen.push(list[i]);
    }
    var reset = false;
    if (!unseen.length && list && list.length) {
      unseen = list.slice();
      shown = {};
      reset = true;
    }
    var pick = pickFrom(unseen, rng);
    if (pick) shown[pick.id] = true;
    return { photo: pick, seen: shown, reset: reset };
  }

  function curatedCacheCap(count) {
    var n = count | 0;
    if (n < CACHE_CAP) return CACHE_CAP;
    return Math.min(n, 48);
  }

  var api = {
    API: API,
    CACHE_CAP: CACHE_CAP,
    STOCK_TARGET: STOCK_TARGET,
    THUMB_WIDTH: THUMB_WIDTH,
    ROOTS: ROOTS,
    QUALITY_ROOTS: QUALITY_ROOTS,
    CANDIDATE_ROOTS: CANDIDATE_ROOTS,
    CURATED_KEY: CURATED_KEY,
    SHOWN_KEY: SHOWN_KEY,
    SHOWN_ALL_KEY: SHOWN_ALL_KEY,
    combinedPool: combinedPool,
    apiUrl: apiUrl,
    filesQuery: filesQuery,
    subcatsQuery: subcatsQuery,
    stripHtml: stripHtml,
    parseFilePage: parseFilePage,
    parseQuery: parseQuery,
    parseSubcats: parseSubcats,
    creditLine: creditLine,
    pickRoot: pickRoot,
    pickCandidateRoot: pickCandidateRoot,
    pickPrefix: pickPrefix,
    pickFrom: pickFrom,
    pickUnseen: pickUnseen,
    trimCache: trimCache,
    knownIds: knownIds,
    chooseSource: chooseSource,
    isAllowedRoot: isAllowedRoot,
    isAllowedCandidateRoot: isAllowedCandidateRoot,
    isSafeCategory: isSafeCategory,
    isSafeQualityCategory: isSafeQualityCategory,
    cleanTitle: cleanTitle,
    landscapeOk: landscapeOk,
    backdropOk: backdropOk,
    pictureRecord: pictureRecord,
    emptyCurated: emptyCurated,
    parseCurated: parseCurated,
    serializeCurated: serializeCurated,
    mergeCurated: mergeCurated,
    newerCurated: newerCurated,
    skipIds: skipIds,
    filterCandidates: filterCandidates,
    keepPicture: keepPicture,
    discardPicture: discardPicture,
    removeKept: removeKept,
    curatedCacheCap: curatedCacheCap
  };
  root.CrownCommons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
