/* Crown Garden free-image helper.
   Pictures come from Wikimedia Commons Featured Picture categories that stay
   on landscapes, animals, plants, and space. The MediaWiki API is called with
   origin=* and no key. Search is not used: category membership is the allowlist. */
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
  var PREFIXES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");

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
    return {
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

  function parseSubcats(json) {
    var members = json && json.query && json.query.categorymembers;
    var list = [];
    var i;
    if (!members) return list;
    for (i = 0; i < members.length; i++) {
      var title = members[i] && members[i].title;
      if (!title || title.indexOf("Category:Featured pictures") !== 0) continue;
      if (BLOCKED_CAT.test(title) || BLOCKED.test(title)) continue;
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
      if (commons.length) return { kind: "commons", photo: pickFrom(commons, spec.rng, spec.avoid), fallback: false };
      if (online) return { kind: "pending", fallback: false };
      if (photos.length) {
        var local = modePinnedOrRandom(photos, spec);
        return { kind: "device", photo: local, fallback: true };
      }
      return { kind: "none", fallback: true };
    }
    return { kind: "none", fallback: false };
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

  function isSafeCategory(title) {
    if (!title || String(title).indexOf("Category:Featured pictures") !== 0) return false;
    if (BLOCKED_CAT.test(title) || BLOCKED.test(title)) return false;
    return true;
  }

  var api = {
    API: API,
    CACHE_CAP: CACHE_CAP,
    STOCK_TARGET: STOCK_TARGET,
    THUMB_WIDTH: THUMB_WIDTH,
    ROOTS: ROOTS,
    apiUrl: apiUrl,
    filesQuery: filesQuery,
    subcatsQuery: subcatsQuery,
    stripHtml: stripHtml,
    parseFilePage: parseFilePage,
    parseQuery: parseQuery,
    parseSubcats: parseSubcats,
    creditLine: creditLine,
    pickRoot: pickRoot,
    pickPrefix: pickPrefix,
    pickFrom: pickFrom,
    trimCache: trimCache,
    knownIds: knownIds,
    chooseSource: chooseSource,
    isAllowedRoot: isAllowedRoot,
    isSafeCategory: isSafeCategory,
    cleanTitle: cleanTitle
  };
  root.CrownCommons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
