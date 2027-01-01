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

test("candidate pools include featured pictures and quality images", function () {
  assert(commons.QUALITY_ROOTS.length >= 6, "quality roots");
  assert(commons.isAllowedCandidateRoot("Category:Quality images of landscapes"), "quality landscapes");
  assert(commons.isAllowedCandidateRoot("Category:Featured pictures of birds"), "featured birds");
  assert(!commons.isAllowedCandidateRoot("Category:Quality images of people"), "people stay out");
  assert(commons.isSafeQualityCategory("Category:Quality images of mountains"), "quality subcat");
  assert(!commons.isSafeQualityCategory("Category:Quality images of landscapes by user"), "by-user dropped");
  var cats = commons.parseSubcats({
    query: {
      categorymembers: [
        { title: "Category:Quality images of mountains" },
        { title: "Category:Quality images of landscapes by user" },
        { title: "Category:Featured pictures of mountains" }
      ]
    }
  }, "quality");
  assert(cats.indexOf("Category:Quality images of mountains") >= 0, "quality child kept");
  assert(cats.indexOf("Category:Quality images of landscapes by user") < 0, "by user dropped");
  assert(cats.indexOf("Category:Featured pictures of mountains") < 0, "featured child not mixed into quality parse");
});

test("curation prefers landscape backdrops and hides kept or discarded pictures", function () {
  assert(commons.landscapeOk(1600, 900), "landscape");
  assert(!commons.landscapeOk(900, 1600), "portrait is not landscape");
  assert(commons.backdropOk(1200, 1200), "square still usable");
  var files = [
    { id: "c1", width: 1600, height: 900 },
    { id: "c2", width: 900, height: 1600 },
    { id: "c3", width: 1800, height: 1000 },
    { id: "c4", width: 1400, height: 900 }
  ];
  files[0].topic = "plants";
  files[2].topic = "landscapes";
  files[3].topic = "animals";
  var open = commons.filterCandidates(files, commons.emptyCurated(), { landscape: true });
  assert(open.length === 1 && open[0].id === "c3", "scenic landscapes preferred when present, got " + open.length);
  var strict = commons.filterCandidates([
    { id: "sq", width: 1200, height: 1200, topic: "animals" }
  ], commons.emptyCurated(), { landscape: true, strict: true });
  assert(strict.length === 0, "strict curation skips square close-ups");
  var kept = commons.keepPicture(commons.emptyCurated(), {
    id: "c1",
    title: "Ridge",
    author: "Ada",
    license: "CC BY 4.0",
    pageUrl: "https://commons.wikimedia.org/wiki/File:Ridge.jpg",
    imageUrl: "https://upload.wikimedia.org/wikipedia/commons/1/11/Ridge.jpg",
    width: 1600,
    height: 900
  });
  assert(kept.pictures.length === 1, "keep adds a picture");
  assert(kept.pictures[0].attribution.indexOf("Ada") >= 0, "attribution stored");
  var discarded = commons.discardPicture(kept, "c3");
  var next = commons.filterCandidates(files, discarded, { landscape: true });
  assert(next.length === 1 && next[0].id === "c4", "kept and discarded stay hidden");
  var removed = commons.removeKept(discarded, "c1");
  assert(removed.pictures.length === 0, "review can remove a kept picture");
  assert(removed.discarded.indexOf("c1") >= 0, "removed pictures stay discarded");
});

test("curated list parse, merge, and no-repeat cycle", function () {
  var parsed = commons.parseCurated({
    updated: "2027-01-01T00:00:00.000Z",
    pictures: [
      {
        id: "c9",
        title: "Lake",
        author: "Mo",
        license: "CC BY-SA 4.0",
        pageUrl: "https://commons.wikimedia.org/wiki/File:Lake.jpg",
        imageUrl: "https://upload.wikimedia.org/wikipedia/commons/2/22/Lake.jpg"
      },
      { id: "bad", pageUrl: "https://example.com/x", imageUrl: "https://example.com/x.jpg" }
    ],
    discarded: ["c9", "c8"]
  });
  assert(parsed.pictures.length === 1 && parsed.pictures[0].id === "c9", "keeps a credited commons picture");
  assert(parsed.discarded.indexOf("c8") >= 0 && parsed.discarded.indexOf("c9") < 0, "kept wins over discarded");
  var local = commons.keepPicture(parsed, {
    id: "c10",
    title: "Hill",
    author: "Lin",
    license: "CC BY 4.0",
    pageUrl: "https://commons.wikimedia.org/wiki/File:Hill.jpg",
    imageUrl: "https://upload.wikimedia.org/wikipedia/commons/3/33/Hill.jpg"
  });
  var newer = commons.newerCurated(parsed, local);
  assert(newer.pictures.length === 2, "newer local save wins");
  var seen = {};
  var first = commons.pickUnseen(newer.pictures, seen, function () { return 0; });
  var second = commons.pickUnseen(newer.pictures, first.seen, function () { return 0; });
  assert(first.photo.id !== second.photo.id, "second garden uses the other picture");
  var third = commons.pickUnseen(newer.pictures, second.seen, function () { return 0; });
  assert(third.reset, "repeats only after every picture has been shown");
  var cycle = commons.chooseSource({
    mode: "commons",
    online: true,
    commons: newer.pictures,
    photos: [],
    seen: {},
    curatedCount: 2,
    rng: function () { return 0; }
  });
  assert(cycle.kind === "commons" && cycle.photo, "game picks from the curated cache");
  var empty = commons.chooseSource({
    mode: "commons",
    online: true,
    commons: [],
    photos: [],
    curatedCount: 0
  });
  assert(empty.kind === "none" && empty.fallback, "empty curated list does not wait for a random fetch");
});

