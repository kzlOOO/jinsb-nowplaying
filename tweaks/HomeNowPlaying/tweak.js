// HomeNowPlaying (v0.3.1) for jinsb
// Target: iPhone 17 Pro / iOS 27.2.1 (SpringBoard Home Screen dock area)
// Displays live Now Playing metadata, artwork, elapsed/remaining progress bar,
// GPU-driven 6-bar CoreAnimation equalizer, and centered playback controls.
// Compatible with both resident mode (resident.js) and bridge mode (Script.m).

const VERSION = "0.3.1";
const TAG = 0x484E50;          // "HNP" (4738640)
const BTN_PREV_TAG = 0x484E51;
const BTN_TOGGLE_TAG = 0x484E52;
const BTN_NEXT_TAG = 0x484E53;
const EQ_ANIM_KEY = "hnp_eq_bar";

// ---------------- Tunable UI layout & style constants ----------------
const UI = {
  // Card geometry & chrome
  defaultHeight: 180,          // pt (pref range: 148..220)
  minHeight: 148,
  maxHeight: 220,
  defaultSideInset: 12,        // pt (pref range: 6..40)
  minSideInset: 6,
  maxSideInset: 40,
  defaultBottomOffset: 16,     // pt (pref range: 0..100)
  minBottomOffset: 0,
  maxBottomOffset: 100,
  defaultCornerRadius: 28,     // pt (pref range: 16..38, continuous curve)
  minCornerRadius: 16,
  maxCornerRadius: 38,
  borderWidth: 0.75,           // pt (0.5..1.0 subtle rim)
  borderAlphaDark: 0.18,
  borderAlphaLight: 0.16,
  darkScrimAlpha: 0.14,        // subtle smoked-glass darkening over dark blur

  // Inner padding & row spacing
  padX: 18,
  padTop: 18,
  padBottom: 12,
  topToMidGap: 18,
  midToBottomGap: 10,

  // Top row: artwork, title/artist, 6-bar equalizer
  artworkSize: 58,             // pt (56..60 square)
  artworkCornerRadius: 12,
  artworkGap: 14,
  artworkThumbPx: 174,         // @3x thumbnail target for 58pt
  placeholderSymbolSize: 24,
  titleFontSize: 17.5,
  titleFontWeight: 0.4,        // UIFontWeightBold
  titleHeight: 23,
  artistFontSize: 15.5,
  artistFontWeight: 0.0,       // UIFontWeightRegular
  artistHeight: 21,
  titleArtistGap: 3,

  // 6-bar CoreAnimation equalizer (top-right)
  eqBarCount: 6,
  eqBarWidth: 3.0,
  eqBarGap: 2.6,
  eqHeight: 22,
  eqDotHeight: 3.5,            // resting dot height when paused
  eqAlphaPlaying: 0.85,
  eqAlphaPaused: 0.32,
  eqPauseAnimDuration: 0.22,
  eqBarsSpec: [
    { minH: 3.5, maxH: 13.0, restH: 7.0,  duration: 0.46, phase: 0.05 },
    { minH: 4.0, maxH: 19.0, restH: 13.0, duration: 0.58, phase: 0.27 },
    { minH: 4.5, maxH: 22.0, restH: 18.0, duration: 0.41, phase: 0.14 },
    { minH: 4.0, maxH: 17.5, restH: 12.0, duration: 0.63, phase: 0.42 },
    { minH: 4.5, maxH: 20.5, restH: 16.0, duration: 0.49, phase: 0.21 },
    { minH: 3.5, maxH: 12.5, restH: 8.0,  duration: 0.54, phase: 0.36 }
  ],

  // Middle row: elapsed time, capsule progress bar, remaining time (-M:SS)
  timeFontSize: 12.5,
  timeFontWeight: 0.15,
  timeLabelHeight: 18,
  elapsedLabelWidth: 42,
  remainingLabelWidth: 48,     // extra width for leading "-" sign
  timeBarGap: 9,
  progressHeight: 6.0,         // rounded capsule (5..6pt)
  progressTrackAlpha: 0.24,
  progressFillAlpha: 0.90,

  // Bottom row: transport control buttons
  buttonHitWidth: 72,
  buttonHitHeight: 48,
  buttonSpacing: 84,           // center-to-center distance from middle button
  sideIconSize: 27,
  playPauseIconSize: 34,
  buttonSymbolWeight: 7,       // UIImageSymbolWeightBold
  buttonTapAlpha: 0.42
};

const BLUR_STYLES = {
  "Dark Thin": 17,       // UIBlurEffectStyleSystemThinMaterialDark
  "Dark Ultra Thin": 16, // UIBlurEffectStyleSystemUltraThinMaterialDark
  "System Material": 8,  // UIBlurEffectStyleSystemMaterial
  "Light Thin": 12       // UIBlurEffectStyleSystemThinMaterialLight
};

// MediaRemote info dictionary keys
const MR_TITLE = "kMRMediaRemoteNowPlayingInfoTitle";
const MR_ARTIST = "kMRMediaRemoteNowPlayingInfoArtist";
const MR_ALBUM = "kMRMediaRemoteNowPlayingInfoAlbum";
const MR_ARTWORK = "kMRMediaRemoteNowPlayingInfoArtworkData";
const MR_ARTWORK_ID = "kMRMediaRemoteNowPlayingInfoArtworkIdentifier";
const MR_DURATION = "kMRMediaRemoteNowPlayingInfoDuration";
const MR_ELAPSED = "kMRMediaRemoteNowPlayingInfoElapsedTime";
const MR_TIMESTAMP = "kMRMediaRemoteNowPlayingInfoTimestamp";
const MR_RATE = "kMRMediaRemoteNowPlayingInfoPlaybackRate";

// MRCommand constants (all non-zero so resident.js C() accepts them directly)
const MR_CMD_TOGGLE = 2; // kMRTogglePlayPause
const MR_CMD_NEXT = 4;   // kMRNextTrack
const MR_CMD_PREV = 5;   // kMRPreviousTrack

let active = true;
let parentView = null;
let cardView = null;
let blurView = null;
let scrimView = null;
let artworkView = null;
let titleLabel = null;
let artistLabel = null;
let eqContainer = null;
let eqBars = [];
let eqAnimating = false;
let elapsedLabel = null;
let remainingLabel = null;
let progressTrack = null;
let progressFill = null;
let prevButton = null;
let toggleButton = null;
let nextButton = null;

let lastParentBounds = null;
let currentBlurChoice = "";
let lastTrackWidth = 0;

// Event / target / bridge handles
let actionTarget = null;
let observersRegistered = false;
let hooksInstalled = false;
let bridgeBtnHookInstalled = false;
let darwinStops = [];
let displayOff = false;

// MediaRemote C API bridge (available in resident mode via __jinsb.tools)
let mrTools = null;
let mrHasGetInfo = false;
let mrHasSendCmd = false;
let mrMainQueue = 0n;
let mrCallbackBlock = null;
let mrInFlight = false;
let mrLastRequestMs = 0;
let mrRequestMode = "fallback"; // "fallback" | "supplement"

// Power-saving timers
let progressTimerStop = null;
let refreshDebouncePending = false;
let heartbeatCounter = 0;

// Cached media state
const mediaState = {
  api: "none",
  hasTrack: false,
  isPlaying: false,
  title: "",
  artist: "",
  duration: 0,
  elapsedBase: 0,
  timestampSec: 0,
  playbackRate: 0,
  hasArtwork: false,
  artworkBytes: 0,
  artworkKey: ""
};
let lastLoggedSignature = "";
let lastRenderedArtworkKey = "";
let lastRenderedPlaying = null;
let lastRenderedElapsedText = "";
let lastRenderedRemainingText = "";
let lastRenderedFillWidth = -1;

// ---------------- Safe ObjC / UIKit helpers ----------------
function safe(label, fn, fallback) {
  try {
    return fn();
  } catch (e) {
    log("ERR [" + label + "]: " + e);
    return fallback;
  }
}

function safeClass(name) {
  try {
    return cls(name) || null;
  } catch (e) {
    log("ERR [cls:" + name + "]: " + e);
    return null;
  }
}

function canCall(obj, sel) {
  if (!obj) return false;
  try {
    return !!obj.call("respondsToSelector:", sel);
  } catch (e) {
    return false;
  }
}

function safeCall(obj, sel, ...args) {
  if (!obj) return null;
  try {
    if (!obj.call("respondsToSelector:", sel)) return null;
    return obj.call(sel, ...args);
  } catch (e) {
    log("ERR [" + sel + "]: " + e);
    return null;
  }
}

