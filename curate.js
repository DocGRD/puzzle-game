/* Crown Garden picture curation. Owner-only page: swipe candidates, review
   the kept set, and save curated.json for the repo. */
(function () {
  "use strict";

  var commons = globalThis.CrownCommons;
  if (!commons) return;

  var STORE_KEY = commons.CURATED_KEY;
  var LOCAL_KEY = "crown-garden-curate-work-v1";
  var FILE_LIMIT_NOTE = 8;
  var queue = [];
  var current = null;
  var state = commons.emptyCurated();
  var shipped = commons.emptyCurated();
  var busy = false;
  var fails = 0;
  var dirty = false;
  var view = "swipe";
  var drag = null;
  var seenThisSession = {};

  var photoEl = document.getElementById("photo");
  var cardEl = document.getElementById("card");
  var titleEl = document.getElementById("pic-title");
  var metaEl = document.getElementById("pic-meta");
  var linkEl = document.getElementById("pic-link");
  var statusEl = document.getElementById("status");
  var keptCountEl = document.getElementById("kept-count");
  var swipeView = document.getElementById("swipe-view");
  var reviewView = document.getElementById("review-view");
  var saveView = document.getElementById("save-view");
  var reviewList = document.getElementById("review-list");
  var saveNote = document.getElementById("save-note");
  var stampKeep = document.getElementById("stamp-keep");
  var stampDrop = document.getElementById("stamp-drop");

  function setStatus(text, bad) {
    statusEl.textContent = text || "";
    statusEl.classList.toggle("is-bad", !!bad);
  }

  function storage() {
    try { return localStorage; } catch (e) { return null; }
  }

  function readLocal() {
    var box = storage();
    if (!box) return commons.emptyCurated();
    try {
      var raw = box.getItem(LOCAL_KEY) || box.getItem(STORE_KEY);
      return raw ? commons.parseCurated(JSON.parse(raw)) : commons.emptyCurated();
    } catch (e) {
      return commons.emptyCurated();
    }
  }

  function writeLocal() {
    var box = storage();
    var payload = JSON.stringify(commons.serializeCurated(state));
    if (!box) return;
    try {
      box.setItem(LOCAL_KEY, payload);
      box.setItem(STORE_KEY, payload);
    } catch (e) { /* the visit still keeps the in-memory list */ }
  }

  function markDirty() {
    dirty = true;
    writeLocal();
    paintChrome();
  }

  function fetchJson(url) {
    return fetch(url, { credentials: "omit" }).then(function (res) {
      if (!res.ok) throw new Error("http " + res.status);
      return res.json();
    });
  }

  function loadShipped() {
    return fetch("curated.json", { credentials: "omit", cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("no curated.json");
      return res.json();
    }).then(function (json) {
      shipped = commons.parseCurated(json);
      return shipped;
    }).catch(function () {
      shipped = commons.emptyCurated();
      return shipped;
    });
  }

  function onlineNow() {
    return typeof navigator.onLine !== "boolean" || navigator.onLine;
  }

  function paintChrome() {
    keptCountEl.textContent = state.pictures.length + (state.pictures.length === 1 ? " kept" : " kept");
    document.getElementById("dirty-flag").hidden = !dirty;
    document.getElementById("review-count").textContent = String(state.pictures.length);
  }

  function showView(name) {
    view = name;
    swipeView.hidden = name !== "swipe";
    reviewView.hidden = name !== "review";
    saveView.hidden = name !== "save";
    if (name === "review") {
      setStatus("");
      renderReview();
    }
    if (name === "save") {
      setStatus("");
      renderSave();
    }
    if (name === "swipe") paintCard();
  }

  function paintCard() {
    cardEl.style.transform = "";
    cardEl.style.opacity = "";
    stampKeep.style.opacity = "0";
    stampDrop.style.opacity = "0";
    if (!current) {
      photoEl.removeAttribute("src");
      photoEl.alt = "";
      titleEl.textContent = busy ? "Looking for a picture…" : "No candidate ready";
      metaEl.textContent = onlineNow()
        ? "Keep or discard each picture. Discarded pictures stay hidden."
        : "This phone is offline. Connect to load more candidates.";
      linkEl.hidden = true;
      return;
    }
    photoEl.src = current.imageUrl;
    photoEl.alt = current.title || "Candidate picture";
    titleEl.textContent = current.title || "Picture";
    metaEl.textContent = (current.author || "Unknown author") + " · " + (current.license || "See Commons");
    linkEl.hidden = false;
    linkEl.href = current.pageUrl || "https://commons.wikimedia.org/";
  }

  function unused(files, strict) {
    var skip = commons.skipIds(state);
    var i;
    for (i = 0; i < queue.length; i++) skip[queue[i].id] = true;
    if (current) skip[current.id] = true;
    return commons.filterCandidates(files, { pictures: [], discarded: Object.keys(skip) }, { landscape: true, strict: strict !== false }).filter(function (item) {
      return !skip[item.id] && !seenThisSession[item.id];
    });
  }

  function listCategoryFiles(category, topic, kind, strict) {
    var prefix = commons.pickPrefix();
    return fetchJson(commons.filesQuery(category, prefix)).then(function (json) {
      var files = unused(commons.parseQuery(json, topic), strict);
      if (files.length) return files;
      return fetchJson(commons.filesQuery(category, "")).then(function (again) {
        return unused(commons.parseQuery(again, topic), strict);
      });
    }).then(function (files) {
      if (files.length >= 2) return files;
      return fetchJson(commons.subcatsQuery(category)).then(function (json) {
        var cats = commons.parseSubcats(json, kind);
        if (!cats.length) return files;
        var chosen = cats[(Math.random() * cats.length) | 0];
        return fetchJson(commons.filesQuery(chosen, commons.pickPrefix())).then(function (more) {
          return files.concat(unused(commons.parseQuery(more, topic), strict));
        });
      });
    });
  }

  function fillQueue() {
    if (busy || !onlineNow()) return Promise.resolve();
    if (queue.length >= FILE_LIMIT_NOTE) return Promise.resolve();
    if (fails >= 6) return Promise.resolve();
    busy = true;
    if (!current) paintCard();
    var landscapeRoots = commons.CANDIDATE_ROOTS.filter(function (item) { return item.topic === "landscapes"; });
    var preferScenic = fails < 4;
    var root = preferScenic
      ? landscapeRoots[(Math.random() * landscapeRoots.length) | 0]
      : commons.pickCandidateRoot();
    var kind = root.title.indexOf("Quality images") >= 0 ? "quality" : "featured";
    return listCategoryFiles(root.title, root.topic, kind, preferScenic).then(function (files) {
      var i;
      fails = files.length ? 0 : fails + 1;
      for (i = 0; i < files.length; i++) {
        if (queue.length >= FILE_LIMIT_NOTE) break;
        queue.push(files[i]);
      }
    }).catch(function () {
      fails++;
    }).then(function () {
      busy = false;
      if (!current) nextCard();
      else if (queue.length < 3) fillQueue();
    });
  }

  function nextCard() {
    current = queue.shift() || null;
    if (current) seenThisSession[current.id] = true;
    paintCard();
    paintChrome();
    if (queue.length < 3) fillQueue();
    if (!current && !busy && fails < 6 && onlineNow()) fillQueue();
    if (!current && !onlineNow()) setStatus("Connect to load more pictures.", true);
    else if (!current && fails >= 6) setStatus("Could not load more pictures. Try again in a moment.", true);
    else setStatus(current ? "Swipe right to keep, left to discard." : "Looking for a picture…");
  }

  function decide(keep) {
    if (!current) return;
    if (keep) state = commons.keepPicture(state, current);
    else state = commons.discardPicture(state, current.id);
    markDirty();
    nextCard();
  }

  function renderReview() {
    reviewList.textContent = "";
    if (!state.pictures.length) {
      var empty = document.createElement("p");
      empty.className = "caption";
      empty.textContent = "No pictures kept yet. Go back to swiping and keep the ones that look good behind a garden.";
      reviewList.appendChild(empty);
      return;
    }
    state.pictures.forEach(function (item) {
      var row = document.createElement("article");
      row.className = "kept";
      var img = document.createElement("img");
      img.src = item.imageUrl;
      img.alt = item.title || "";
      var body = document.createElement("div");
      var title = document.createElement("h3");
      title.textContent = item.title || "Picture";
      var meta = document.createElement("p");
      meta.className = "caption";
      meta.textContent = (item.author || "Unknown author") + " · " + (item.license || "See Commons");
      var remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", function () {
        state = commons.removeKept(state, item.id);
        markDirty();
        renderReview();
      });
      body.appendChild(title);
      body.appendChild(meta);
      body.appendChild(remove);
      row.appendChild(img);
      row.appendChild(body);
      reviewList.appendChild(row);
    });
  }

  function fileBlob() {
    var payload = commons.serializeCurated(state);
    payload.updated = new Date().toISOString();
    state.updated = payload.updated;
    return new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
  }

  function downloadFile() {
    var blob = fileBlob();
    writeLocal();
    dirty = false;
    paintChrome();
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "curated.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    saveNote.textContent = "Saved curated.json on this phone. Put that file in the repo so the game and a cleared browser still have the list.";
  }

  function shareFile() {
    var blob = fileBlob();
    writeLocal();
    var file = new File([blob], "curated.json", { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: "Crown Garden curated pictures" }).then(function () {
        dirty = false;
        paintChrome();
        saveNote.textContent = "Shared curated.json. Keep a copy, then put it in the repo.";
      }).catch(function () {
        downloadFile();
      });
      return;
    }
    downloadFile();
  }

  function copyJson() {
    var text = JSON.stringify(commons.serializeCurated(state), null, 2) + "\n";
    writeLocal();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        dirty = false;
        paintChrome();
        saveNote.textContent = "Copied the list. Paste it into curated.json in the repo.";
      }).catch(function () {
        saveNote.textContent = "Could not copy. Use Download instead.";
      });
      return;
    }
    saveNote.textContent = "Copy is not available here. Use Download instead.";
  }

  function importFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = commons.parseCurated(JSON.parse(String(reader.result || "")));
        state = commons.mergeCurated(state, parsed);
        dirty = true;
        writeLocal();
        paintChrome();
        saveNote.textContent = "Imported " + parsed.pictures.length + " kept pictures. Review the set, then save again if you changed anything.";
        showView("review");
      } catch (e) {
        saveNote.textContent = "That file is not a curated list.";
      }
    };
    reader.readAsText(file);
  }

  function renderSave() {
    saveNote.textContent = dirty
      ? "This phone has unsaved changes. Download curated.json so a cleared browser cannot wipe the list."
      : "The list on this phone matches the last save. The game uses curated.json from the repo, or this phone's last save if it is newer.";
  }

  function onPointerDown(event) {
    if (view !== "swipe" || !current) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0 };
    cardEl.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    drag.dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    if (Math.abs(dy) > Math.abs(drag.dx) && Math.abs(drag.dx) < 24) return;
    cardEl.style.transform = "translateX(" + drag.dx + "px) rotate(" + (drag.dx / 28) + "deg)";
    stampKeep.style.opacity = String(Math.max(0, Math.min(1, drag.dx / 90)));
    stampDrop.style.opacity = String(Math.max(0, Math.min(1, -drag.dx / 90)));
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id) return;
    var dx = drag.dx;
    drag = null;
    if (dx > 80) decide(true);
    else if (dx < -80) decide(false);
    else paintCard();
  }

  function boot() {
    var local = readLocal();
    loadShipped().then(function (file) {
      state = commons.newerCurated(file, local);
      if (local.updated && file.updated && local.updated > file.updated) dirty = true;
      else if (local.pictures.length && !file.pictures.length && local.updated) dirty = true;
      writeLocal();
      paintChrome();
      showView("swipe");
      nextCard();
    });
  }

  document.getElementById("keep").addEventListener("click", function () { decide(true); });
  document.getElementById("discard").addEventListener("click", function () { decide(false); });
  document.getElementById("open-review").addEventListener("click", function () { showView("review"); });
  document.getElementById("open-save").addEventListener("click", function () { showView("save"); });
  document.getElementById("back-swipe").addEventListener("click", function () { showView("swipe"); });
  document.getElementById("add-more").addEventListener("click", function () { showView("swipe"); });
  document.getElementById("save-from-review").addEventListener("click", function () { showView("save"); });
  document.getElementById("back-from-save").addEventListener("click", function () { showView("swipe"); });
  document.getElementById("download").addEventListener("click", downloadFile);
  document.getElementById("share").addEventListener("click", shareFile);
  document.getElementById("copy").addEventListener("click", copyJson);
  document.getElementById("import-btn").addEventListener("click", function () {
    document.getElementById("import-file").click();
  });
  document.getElementById("import-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = "";
    importFile(file);
  });
  document.getElementById("retry").addEventListener("click", function () {
    fails = 0;
    fillQueue();
  });
  cardEl.addEventListener("pointerdown", onPointerDown);
  cardEl.addEventListener("pointermove", onPointerMove);
  cardEl.addEventListener("pointerup", onPointerUp);
  cardEl.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", function (event) {
    if (view !== "swipe") return;
    if (event.key === "ArrowRight") decide(true);
    if (event.key === "ArrowLeft") decide(false);
  });
  window.addEventListener("beforeunload", function (event) {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });

  boot();
})();
