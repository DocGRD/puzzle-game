/* Wikimedia Commons selection, parsing, cache, and fallback checks.
   Run from the repo root: node test/commons.test.js */
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var sandbox = {
  console: console,
  Math: Math,
  Array: Array,
  Object: Object,
  String: String,
  encodeURIComponent: encodeURIComponent,
  globalThis: {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "..", "commons.js"), "utf8"),
  sandbox,
  { filename: "commons.js" }
);
var commons = sandbox.CrownCommons;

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

function page(overrides) {
  var base = {
    pageid: 42,
    title: "File:Red Clover 2011 G1.jpg",
    imageinfo: [{
      mime: "image/jpeg",
      width: 3008,
      height: 3472,
      thumbwidth: 1280,
      thumbheight: 1477,
      thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Red_Clover_2011_G1.jpg/1280px-Red_Clover_2011_G1.jpg",
      url: "https://upload.wikimedia.org/wikipedia/commons/1/17/Red_Clover_2011_G1.jpg",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Red_Clover_2011_G1.jpg",
      extmetadata: {
        ObjectName: { value: "Red clover" },
        Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Example">Ada Example</a>' },
        LicenseShortName: { value: "CC BY-SA 4.0" },
        ImageDescription: { value: "A red clover flower in a meadow." }
      }
    }]
  };
  var key;
  overrides = overrides || {};
  for (key in overrides) base[key] = overrides[key];
  if (overrides.imageinfo) base.imageinfo = overrides.imageinfo;
  return base;
}

test("allowlist stays on family-safe featured picture roots", function () {
  assert(commons.ROOTS.length >= 8, "expected several curated roots");
  var topics = {};
  var i;
  for (i = 0; i < commons.ROOTS.length; i++) {
    var root = commons.ROOTS[i];
    assert(commons.isAllowedRoot(root.title), root.title + " should be allowlisted");
    assert(root.title.indexOf("Category:Featured pictures of ") === 0, "roots stay on Featured pictures");
    assert(!/people|nude|war|weapon|military/i.test(root.title), "root is not family-safe: " + root.title);
    topics[root.topic] = true;
  }
  assert(topics.landscapes && topics.animals && topics.plants && topics.space, "covers landscapes, animals, plants, and space");
  assert(!commons.isAllowedRoot("Category:Featured pictures of people"), "people are not a root");
  assert(!commons.isSafeCategory("Category:Featured pictures of nude paintings"), "blocked category");
  assert(commons.isSafeCategory("Category:Featured pictures of mountains"), "landscape subcat stays allowed");
});

test("API URLs use origin=* and never ask for a key", function () {
  var files = commons.filesQuery("Category:Featured pictures of flowers", "R");
  var cats = commons.subcatsQuery("Category:Featured pictures of animals");
  assert(files.indexOf("https://commons.wikimedia.org/w/api.php?") === 0, "commons endpoint");
  assert(files.indexOf("origin=*") >= 0, "CORS origin");
  assert(files.indexOf("generator=categorymembers") >= 0, "category generator");
  assert(files.indexOf("gcmtype=file") >= 0, "files only");
  assert(files.indexOf("iiurlwidth=1280") >= 0, "thumb width");
  assert(files.indexOf("api_key") < 0 && files.indexOf("apikey") < 0, "no api key");
  assert(cats.indexOf("cmtype=subcat") >= 0, "subcategory listing");
  assert(cats.indexOf("origin=*") >= 0, "subcat CORS origin");
});

test("query parsing keeps a credited jpeg and drops unsafe or unusable files", function () {
  var json = {
    query: {
      pages: {
        "42": page(),
        "7": page({
          pageid: 7,
          title: "File:Spin.gif",
          imageinfo: [{
            mime: "image/gif",
            width: 800,
            height: 800,
            thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Spin.gif/800px-Spin.gif",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Spin.gif",
            extmetadata: { LicenseShortName: { value: "CC BY 4.0" }, Artist: { value: "Gif Author" } }
          }]
        }),
        "8": page({
          pageid: 8,
          title: "File:Wide pano.jpg",
          imageinfo: [{
            mime: "image/jpeg",
            width: 12000,
            height: 2000,
            thumbwidth: 1280,
            thumbheight: 213,
            thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Wide.jpg/1280px-Wide.jpg",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Wide_pano.jpg",
            extmetadata: { LicenseShortName: { value: "CC BY 4.0" }, Artist: { value: "Pano" } }
          }]
        }),
        "9": page({
          pageid: 9,
          title: "File:No license.jpg",
          imageinfo: [{
            mime: "image/jpeg",
            width: 1600,
            height: 1200,
            thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Nolicense.jpg/1280px-Nolicense.jpg",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:No_license.jpg",
            extmetadata: { Artist: { value: "Someone" } }
          }]
        }),
        "10": page({
          pageid: 10,
          title: "File:Blocked nude study.jpg",
          imageinfo: [{
            mime: "image/jpeg",
            width: 1600,
            height: 1200,
            thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Blocked.jpg/1280px-Blocked.jpg",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Blocked_nude_study.jpg",
            extmetadata: {
              LicenseShortName: { value: "CC BY 4.0" },
              Artist: { value: "Painter" },
              ImageDescription: { value: "A nude study" }
            }
          }]
        })
      }
    }
  };
  var parsed = commons.parseQuery(json, "plants");
  assert(parsed.length === 1, "only the wholesome jpeg remains, got " + parsed.length);
  assert(parsed[0].id === "c42", "stable commons id");
  assert(parsed[0].title === "Red clover", "display title");
  assert(parsed[0].author === "Ada Example", "html stripped from artist");
  assert(parsed[0].license === "CC BY-SA 4.0", "license");
  assert(parsed[0].pageUrl.indexOf("commons.wikimedia.org/wiki/File:Red_Clover") >= 0, "commons page");
  assert(parsed[0].topic === "plants", "topic kept");
  assert(commons.creditLine(parsed[0]) === "Red clover · Ada Example · CC BY-SA 4.0", "credit line");
});