function safeAllocInit(className, initSel, ...args) {
  const K = safeClass(className);
  if (!K) {
    log("WARN: class not available: " + className);
    return null;
  }
  try {
    if (!K.call("respondsToSelector:", "alloc")) {
      log("WARN: " + className + " does not respond to +alloc");
      return null;
    }
    if (K.call("respondsToSelector:", "instancesRespondToSelector:") &&
        !K.call("instancesRespondToSelector:", initSel)) {
      log("WARN: " + className + " instances do not respond to " + initSel);
      return null;
    }
    const raw = K.call("alloc");
    if (!raw) return null;
    return raw.call(initSel, ...args);
  } catch (e) {
    log("ERR [allocInit:" + className + " " + initSel + "]: " + e);
    return null;
  }
}

function classNameOf(obj) {
  if (!obj) return "<null>";
  try {
    const c = obj.call("class");
    return c ? String(c) : "<unknown>";
  } catch (e) {
    return "<error:" + e + ">";
  }
}

function isKindOf(obj, className) {
  if (!obj) return false;
  const K = safeClass(className);
  if (!K) return false;
  return !!safeCall(obj, "isKindOfClass:", K);
}

function isValidRect(r) {
  return Array.isArray(r) && r.length === 4 &&
    r.every(v => typeof v === "number" && Number.isFinite(v));
}

function sameRect(a, b) {
  if (!isValidRect(a) || !isValidRect(b)) return false;
  return Math.abs(a[0] - b[0]) < 0.5 &&
    Math.abs(a[1] - b[1]) < 0.5 &&
    Math.abs(a[2] - b[2]) < 0.5 &&
    Math.abs(a[3] - b[3]) < 0.5;
}

function prefNumber(key, min, max, fallback) {
  return safe("pref:" + key, () => {
    const raw = pref(key);
    if (raw === null || raw === undefined || raw === "") return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }, fallback);
}

function prefBlurChoice() {
  return safe("pref:blurStyle", () => {
    const raw = pref("blurStyle");
    return (typeof raw === "string" && raw in BLUR_STYLES) ? raw : "Dark Thin";
  }, "Dark Thin");
}

function prefCornerRadius(cardH) {
  const configured = prefNumber("cornerRadius", UI.minCornerRadius, UI.maxCornerRadius, UI.defaultCornerRadius);
  return Math.min(configured, Math.floor(cardH / 2));
}

function dictGet(dict, key) {
  if (!dict) return null;
  try {
    if (canCall(dict, "objectForKey:")) {
      const v = dict.call("objectForKey:", key);
      return v === undefined ? null : v;
    }
  } catch (e) {}
  try {
    if (typeof dict === "object" && key in dict) {
      const v = dict[key];
      return v === undefined ? null : v;
    }
  } catch (e) {}
  return null;
}

function toSafeString(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    if (canCall(v, "UTF8String") || canCall(v, "description")) {
      const s = String(v);
      return s === "null" || s === "undefined" ? "" : s;
    }
  } catch (e) {}
  return "";
}

function toSafeNumber(v, fallback) {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  try {
    if (canCall(v, "doubleValue")) {
      const n = Number(v.call("doubleValue"));
      return Number.isFinite(n) ? n : fallback;
    }
  } catch (e) {}
  return fallback;
}

function toTimestampSec(v) {
  if (!v) return 0;
  if (v instanceof Date) {
    const ms = v.getTime();
    return Number.isFinite(ms) ? ms / 1000 : 0;
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    return v > 1e12 ? v / 1000 : v;
  }
  try {
    if (canCall(v, "timeIntervalSince1970")) {
      const s = Number(v.call("timeIntervalSince1970"));
      return Number.isFinite(s) ? s : 0;
    }
  } catch (e) {}
  return 0;
}

function formatTime(sec) {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "--:--";
  const whole = Math.floor(sec);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = s < 10 ? "0" + s : String(s);
  if (h > 0) {
    const mm = m < 10 ? "0" + m : String(m);
    return h + ":" + mm + ":" + ss;
  }
  return m + ":" + ss;
}

// ---------------- Visibility & power-saving helpers ----------------
function isHomeScreenVisible() {
  if (!active || displayOff || !cardView || !parentView) return false;
  return safe("visibility", () => {
    if (safeCall(cardView, "isHidden")) return false;
    const isWin = isKindOf(parentView, "UIWindow");
    const win = isWin ? parentView : safeCall(parentView, "window");
    if (!win) return false;
    if (safeCall(parentView, "isHidden") || safeCall(win, "isHidden")) return false;

    const pAlpha = safeCall(parentView, "alpha");
    if (typeof pAlpha === "number" && pAlpha <= 0.01) return false;
    const wAlpha = safeCall(win, "alpha");
    if (typeof wAlpha === "number" && wAlpha <= 0.01) return false;

    const BL = safeClass("SBBacklightController");
    if (BL) {
      const bl = safeCall(BL, "sharedInstanceIfExists");
      if (bl && canCall(bl, "screenIsOn") && !safeCall(bl, "screenIsOn")) return false;
    }
    const LSM = safeClass("SBLockScreenManager");
    if (LSM) {
      const lsm = safeCall(LSM, "sharedInstanceIfExists");
      if (lsm && canCall(lsm, "isUILocked") && safeCall(lsm, "isUILocked")) return false;
    }
    const UIApp = safeClass("UIApplication");
    if (UIApp) {
      const app = safeCall(UIApp, "sharedApplication");
      if (app && canCall(app, "_accessibilityFrontMostApplication")) {
        const front = safeCall(app, "_accessibilityFrontMostApplication");
        if (front) return false;
      }
    }
    return true;
  }, false);
}

function stopProgressTimer() {
  if (progressTimerStop) {
    safe("stopProgressTimer", () => progressTimerStop());
    progressTimerStop = null;
  }
}

function syncProgressTimerState() {
  const visible = isHomeScreenVisible();
  const shouldTick = active &&
    mediaState.hasTrack &&
    mediaState.isPlaying &&
    mediaState.duration > 0 &&
    visible;

  if (shouldTick && !progressTimerStop) {
    progressTimerStop = every(1, () => {
      if (!active || !mediaState.isPlaying || !isHomeScreenVisible()) {
        stopProgressTimer();
        syncEqualizerState(false);
        return;
      }
      renderProgressOnly();
    });
  } else if (!shouldTick && progressTimerStop) {
    stopProgressTimer();
  }

  syncEqualizerState(active && mediaState.isPlaying && visible);
}

// ---------------- MediaRemote C bridge setup (resident mode) ----------------
function initMediaRemoteBridge() {
  safe("initMediaRemote", () => {
    if (typeof __jinsb === "undefined" || !__jinsb || !__jinsb.tools) return;
    const tools = __jinsb.tools;
    if (typeof tools.C !== "function" || typeof tools.F !== "function") return;
    mrTools = tools;

    let hasGet = false;
    let hasCmd = false;
    try { hasGet = !!tools.F("MRMediaRemoteGetNowPlayingInfo"); } catch (e) {}
    try { hasCmd = !!tools.F("MRMediaRemoteSendCommand"); } catch (e) {}
    if (!hasGet && !hasCmd && typeof tools.mem === "function") {
      try {
        tools.C("dlopen", tools.mem("/System/Library/PrivateFrameworks/MediaRemote.framework/MediaRemote"), 2n);
        try { hasGet = !!tools.F("MRMediaRemoteGetNowPlayingInfo"); } catch (e) {}
        try { hasCmd = !!tools.F("MRMediaRemoteSendCommand"); } catch (e) {}
      } catch (e) {}
    }

    mrHasSendCmd = hasCmd;
    if (hasGet && typeof tools.block === "function") {
      try {
        mrMainQueue = tools.F("_dispatch_main_q");
        if (mrMainQueue) {
          mrCallbackBlock = tools.block(rawInfo => {
            mrInFlight = false;
            const mode = mrRequestMode;
            if (!active) return undefined;
            safe("mrCallback", () => {
              const info = (rawInfo && typeof tools.wrap === "function") ? tools.wrap(rawInfo) : rawInfo;
              if (mode === "supplement" && !infoHasAnyData(info)) return;
              const apiLabel = mode === "supplement" ? "SBMediaController+MediaRemote" : "MediaRemote";
              applyMediaInfo(info, apiLabel, null);
            });
            return undefined;
          }, "@");
          mrHasGetInfo = !!(mrCallbackBlock && mrCallbackBlock.p);
        }
      } catch (e) {
        log("WARN: MediaRemote block init failed: " + e);
      }
    }
  });
}

function getMediaController() {
  const MC = safeClass("SBMediaController");
  if (!MC) return null;
  return safeCall(MC, "sharedInstance") || safeCall(MC, "sharedInstanceIfExists");
}