test("all-available pictures mix curated and device photos without repeats", function () {
  var curated = [{ id: "c1", title: "Oak" }, { id: "c2", title: "Robin" }];
  var photos = [{ id: 3 }, { id: 4 }];
  var pool = commons.combinedPool(curated, photos);
  assert(pool.length === 4, "combined pool holds curated pictures and device photos");
  var seen = {};
  var ids = [];
  var kinds = {};
  var i;
  for (i = 0; i < 4; i++) {
    var pick = commons.chooseSource({
      mode: "all",
      online: true,
      commons: curated,
      photos: photos,
      curatedCount: 2,
      seen: seen,
      rng: function () { return 0; }
    });
    assert(pick.photo, "combined pick " + i);
    var key = pick.kind + ":" + pick.photo.id;
    assert(ids.indexOf(key) < 0, "repeat before the combined pool was finished: " + key);
    ids.push(key);
    kinds[pick.kind] = true;
    seen = pick.seen;
  }
  assert(kinds.commons && kinds.device, "the mix can show both curated pictures and device photos");
  var again = commons.chooseSource({
    mode: "all",
    online: true,
    commons: curated,
    photos: photos,
    curatedCount: 2,
    seen: seen,
    rng: function () { return 0; }
  });
  assert(again.reset, "repeats only after every picture in the combined pool has been shown");
  var curatedOnly = commons.chooseSource({
    mode: "all",
    online: true,
    commons: curated,
    photos: [],
    curatedCount: 2,
    seen: {},
    rng: function () { return 0; }
  });
  assert(curatedOnly.kind === "commons" && curatedOnly.photo.id === "c1", "no device photos uses the curated set");
  var photosOnly = commons.chooseSource({
    mode: "all",
    online: true,
    commons: [],
    photos: photos,
    curatedCount: 0,
    seen: {},
    rng: function () { return 0.9; }
  });
  assert(photosOnly.kind === "device" && photosOnly.photo.id === 4, "empty curated list uses only device photos");
  var pending = commons.chooseSource({
    mode: "all",
    online: true,
    commons: [],
    photos: [],
    curatedCount: 2
  });
  assert(pending.kind === "pending", "empty phone waits for curated pictures when the list is not empty");
});

test("curate page stays separate from play", function () {
  var html = fs.readFileSync(path.join(__dirname, "..", "curate.html"), "utf8");
  var play = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  var list = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "curated.json"), "utf8"));
  assert(html.indexOf("Keep") >= 0 && html.indexOf("Discard") >= 0, "swipe actions");
  assert(html.indexOf("Add more") >= 0 && html.indexOf("Review") >= 0, "review and add more");
  assert(html.indexOf("Download curated.json") >= 0, "durable save");
  assert(html.indexOf('content="noindex, nofollow"') >= 0, "curate page is not advertised");
  assert(html.indexOf('id="retry-load"') >= 0, "retry control");
  assert(html.indexOf("commons.js?v=12") >= 0, "helper URL skips a stale cached script");
  assert(play.indexOf("curate.html") < 0, "players do not get a curate link");
  assert(Array.isArray(list.pictures) && Array.isArray(list.discarded), "repo ships a curated list file");
  var js = fs.readFileSync(path.join(__dirname, "..", "curate.js"), "utf8");
  var sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  assert(js.indexOf("helperReady") >= 0, "stale helper is detected");
  assert(js.indexOf("AbortController") >= 0 && js.indexOf("FETCH_MS") >= 0, "fetches time out");
  assert(js.indexOf("ROOT_TRIES") >= 0, "empty sources are skipped");
  assert(js.indexOf("registerShell") >= 0, "curate page updates the service worker");
  assert(sw.indexOf("crown-garden-shell-v15") >= 0, "shell cache bumped");
  assert(sw.indexOf("js|html|json") >= 0, "scripts are fetched fresh");
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
