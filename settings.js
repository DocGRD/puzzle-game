/* Crown Garden settings. Saved choices stay on the device.
   Older visits keep their palette, pictures, finale, patterns, and play aids. */
(function (root) {
  "use strict";

  var KEY = "crown-garden-settings";
  var PALETTES = { okabe: true, contrast: true, garden: true, tol: true, night: true };
  var PICTURES = { off: true, pinned: true, random: true, commons: true, all: true };

  function defaults() {
    return { patterns: false, patternsRev: 2, forbidMarks: false, pictureMode: "all", pinnedId: null, palette: "okabe", finale: "fireworks", settingsRev: 3 };
  }

  function paletteId(id) {
    return PALETTES[id] ? id : "okabe";
  }

  function pictureMode(id) {
    return PICTURES[id] ? id : "off";
  }

  function migrate(data) {
    var next = defaults();
    if (!data || typeof data !== "object") return next;
    next.patterns = data.patternsRev === 2 ? data.patterns === true : false;
    next.patternsRev = 2;
    next.forbidMarks = data.forbidMarks === true;
    next.pictureMode = pictureMode(data.pictureMode);
    next.pinnedId = data.pinnedId == null ? null : data.pinnedId;
    next.palette = paletteId(data.palette);
    next.finale = data.finale === "fade" ? "fade" : "fireworks";
    next.settingsRev = 3;
    return next;
  }

  function load(storage) {
    try {
      if (!storage) return defaults();
      var raw = storage.getItem(KEY);
      if (!raw) return defaults();
      return migrate(JSON.parse(raw));
    } catch (e) {
      return defaults();
    }
  }

  function save(storage, settings) {
    try {
      if (!storage) return false;
      storage.setItem(KEY, JSON.stringify(migrate(settings)));
      return true;
    } catch (e) {
      return false;
    }
  }

  root.CrownSettings = {
    KEY: KEY,
    defaults: defaults,
    migrate: migrate,
    load: load,
    save: save
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