function infoHasAnyData(info) {
  if (!info) return false;
  if (toSafeString(dictGet(info, MR_TITLE)).trim()) return true;
  if (toSafeString(dictGet(info, MR_ARTIST)).trim()) return true;
  if (toSafeNumber(dictGet(info, MR_DURATION), 0) > 0) return true;
  const artData = dictGet(info, MR_ARTWORK);
  if (artData && canCall(artData, "length") && toSafeNumber(safeCall(artData, "length"), 0) > 0) return true;
  return false;
}

function requestMediaRemoteInfo(mode) {
  if (!mrHasGetInfo || !mrTools || !mrMainQueue || !mrCallbackBlock || !mrCallbackBlock.p) return false;
  const now = Date.now();
  if (mrInFlight && (now - mrLastRequestMs) < 3000) return true;
  mrInFlight = true;
  mrLastRequestMs = now;
  mrRequestMode = mode || "fallback";
  return safe("MRGetNowPlayingInfo", () => {
    mrTools.C("MRMediaRemoteGetNowPlayingInfo", mrMainQueue, mrCallbackBlock.p);
    return true;
  }, false);
}

// ---------------- Media info extraction & state update ----------------
function computeLiveElapsed() {
  if (!mediaState.hasTrack) return 0;
  let elapsed = mediaState.elapsedBase;
  if (mediaState.isPlaying && mediaState.timestampSec > 0) {
    const rate = mediaState.playbackRate > 0 ? mediaState.playbackRate : 1;
    const delta = Math.max(0, Date.now() / 1000 - mediaState.timestampSec);
    elapsed = mediaState.elapsedBase + delta * rate;
  }
  if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
  if (mediaState.duration > 0 && elapsed > mediaState.duration) elapsed = mediaState.duration;
  return elapsed;
}

function applyMediaInfo(info, apiName, mcHint) {
  safe("applyMediaInfo", () => {
    const title = toSafeString(dictGet(info, MR_TITLE)).trim();
    let artist = toSafeString(dictGet(info, MR_ARTIST)).trim();
    if (!artist) artist = toSafeString(dictGet(info, MR_ALBUM)).trim();

    const duration = Math.max(0, toSafeNumber(dictGet(info, MR_DURATION), 0));
    const elapsedRaw = Math.max(0, toSafeNumber(dictGet(info, MR_ELAPSED), 0));
    const timestampSec = toTimestampSec(dictGet(info, MR_TIMESTAMP));
    const rateRaw = toSafeNumber(dictGet(info, MR_RATE), NaN);

    const artData = dictGet(info, MR_ARTWORK);
    let artBytes = 0;
    if (artData && canCall(artData, "length")) {
      const len = toSafeNumber(safeCall(artData, "length"), 0);
      if (len > 0 && len < 20 * 1024 * 1024) artBytes = len;
    }
    const artId = toSafeString(dictGet(info, MR_ARTWORK_ID));
    const artKey = artBytes > 0 ? (artId || (title + "|" + artist + "|" + artBytes)) : "";

    let playing = false;
    if (mcHint && typeof mcHint.isPlaying === "boolean") {
      playing = mcHint.isPlaying;
    } else if (Number.isFinite(rateRaw)) {
      playing = rateRaw > 0.01;
    } else {
      const mcNow = getMediaController();
      if (mcNow && canCall(mcNow, "isPlaying")) {
        playing = !!safeCall(mcNow, "isPlaying");
      }
    }

    const hasTrack = !!(title || artist || artBytes > 0 || duration > 0 || (mcHint && mcHint.hasTrack));
    const effectiveRate = Number.isFinite(rateRaw) ? rateRaw : (playing ? 1 : 0);

    mediaState.api = apiName;
    mediaState.hasTrack = hasTrack;
    mediaState.isPlaying = hasTrack && playing;
    mediaState.title = title;
    mediaState.artist = artist;
    mediaState.duration = duration;
    mediaState.elapsedBase = elapsedRaw;
    mediaState.timestampSec = timestampSec > 0 ? timestampSec : (Date.now() / 1000);
    mediaState.playbackRate = effectiveRate;
    mediaState.hasArtwork = artBytes > 0;
    mediaState.artworkBytes = artBytes;
    mediaState.artworkKey = artKey;

    const sig = [
      apiName,
      hasTrack ? (mediaState.isPlaying ? "playing" : "paused") : "idle",
      title,
      artist,
      Math.round(duration),
      artKey
    ].join("|");

    if (sig !== lastLoggedSignature) {
      lastLoggedSignature = sig;
      if (hasTrack) {
        const liveEl = computeLiveElapsed();
        const rem = duration > 0 ? Math.max(0, Math.round(duration) - Math.floor(liveEl)) : -1;
        log("Media update [api=" + apiName + "]: state=" + (mediaState.isPlaying ? "playing" : "paused") +
          " title=" + JSON.stringify(title || "(none)") +
          " artist=" + JSON.stringify(artist || "(none)") +
          " artwork=" + (artBytes > 0 ? "yes(" + artBytes + "B)" : "no") +
          " elapsed=" + formatTime(liveEl) +
          " remaining=" + (rem >= 0 ? "-" + formatTime(rem) : "--:--") +
          " duration=" + formatTime(duration));
      } else {
        log("Media update [api=" + apiName + "]: state=idle (no active track)");
      }
    }

    renderMediaState(artBytes > 0 ? artData : null);
    syncProgressTimerState();
  });
}

function refreshMedia(reason, allowFallbackMR) {
  safe("refreshMedia:" + reason, () => {
    if (!active) return;

    const mc = getMediaController();
    let sbUsed = false;
    let sbGotData = false;
    let sbInfo = null;
    let sbHint = null;

    if (mc) {
      const hasTrackVal = canCall(mc, "hasTrack") ? !!safeCall(mc, "hasTrack") : null;
      const isPlayingVal = canCall(mc, "isPlaying") ? !!safeCall(mc, "isPlaying") : null;
      sbHint = { hasTrack: !!hasTrackVal, isPlaying: isPlayingVal };

      if (canCall(mc, "_nowPlayingInfo")) {
        sbInfo = safeCall(mc, "_nowPlayingInfo");
        sbUsed = true;
      }

      if (sbInfo) {
        const t = toSafeString(dictGet(sbInfo, MR_TITLE)).trim();
        const a = toSafeString(dictGet(sbInfo, MR_ARTIST)).trim();
        const d = toSafeNumber(dictGet(sbInfo, MR_DURATION), 0);
        sbGotData = !!(t || a || d > 0);
      }

      if (sbUsed && (sbGotData || !mrHasGetInfo || !allowFallbackMR)) {
        applyMediaInfo(sbInfo, "SBMediaController", sbHint);
        if (allowFallbackMR && mrHasGetInfo && sbHint.hasTrack && (!mediaState.title || !mediaState.hasArtwork)) {
          requestMediaRemoteInfo("supplement");
        }
        return;
      }
    }

    if (mrHasGetInfo && requestMediaRemoteInfo("fallback")) {
      return;
    }

    applyMediaInfo(null, mc ? "SBMediaController" : "none", sbHint);
  });
}

function scheduleMediaRefresh(delaySec, reason) {
  if (!active || refreshDebouncePending) return;
  refreshDebouncePending = true;
  after(delaySec, () => {
    refreshDebouncePending = false;
    if (active) refreshMedia(reason, true);
  });
}

// ---------------- Playback control commands ----------------
function flashButton(btn) {
  if (!btn) return;
  safeCall(btn, "setAlpha:", UI.buttonTapAlpha);
  after(0.12, () => {
    if (btn) safeCall(btn, "setAlpha:", 1.0);
  });
}