test("subcategory parsing keeps featured picture children and drops blocked names", function () {
  var json = {
    query: {
      categorymembers: [
        { title: "Category:Featured pictures of mountains" },
        { title: "Category:Featured pictures of people" },
        { title: "Category:Quality images of landscapes" },
        { title: "Category:Featured pictures of birds" }
      ]
    }
  };
  var cats = commons.parseSubcats(json);
  assert(cats.indexOf("Category:Featured pictures of mountains") >= 0, "mountains kept");
  assert(cats.indexOf("Category:Featured pictures of birds") >= 0, "birds kept");
  assert(cats.indexOf("Category:Featured pictures of people") < 0, "people dropped");
  assert(cats.indexOf("Category:Quality images of landscapes") < 0, "non-featured dropped");
});

test("cache trim keeps the small cap and prefers recently used pictures", function () {
  var items = [];
  var i;
  for (i = 1; i <= 10; i++) items.push({ id: "c" + i, created: i, lastUsed: i });
  var trimmed = commons.trimCache(items, commons.CACHE_CAP);
  assert(trimmed.length === 8, "cap");
  assert(trimmed[0].id === "c3", "oldest unused dropped first");
  assert(trimmed[trimmed.length - 1].id === "c10", "newest kept");
  var ids = commons.knownIds(trimmed);
  assert(ids.c10 && !ids.c1, "known id map");
});

test("commons mode uses the cache, then falls back offline", function () {
  var cached = [{ id: "c1", title: "Oak" }, { id: "c2", title: "Robin" }];
  var photos = [{ id: 3 }, { id: 4 }];
  var onlineHit = commons.chooseSource({ mode: "commons", online: true, commons: cached, photos: photos, rng: function () { return 0; } });
  assert(onlineHit.kind === "commons" && onlineHit.photo.id === "c1" && !onlineHit.fallback, "cached commons picture");
  var pending = commons.chooseSource({ mode: "commons", online: true, commons: [], photos: photos });
  assert(pending.kind === "pending" && !pending.fallback, "online empty cache waits for a fetch");
  var offlineCached = commons.chooseSource({ mode: "commons", online: false, commons: cached, photos: photos, rng: function () { return 0.9; } });
  assert(offlineCached.kind === "commons" && offlineCached.photo.id === "c2", "offline serves the commons cache");
  var offlinePhotos = commons.chooseSource({ mode: "commons", online: false, commons: [], photos: photos, rng: function () { return 0; } });
  assert(offlinePhotos.kind === "device" && offlinePhotos.fallback && offlinePhotos.photo.id === 3, "offline empty cache uses device photos");
  var offlineNone = commons.chooseSource({ mode: "commons", online: false, commons: [], photos: [] });
  assert(offlineNone.kind === "none" && offlineNone.fallback, "offline empty cache and no photos stays playable");
  var localRandom = commons.chooseSource({ mode: "random", photos: photos, rng: function () { return 0.9; } });
  assert(localRandom.kind === "device" && localRandom.photo.id === 4, "random from my pictures is unchanged");
  var pinned = commons.chooseSource({ mode: "pinned", photos: photos, pinnedId: 4 });
  assert(pinned.kind === "device" && pinned.photo.id === 4, "pinned picture");
});

test("html stripping and title cleanup stay plain text", function () {
  assert(commons.stripHtml('Photo by <b>Lin</b> &amp; Mo') === "Photo by Lin & Mo", "strip tags");
  assert(commons.cleanTitle("File:Io_highest_resolution_true_color.jpg") === "Io highest resolution true color", "clean file title");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