function sendPlaybackCommand(action) {
  safe("cmd:" + action, () => {
    if (!active) return;

    if (action === "prev") flashButton(prevButton);
    else if (action === "toggle") flashButton(toggleButton);
    else if (action === "next") flashButton(nextButton);

    const mc = getMediaController();
    let handledBy = "";

    if (mc) {
      if (action === "toggle") {
        if (canCall(mc, "togglePlayPauseForEventSource:")) {
          safeCall(mc, "togglePlayPauseForEventSource:", 0);
          handledBy = "SBMediaController(togglePlayPauseForEventSource:)";
        } else if (canCall(mc, "togglePlayPause")) {
          safeCall(mc, "togglePlayPause");
          handledBy = "SBMediaController(togglePlayPause)";
        }
      } else if (action === "next") {
        if (canCall(mc, "changeTrack:eventSource:")) {
          safeCall(mc, "changeTrack:eventSource:", 1, 0);
          handledBy = "SBMediaController(changeTrack:eventSource: +1)";
        } else if (canCall(mc, "changeTrack:")) {
          safeCall(mc, "changeTrack:", 1);
          handledBy = "SBMediaController(changeTrack: +1)";
        }
      } else if (action === "prev") {
        if (canCall(mc, "changeTrack:eventSource:")) {
          safeCall(mc, "changeTrack:eventSource:", -1, 0);
          handledBy = "SBMediaController(changeTrack:eventSource: -1)";
        } else if (canCall(mc, "changeTrack:")) {
          safeCall(mc, "changeTrack:", -1);
          handledBy = "SBMediaController(changeTrack: -1)";
        }
      }
    }

    if (!handledBy && mrHasSendCmd && mrTools) {
      const cmdCode = action === "prev" ? MR_CMD_PREV : action === "next" ? MR_CMD_NEXT : MR_CMD_TOGGLE;
      const res = mrTools.C("MRMediaRemoteSendCommand", BigInt(cmdCode), 0n);
      handledBy = "MediaRemote(MRMediaRemoteSendCommand:" + cmdCode + " -> " + Number(res & 0xffn) + ")";
    }

    if (handledBy) {
      log("Control [" + action + "] executed via " + handledBy);
    } else {
      log("WARN: Control [" + action + "] had no available API");
    }

    after(0.25, () => { if (active) refreshMedia("cmd-fast-" + action, true); });
    after(0.9, () => { if (active) refreshMedia("cmd-settle-" + action, true); });
  });
}

// ---------------- Action target & notifications ----------------
function ensureActionTarget() {
  if (actionTarget) return actionTarget;
  if (typeof newClass === "function") {
    safe("newClassTarget", () => {
      const TargetCls = newClass("JinsbHomeNowPlayingTarget", "NSObject", {
        "hnp_prev:": ["v24@0:8@16", () => sendPlaybackCommand("prev")],
        "hnp_toggle:": ["v24@0:8@16", () => sendPlaybackCommand("toggle")],
        "hnp_next:": ["v24@0:8@16", () => sendPlaybackCommand("next")],
        "hnp_mediaChanged:": ["v24@0:8@16", () => scheduleMediaRefresh(0.15, "notif")]
      });
      if (TargetCls && canCall(TargetCls, "alloc")) {
        const inst = TargetCls.call("alloc");
        if (inst) actionTarget = inst.call("init");
      }
    });
  }
  return actionTarget;
}

function wireButton(btn, actionName, tag) {
  if (!btn) return;
  safeCall(btn, "setTag:", tag);
  const target = ensureActionTarget();
  if (target) {
    const sel = actionName === "prev" ? "hnp_prev:" : actionName === "next" ? "hnp_next:" : "hnp_toggle:";
    safeCall(btn, "addTarget:action:forControlEvents:", target, sel, 64); // TouchUpInside
  } else {
    safeCall(btn, "addTarget:action:forControlEvents:", btn, "isHidden", 64);
    if (!bridgeBtnHookInstalled && typeof hook === "function") {
      bridgeBtnHookInstalled = true;
      safe("hookUIButton", () => {
        hook("UIButton", "sendAction:to:forEvent:", (self, orig, action, targetObj, event) => {
          if (active && self) {
            const t = safeCall(self, "tag");
            if (t === BTN_PREV_TAG) { sendPlaybackCommand("prev"); return; }
            if (t === BTN_TOGGLE_TAG) { sendPlaybackCommand("toggle"); return; }
            if (t === BTN_NEXT_TAG) { sendPlaybackCommand("next"); return; }
          }
          orig();
        });
      });
    }
  }
}

function registerObserversAndHooks() {
  const target = ensureActionTarget();
  if (target && !observersRegistered) {
    safe("registerNotifications", () => {
      const NC = safeClass("NSNotificationCenter");
      const nc = NC ? safeCall(NC, "defaultCenter") : null;
      if (!nc) return;
      const names = [
        "SBMediaNowPlayingChangedNotification",
        "kMRMediaRemoteNowPlayingInfoDidChangeNotification",
        "kMRMediaRemoteNowPlayingApplicationIsPlayingDidChangeNotification"
      ];
      for (const n of names) {
        safeCall(nc, "addObserver:selector:name:object:", target, "hnp_mediaChanged:", n, null);
      }
      observersRegistered = true;
      log("Registered NSNotificationCenter observers (" + names.length + ")");
    });
  }

  if (!hooksInstalled && typeof hook === "function") {
    hooksInstalled = true;
    const hooked = [];
    const tryHook = (clsName, sel, fn) => {
      safe("hook:" + clsName + "." + sel, () => {
        if (!safeClass(clsName)) return;
        if (hook(clsName, sel, fn)) hooked.push(clsName + "." + sel);
      });
    };

    tryHook("SBMediaController", "_mediaRemoteNowPlayingInfoDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-info-change");
    });
    tryHook("SBMediaController", "_mediaRemoteNowPlayingApplicationIsPlayingDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-play-change");
    });
    tryHook("SBRootFolderController", "viewDidAppear:", (self, orig) => {
      orig();
      if (active) {
        displayOff = false;
        scheduleMediaRefresh(0.1, "home-appear");
      }
    });
    tryHook("SBRootFolderController", "viewDidDisappear:", (self, orig) => {
      orig();
      stopProgressTimer();
      syncEqualizerState(false);
    });

    if (hooked.length) {
      log("Installed hooks: " + hooked.join(", "));
    }
  }

  if (!darwinStops.length && typeof onPost === "function") {
    safe("onPost", () => {
      darwinStops.push(onPost("com.apple.springboard.lockstate", () => {
        if (!active) return;
        after(0.2, () => {
          if (!active) return;
          if (isHomeScreenVisible()) {
            displayOff = false;
            refreshMedia("unlock", true);
          } else {
            stopProgressTimer();
            syncEqualizerState(false);
          }
        });
      }));
      darwinStops.push(onPost("com.apple.iokit.hid.displayStatus", () => {
        if (!active) return;
        after(0.2, () => {
          if (!active) return;
          const visible = isHomeScreenVisible();
          displayOff = !visible;
          if (visible) refreshMedia("display-on", true);
          else {
            stopProgressTimer();
            syncEqualizerState(false);
          }
        });
      }));
    });
  }
}

function unregisterObservers() {
  if (observersRegistered && actionTarget) {
    safe("unregisterNotifications", () => {
      const NC = safeClass("NSNotificationCenter");
      const nc = NC ? safeCall(NC, "defaultCenter") : null;
      if (nc) safeCall(nc, "removeObserver:", actionTarget);
    });
    observersRegistered = false;
  }
}

// ---------------- Parent view discovery ----------------
function findParentView() {
  const candidates = [
    { name: "SBRootFolderView", minH: 200 },
    { name: "SBHomeScreenView", minH: 200 },
    { name: "SBDockView", minH: 44 },
    { name: "SBFloatingDockView", minH: 44 },
    { name: "SBHomeScreenWindow", minH: 200 }
  ];

  const seen = [];
  for (const cand of candidates) {
    if (!safeClass(cand.name)) continue;
    let list = null;
    try {
      list = views(cand.name);
    } catch (e) {
      log("ERR [views:" + cand.name + "]: " + e);
      continue;
    }
    if (!Array.isArray(list) || !list.length) continue;
    seen.push(cand.name + "(" + list.length + ")");

    let best = null;
    let bestScore = -1;
    for (const v of list) {
      if (!v) continue;
      const isWin = isKindOf(v, "UIWindow");
      const win = safeCall(v, "window");
      if (!win && !isWin) continue;

      const b = safeCall(v, "bounds");
      if (!isValidRect(b) || b[2] < 200 || b[3] < cand.minH) continue;

      const hidden = !!safeCall(v, "isHidden");
      const alpha = safeCall(v, "alpha");
      const visible = !hidden && (typeof alpha !== "number" || alpha > 0.01);
      const score = (visible ? 1000 : 0) + (b[2] * b[3] / 1e6);
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }

    if (best) {
      return {
        view: best,
        matchedClass: cand.name,
        actualClass: classNameOf(best)
      };
    }
  }

  log("FAIL: no suitable parent view found (seen: " + (seen.length ? seen.join(", ") : "none") + ")");
  return null;
}

// ---------------- Styling & symbol helpers ----------------
function isLightStyle(choice) {
  return choice === "Light Thin";
}

function isDarkStyle(choice) {
  return choice === "Dark Thin" || choice === "Dark Ultra Thin";
}

function makeColor(choice, role) {
  const UIColor = safeClass("UIColor");
  if (!UIColor) return null;
  const light = isLightStyle(choice);

  if (role === "primary") {
    if (choice === "System Material") return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.05 : 1.0, 0.96);
  }
  if (role === "secondary") {
    if (choice === "System Material") return safeCall(UIColor, "secondaryLabelColor") || safeCall(UIColor, "colorWithWhite:alpha:", 1.0, 0.62);
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.0 : 1.0, 0.62);
  }
  if (role === "time") {
    if (choice === "System Material") return safeCall(UIColor, "secondaryLabelColor") || safeCall(UIColor, "colorWithWhite:alpha:", 1.0, 0.60);
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.0 : 1.0, 0.60);
  }
  if (role === "track") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.0 : 1.0, UI.progressTrackAlpha);
  }
  if (role === "fill") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.05 : 1.0, UI.progressFillAlpha);
  }
  if (role === "artPlaceholderBg") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 0.22, light ? 0.14 : 0.85);
  }
  if (role === "artPlaceholderIcon") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.2 : 1.0, 0.55);
  }
  if (role === "waveform") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 1.0, 0.92);
  }
  if (role === "border") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.0 : 1.0, light ? UI.borderAlphaLight : UI.borderAlphaDark);
  }
  if (role === "scrim") {
    return isDarkStyle(choice)
      ? safeCall(UIColor, "colorWithWhite:alpha:", 0.0, UI.darkScrimAlpha)
      : safeCall(UIColor, "clearColor");
  }
  return safeCall(UIColor, "clearColor");
}

function makeBlurEffect(choice) {
  const UIBlurEffect = safeClass("UIBlurEffect");
  if (!UIBlurEffect) return null;
  const primary = BLUR_STYLES[choice] !== undefined ? BLUR_STYLES[choice] : 17;
  for (const style of [primary, 8, 2, 1]) {
    const eff = safeCall(UIBlurEffect, "effectWithStyle:", style);
    if (eff) return eff;
  }
  return null;
}

function makeSymbolImage(symbolName, pointSize, weight) {
  const UIImage = safeClass("UIImage");
  if (!UIImage) return null;
  const Config = safeClass("UIImageSymbolConfiguration");
  let img = null;
  if (Config) {
    const cfg = safeCall(Config, "configurationWithPointSize:weight:", pointSize, weight) ||
      safeCall(Config, "configurationWithPointSize:", pointSize);
    if (cfg && canCall(UIImage, "systemImageNamed:withConfiguration:")) {
      img = safeCall(UIImage, "systemImageNamed:withConfiguration:", symbolName, cfg);
    }
  }
  if (!img && canCall(UIImage, "systemImageNamed:")) {
    img = safeCall(UIImage, "systemImageNamed:", symbolName);
  }
  if (img && canCall(img, "imageWithRenderingMode:")) {
    img = safeCall(img, "imageWithRenderingMode:", 2) || img; // AlwaysTemplate
  }
  return img;
}

function setButtonSymbol(btn, symbolName, pointSize, fallbackTitle, tintColor) {
  if (!btn) return;
  const img = makeSymbolImage(symbolName, pointSize, UI.buttonSymbolWeight);
  if (img) {
    safeCall(btn, "setImage:forState:", img, 0);
    safeCall(btn, "setTitle:forState:", "", 0);
    if (tintColor) safeCall(btn, "setTintColor:", tintColor);
  } else {
    safeCall(btn, "setImage:forState:", null, 0);
    safeCall(btn, "setTitle:forState:", fallbackTitle, 0);
    if (tintColor) safeCall(btn, "setTitleColor:forState:", tintColor, 0);
  }
}

// ---------------- 6-bar GPU CoreAnimation equalizer ----------------
function equalizerWidth() {
  return Math.ceil(UI.eqBarCount * UI.eqBarWidth + (UI.eqBarCount - 1) * UI.eqBarGap);
}

function makeNSNumber(val) {
  const NSN = safeClass("NSNumber");
  if (NSN) {
    const num = safeCall(NSN, "numberWithDouble:", val);
    if (num) return num;
  }
  return val;
}

function setEqBarsResting(useStaticHeights, animate) {
  if (!eqBars.length) return;
  safe("eqResting", () => {
    const UIV = animate ? safeClass("UIView") : null;
    const canUIAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canUIAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.eqPauseAnimDuration);
    }
    const cy = UI.eqHeight / 2;
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      if (!bar) continue;
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const h = useStaticHeights ? spec.restH : UI.eqDotHeight;
      const cx = i * (UI.eqBarWidth + UI.eqBarGap) + UI.eqBarWidth / 2;
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, h]);
      safeCall(bar, "setCenter:", [cx, cy]);
    }
    if (eqContainer) {
      safeCall(eqContainer, "setAlpha:", useStaticHeights ? UI.eqAlphaPlaying : UI.eqAlphaPaused);
    }
    if (canUIAnim) {
      safeCall(UIV, "commitAnimations");
    }
  });
}

function applyBarCoreAnimation(bar, spec) {
  const layer = safeCall(bar, "layer");
  if (!layer || !canCall(layer, "addAnimation:forKey:")) return false;
  const CABasic = safeClass("CABasicAnimation");
  if (!CABasic || !canCall(CABasic, "animationWithKeyPath:")) return false;

  // Prefer animating bounds.size.height so rounded bar caps never distort;
  // fall back to transform.scale.y if needed.
  const anim = safeCall(CABasic, "animationWithKeyPath:", "bounds.size.height");
  if (!anim) return false;

  safeCall(anim, "setFromValue:", makeNSNumber(spec.minH));
  safeCall(anim, "setToValue:", makeNSNumber(spec.maxH));
  safeCall(anim, "setDuration:", spec.duration);
  safeCall(anim, "setAutoreverses:", true);
  safeCall(anim, "setRepeatCount:", 1e20); // finite float (>10^12 years), avoids Inf edge cases
  safeCall(anim, "setRemovedOnCompletion:", false);
  safeCall(anim, "setTimeOffset:", spec.phase);

  const CAMTF = safeClass("CAMediaTimingFunction");
  if (CAMTF) {
    const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
    if (ease) safeCall(anim, "setTimingFunction:", ease);
  }

  safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
  safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
  return true;
}

function syncEqualizerState(shouldAnimate) {
  if (!eqContainer || !eqBars.length) return;
  const want = !!shouldAnimate;
  if (want === eqAnimating) return;

  if (want) {
    let animatedCount = 0;
    safe("eqStart", () => {
      // Set resting mid-heights first (clean visual fallback if CA is unavailable)
      setEqBarsResting(true, false);
      for (let i = 0; i < eqBars.length; i++) {
        const bar = eqBars[i];
        const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
        if (bar && applyBarCoreAnimation(bar, spec)) animatedCount++;
      }
      if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
    });
    eqAnimating = true;
    if (animatedCount === 0) {
      // Graceful static fallback already set via setEqBarsResting(true, false)
      log("WARN: CoreAnimation equalizer unavailable; using static 6-bar fallback");
    }
  } else {
    safe("eqStop", () => {
      for (const bar of eqBars) {
        if (!bar) continue;
        const layer = safeCall(bar, "layer");
        if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      }
      setEqBarsResting(false, true);
    });
    eqAnimating = false;
  }
}

// ---------------- Layout & card construction ----------------
function computeCardFrame(parent) {
  const b = safeCall(parent, "bounds");
  if (!isValidRect(b) || b[2] <= 0 || b[3] <= 0) return null;

  const pw = b[2];
  const ph = b[3];
  const sideInset = prefNumber("sideInset", UI.minSideInset, UI.maxSideInset, UI.defaultSideInset);
  const desiredH = prefNumber("cardHeight", UI.minHeight, UI.maxHeight, UI.defaultHeight);

  let defaultBottom = UI.defaultBottomOffset;
  const insets = safeCall(parent, "safeAreaInsets");
  if (isValidRect(insets) && insets[2] > 0 && insets[2] < 80) {
    defaultBottom = Math.max(12, Math.round(insets[2] - 18));
  }
  const bottomOffset = prefNumber("bottomOffset", UI.minBottomOffset, UI.maxBottomOffset, defaultBottom);

  const cardW = Math.max(240, Math.round(pw - sideInset * 2));
  const x = Math.round((pw - cardW) / 2);

  if (ph < 220) {
    const cardH = Math.max(120, Math.min(desiredH, Math.round(ph - 4)));
    const y = Math.max(0, Math.round((ph - cardH) / 2));
    return [x, y, cardW, cardH];
  }

  const cardH = Math.min(desiredH, Math.round(ph * 0.38));
  const y = Math.max(0, Math.round(ph - cardH - bottomOffset));
  return [x, y, cardW, cardH];
}

function layoutCardSubviews(w, h) {
  const padX = UI.padX;
  const delta = h - UI.defaultHeight; // negative when shorter than 180, positive when taller
  const topY = Math.max(12, Math.round(UI.padTop + delta * 0.18));
  const artSize = UI.artworkSize;

  if (blurView) safeCall(blurView, "setFrame:", [0, 0, w, h]);
  if (scrimView) safeCall(scrimView, "setFrame:", [0, 0, w, h]);

  // ---- Row 1: Artwork + Title/Artist + 6-bar Equalizer ----
  if (artworkView) {
    safeCall(artworkView, "setFrame:", [padX, topY, artSize, artSize]);
    const al = safeCall(artworkView, "layer");
    if (al) safeCall(al, "setCornerRadius:", UI.artworkCornerRadius);
  }

  const eqW = equalizerWidth();
  const textX = padX + artSize + UI.artworkGap;
  const textW = Math.max(80, w - textX - padX - eqW - 12);
  const blockH = UI.titleHeight + UI.titleArtistGap + UI.artistHeight;
  const titleY = topY + Math.round((artSize - blockH) / 2);

  if (titleLabel) safeCall(titleLabel, "setFrame:", [textX, titleY, textW, UI.titleHeight]);
  if (artistLabel) safeCall(artistLabel, "setFrame:", [textX, titleY + UI.titleHeight + UI.titleArtistGap, textW, UI.artistHeight]);
  if (eqContainer) {
    safeCall(eqContainer, "setFrame:", [
      w - padX - eqW,
      topY + Math.round((artSize - UI.eqHeight) / 2),
      eqW,
      UI.eqHeight
    ]);
  }

  // ---- Row 2: Elapsed time + Capsule progress bar + Remaining time ----
  const topGap = Math.max(10, Math.round(UI.topToMidGap + delta * 0.28));
  const progRowY = topY + artSize + topGap;
  const eW = UI.elapsedLabelWidth;
  const rW = UI.remainingLabelWidth;
  const trackX = padX + eW + UI.timeBarGap;
  const trackW = Math.max(60, w - padX * 2 - eW - rW - UI.timeBarGap * 2);
  const trackH = UI.progressHeight;
  const trackY = progRowY + (UI.timeLabelHeight - trackH) / 2;
  lastTrackWidth = trackW;

  if (elapsedLabel) safeCall(elapsedLabel, "setFrame:", [padX, progRowY, eW, UI.timeLabelHeight]);
  if (remainingLabel) safeCall(remainingLabel, "setFrame:", [w - padX - rW, progRowY, rW, UI.timeLabelHeight]);
  if (progressTrack) {
    safeCall(progressTrack, "setFrame:", [trackX, trackY, trackW, trackH]);
    const tl = safeCall(progressTrack, "layer");
    if (tl) safeCall(tl, "setCornerRadius:", trackH / 2);
  }
  if (progressFill) {
    const ratio = mediaState.duration > 0 ? Math.min(1, Math.max(0, computeLiveElapsed() / mediaState.duration)) : 0;
    const fillW = Math.round(trackW * ratio);
    safeCall(progressFill, "setFrame:", [0, 0, fillW, trackH]);
    const fl = safeCall(progressFill, "layer");
    if (fl) safeCall(fl, "setCornerRadius:", trackH / 2);
    lastRenderedFillWidth = fillW;
  }

  // ---- Row 3: Centered Prev / Play-Pause / Next buttons ----
  const midGap = Math.max(4, Math.round(UI.midToBottomGap + delta * 0.22));
  const btnAreaTop = progRowY + UI.timeLabelHeight + midGap;
  const padBottom = Math.max(6, Math.round(UI.padBottom + delta * 0.12));
  const availH = Math.max(38, h - btnAreaTop - padBottom);
  const btnW = UI.buttonHitWidth;
  const btnH = Math.min(UI.buttonHitHeight, availH);
  const btnY = Math.min(h - btnH - 6, Math.round(btnAreaTop + (availH - btnH) / 2));
  const cx = Math.round(w / 2);
  const spacing = Math.min(UI.buttonSpacing, Math.max(68, Math.round(w * 0.225)));

  if (prevButton) safeCall(prevButton, "setFrame:", [cx - spacing - Math.round(btnW / 2), btnY, btnW, btnH]);
  if (toggleButton) safeCall(toggleButton, "setFrame:", [cx - Math.round(btnW / 2), btnY, btnW, btnH]);
  if (nextButton) safeCall(nextButton, "setFrame:", [cx + spacing - Math.round(btnW / 2), btnY, btnW, btnH]);
}

function applyThemeColors(choice) {
  const primary = makeColor(choice, "primary");
  const secondary = makeColor(choice, "secondary");
  const timeColor = makeColor(choice, "time");
  const trackColor = makeColor(choice, "track");
  const fillColor = makeColor(choice, "fill");
  const artBg = makeColor(choice, "artPlaceholderBg");
  const artIconTint = makeColor(choice, "artPlaceholderIcon");
  const waveColor = makeColor(choice, "waveform");
  const scrimColor = makeColor(choice, "scrim");

  if (scrimView && scrimColor) safeCall(scrimView, "setBackgroundColor:", scrimColor);
  if (titleLabel && primary) safeCall(titleLabel, "setTextColor:", primary);
  if (artistLabel && secondary) safeCall(artistLabel, "setTextColor:", secondary);
  if (elapsedLabel && timeColor) safeCall(elapsedLabel, "setTextColor:", timeColor);
  if (remainingLabel && timeColor) safeCall(remainingLabel, "setTextColor:", timeColor);
  if (progressTrack && trackColor) safeCall(progressTrack, "setBackgroundColor:", trackColor);
  if (progressFill && fillColor) safeCall(progressFill, "setBackgroundColor:", fillColor);
  if (artworkView && artBg) safeCall(artworkView, "setBackgroundColor:", artBg);
  if (artworkView && artIconTint) safeCall(artworkView, "setTintColor:", artIconTint);
  if (waveColor) {
    for (const bar of eqBars) {
      if (bar) safeCall(bar, "setBackgroundColor:", waveColor);
    }
  }

  setButtonSymbol(prevButton, "backward.fill", UI.sideIconSize, "⏮", primary);
  setButtonSymbol(
    toggleButton,
    mediaState.isPlaying ? "pause.fill" : "play.fill",
    UI.playPauseIconSize,
    mediaState.isPlaying ? "⏸" : "▶",
    primary
  );
  setButtonSymbol(nextButton, "forward.fill", UI.sideIconSize, "⏭", primary);
}

function removeLeftoverCards(parent) {
  if (!parent) return;
  const subs = safeCall(parent, "subviews");
  if (!Array.isArray(subs)) return;
  for (const sv of subs) {
    if (sv && safeCall(sv, "tag") === TAG) {
      safeCall(sv, "removeFromSuperview");
    }
  }
}

function buildCard(frame) {
  const card = safeAllocInit("UIView", "initWithFrame:", frame);
  if (!card) return null;

  const w = frame[2];
  const h = frame[3];
  const cornerRadius = prefCornerRadius(h);
  const choice = prefBlurChoice();
  currentBlurChoice = choice;

  safeCall(card, "setTag:", TAG);
  safeCall(card, "setClipsToBounds:", true);
  // Card owns only its exact rectangle; everything outside passes touches through natively.
  safeCall(card, "setUserInteractionEnabled:", true);
  safeCall(card, "setAutoresizingMask:", 2 | 8); // FlexibleWidth | FlexibleTopMargin

  const UIColor = safeClass("UIColor");
  const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
  if (clearColor) safeCall(card, "setBackgroundColor:", clearColor);

  const layer = safeCall(card, "layer");
  if (layer) {
    safeCall(layer, "setMasksToBounds:", true);
    safeCall(layer, "setCornerRadius:", cornerRadius);
    safeCall(layer, "setCornerCurve:", "continuous");
    safe("border", () => {
      const borderColor = makeColor(choice, "border");
      const cgColor = borderColor ? safeCall(borderColor, "CGColor") : null;
      if (cgColor) {
        safeCall(layer, "setBorderWidth:", UI.borderWidth);
        safeCall(layer, "setBorderColor:", cgColor);
      }
    });
  }

  // 1. Blur backdrop + subtle dark glass scrim (non-interactive)
  let bv = null;
  const effect = makeBlurEffect(choice);
  if (effect) bv = safeAllocInit("UIVisualEffectView", "initWithEffect:", effect);
  if (bv) {
    safeCall(bv, "setFrame:", [0, 0, w, h]);
    safeCall(bv, "setAutoresizingMask:", 2 | 16);
    safeCall(bv, "setUserInteractionEnabled:", false);
    safeCall(card, "addSubview:", bv);
  } else if (UIColor) {
    const fallbackBg = safeCall(UIColor, "colorWithWhite:alpha:", 0.12, 0.82);
    if (fallbackBg) safeCall(card, "setBackgroundColor:", fallbackBg);
  }

  const scrim = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
  if (scrim) {
    safeCall(scrim, "setAutoresizingMask:", 2 | 16);
    safeCall(scrim, "setUserInteractionEnabled:", false);
    safeCall(card, "addSubview:", scrim);
  }

  const UIFont = safeClass("UIFont");
  const makeFont = (size, weight, mono) => {
    if (!UIFont) return null;
    if (mono && canCall(UIFont, "monospacedDigitSystemFontOfSize:weight:")) {
      return safeCall(UIFont, "monospacedDigitSystemFontOfSize:weight:", size, weight);
    }
    return safeCall(UIFont, "systemFontOfSize:weight:", size, weight) ||
      safeCall(UIFont, "systemFontOfSize:", size);
  };

  // 2. Artwork view (rounded square with dark gray placeholder + music.note)
  const art = safeAllocInit("UIImageView", "initWithFrame:", [UI.padX, UI.padTop, UI.artworkSize, UI.artworkSize]);
  if (art) {
    safeCall(art, "setClipsToBounds:", true);
    safeCall(art, "setContentMode:", 4); // Center for placeholder symbol
    safeCall(art, "setUserInteractionEnabled:", false);
    const al = safeCall(art, "layer");
    if (al) {
      safeCall(al, "setMasksToBounds:", true);
      safeCall(al, "setCornerRadius:", UI.artworkCornerRadius);
      safeCall(al, "setCornerCurve:", "continuous");
    }
    const placeholderImg = makeSymbolImage("music.note", UI.placeholderSymbolSize, 5);
    if (placeholderImg) safeCall(art, "setImage:", placeholderImg);
    safeCall(card, "addSubview:", art);
  }

  // 3. Title (Bold white) & Artist (semi-transparent white)
  const tLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, 200, UI.titleHeight]);
  if (tLbl) {
    safeCall(tLbl, "setText:", "Not Playing");
    safeCall(tLbl, "setNumberOfLines:", 1);
    safeCall(tLbl, "setLineBreakMode:", 4); // NSLineBreakByTruncatingTail
    safeCall(tLbl, "setUserInteractionEnabled:", false);
    const f = makeFont(UI.titleFontSize, UI.titleFontWeight, false);
    if (f) safeCall(tLbl, "setFont:", f);
    safeCall(card, "addSubview:", tLbl);
  }

  const aLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, 200, UI.artistHeight]);
  if (aLbl) {
    safeCall(aLbl, "setText:", "");
    safeCall(aLbl, "setNumberOfLines:", 1);
    safeCall(aLbl, "setLineBreakMode:", 4); // NSLineBreakByTruncatingTail
    safeCall(aLbl, "setUserInteractionEnabled:", false);
    const f = makeFont(UI.artistFontSize, UI.artistFontWeight, false);
    if (f) safeCall(aLbl, "setFont:", f);
    safeCall(card, "addSubview:", aLbl);
  }

  // 4. Right 6-bar GPU CoreAnimation equalizer
  const eqW = equalizerWidth();
  const eqHost = safeAllocInit("UIView", "initWithFrame:", [0, 0, eqW, UI.eqHeight]);
  const builtBars = [];
  if (eqHost) {
    safeCall(eqHost, "setUserInteractionEnabled:", false);
    safeCall(eqHost, "setAlpha:", UI.eqAlphaPaused);
    if (clearColor) safeCall(eqHost, "setBackgroundColor:", clearColor);
    const cy = UI.eqHeight / 2;
    for (let i = 0; i < UI.eqBarCount; i++) {
      const cx = i * (UI.eqBarWidth + UI.eqBarGap) + UI.eqBarWidth / 2;
      const bar = safeAllocInit("UIView", "initWithFrame:", [0, 0, UI.eqBarWidth, UI.eqDotHeight]);
      if (!bar) continue;
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, UI.eqDotHeight]);
      safeCall(bar, "setCenter:", [cx, cy]);
      safeCall(bar, "setUserInteractionEnabled:", false);
      const bl = safeCall(bar, "layer");
      if (bl) {
        safeCall(bl, "setCornerRadius:", UI.eqBarWidth / 2);
        safeCall(bl, "setMasksToBounds:", true);
      }
      safeCall(eqHost, "addSubview:", bar);
      builtBars.push(bar);
    }
    safeCall(card, "addSubview:", eqHost);
  }

  // 5. Elapsed label + Progress bar + Remaining label (-M:SS)
  const timeFont = makeFont(UI.timeFontSize, UI.timeFontWeight, true);
  const eLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, UI.elapsedLabelWidth, UI.timeLabelHeight]);
  if (eLbl) {
    safeCall(eLbl, "setText:", "--:--");
    safeCall(eLbl, "setTextAlignment:", 0); // Left
    safeCall(eLbl, "setNumberOfLines:", 1);
    safeCall(eLbl, "setUserInteractionEnabled:", false);
    if (timeFont) safeCall(eLbl, "setFont:", timeFont);
    safeCall(card, "addSubview:", eLbl);
  }

  const rLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, UI.remainingLabelWidth, UI.timeLabelHeight]);
  if (rLbl) {
    safeCall(rLbl, "setText:", "--:--");
    safeCall(rLbl, "setTextAlignment:", 2); // Right
    safeCall(rLbl, "setNumberOfLines:", 1);
    safeCall(rLbl, "setUserInteractionEnabled:", false);
    if (timeFont) safeCall(rLbl, "setFont:", timeFont);
    safeCall(card, "addSubview:", rLbl);
  }

  const track = safeAllocInit("UIView", "initWithFrame:", [0, 0, 200, UI.progressHeight]);
  let fill = null;
  if (track) {
    safeCall(track, "setClipsToBounds:", true);
    safeCall(track, "setUserInteractionEnabled:", false);
    const tl = safeCall(track, "layer");
    if (tl) {
      safeCall(tl, "setMasksToBounds:", true);
      safeCall(tl, "setCornerRadius:", UI.progressHeight / 2);
    }
    fill = safeAllocInit("UIView", "initWithFrame:", [0, 0, 0, UI.progressHeight]);
    if (fill) {
      safeCall(fill, "setUserInteractionEnabled:", false);
      const fl = safeCall(fill, "layer");
      if (fl) safeCall(fl, "setCornerRadius:", UI.progressHeight / 2);
      safeCall(track, "addSubview:", fill);
    }
    safeCall(card, "addSubview:", track);
  }

  // 6. Transport buttons (Previous / Play-Pause / Next)
  const UIButton = safeClass("UIButton");
  const makeBtn = (action, tag) => {
    if (!UIButton) return null;
    const btn = safeCall(UIButton, "buttonWithType:", 0) ||
      safeAllocInit("UIButton", "initWithFrame:", [0, 0, UI.buttonHitWidth, UI.buttonHitHeight]);
    if (!btn) return null;
    safeCall(btn, "setUserInteractionEnabled:", true);
    wireButton(btn, action, tag);
    safeCall(card, "addSubview:", btn);
    return btn;
  };

  blurView = bv;
  scrimView = scrim;
  artworkView = art;
  titleLabel = tLbl;
  artistLabel = aLbl;
  eqContainer = eqHost;
  eqBars = builtBars;
  eqAnimating = false;
  elapsedLabel = eLbl;
  remainingLabel = rLbl;
  progressTrack = track;
  progressFill = fill;
  prevButton = makeBtn("prev", BTN_PREV_TAG);
  toggleButton = makeBtn("toggle", BTN_TOGGLE_TAG);
  nextButton = makeBtn("next", BTN_NEXT_TAG);

  lastRenderedArtworkKey = "";
  lastRenderedPlaying = null;
  lastRenderedElapsedText = "";
  lastRenderedRemainingText = "";
  lastRenderedFillWidth = -1;

  layoutCardSubviews(w, h);
  applyThemeColors(choice);
  return card;
}

// ---------------- UI Rendering ----------------
function renderProgressOnly() {
  if (!cardView) return;
  safe("renderProgress", () => {
    const hasDur = mediaState.hasTrack && mediaState.duration > 0;
    const elapsed = hasDur ? computeLiveElapsed() : -1;
    const remaining = hasDur ? Math.max(0, Math.round(mediaState.duration) - Math.floor(elapsed)) : -1;
    const eText = hasDur ? formatTime(elapsed) : "--:--";
    const rText = hasDur ? ("-" + formatTime(remaining)) : "--:--";

    if (elapsedLabel && eText !== lastRenderedElapsedText) {
      safeCall(elapsedLabel, "setText:", eText);
      lastRenderedElapsedText = eText;
    }
    if (remainingLabel && rText !== lastRenderedRemainingText) {
      safeCall(remainingLabel, "setText:", rText);
      lastRenderedRemainingText = rText;
    }
    if (progressFill && lastTrackWidth > 0) {
      const ratio = hasDur ? Math.min(1, Math.max(0, elapsed / mediaState.duration)) : 0;
      const fillW = Math.round(lastTrackWidth * ratio);
      if (fillW !== lastRenderedFillWidth) {
        safeCall(progressFill, "setFrame:", [0, 0, fillW, UI.progressHeight]);
        lastRenderedFillWidth = fillW;
      }
    }
  });
}

function renderMediaState(artData) {
  if (!cardView) return;
  safe("renderMedia", () => {
    const titleText = mediaState.hasTrack ? (mediaState.title || "Unknown Title") : "Not Playing";
    const artistText = mediaState.hasTrack ? (mediaState.artist || "") : "";

    if (titleLabel) safeCall(titleLabel, "setText:", titleText);
    if (artistLabel) safeCall(artistLabel, "setText:", artistText);

    if (lastRenderedPlaying !== mediaState.isPlaying) {
      lastRenderedPlaying = mediaState.isPlaying;
      const primary = makeColor(currentBlurChoice, "primary");
      setButtonSymbol(
        toggleButton,
        mediaState.isPlaying ? "pause.fill" : "play.fill",
        UI.playPauseIconSize,
        mediaState.isPlaying ? "⏸" : "▶",
        primary
      );
    }

    if (artworkView && mediaState.artworkKey !== lastRenderedArtworkKey) {
      lastRenderedArtworkKey = mediaState.artworkKey;
      let appliedImg = null;
      if (artData) {
        const UIImage = safeClass("UIImage");
        const full = UIImage ? safeCall(UIImage, "imageWithData:", artData) : null;
        if (full) {
          appliedImg = (canCall(full, "imageByPreparingThumbnailOfSize:") &&
            safeCall(full, "imageByPreparingThumbnailOfSize:", [UI.artworkThumbPx, UI.artworkThumbPx])) || full;
        }
      }
      if (appliedImg) {
        safeCall(artworkView, "setContentMode:", 2); // ScaleAspectFill
        safeCall(artworkView, "setImage:", appliedImg);
      } else {
        safeCall(artworkView, "setContentMode:", 4); // Center
        const placeholderImg = makeSymbolImage("music.note", UI.placeholderSymbolSize, 5);
        safeCall(artworkView, "setImage:", placeholderImg);
      }
    }

    renderProgressOnly();
  });
}

// ---------------- Attach / Update / Remove ----------------
function detach(reason) {
  safe("detach", () => {
    stopProgressTimer();
    syncEqualizerState(false);
    unregisterObservers();
    if (cardView) {
      safeCall(cardView, "setHidden:", true);
      safeCall(cardView, "removeFromSuperview");
    }
    if (parentView) removeLeftoverCards(parentView);
    cardView = null;
    blurView = null;
    scrimView = null;
    artworkView = null;
    titleLabel = null;
    artistLabel = null;
    eqContainer = null;
    eqBars = [];
    eqAnimating = false;
    elapsedLabel = null;
    remainingLabel = null;
    progressTrack = null;
    progressFill = null;
    prevButton = null;
    toggleButton = null;
    nextButton = null;
    lastParentBounds = null;
    lastRenderedArtworkKey = "";
    lastRenderedPlaying = null;
    if (reason) log("Detached (" + reason + ")");
  });
}

function attach(reason) {
  return safe("attach", () => {
    if (!active) return false;

    const found = findParentView();
    if (!found || !found.view) {
      log("View add FAILED (" + reason + "): parent view not found");
      return false;
    }

    const parent = found.view;
    const frame = computeCardFrame(parent);
    if (!frame) {
      log("View add FAILED (" + reason + "): invalid bounds on parent=" + found.actualClass);
      return false;
    }

    removeLeftoverCards(parent);
    const card = buildCard(frame);
    if (!card) {
      log("View add FAILED (" + reason + "): could not create card for parent=" + found.actualClass);
      return false;
    }

    safeCall(parent, "addSubview:", card);
    safeCall(parent, "bringSubviewToFront:", card);
    safe("whenGone", () => whenGone(card, "setHidden:", 1));

    const actualSuper = safeCall(card, "superview");
    const ok = !!actualSuper;
    const actualParentClass = ok ? classNameOf(actualSuper) : found.actualClass;

    if (ok) {
      parentView = parent;
      cardView = card;
      lastParentBounds = safeCall(parent, "bounds");
      log("View add SUCCESS (" + reason + "): parent=" + actualParentClass +
        " (matched=" + found.matchedClass + ")" +
        " cardFrame=" + JSON.stringify(frame) +
        " parentBounds=" + JSON.stringify(lastParentBounds));
      registerObserversAndHooks();
      refreshMedia("attach", true);
      return true;
    }

    log("View add FAILED (" + reason + "): superview is null after addSubview (target parent=" +
      actualParentClass + ")");
    return false;
  }, false);
}

function updateLayoutAndStyle(force) {
  safe("update", () => {
    if (!active) return;

    const parentAlive = parentView &&
      (!!safeCall(parentView, "window") || isKindOf(parentView, "UIWindow"));
    const cardAttached = cardView && !!safeCall(cardView, "superview");

    if (!parentAlive || !cardAttached) {
      attach("reattach");
      return;
    }

    const b = safeCall(parentView, "bounds");
    const boundsChanged = isValidRect(b) && !sameRect(b, lastParentBounds);

    if (force || boundsChanged) {
      const frame = computeCardFrame(parentView);
      if (frame) {
        safeCall(cardView, "setFrame:", frame);
        const cornerRadius = prefCornerRadius(frame[3]);
        const layer = safeCall(cardView, "layer");
        if (layer) safeCall(layer, "setCornerRadius:", cornerRadius);
        layoutCardSubviews(frame[2], frame[3]);
        lastParentBounds = b;
      }
    }

    const choice = prefBlurChoice();
    if (force || choice !== currentBlurChoice) {
      currentBlurChoice = choice;
      if (blurView) {
        const eff = makeBlurEffect(choice);
        if (eff) safeCall(blurView, "setEffect:", eff);
      }
      applyThemeColors(choice);
      safe("updateBorder", () => {
        const layer = safeCall(cardView, "layer");
        const bc = makeColor(choice, "border");
        const cg = bc ? safeCall(bc, "CGColor") : null;
        if (layer && cg) safeCall(layer, "setBorderColor:", cg);
      });
    }

    if (safeCall(cardView, "isHidden")) safeCall(cardView, "setHidden:", false);

    const subs = safeCall(parentView, "subviews");
    if (Array.isArray(subs) && subs.length > 0) {
      const lastSub = subs[subs.length - 1];
      if (!lastSub || safeCall(lastSub, "tag") !== TAG) {
        safeCall(parentView, "bringSubviewToFront:", cardView);
      }
    }
  });
}

// ---------------- Startup & Lifecycle ----------------
initMediaRemoteBridge();
const mcProbe = getMediaController();
const modeLabel = (typeof newClass === "function") ? "resident" : "bridge";
log("Starting HomeNowPlaying v" + VERSION + " [" + modeLabel + "] on " +
  (device ? (device.model + " iOS " + device.system + " (" + device.width + "x" + device.height + " @" + device.scale + "x)") : "unknown device") +
  " | APIs: SBMediaController=" + (mcProbe ? "yes" : "no") +
  ", MRGetInfo=" + (mrHasGetInfo ? "yes" : "no") +
  ", MRSendCmd=" + (mrHasSendCmd ? "yes" : "no"));

if (!attach("start")) {
  after(1.5, () => {
    if (active && !cardView) attach("retry-1.5s");
  });
}

// Low-frequency maintenance heartbeat (6s).
every(6, () => {
  if (!active) return;
  heartbeatCounter++;

  if (!cardView || !parentView) {
    attach("heartbeat");
    return;
  }

  const visible = isHomeScreenVisible();
  if (!visible) {
    stopProgressTimer();
    syncEqualizerState(false);
    return;
  }

  updateLayoutAndStyle(false);
  const syncEvery = mediaState.isPlaying ? 2 : 3;
  if (heartbeatCounter % syncEvery === 0) {
    refreshMedia("heartbeat", true);
  } else {
    syncProgressTimerState();
  }
});

onPrefs(() => {
  log("Prefs changed: updating card layout/style");
  updateLayoutAndStyle(true);
});

onSwitch(on => {
  active = !!on;
  if (active) {
    log("Switched ON");
    lastLoggedSignature = "";
    if (!cardView) attach("switch-on");
    else {
      registerObserversAndHooks();
      updateLayoutAndStyle(true);
      refreshMedia("switch-on", true);
    }
  } else {
    log("Switched OFF");
    detach("switch-off");
  }
});
