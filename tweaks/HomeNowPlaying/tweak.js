// HomeNowPlaying (v0.4.2) for jinsb
// Target: iPhone 17 Pro / iOS 27.2.1 (SpringBoard Home Screen Page 1 dock area)
// Liquid Glass / Apple Music inspired Now Playing card:
//   - Attached directly to SBRootFolderView for guaranteed button hit-testing
//   - Multi-API track skipping (MediaRemote C API + SBMediaController fallbacks + detailed logs)
//   - 2-stage 6-bar equalizer: Stage 1 real-time MediaControls (MRUWaveformController) audio hookup,
//     Stage 2 organic multi-keyframe CAKeyframeAnimation with per-band profiles & track-seeded rhythm
//   - Zero per-frame scroll hooks + flicker-free cached visibility + configurable Auto-Hide
// Compatible with both resident mode (resident.js) and bridge mode (Script.m).

const VERSION = "0.4.2";
const TAG = 0x484E50;          // "HNP" (4738640)
const BTN_PREV_TAG = 0x484E51;
const BTN_TOGGLE_TAG = 0x484E52;
const BTN_NEXT_TAG = 0x484E53;
const EQ_ANIM_KEY = "hnp_eq_bar";
const BTN_SPRING_KEY = "hnp_btn_spring";

// ---------------- Tunable UI layout & Liquid Glass style constants ----------------
const UI = {
  // Card geometry & concentric chrome
  defaultHeight: 180,          // pt (pref range: 148..220)
  minHeight: 148,
  maxHeight: 220,
  defaultSideInset: 12,        // pt (pref range: 6..40)
  minSideInset: 6,
  maxSideInset: 40,
  defaultBottomOffset: 16,     // pt (pref range: 0..100)
  minBottomOffset: 0,
  maxBottomOffset: 100,
  defaultCornerRadius: 32,     // pt (pref range: 18..40, continuous curve)
  minCornerRadius: 18,
  maxCornerRadius: 40,

  // Glass depth, ambient artwork bleed, directional specular rim & card shadow
  darkScrimAlpha: 0.08,        // subtle darkening without turning into a heavy black slab
  ambientArtworkAlpha: 0.17,   // diffused artwork glow behind ultra-thin blur (0.12..0.18)
  ambientThumbPx: 24,          // tiny blurred-on-upscale thumbnail (zero CPU filter cost)
  rimWidth: 0.65,              // pt (0.5..0.75 delicate glass edge highlight)
  rimTopAlphaDark: 0.34,
  rimUpperMidAlphaDark: 0.13,
  rimLowerMidAlphaDark: 0.04,
  rimBottomAlphaDark: 0.02,
  rimFallbackAlpha: 0.14,
  cardShadowOpacity: 0.28,
  cardShadowRadius: 18,
  cardShadowOffsetY: 8,

  // Inner padding & vertical rhythm
  padX: 18,                    // concentric: cardCorner(32) - padX(18) = artworkCorner(14)
  padTop: 18,
  padBottom: 12,
  topToMidGap: 18,
  midToBottomGap: 10,

  // Top row: concentric artwork with soft shadow, tight typography, delicate 6-bar equalizer
  artworkSize: 58,             // pt (56..60 square)
  artworkCornerRadius: 14,     // concentric continuous curve (12..14pt)
  artworkGap: 14,
  artworkThumbPx: 174,         // @3x thumbnail target for 58pt
  artworkShadowOpacity: 0.30,  // soft depth shadow behind artwork (0.25..0.35)
  artworkShadowRadius: 8,
  artworkShadowOffsetY: 4,
  placeholderSymbolSize: 23,

  titleFontSize: 16.5,         // SF Pro Semibold 16..17pt
  titleFontWeight: 0.3,        // UIFontWeightSemibold
  titleAlpha: 0.95,
  titleHeight: 21,
  artistFontSize: 14.5,        // SF Pro Regular 14..15pt
  artistFontWeight: 0.0,       // UIFontWeightRegular
  artistAlpha: 0.60,
  artistHeight: 19,
  titleArtistGap: 2.5,         // tight Apple typography spacing (2..3pt)

  // Delicate 6-bar equalizer (top-right, total width ~24pt)
  // Stage 1: live audio via MediaControls (MRUWaveformController) when available
  // Stage 2: organic multi-keyframe CAKeyframeAnimation (6 band-tuned irregular curves)
  eqBarCount: 6,
  eqBarWidth: 2.3,
  eqBarGap: 2.0,
  eqHeight: 18,
  eqDotHeight: 2.6,            // subtle dot height when paused
  eqAlphaPlaying: 0.72,        // refined translucent presence (0.65..0.75)
  eqAlphaPaused: 0.24,
  eqPauseAnimDuration: 0.22,
  eqBarsSpec: [
    // Band 0 (sub-bass, left outer): warm pulses, lower amplitude
    {
      minH: 2.8, maxH: 11.5, restH: 5.5, baseDuration: 2.37,
      curves: [
        [0.18, 0.78, 0.30, 0.92, 0.24, 0.56, 0.85, 0.22, 0.48, 0.18],
        [0.25, 0.62, 0.90, 0.28, 0.42, 0.80, 0.18, 0.68, 0.34, 0.25],
        [0.15, 0.88, 0.45, 0.20, 0.76, 0.36, 0.95, 0.32, 0.52, 0.15]
      ],
      times: [0.0, 0.08, 0.21, 0.31, 0.46, 0.57, 0.68, 0.80, 0.91, 1.0]
    },
    // Band 1 (low-mid): syncopated groove
    {
      minH: 3.2, maxH: 15.5, restH: 10.5, baseDuration: 2.71,
      curves: [
        [0.32, 0.88, 0.42, 0.98, 0.26, 0.74, 0.38, 0.86, 0.52, 0.20, 0.64, 0.32],
        [0.22, 0.70, 0.95, 0.35, 0.82, 0.48, 0.24, 0.92, 0.40, 0.76, 0.30, 0.22],
        [0.40, 0.24, 0.94, 0.50, 0.78, 0.22, 0.88, 0.62, 0.30, 0.96, 0.45, 0.40]
      ],
      times: [0.0, 0.07, 0.17, 0.26, 0.38, 0.47, 0.56, 0.65, 0.75, 0.84, 0.92, 1.0]
    },
    // Band 2 (mid / vocal, center-left): widest dynamic range
    {
      minH: 3.6, maxH: 18.0, restH: 14.5, baseDuration: 3.13,
      curves: [
        [0.35, 0.96, 0.48, 0.22, 0.86, 0.58, 1.00, 0.32, 0.74, 0.44, 0.90, 0.26, 0.62, 0.35],
        [0.28, 0.78, 0.98, 0.40, 0.66, 0.20, 0.92, 0.52, 0.84, 0.30, 0.72, 0.95, 0.42, 0.28],
        [0.46, 0.26, 0.92, 0.68, 0.34, 1.00, 0.44, 0.78, 0.24, 0.88, 0.54, 0.32, 0.80, 0.46]
      ],
      times: [0.0, 0.06, 0.14, 0.23, 0.31, 0.39, 0.47, 0.57, 0.65, 0.73, 0.80, 0.88, 0.94, 1.0]
    },
    // Band 3 (upper-mid / snare, center-right): crisp asymmetric transients
    {
      minH: 3.4, maxH: 17.5, restH: 11.5, baseDuration: 2.53,
      curves: [
        [0.24, 0.68, 0.96, 0.30, 0.84, 0.46, 0.20, 0.94, 0.38, 0.76, 0.54, 0.24],
        [0.42, 0.92, 0.28, 0.74, 0.50, 0.98, 0.34, 0.62, 0.22, 0.88, 0.40, 0.42],
        [0.20, 0.86, 0.54, 0.95, 0.26, 0.66, 0.88, 0.32, 0.78, 0.24, 0.90, 0.20]
      ],
      times: [0.0, 0.09, 0.16, 0.27, 0.36, 0.45, 0.56, 0.64, 0.74, 0.83, 0.92, 1.0]
    },
    // Band 4 (presence): lively melodic shimmer
    {
      minH: 3.2, maxH: 15.0, restH: 12.5, baseDuration: 2.89,
      curves: [
        [0.28, 0.82, 0.36, 0.64, 0.94, 0.42, 0.22, 0.88, 0.56, 0.30, 0.78, 0.28],
        [0.36, 0.22, 0.90, 0.48, 0.76, 0.30, 0.96, 0.54, 0.26, 0.84, 0.44, 0.36],
        [0.22, 0.72, 0.44, 0.96, 0.34, 0.82, 0.24, 0.68, 0.92, 0.40, 0.58, 0.22]
      ],
      times: [0.0, 0.08, 0.19, 0.29, 0.37, 0.48, 0.58, 0.67, 0.77, 0.85, 0.93, 1.0]
    },
    // Band 5 (treble / hi-hat, right outer): quick delicate ticks
    {
      minH: 2.6, maxH: 11.0, restH: 6.5, baseDuration: 2.11,
      curves: [
        [0.16, 0.84, 0.22, 0.62, 0.92, 0.18, 0.74, 0.28, 0.88, 0.20, 0.54, 0.16],
        [0.28, 0.70, 0.18, 0.94, 0.32, 0.60, 0.20, 0.86, 0.40, 0.78, 0.24, 0.28],
        [0.20, 0.92, 0.34, 0.16, 0.80, 0.46, 0.22, 0.90, 0.26, 0.68, 0.36, 0.20]
      ],
      times: [0.0, 0.06, 0.15, 0.24, 0.32, 0.43, 0.52, 0.63, 0.72, 0.82, 0.91, 1.0]
    }
  ],

  // Middle row: vibrancy capsule progress bar + restrained monospaced time labels
  timeFontSize: 11.5,          // 11..12pt monospacedDigit Semibold
  timeFontWeight: 0.3,         // UIFontWeightSemibold
  timeAlpha: 0.55,
  timeLabelHeight: 15,
  elapsedLabelWidth: 38,
  remainingLabelWidth: 44,     // extra room for leading "-"
  timeBarGap: 7,               // tight cohesion with bar
  progressHeight: 6.5,         // 6..7pt full rounded capsule
  progressTrackAlpha: 0.18,    // translucent glass track
  progressFillAlpha: 0.72,     // vibrancy fill (0.65..0.75)

  // Bottom row: hierarchical transport controls + spring press physics
  buttonHitWidth: 72,
  buttonHitHeight: 48,
  buttonSpacing: 82,           // center-to-center distance from hero button
  playPauseIconSize: 34,       // hero center button
  playPauseAlpha: 0.95,
  sideIconSize: 24,            // refined subordinate prev/next buttons
  sideButtonAlpha: 0.90,
  buttonSymbolWeight: 6,       // UIImageSymbolWeightSemibold
  buttonPressScale: 0.85,      // tactile press scale (0.85 -> 1.0 spring)
  buttonPressDownDuration: 0.08,
  buttonSpringStiffness: 380.0,
  buttonSpringDamping: 18.0,

  // Visibility fade & Auto-Hide defaults
  fadeAnimationDuration: 0.20,
  defaultAutoHideMinutes: 3    // 0 = disabled
};

const BLUR_STYLES = {
  "Dark Ultra Thin": 16, // UIBlurEffectStyleSystemUltraThinMaterialDark (Liquid Glass default)
  "Dark Thin": 17,       // UIBlurEffectStyleSystemThinMaterialDark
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
let rootFolderView = null;   // SBRootFolderView (Home Screen root container)
let homeScrollView = null;   // SBIconScrollView (read-only reference for Page 1 offset checks)
let parentView = null;       // direct superview of cardView (SBRootFolderView)
let page1X = 0;              // Page 1 horizontal origin inside homeScrollView
let cardView = null;         // outer shadow host (clipsToBounds = false)
let glassBody = null;        // inner clipped continuous-curve glass surface
let ambientArtView = null;   // diffused artwork color bleed behind blur
let blurView = null;
let scrimView = null;
let rimGradientLayer = null; // directional top-to-bottom specular glass rim
let rimMaskLayer = null;     // continuous-curve hairline border mask
let artworkShadowView = null;
let artworkView = null;
let titleLabel = null;
let artistLabel = null;
let eqContainer = null;
let eqBars = [];
let eqAnimating = false;
let eqTrackSeed = 0;
let eqAppliedTrackKey = "";
let eqMode = "keyframe";     // "live-audio" | "keyframe" | "basic" | "static"
let mruWaveformCtrl = null;  // Stage 1: native MediaControls.framework MRUWaveformController
let mruWaveformProbed = false;
let mruLiveActive = false;
let mruLastLiveMs = 0;
let mcControlsProbed = false;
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

// Visibility / overlay tracking (Page 1 only, cached to prevent flicker)
let isCardVisible = true;
let lastVisibilityLogKey = "";
let scrollNotifTargetBound = false;
const overlayFlags = {
  today: false,
  library: false,
  spotlight: false
};
let detectedProbesLogged = false;

// Auto-Hide when paused / idle
let pausedSinceMs = 0;
let autoHidden = false;
let autoHideTimerToken = 0;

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
    return (typeof raw === "string" && raw in BLUR_STYLES) ? raw : "Dark Ultra Thin";
  }, "Dark Ultra Thin");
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

function makeNSNumber(val) {
  const NSN = safeClass("NSNumber");
  if (NSN) {
    const num = safeCall(NSN, "numberWithDouble:", val);
    if (num) return num;
  }
  return val;
}

// ---------------- Page 1 & overlay visibility detection ----------------
function getIconController() {
  const IC = safeClass("SBIconController");
  if (!IC) return null;
  return safeCall(IC, "sharedInstance") || safeCall(IC, "sharedInstanceIfExists");
}

function getIconManager() {
  const ic = getIconController();
  if (!ic) return null;
  return safeCall(ic, "iconManager");
}

function getRootFolderController() {
  const im = getIconManager();
  if (im && canCall(im, "rootFolderController")) {
    const rfc = safeCall(im, "rootFolderController");
    if (rfc) return rfc;
  }
  const ic = getIconController();
  if (ic) {
    const rfc = safeCall(ic, "_rootFolderController") || safeCall(ic, "rootFolderController");
    if (rfc) return rfc;
  }
  if (rootFolderView && canCall(rootFolderView, "_viewControllerForAncestor")) {
    const vc = safeCall(rootFolderView, "_viewControllerForAncestor");
    if (vc && isKindOf(vc, "SBRootFolderController")) return vc;
  }
  return null;
}

function isViewOnScreen(v) {
  if (!v) return false;
  return safe("isViewOnScreen", () => {
    const win = isKindOf(v, "UIWindow") ? v : safeCall(v, "window");
    if (!win) return false;
    if (safeCall(v, "isHidden") || safeCall(win, "isHidden")) return false;
    const va = safeCall(v, "alpha");
    if (typeof va === "number" && va <= 0.02) return false;
    const wa = safeCall(win, "alpha");
    if (typeof wa === "number" && wa <= 0.02) return false;
    const b = safeCall(v, "bounds");
    if (!isValidRect(b) || b[2] < 20 || b[3] < 20) return false;
    const wb = safeCall(win, "bounds");
    if (isValidRect(wb) && canCall(v, "convertRect:toView:")) {
      const r = safeCall(v, "convertRect:toView:", b, win);
      if (isValidRect(r)) {
        const right = r[0] + r[2];
        const bottom = r[1] + r[3];
        if (right <= 12 || r[0] >= wb[2] - 12 || bottom <= 12 || r[1] >= wb[3] - 12) {
          return false;
        }
      }
    }
    return true;
  }, false);
}

function probeVisibilityAPIsOnce() {
  if (detectedProbesLogged) return;
  detectedProbesLogged = true;
  safe("probeVisAPIs", () => {
    const ic = getIconController();
    const im = getIconManager();
    const rfc = getRootFolderController();
    const rfv = rootFolderView;
    const found = [];
    const check = (label, obj, sels) => {
      if (!obj) return;
      const hits = sels.filter(s => canCall(obj, s));
      if (hits.length) found.push(label + "[" + hits.join(",") + "]");
    };
    check("SBIconController", ic, [
      "isTodayViewOverlayPresented", "isOverlayTodayViewVisible", "isTodayViewVisible",
      "isSpotlightVisible", "isSearchVisible", "todayViewController"
    ]);
    check("SBHIconManager", im, [
      "isTodayViewVisible", "isOverlayTodayViewVisible", "isMainDisplayLibraryViewVisible",
      "isFolderOpen", "hasOpenFolder", "isSpotlightVisible", "isSearchVisible"
    ]);
    check("SBRootFolderController", rfc, [
      "isTodayViewVisible", "isOverlayTodayViewVisible", "todayViewPresentationProgress",
      "leadingCustomViewVisibilityProgress", "trailingCustomViewVisibilityProgress",
      "isLibraryViewVisible", "isSearchVisible", "isSpotlightVisible",
      "hasOpenFolder", "todayViewController"
    ]);
    check("SBRootFolderView", rfv, [
      "scrollView", "currentPageIndex", "firstIconPageIndex", "firstIconListView",
      "leadingCustomViewVisibilityProgress", "trailingCustomViewVisibilityProgress",
      "todayViewVisibilityProgress", "searchVisibilityProgress", "isTodayViewVisible"
    ]);
    log("Visibility API probes: " + (found.length ? found.join(" | ") : "none"));
  });
}

function checkVisibleOverlayWindows() {
  return safe("overlayWindows", () => {
    const UIWindow = safeClass("UIWindow");
    if (!UIWindow || !canCall(UIWindow, "allWindowsIncludingInternalWindows:onlyVisibleWindows:")) return "";
    const wins = safeCall(UIWindow, "allWindowsIncludingInternalWindows:onlyVisibleWindows:", true, true);
    if (!Array.isArray(wins)) return "";
    for (const w of wins) {
      if (!w) continue;
      if (safeCall(w, "isHidden")) continue;
      const alpha = safeCall(w, "alpha");
      if (typeof alpha === "number" && alpha <= 0.02) continue;
      const name = classNameOf(w);
      if (/Spotlight|Search/i.test(name) && !/RootFolder|HomeScreen/i.test(name)) {
        return "spotlight:win:" + name;
      }
      if (/TodayView|ModalLibrary|AppLibrary/i.test(name)) {
        return (/Today/i.test(name) ? "today:win:" : "library:win:") + name;
      }
    }
    return "";
  }, "");
}

function computePage1X(rfv, sv) {
  if (!rfv || !sv) return 0;
  return safe("computePage1X", () => {
    const sb = safeCall(sv, "bounds");
    const pageW = (isValidRect(sb) && sb[2] > 100) ? sb[2] : 0;

    let firstList = null;
    if (canCall(rfv, "firstIconListView")) {
      firstList = safeCall(rfv, "firstIconListView");
    }
    if (!firstList && canCall(rfv, "iconListViews")) {
      const lists = safeCall(rfv, "iconListViews");
      if (Array.isArray(lists) && lists.length > 0) firstList = lists[0];
    }

    if (firstList) {
      let rawX = NaN;
      if (canCall(firstList, "convertRect:toView:")) {
        const b = safeCall(firstList, "bounds");
        if (isValidRect(b)) {
          const r = safeCall(firstList, "convertRect:toView:", b, sv);
          if (isValidRect(r)) rawX = r[0];
        }
      }
      if (!Number.isFinite(rawX)) {
        const f = safeCall(firstList, "frame");
        if (isValidRect(f)) rawX = f[0];
      }
      if (Number.isFinite(rawX) && rawX >= -10 && rawX <= 20000) {
        if (pageW > 100) {
          return Math.max(0, Math.round(rawX / pageW) * pageW);
        }
        return Math.max(0, Math.round(rawX));
      }
    }

    // Fallback: inspect firstIconPageIndex * pageW if available
    if (pageW > 100 && canCall(rfv, "firstIconPageIndex")) {
      const idx = toSafeNumber(safeCall(rfv, "firstIconPageIndex"), 0);
      if (idx >= 0 && idx <= 20) return idx * pageW;
    }
    return 0;
  }, 0);
}

// Returns { visible: boolean, reason: string } describing whether card should be shown on Page 1.
function evaluateHomePage1State() {
  return safe("evalPage1", () => {
    const ic = getIconController();
    const im = getIconManager();
    const rfc = getRootFolderController();
    const rfv = rootFolderView;

    // 1. Today View (Widgets page) checks
    if (ic) {
      if (canCall(ic, "isTodayViewOverlayPresented") && safeCall(ic, "isTodayViewOverlayPresented")) {
        return { visible: false, reason: "today:SBIconController.isTodayViewOverlayPresented" };
      }
      if (canCall(ic, "isOverlayTodayViewVisible") && safeCall(ic, "isOverlayTodayViewVisible")) {
        return { visible: false, reason: "today:SBIconController.isOverlayTodayViewVisible" };
      }
      if (canCall(ic, "isTodayViewVisible") && safeCall(ic, "isTodayViewVisible")) {
        return { visible: false, reason: "today:SBIconController.isTodayViewVisible" };
      }
    }
    if (im) {
      if (canCall(im, "isOverlayTodayViewVisible") && safeCall(im, "isOverlayTodayViewVisible")) {
        return { visible: false, reason: "today:SBHIconManager.isOverlayTodayViewVisible" };
      }
      if (canCall(im, "isTodayViewVisible") && safeCall(im, "isTodayViewVisible")) {
        return { visible: false, reason: "today:SBHIconManager.isTodayViewVisible" };
      }
    }
    if (rfc) {
      if (canCall(rfc, "isOverlayTodayViewVisible") && safeCall(rfc, "isOverlayTodayViewVisible")) {
        return { visible: false, reason: "today:SBRootFolderController.isOverlayTodayViewVisible" };
      }
      if (canCall(rfc, "isTodayViewVisible") && safeCall(rfc, "isTodayViewVisible")) {
        return { visible: false, reason: "today:SBRootFolderController.isTodayViewVisible" };
      }
      for (const progSel of ["todayViewPresentationProgress", "leadingCustomViewVisibilityProgress"]) {
        if (canCall(rfc, progSel)) {
          const p = toSafeNumber(safeCall(rfc, progSel), 0);
          if (p > 0.02) return { visible: false, reason: "today:rfc." + progSel + "=" + p.toFixed(2) };
        }
      }
      if (canCall(rfc, "todayViewController")) {
        const tvc = safeCall(rfc, "todayViewController");
        const tv = tvc ? safeCall(tvc, "viewIfLoaded") || safeCall(tvc, "view") : null;
        if (tv && isViewOnScreen(tv)) {
          return { visible: false, reason: "today:rfc.todayViewController.view" };
        }
      }
    }
    if (rfv) {
      for (const progSel of ["leadingCustomViewVisibilityProgress", "todayViewVisibilityProgress"]) {
        if (canCall(rfv, progSel)) {
          const p = toSafeNumber(safeCall(rfv, progSel), 0);
          if (p > 0.02) return { visible: false, reason: "today:rfv." + progSel + "=" + p.toFixed(2) };
        }
      }
      if (canCall(rfv, "isTodayViewVisible") && safeCall(rfv, "isTodayViewVisible")) {
        return { visible: false, reason: "today:rfv.isTodayViewVisible" };
      }
    }
    if (overlayFlags.today) {
      return { visible: false, reason: "today:hookFlag" };
    }

    // 2. App Library checks
    if (im && canCall(im, "isMainDisplayLibraryViewVisible") && safeCall(im, "isMainDisplayLibraryViewVisible")) {
      return { visible: false, reason: "library:SBHIconManager.isMainDisplayLibraryViewVisible" };
    }
    if (rfc) {
      if (canCall(rfc, "isLibraryViewVisible") && safeCall(rfc, "isLibraryViewVisible")) {
        return { visible: false, reason: "library:rfc.isLibraryViewVisible" };
      }
      if (canCall(rfc, "trailingCustomViewVisibilityProgress")) {
        const p = toSafeNumber(safeCall(rfc, "trailingCustomViewVisibilityProgress"), 0);
        if (p > 0.02) return { visible: false, reason: "library:rfc.trailingCustomViewVisibilityProgress=" + p.toFixed(2) };
      }
    }
    if (rfv && canCall(rfv, "trailingCustomViewVisibilityProgress")) {
      const p = toSafeNumber(safeCall(rfv, "trailingCustomViewVisibilityProgress"), 0);
      if (p > 0.02) return { visible: false, reason: "library:rfv.trailingCustomViewVisibilityProgress=" + p.toFixed(2) };
    }
    if (overlayFlags.library) {
      return { visible: false, reason: "library:hookFlag" };
    }

    // 3. Spotlight / Search checks
    for (const [label, obj] of [["ic", ic], ["im", im], ["rfc", rfc]]) {
      if (!obj) continue;
      if (canCall(obj, "isSpotlightVisible") && safeCall(obj, "isSpotlightVisible")) {
        return { visible: false, reason: "spotlight:" + label + ".isSpotlightVisible" };
      }
      if (canCall(obj, "isSearchVisible") && safeCall(obj, "isSearchVisible")) {
        return { visible: false, reason: "spotlight:" + label + ".isSearchVisible" };
      }
    }
    if (rfv && canCall(rfv, "searchVisibilityProgress")) {
      const p = toSafeNumber(safeCall(rfv, "searchVisibilityProgress"), 0);
      if (p > 0.02) return { visible: false, reason: "spotlight:rfv.searchVisibilityProgress=" + p.toFixed(2) };
    }
    if (overlayFlags.spotlight) {
      return { visible: false, reason: "spotlight:hookFlag" };
    }
    const winOverlay = checkVisibleOverlayWindows();
    if (winOverlay) {
      return { visible: false, reason: winOverlay };
    }

    // 4. Open folder check (hide while inside a folder opened from Page 1)
    if (im && ((canCall(im, "hasOpenFolder") && safeCall(im, "hasOpenFolder")) ||
        (canCall(im, "isFolderOpen") && safeCall(im, "isFolderOpen")))) {
      return { visible: false, reason: "folder:SBHIconManager" };
    }
    if (rfc && canCall(rfc, "hasOpenFolder") && safeCall(rfc, "hasOpenFolder")) {
      return { visible: false, reason: "folder:SBRootFolderController" };
    }

    // 5. Scroll position & page index check (read-only; evaluated at low-frequency events only)
    if (homeScrollView) {
      const off = safeCall(homeScrollView, "contentOffset");
      if (Array.isArray(off) && off.length >= 2 && Number.isFinite(off[0])) {
        const ox = off[0];
        if (ox < page1X - 12) {
          return { visible: false, reason: "today:scrollOffset(ox=" + Math.round(ox) + ",page1X=" + Math.round(page1X) + ")" };
        }
        if (Math.abs(ox - page1X) > 24) {
          return { visible: false, reason: "page2+:scrollOffset(ox=" + Math.round(ox) + ",page1X=" + Math.round(page1X) + ")" };
        }
      }
    }

    if (rfv && canCall(rfv, "currentPageIndex") && canCall(rfv, "firstIconPageIndex")) {
      const curIdx = toSafeNumber(safeCall(rfv, "currentPageIndex"), NaN);
      const firstIdx = toSafeNumber(safeCall(rfv, "firstIconPageIndex"), NaN);
      if (Number.isFinite(curIdx) && Number.isFinite(firstIdx) && curIdx !== firstIdx) {
        if (curIdx < firstIdx) {
          return { visible: false, reason: "today:pageIndex(" + curIdx + "<" + firstIdx + ")" };
        }
        return { visible: false, reason: "page2+:pageIndex(" + curIdx + "!=" + firstIdx + ")" };
      }
    }

    return { visible: true, reason: "home-page1" };
  }, { visible: true, reason: "eval-fallback" });
}

// Auto-Hide manager: hides card after `autoHideMinutes` of pause/idle; resets & shows immediately on play.
function updateAutoHideState(trigger, animated) {
  safe("autoHide", () => {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);

    if (mediaState.isPlaying) {
      const wasAutoHidden = autoHidden;
      pausedSinceMs = 0;
      autoHideTimerToken++;
      autoHidden = false;
      if (wasAutoHidden) {
        log("Auto-hide cleared: playback resumed");
      }
      applyCardPageVisibility(trigger || "play-resume", animated !== false);
      return;
    }

    if (mins <= 0) {
      autoHideTimerToken++;
      if (autoHidden) {
        autoHidden = false;
        log("Auto-hide disabled (0 min): restoring card");
      }
      applyCardPageVisibility(trigger || "autoHide-off", animated !== false);
      return;
    }

    if (pausedSinceMs <= 0) {
      pausedSinceMs = Date.now();
    }

    const timeoutMs = mins * 60000;
    const elapsedMs = Date.now() - pausedSinceMs;
    if (elapsedMs >= timeoutMs) {
      autoHideTimerToken++;
      if (!autoHidden) {
        autoHidden = true;
        log("Auto-hide triggered after " + mins + " min paused/idle");
      }
      applyCardPageVisibility(trigger || "autoHide-timeout", animated !== false);
    } else {
      autoHidden = false;
      const token = ++autoHideTimerToken;
      const waitSec = Math.max(0.5, (timeoutMs - elapsedMs) / 1000);
      after(waitSec, () => {
        if (!active || token !== autoHideTimerToken) return;
        updateAutoHideState("autoHide-timer", true);
      });
      applyCardPageVisibility(trigger || "autoHide-armed", animated !== false);
    }
  });
}

// Flicker-free visibility controller: strictly caches isCardVisible and NEVER touches alpha/frame
// unless visibility state actually transitions.
function applyCardPageVisibility(trigger, animated) {
  if (!cardView) return;
  safe("applyVisibility", () => {
    const pageState = evaluateHomePage1State();
    const shouldShow = active && pageState.visible && !autoHidden;
    const reason = !pageState.visible ? pageState.reason : (autoHidden ? "autoHide:paused" : "home-page1");
    const logKey = (shouldShow ? "SHOW" : "HIDE") + "|" + reason;

    if (logKey !== lastVisibilityLogKey) {
      lastVisibilityLogKey = logKey;
      log("Visibility -> " + (shouldShow ? "VISIBLE" : "HIDDEN") +
        " [reason=" + reason + ", trigger=" + trigger + "]");
    }

    // Strict cache check: if visible state did not change, do NOT touch alpha, frame, or animations!
    if (shouldShow === isCardVisible) {
      syncProgressTimerState();
      return;
    }

    isCardVisible = shouldShow;
    safeCall(cardView, "setUserInteractionEnabled:", shouldShow);

    const UIV = animated ? safeClass("UIView") : null;
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.fadeAnimationDuration);
    }
    safeCall(cardView, "setAlpha:", shouldShow ? 1.0 : 0.0);
    if (canAnim) safeCall(UIV, "commitAnimations");

    if (shouldShow && parentView) {
      const subs = safeCall(parentView, "subviews");
      if (Array.isArray(subs) && subs.length > 0) {
        const lastSub = subs[subs.length - 1];
        if (!lastSub || safeCall(lastSub, "tag") !== TAG) {
          safeCall(parentView, "bringSubviewToFront:", cardView);
        }
      }
    }

    syncProgressTimerState();
  });
}

// Clear potentially stale hook flags after interactive swipe cancellation
function reconcileStaleOverlayFlags() {
  safe("reconcileFlags", () => {
    if (overlayFlags.today) {
      const ic = getIconController();
      const rfc = getRootFolderController();
      const liveToday =
        (ic && canCall(ic, "isTodayViewOverlayPresented") && !!safeCall(ic, "isTodayViewOverlayPresented")) ||
        (rfc && canCall(rfc, "isTodayViewVisible") && !!safeCall(rfc, "isTodayViewVisible")) ||
        (rfc && canCall(rfc, "leadingCustomViewVisibilityProgress") && toSafeNumber(safeCall(rfc, "leadingCustomViewVisibilityProgress"), 0) > 0.02);
      const tvc = rfc && canCall(rfc, "todayViewController") ? safeCall(rfc, "todayViewController") : null;
      const tv = tvc ? (safeCall(tvc, "viewIfLoaded") || safeCall(tvc, "view")) : null;
      if (!liveToday && (!tv || !isViewOnScreen(tv))) {
        overlayFlags.today = false;
      }
    }
    if (overlayFlags.library) {
      const im = getIconManager();
      const rfc = getRootFolderController();
      const liveLib =
        (im && canCall(im, "isMainDisplayLibraryViewVisible") && !!safeCall(im, "isMainDisplayLibraryViewVisible")) ||
        (rfc && canCall(rfc, "trailingCustomViewVisibilityProgress") && toSafeNumber(safeCall(rfc, "trailingCustomViewVisibilityProgress"), 0) > 0.02);
      if (!liveLib) overlayFlags.library = false;
    }
    if (overlayFlags.spotlight) {
      const ic = getIconController();
      const rfc = getRootFolderController();
      const liveSpot =
        (ic && canCall(ic, "isSpotlightVisible") && !!safeCall(ic, "isSpotlightVisible")) ||
        (rfc && canCall(rfc, "isSearchVisible") && !!safeCall(rfc, "isSearchVisible")) ||
        /^spotlight:/.test(checkVisibleOverlayWindows());
      if (!liveSpot) overlayFlags.spotlight = false;
    }
  });
}

// ---------------- Visibility & power-saving helpers ----------------
function isHomeScreenVisible() {
  if (!active || displayOff || !cardView || !parentView || !isCardVisible) return false;
  return safe("visibility", () => {
    if (safeCall(cardView, "isHidden")) return false;
    const cAlpha = safeCall(cardView, "alpha");
    if (typeof cAlpha === "number" && cAlpha <= 0.01) return false;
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
    // Refresh equalizer pattern subtly when track changes (new rhythm seed)
    const nextTrackKey = hasTrack ? (title + "|" + artist) : "";
    if (nextTrackKey && nextTrackKey !== eqAppliedTrackKey) {
      eqAppliedTrackKey = nextTrackKey;
      eqTrackSeed = hashString(nextTrackKey);
      if (eqAnimating && !mruLiveActive) {
        eqAnimating = false; // re-apply organic keyframe variation for the new track
      }
    }
    updateAutoHideState("media-update", true);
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

// ---------------- Tactile spring press & playback commands ----------------
function baseAlphaForButton(btn) {
  if (!btn) return 1.0;
  const tag = safeCall(btn, "tag");
  return tag === BTN_TOGGLE_TAG ? UI.playPauseAlpha : UI.sideButtonAlpha;
}

function pressButtonDown(btn) {
  if (!btn) return;
  safe("btnDown", () => {
    const s = UI.buttonPressScale;
    const UIV = safeClass("UIView");
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.buttonPressDownDuration);
    }
    safeCall(btn, "setTransform:", [s, 0, 0, s, 0, 0]);
    safeCall(btn, "setAlpha:", baseAlphaForButton(btn) * 0.68);
    if (canAnim) safeCall(UIV, "commitAnimations");
  });
}

function springButtonRelease(btn) {
  if (!btn) return;
  safe("btnSpring", () => {
    safeCall(btn, "setTransform:", [1, 0, 0, 1, 0, 0]);
    safeCall(btn, "setAlpha:", baseAlphaForButton(btn));

    const layer = safeCall(btn, "layer");
    if (!layer || !canCall(layer, "addAnimation:forKey:")) return;

    const CASpring = safeClass("CASpringAnimation");
    let anim = null;
    if (CASpring && canCall(CASpring, "animationWithKeyPath:")) {
      anim = safeCall(CASpring, "animationWithKeyPath:", "transform.scale");
      if (anim) {
        safeCall(anim, "setFromValue:", makeNSNumber(UI.buttonPressScale));
        safeCall(anim, "setToValue:", makeNSNumber(1.0));
        safeCall(anim, "setMass:", 1.0);
        safeCall(anim, "setStiffness:", UI.buttonSpringStiffness);
        safeCall(anim, "setDamping:", UI.buttonSpringDamping);
        safeCall(anim, "setInitialVelocity:", 2.0);
        const settling = safeCall(anim, "settlingDuration");
        const dur = (typeof settling === "number" && Number.isFinite(settling) && settling > 0.1 && settling < 2.0)
          ? settling : 0.36;
        safeCall(anim, "setDuration:", dur);
      }
    }
    if (!anim) {
      const CABasic = safeClass("CABasicAnimation");
      if (CABasic && canCall(CABasic, "animationWithKeyPath:")) {
        anim = safeCall(CABasic, "animationWithKeyPath:", "transform.scale");
        if (anim) {
          safeCall(anim, "setFromValue:", makeNSNumber(UI.buttonPressScale));
          safeCall(anim, "setToValue:", makeNSNumber(1.0));
          safeCall(anim, "setDuration:", 0.2);
        }
      }
    }
    if (anim) {
      safeCall(layer, "removeAnimationForKey:", BTN_SPRING_KEY);
      safeCall(layer, "addAnimation:forKey:", anim, BTN_SPRING_KEY);
    }
  });
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0);
}

function probeMediaControlSelectorsOnce() {
  if (mcControlsProbed) return;
  mcControlsProbed = true;
  safe("probeMediaControls", () => {
    const mc = getMediaController();
    const candidates = [
      "togglePlayPauseForEventSource:",
      "togglePlayPause",
      "playForEventSource:",
      "pauseForEventSource:",
      "changeTrack:eventSource:",
      "changeTrack:eventSource:isLongPress:",
      "changeTrack:",
      "_sendMediaCommand:options:",
      "beginSeek:eventSource:",
      "endSeek:eventSource:",
      "skipTrack:eventSource:"
    ];
    const sbHits = mc ? candidates.filter(s => canCall(mc, s)) : [];
    const mrObjC = [];
    for (const cname of ["MRNowPlayingRequest", "MRDestination", "MRCommandInfo", "MRMediaRemoteCommandInfo"]) {
      if (safeClass(cname)) mrObjC.push(cname);
    }
    log("Media control probes: SBMediaController[" + (sbHits.length ? sbHits.join(",") : "none") +
      "] | MediaRemoteC[sendCmd=" + (mrHasSendCmd ? "yes" : "no") +
      ",getInfo=" + (mrHasGetInfo ? "yes" : "no") + "]" +
      (mrObjC.length ? (" | MediaRemoteObjC[" + mrObjC.join(",") + "]") : ""));
  });
}

function sendPlaybackCommand(action) {
  safe("cmd:" + action, () => {
    if (!active) return;

    log("Button tapped: [" + action + "]");
    if (action === "prev") springButtonRelease(prevButton);
    else if (action === "toggle") springButtonRelease(toggleButton);
    else if (action === "next") springButtonRelease(nextButton);

    const mc = getMediaController();
    const cmdCode = action === "prev" ? MR_CMD_PREV : action === "next" ? MR_CMD_NEXT : MR_CMD_TOGGLE;
    const dir = action === "prev" ? -1 : 1;
    const attempts = [];
    let succeeded = false;
    let winner = "";

    const tryMC = (sel, args) => {
      if (succeeded || !mc) return;
      const responds = canCall(mc, sel);
      if (!responds) {
        attempts.push("SB." + sel + "=no");
        return;
      }
      const res = safeCall(mc, sel, ...args);
      attempts.push("SB." + sel + "(" + args.join(",") + ")->" + String(res));
      // Treat boolean true or void (undefined) as success; explicit false/0 falls through!
      if (res === true || res === 1 || res === undefined) {
        succeeded = true;
        winner = "SBMediaController." + sel + " -> " + String(res);
      }
    };

    const tryMRSendCommand = () => {
      if (succeeded) return;
      if (!mrHasSendCmd || !mrTools) {
        attempts.push("MRSendCmd=unavailable");
        return;
      }
      try {
        const raw = mrTools.C("MRMediaRemoteSendCommand", BigInt(cmdCode), 0n);
        const ok = Number(raw & 0xffn) !== 0;
        attempts.push("MRSendCmd(" + cmdCode + ")->" + (ok ? "1" : "0"));
        if (ok) {
          succeeded = true;
          winner = "MediaRemote.MRMediaRemoteSendCommand(" + cmdCode + ") -> 1";
        }
      } catch (e) {
        attempts.push("MRSendCmd(" + cmdCode + ")=ERR:" + e);
      }
    };

    if (action === "toggle") {
      // Proven working on iOS 27.2.1; fall back to MediaRemote if needed
      tryMC("togglePlayPauseForEventSource:", [0]);
      tryMC("togglePlayPause", []);
      tryMC("_sendMediaCommand:options:", [cmdCode, null]);
      tryMRSendCommand();
    } else {
      // For prev / next: try MediaRemote C API first (canonical skip API across iOS 16-27),
      // then SBMediaController._sendMediaCommand:options:, then changeTrack variants with return check!
      tryMRSendCommand();
      tryMC("_sendMediaCommand:options:", [cmdCode, null]);
      tryMC("changeTrack:eventSource:isLongPress:", [dir, 0, false]);
      tryMC("changeTrack:eventSource:", [dir, 0]);
      tryMC("changeTrack:eventSource:", [dir, 1]);
      tryMC("changeTrack:eventSource:", [dir, 2]);
      tryMC("changeTrack:", [dir]);
    }

    if (succeeded) {
      log("Control [" + action + "] OK via " + winner + " | tried: " + attempts.join("; "));
    } else {
      log("WARN: Control [" + action + "] did not report success | tried: " + attempts.join("; "));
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
        "hnp_btnDown:": ["v24@0:8@16", (self, orig, sender) => pressButtonDown(sender)],
        "hnp_btnCancel:": ["v24@0:8@16", (self, orig, sender) => springButtonRelease(sender)],
        "hnp_mediaChanged:": ["v24@0:8@16", () => scheduleMediaRefresh(0.15, "notif")],
        "hnp_scrollEvent:": ["v24@0:8@16", () => {
          if (!active) return;
          reconcileStaleOverlayFlags();
          applyCardPageVisibility("scroll-notif", true);
        }],
        "waveformController:waveformDidUpdate:": ["v32@0:8@16@24", (self, orig, ctrl, data) => {
          onNativeWaveformUpdate(data);
        }]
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
    safeCall(btn, "addTarget:action:forControlEvents:", target, "hnp_btnDown:", 1);        // TouchDown
    safeCall(btn, "addTarget:action:forControlEvents:", target, sel, 64);                 // TouchUpInside
    safeCall(btn, "addTarget:action:forControlEvents:", target, "hnp_btnCancel:", 384);   // TouchUpOutside | TouchCancel
  } else {
    safeCall(btn, "addTarget:action:forControlEvents:", btn, "isHidden", 64);
    if (!bridgeBtnHookInstalled && typeof hook === "function") {
      bridgeBtnHookInstalled = true;
      safe("hookUIButton", () => {
        hook("UIButton", "sendAction:to:forEvent:", (self, orig) => {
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

  // Bind end-of-scroll notifications ONLY (no per-frame or start-of-drag flicker/lag)
  if (target && homeScrollView && !scrollNotifTargetBound) {
    safe("registerScrollNotifs", () => {
      const NC = safeClass("NSNotificationCenter");
      const nc = NC ? safeCall(NC, "defaultCenter") : null;
      if (!nc) return;
      const scrollNames = [
        "_UIScrollViewDidEndDraggingNotification",
        "_UIScrollViewDidEndDeceleratingNotification",
        "_UIScrollViewAnimationEndedNotification"
      ];
      for (const n of scrollNames) {
        safeCall(nc, "addObserver:selector:name:object:", target, "hnp_scrollEvent:", n, homeScrollView);
      }
      scrollNotifTargetBound = true;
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

    // Media change hooks
    tryHook("SBMediaController", "_mediaRemoteNowPlayingInfoDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-info-change");
    });
    tryHook("SBMediaController", "_mediaRemoteNowPlayingApplicationIsPlayingDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-play-change");
    });

    // Home Screen lifecycle hooks
    tryHook("SBRootFolderController", "viewDidAppear:", (self, orig) => {
      orig();
      if (active) {
        displayOff = false;
        reconcileStaleOverlayFlags();
        applyCardPageVisibility("home-appear", false);
        scheduleMediaRefresh(0.1, "home-appear");
      }
    });
    tryHook("SBRootFolderController", "viewDidDisappear:", (self, orig) => {
      orig();
      stopProgressTimer();
      syncEqualizerState(false);
    });

    // Low-frequency end-of-scroll & page-change hooks ONLY (NO scrollViewDidScroll: per-frame hook!)
    tryHook("SBRootFolderView", "scrollViewDidEndDecelerating:", (self, orig) => {
      orig();
      if (!active || !cardView) return;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("scroll-end", true);
    });
    tryHook("SBRootFolderView", "scrollViewDidEndDragging:willDecelerate:", (self, orig, sv, decel) => {
      orig();
      if (!active || !cardView || decel) return;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("drag-end", true);
    });
    tryHook("SBRootFolderView", "scrollViewDidEndScrollingAnimation:", (self, orig) => {
      orig();
      if (!active || !cardView) return;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("scroll-anim-end", true);
    });
    tryHook("SBRootFolderView", "setCurrentPageIndex:animated:", (self, orig) => {
      orig();
      if (!active || !cardView) return;
      after(0.05, () => {
        if (active) applyCardPageVisibility("page-index", true);
      });
    });

    // Discrete Today View overlay hooks (no per-frame progress hooks)
    tryHook("SBTodayViewController", "viewWillAppear:", (self, orig) => {
      orig();
      overlayFlags.today = true;
      if (active) applyCardPageVisibility("SBTodayViewController.viewWillAppear", true);
    });
    tryHook("SBTodayViewController", "viewDidDisappear:", (self, orig) => {
      orig();
      overlayFlags.today = false;
      if (active) applyCardPageVisibility("SBTodayViewController.viewDidDisappear", true);
    });
    tryHook("SBIconController", "presentTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      overlayFlags.today = true;
      if (active) applyCardPageVisibility("SBIconController.presentTodayViewOverlay", true);
    });
    tryHook("SBIconController", "dismissTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      overlayFlags.today = false;
      if (active) after(0.15, () => { if (active) applyCardPageVisibility("SBIconController.dismissTodayViewOverlay", true); });
    });

    // Discrete App Library hooks
    tryHook("SBHLibraryViewController", "viewWillAppear:", (self, orig) => {
      orig();
      overlayFlags.library = true;
      if (active) applyCardPageVisibility("SBHLibraryViewController.viewWillAppear", true);
    });
    tryHook("SBHLibraryViewController", "viewDidDisappear:", (self, orig) => {
      orig();
      overlayFlags.library = false;
      if (active) applyCardPageVisibility("SBHLibraryViewController.viewDidDisappear", true);
    });

    // Discrete Spotlight / Search hooks
    for (const spotCls of [
      "SBSpotlightMultiplexingViewController",
      "SPUIRemoteSearchViewController",
      "SBHSearchPresentableViewController",
      "SBSearchViewController"
    ]) {
      tryHook(spotCls, "viewWillAppear:", (self, orig) => {
        orig();
        overlayFlags.spotlight = true;
        if (active) applyCardPageVisibility(spotCls + ".viewWillAppear", true);
      });
      tryHook(spotCls, "viewDidDisappear:", (self, orig) => {
        orig();
        overlayFlags.spotlight = false;
        if (active) applyCardPageVisibility(spotCls + ".viewDidDisappear", true);
      });
    }

    if (hooked.length) {
      log("Installed low-frequency hooks (" + hooked.length + "): " + hooked.join(", "));
    }
  }

  if (!darwinStops.length && typeof onPost === "function") {
    safe("onPost", () => {
      darwinStops.push(onPost("com.apple.springboard.lockstate", () => {
        if (!active) return;
        after(0.2, () => {
          if (!active) return;
          reconcileStaleOverlayFlags();
          applyCardPageVisibility("lockstate", false);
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
          reconcileStaleOverlayFlags();
          applyCardPageVisibility("displayStatus", false);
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
  if ((observersRegistered || scrollNotifTargetBound) && actionTarget) {
    safe("unregisterNotifications", () => {
      const NC = safeClass("NSNotificationCenter");
      const nc = NC ? safeCall(NC, "defaultCenter") : null;
      if (nc) safeCall(nc, "removeObserver:", actionTarget);
    });
    observersRegistered = false;
    scrollNotifTargetBound = false;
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

// ---------------- Liquid Glass styling, shadows, specular rim & symbols ----------------
function isLightStyle(choice) {
  return choice === "Light Thin";
}

function isDarkStyle(choice) {
  return choice === "Dark Ultra Thin" || choice === "Dark Thin";
}

function makeColor(choice, role) {
  const UIColor = safeClass("UIColor");
  if (!UIColor) return null;
  const light = isLightStyle(choice);

  if (role === "title") {
    if (choice === "System Material") return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.titleAlpha);
  }
  if (role === "artist") {
    if (choice === "System Material") return safeCall(UIColor, "secondaryLabelColor") || safeCall(UIColor, "colorWithWhite:alpha:", 1.0, UI.artistAlpha);
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.artistAlpha);
  }
  if (role === "time") {
    if (choice === "System Material") return safeCall(UIColor, "secondaryLabelColor") || safeCall(UIColor, "colorWithWhite:alpha:", 1.0, UI.timeAlpha);
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.timeAlpha);
  }
  if (role === "track") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.0 : 1.0, UI.progressTrackAlpha);
  }
  if (role === "fill") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 1.0, UI.progressFillAlpha);
  }
  if (role === "artPlaceholderBg") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 0.22, light ? 0.12 : 0.72);
  }
  if (role === "artPlaceholderIcon") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.2 : 1.0, 0.50);
  }
  if (role === "waveform") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 1.0, 0.96);
  }
  if (role === "btnHero") {
    if (choice === "System Material") return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.playPauseAlpha);
  }
  if (role === "btnSide") {
    if (choice === "System Material") return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.sideButtonAlpha);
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
  const primary = BLUR_STYLES[choice] !== undefined ? BLUR_STYLES[choice] : 16;
  for (const style of [primary, 16, 17, 8, 2]) {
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

function applySoftShadow(view, width, height, radius, opacity, blurRadius, offsetY) {
  if (!view) return;
  safe("shadow", () => {
    const layer = safeCall(view, "layer");
    if (!layer) return;
    const UIColor = safeClass("UIColor");
    const black = UIColor ? safeCall(UIColor, "blackColor") : null;
    const cgBlack = black ? safeCall(black, "CGColor") : null;
    if (cgBlack) safeCall(layer, "setShadowColor:", cgBlack);
    safeCall(layer, "setShadowOpacity:", opacity);
    safeCall(layer, "setShadowRadius:", blurRadius);
    safeCall(layer, "setShadowOffset:", [0, offsetY]);

    const Bezier = safeClass("UIBezierPath");
    if (Bezier && canCall(Bezier, "bezierPathWithRoundedRect:cornerRadius:")) {
      const bp = safeCall(Bezier, "bezierPathWithRoundedRect:cornerRadius:", [0, 0, width, height], radius);
      const cgPath = bp ? safeCall(bp, "CGPath") : null;
      if (cgPath) safeCall(layer, "setShadowPath:", cgPath);
    }
  });
}

// Directional Liquid Glass specular rim:
// CAGradientLayer (bright top highlight fading to near-zero at bottom) masked by a
// continuous-curve CALayer border so corner geometry matches glassBody pixel-for-pixel.
function updateSpecularRim(w, h, cornerRadius, choice) {
  if (!glassBody) return;
  const glassLayer = safeCall(glassBody, "layer");
  if (!glassLayer) return;

  const builtGradient = safe("specularRim", () => {
    const UIColor = safeClass("UIColor");
    const CAGradient = safeClass("CAGradientLayer");
    const CALayer = safeClass("CALayer");
    if (!UIColor || !CAGradient || !CALayer) return false;

    const light = isLightStyle(choice);
    const white = light ? 0.0 : 1.0;
    const c1 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.20 : UI.rimTopAlphaDark);
    const c2 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.08 : UI.rimUpperMidAlphaDark);
    const c3 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.03 : UI.rimLowerMidAlphaDark);
    const c4 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.01 : UI.rimBottomAlphaDark);
    const cg1 = c1 ? safeCall(c1, "CGColor") : null;
    const cg2 = c2 ? safeCall(c2, "CGColor") : null;
    const cg3 = c3 ? safeCall(c3, "CGColor") : null;
    const cg4 = c4 ? safeCall(c4, "CGColor") : null;

    // Ensure CGColor handles are real object/pointer values (not plain JS numbers) before packing into NSArray
    if (!cg1 || !cg2 || !cg3 || !cg4 ||
        typeof cg1 === "number" || typeof cg2 === "number" ||
        typeof cg3 === "number" || typeof cg4 === "number") {
      return false;
    }

    if (!rimGradientLayer) {
      rimGradientLayer = safeCall(CAGradient, "layer");
      if (!rimGradientLayer) return false;
      safeCall(rimGradientLayer, "setStartPoint:", [0.5, 0.0]);
      safeCall(rimGradientLayer, "setEndPoint:", [0.5, 1.0]);
      safeCall(rimGradientLayer, "setLocations:", [0.0, 0.26, 0.64, 1.0]);
      safeCall(rimGradientLayer, "setZPosition:", 999);
      safeCall(glassLayer, "addSublayer:", rimGradientLayer);
    }

    if (!rimMaskLayer) {
      rimMaskLayer = safeCall(CALayer, "layer");
      if (!rimMaskLayer) return false;
      const clear = safeCall(UIColor, "clearColor");
      const solid = safeCall(UIColor, "whiteColor");
      const cgClear = clear ? safeCall(clear, "CGColor") : null;
      const cgSolid = solid ? safeCall(solid, "CGColor") : null;
      if (cgClear) safeCall(rimMaskLayer, "setBackgroundColor:", cgClear);
      if (cgSolid) safeCall(rimMaskLayer, "setBorderColor:", cgSolid);
      safeCall(rimMaskLayer, "setBorderWidth:", UI.rimWidth);
      safeCall(rimMaskLayer, "setCornerCurve:", "continuous");
      safeCall(rimGradientLayer, "setMask:", rimMaskLayer);
    }

    safeCall(rimGradientLayer, "setFrame:", [0, 0, w, h]);
    safeCall(rimGradientLayer, "setColors:", [cg1, cg2, cg3, cg4]);
    safeCall(rimMaskLayer, "setFrame:", [0, 0, w, h]);
    safeCall(rimMaskLayer, "setCornerRadius:", cornerRadius);
    // Clear any fallback flat border
    safeCall(glassLayer, "setBorderWidth:", 0);
    return true;
  }, false);

  if (!builtGradient) {
    // Graceful fallback: ultra-subtle hairline border if CAGradientLayer CGColor array is unavailable
    safe("rimFallback", () => {
      const UIColor = safeClass("UIColor");
      const fc = UIColor ? safeCall(UIColor, "colorWithWhite:alpha:", isLightStyle(choice) ? 0.0 : 1.0, UI.rimFallbackAlpha) : null;
      const cg = fc ? safeCall(fc, "CGColor") : null;
      if (cg) {
        safeCall(glassLayer, "setBorderWidth:", 0.5);
        safeCall(glassLayer, "setBorderColor:", cg);
      }
    });
  }
}

// ---------------- 2-Stage 6-bar Equalizer (Stage 1: MediaControls live audio, Stage 2: Organic CAKeyframeAnimation) ----------------
function equalizerWidth() {
  return Math.ceil(UI.eqBarCount * UI.eqBarWidth + (UI.eqBarCount - 1) * UI.eqBarGap);
}

// Stage 1: Probe MediaControls.framework native waveform classes safely
function initNativeWaveformOnce() {
  if (mruWaveformProbed) return;
  mruWaveformProbed = true;
  safe("probeMediaControls", () => {
    const names = ["MRUWaveformController", "MRUWaveformView", "MRUWaveformViewController", "MRUWaveformSettings", "MRUWaveformData"];
    let found = names.filter(n => !!safeClass(n));

    // If MediaControls is not loaded yet and resident dlopen is available, try loading it safely
    if (!found.length && mrTools && typeof mrTools.C === "function" && typeof mrTools.mem === "function") {
      try {
        mrTools.C("dlopen", mrTools.mem("/System/Library/PrivateFrameworks/MediaControls.framework/MediaControls"), 2n);
        found = names.filter(n => !!safeClass(n));
      } catch (e) {}
    }

    if (!found.length) {
      log("Waveform probe: MediaControls classes not loaded -> using organic CAKeyframeAnimation");
      return;
    }

    const CtrlCls = safeClass("MRUWaveformController");
    let ctrlSels = [];
    if (CtrlCls) {
      const inst = safeAllocInit("MRUWaveformController", "init");
      if (inst) {
        ctrlSels = [
          "setDelegate:", "setPlaying:", "setVisible:", "setRouteSupportsWaveform:",
          "waveform", "nowPlayingController", "setNowPlayingController:", "updateAnalyzer"
        ].filter(s => canCall(inst, s));

        const target = ensureActionTarget();
        if (target && canCall(inst, "setDelegate:")) {
          safeCall(inst, "setDelegate:", target);
          mruWaveformCtrl = inst;
        }
      }
    }

    log("Waveform probe: found=[" + found.join(",") + "]" +
      (ctrlSels.length ? (" MRUWaveformController[" + ctrlSels.join(",") + "]") : "") +
      " liveDelegate=" + (mruWaveformCtrl ? "ready" : "none"));
  });
}

function setNativeWaveformRunning(running) {
  if (!mruWaveformCtrl) return;
  safe("nativeWaveformToggle", () => {
    if (canCall(mruWaveformCtrl, "setVisible:")) safeCall(mruWaveformCtrl, "setVisible:", !!running);
    if (canCall(mruWaveformCtrl, "setPlaying:")) safeCall(mruWaveformCtrl, "setPlaying:", !!running);
    if (!running) {
      mruLiveActive = false;
    }
  });
}

function onNativeWaveformUpdate(data) {
  if (!active || !mediaState.isPlaying || !eqBars.length || !isCardVisible) return;
  safe("nativeWaveformUpdate", () => {
    if (!data) return;
    let amps = null;
    if (canCall(data, "amplitudes")) {
      amps = safeCall(data, "amplitudes");
    } else if (canCall(data, "data")) {
      amps = safeCall(data, "data");
    }
    if (!Array.isArray(amps) || !amps.length) return;

    let maxAmp = 0;
    const vals = [];
    for (let i = 0; i < UI.eqBarCount; i++) {
      const raw = amps[i < amps.length ? i : (amps.length - 1)];
      const v = Math.min(1, Math.max(0, toSafeNumber(raw, 0)));
      if (v > maxAmp) maxAmp = v;
      vals.push(v);
    }
    if (maxAmp <= 0.015) return; // silence / uninitialized frame

    mruLastLiveMs = Date.now();
    if (!mruLiveActive) {
      mruLiveActive = true;
      eqMode = "live-audio";
      // Stop synthetic CA animations so live audio amplitudes control bars directly
      for (const bar of eqBars) {
        if (!bar) continue;
        const layer = safeCall(bar, "layer");
        if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      }
      if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
      log("Equalizer switched to LIVE audio mode (MRUWaveformController)");
    }

    const cy = UI.eqHeight / 2;
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      if (!bar) continue;
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const h = spec.minH + vals[i] * (spec.maxH - spec.minH);
      const cx = i * (UI.eqBarWidth + UI.eqBarGap) + UI.eqBarWidth / 2;
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, h]);
      safeCall(bar, "setCenter:", [cx, cy]);
    }
  });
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

// Stage 2: Organic multi-keyframe CAKeyframeAnimation with per-band profiles & track-seeded rhythm
function applyBarOrganicAnimation(bar, spec, barIndex) {
  const layer = safeCall(bar, "layer");
  if (!layer || !canCall(layer, "addAnimation:forKey:")) return "";

  const seed = eqTrackSeed || 1337;
  // Deterministic tempo factor per track (0.84x .. 1.16x) so each song feels distinct
  const tempoScale = 0.84 + ((seed % 33) / 100);
  const curveIdx = ((seed >>> (barIndex * 2)) + barIndex) % spec.curves.length;
  const normCurve = spec.curves[curveIdx];
  const heights = normCurve.map(v => Number((spec.minH + v * (spec.maxH - spec.minH)).toFixed(2)));
  const duration = Number((spec.baseDuration * tempoScale).toFixed(2));
  const phase = Number((((((seed >>> 4) + barIndex * 197) % 100) / 100) * duration).toFixed(2));

  const CAKeyframe = safeClass("CAKeyframeAnimation");
  if (CAKeyframe && canCall(CAKeyframe, "animationWithKeyPath:")) {
    const anim = safeCall(CAKeyframe, "animationWithKeyPath:", "bounds.size.height");
    if (anim) {
      safeCall(anim, "setValues:", heights);
      safeCall(anim, "setKeyTimes:", spec.times);
      safeCall(anim, "setDuration:", duration);
      safeCall(anim, "setRepeatCount:", 1e20);
      safeCall(anim, "setRemovedOnCompletion:", false);
      safeCall(anim, "setTimeOffset:", phase);
      safeCall(anim, "setCalculationMode:", "cubic"); // kCAAnimationCubic smooth musical spline

      const CAMTF = safeClass("CAMediaTimingFunction");
      if (CAMTF) {
        const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
        if (ease) safeCall(anim, "setTimingFunction:", ease);
      }

      safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
      return "keyframe";
    }
  }

  // Fallback to CABasicAnimation if CAKeyframeAnimation is unavailable
  const CABasic = safeClass("CABasicAnimation");
  if (CABasic && canCall(CABasic, "animationWithKeyPath:")) {
    const anim = safeCall(CABasic, "animationWithKeyPath:", "bounds.size.height");
    if (anim) {
      safeCall(anim, "setFromValue:", makeNSNumber(spec.minH));
      safeCall(anim, "setToValue:", makeNSNumber(spec.maxH));
      safeCall(anim, "setDuration:", 0.48 + barIndex * 0.05);
      safeCall(anim, "setAutoreverses:", true);
      safeCall(anim, "setRepeatCount:", 1e20);
      safeCall(anim, "setRemovedOnCompletion:", false);
      safeCall(anim, "setTimeOffset:", phase * 0.25);
      safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
      return "basic";
    }
  }

  return "";
}

function syncEqualizerState(shouldAnimate) {
  if (!eqContainer || !eqBars.length) return;
  const want = !!shouldAnimate;

  // If live audio stopped sending frames for > 3s while playing, fall back cleanly to organic keyframes
  if (want && mruLiveActive && (Date.now() - mruLastLiveMs) > 3000) {
    mruLiveActive = false;
    eqAnimating = false;
  }

  if (want === eqAnimating) return;

  if (want) {
    initNativeWaveformOnce();
    setNativeWaveformRunning(true);

    if (!mruLiveActive) {
      let modeHit = "";
      let animatedCount = 0;
      safe("eqStart", () => {
        setEqBarsResting(true, false);
        for (let i = 0; i < eqBars.length; i++) {
          const bar = eqBars[i];
          const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
          const kind = bar ? applyBarOrganicAnimation(bar, spec, i) : "";
          if (kind) {
            animatedCount++;
            if (!modeHit) modeHit = kind;
          }
        }
        if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
      });
      eqMode = animatedCount > 0 ? modeHit : "static";
      if (animatedCount === 0) {
        log("WARN: CoreAnimation equalizer unavailable; using static 6-bar fallback");
      }
    }
    eqAnimating = true;
  } else {
    setNativeWaveformRunning(false);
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
function computeRootCardRect(rootView) {
  const b = safeCall(rootView, "bounds");
  if (!isValidRect(b) || b[2] <= 0 || b[3] <= 0) return null;

  const pw = b[2];
  const ph = b[3];
  const sideInset = prefNumber("sideInset", UI.minSideInset, UI.maxSideInset, UI.defaultSideInset);
  const desiredH = prefNumber("cardHeight", UI.minHeight, UI.maxHeight, UI.defaultHeight);

  let defaultBottom = UI.defaultBottomOffset;
  const insets = safeCall(rootView, "safeAreaInsets");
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

// Always attach directly to SBRootFolderView (proven reliable hit-testing for transport buttons),
// while holding a read-only reference to SBIconScrollView for Page 1 scroll-offset checks.
function resolveAttachmentTarget(rootFound) {
  const rfv = rootFound.view;
  const rootCardRect = computeRootCardRect(rfv);
  if (!rootCardRect) return null;

  let sv = null;
  if (canCall(rfv, "scrollView")) {
    const candidate = safeCall(rfv, "scrollView");
    if (candidate && isKindOf(candidate, "UIScrollView")) {
      sv = candidate;
    }
  }
  const p1x = sv ? computePage1X(rfv, sv) : 0;

  return {
    rootView: rfv,
    scrollView: sv,
    parent: rfv,
    page1X: p1x,
    cardFrame: rootCardRect,
    detail: sv ? ("scrollView=" + classNameOf(sv) + " page1X=" + p1x) : "no-scrollView"
  };
}

function computeCurrentCardFrame() {
  if (!rootFolderView) return null;
  return computeRootCardRect(rootFolderView);
}

function layoutCardSubviews(w, h) {
  const padX = UI.padX;
  const delta = h - UI.defaultHeight;
  const topY = Math.max(12, Math.round(UI.padTop + delta * 0.18));
  const artSize = UI.artworkSize;
  const cornerRadius = prefCornerRadius(h);

  // Outer shadow + inner clipped glass body
  applySoftShadow(cardView, w, h, cornerRadius, UI.cardShadowOpacity, UI.cardShadowRadius, UI.cardShadowOffsetY);
  if (glassBody) {
    safeCall(glassBody, "setFrame:", [0, 0, w, h]);
    const gl = safeCall(glassBody, "layer");
    if (gl) safeCall(gl, "setCornerRadius:", cornerRadius);
  }
  if (ambientArtView) safeCall(ambientArtView, "setFrame:", [0, 0, w, h]);
  if (blurView) safeCall(blurView, "setFrame:", [0, 0, w, h]);
  if (scrimView) safeCall(scrimView, "setFrame:", [0, 0, w, h]);
  updateSpecularRim(w, h, cornerRadius, currentBlurChoice);

  // ---- Row 1: Concentric Artwork (with soft shadow) + Tight Title/Artist + Delicate 6-bar Equalizer ----
  const artCorner = Math.max(10, Math.min(UI.artworkCornerRadius, cornerRadius - padX > 8 ? cornerRadius - padX : UI.artworkCornerRadius));
  if (artworkShadowView) {
    safeCall(artworkShadowView, "setFrame:", [padX, topY, artSize, artSize]);
    applySoftShadow(artworkShadowView, artSize, artSize, artCorner, UI.artworkShadowOpacity, UI.artworkShadowRadius, UI.artworkShadowOffsetY);
  }
  if (artworkView) {
    safeCall(artworkView, "setFrame:", [0, 0, artSize, artSize]);
    const al = safeCall(artworkView, "layer");
    if (al) safeCall(al, "setCornerRadius:", artCorner);
  }

  const eqW = equalizerWidth();
  const textX = padX + artSize + UI.artworkGap;
  const textW = Math.max(80, w - textX - padX - eqW - 12);
  const blockH = UI.titleHeight + UI.titleArtistGap + UI.artistHeight;
  const titleY = topY + Math.round((artSize - blockH) / 2);

  if (titleLabel) safeCall(titleLabel, "setFrame:", [textX, titleY, textW, UI.titleHeight]);
  if (artistLabel) safeCall(artistLabel, "setFrame:", [textX, Math.round(titleY + UI.titleHeight + UI.titleArtistGap), textW, UI.artistHeight]);
  if (eqContainer) {
    safeCall(eqContainer, "setFrame:", [
      w - padX - eqW,
      topY + Math.round((artSize - UI.eqHeight) / 2),
      eqW,
      UI.eqHeight
    ]);
  }

  // ---- Row 2: Compact Elapsed + Vibrancy Capsule Progress Bar + Compact Remaining ----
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

  // ---- Row 3: Hierarchical Centered Transport Controls ----
  const midGap = Math.max(4, Math.round(UI.midToBottomGap + delta * 0.22));
  const btnAreaTop = progRowY + UI.timeLabelHeight + midGap;
  const padBottom = Math.max(6, Math.round(UI.padBottom + delta * 0.12));
  const availH = Math.max(38, h - btnAreaTop - padBottom);
  const btnW = UI.buttonHitWidth;
  const btnH = Math.min(UI.buttonHitHeight, availH);
  const btnY = Math.min(h - btnH - 6, Math.round(btnAreaTop + (availH - btnH) / 2));
  const cx = Math.round(w / 2);
  const spacing = Math.min(UI.buttonSpacing, Math.max(66, Math.round(w * 0.22)));

  if (prevButton) safeCall(prevButton, "setFrame:", [cx - spacing - Math.round(btnW / 2), btnY, btnW, btnH]);
  if (toggleButton) safeCall(toggleButton, "setFrame:", [cx - Math.round(btnW / 2), btnY, btnW, btnH]);
  if (nextButton) safeCall(nextButton, "setFrame:", [cx + spacing - Math.round(btnW / 2), btnY, btnW, btnH]);
}

function applyThemeColors(choice) {
  const titleColor = makeColor(choice, "title");
  const artistColor = makeColor(choice, "artist");
  const timeColor = makeColor(choice, "time");
  const trackColor = makeColor(choice, "track");
  const fillColor = makeColor(choice, "fill");
  const artBg = makeColor(choice, "artPlaceholderBg");
  const artIconTint = makeColor(choice, "artPlaceholderIcon");
  const waveColor = makeColor(choice, "waveform");
  const scrimColor = makeColor(choice, "scrim");
  const btnHeroColor = makeColor(choice, "btnHero");
  const btnSideColor = makeColor(choice, "btnSide");

  if (scrimView && scrimColor) safeCall(scrimView, "setBackgroundColor:", scrimColor);
  if (ambientArtView) safeCall(ambientArtView, "setAlpha:", isLightStyle(choice) ? 0.10 : UI.ambientArtworkAlpha);
  if (titleLabel && titleColor) safeCall(titleLabel, "setTextColor:", titleColor);
  if (artistLabel && artistColor) safeCall(artistLabel, "setTextColor:", artistColor);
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

  setButtonSymbol(prevButton, "backward.fill", UI.sideIconSize, "⏮", btnSideColor);
  setButtonSymbol(
    toggleButton,
    mediaState.isPlaying ? "pause.fill" : "play.fill",
    UI.playPauseIconSize,
    mediaState.isPlaying ? "⏸" : "▶",
    btnHeroColor
  );
  setButtonSymbol(nextButton, "forward.fill", UI.sideIconSize, "⏭", btnSideColor);
  if (prevButton) safeCall(prevButton, "setAlpha:", UI.sideButtonAlpha);
  if (toggleButton) safeCall(toggleButton, "setAlpha:", UI.playPauseAlpha);
  if (nextButton) safeCall(nextButton, "setAlpha:", UI.sideButtonAlpha);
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
  // Outer shadow host (strictly card-sized so touches outside pass through natively)
  const card = safeAllocInit("UIView", "initWithFrame:", frame);
  if (!card) return null;

  const w = frame[2];
  const h = frame[3];
  const cornerRadius = prefCornerRadius(h);
  const choice = prefBlurChoice();
  currentBlurChoice = choice;

  safeCall(card, "setTag:", TAG);
  safeCall(card, "setClipsToBounds:", false); // allow soft outer drop shadow
  safeCall(card, "setUserInteractionEnabled:", true);
  safeCall(card, "setAutoresizingMask:", 2 | 8); // FlexibleWidth | FlexibleTopMargin

  const UIColor = safeClass("UIColor");
  const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
  if (clearColor) safeCall(card, "setBackgroundColor:", clearColor);

  // Inner clipped Liquid Glass surface
  const body = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
  if (!body) return null;
  safeCall(body, "setClipsToBounds:", true);
  safeCall(body, "setUserInteractionEnabled:", true);
  safeCall(body, "setAutoresizingMask:", 2 | 16);
  if (clearColor) safeCall(body, "setBackgroundColor:", clearColor);
  const bodyLayer = safeCall(body, "layer");
  if (bodyLayer) {
    safeCall(bodyLayer, "setMasksToBounds:", true);
    safeCall(bodyLayer, "setCornerRadius:", cornerRadius);
    safeCall(bodyLayer, "setCornerCurve:", "continuous");
  }
  safeCall(card, "addSubview:", body);

  // 1a. Diffused ambient artwork glow behind ultra-thin blur
  const amb = safeAllocInit("UIImageView", "initWithFrame:", [0, 0, w, h]);
  if (amb) {
    safeCall(amb, "setContentMode:", 2); // ScaleAspectFill
    safeCall(amb, "setAlpha:", UI.ambientArtworkAlpha);
    safeCall(amb, "setAutoresizingMask:", 2 | 16);
    safeCall(amb, "setUserInteractionEnabled:", false);
    safeCall(body, "addSubview:", amb);
  }

  // 1b. Ultra-thin dark blur backdrop (non-interactive)
  let bv = null;
  const effect = makeBlurEffect(choice);
  if (effect) bv = safeAllocInit("UIVisualEffectView", "initWithEffect:", effect);
  if (bv) {
    safeCall(bv, "setFrame:", [0, 0, w, h]);
    safeCall(bv, "setAutoresizingMask:", 2 | 16);
    safeCall(bv, "setUserInteractionEnabled:", false);
    safeCall(body, "addSubview:", bv);
  } else if (UIColor) {
    const fallbackBg = safeCall(UIColor, "colorWithWhite:alpha:", 0.12, 0.78);
    if (fallbackBg) safeCall(body, "setBackgroundColor:", fallbackBg);
  }

  // 1c. Ultra-light dark glass scrim (preserves translucency)
  const scrim = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
  if (scrim) {
    safeCall(scrim, "setAutoresizingMask:", 2 | 16);
    safeCall(scrim, "setUserInteractionEnabled:", false);
    safeCall(body, "addSubview:", scrim);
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

  // 2. Artwork with soft drop shadow host + concentric continuous-curve clipped image view
  const artShadow = safeAllocInit("UIView", "initWithFrame:", [UI.padX, UI.padTop, UI.artworkSize, UI.artworkSize]);
  const art = safeAllocInit("UIImageView", "initWithFrame:", [0, 0, UI.artworkSize, UI.artworkSize]);
  if (artShadow && art) {
    safeCall(artShadow, "setClipsToBounds:", false);
    safeCall(artShadow, "setUserInteractionEnabled:", false);
    if (clearColor) safeCall(artShadow, "setBackgroundColor:", clearColor);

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

    safeCall(artShadow, "addSubview:", art);
    safeCall(body, "addSubview:", artShadow);
  }

  // 3. Title (SF Pro Semibold, alpha 0.95) & Artist (SF Pro Regular, alpha 0.60)
  const tLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, 200, UI.titleHeight]);
  if (tLbl) {
    safeCall(tLbl, "setText:", "Not Playing");
    safeCall(tLbl, "setNumberOfLines:", 1);
    safeCall(tLbl, "setLineBreakMode:", 4); // NSLineBreakByTruncatingTail
    safeCall(tLbl, "setUserInteractionEnabled:", false);
    const f = makeFont(UI.titleFontSize, UI.titleFontWeight, false);
    if (f) safeCall(tLbl, "setFont:", f);
    safeCall(body, "addSubview:", tLbl);
  }

  const aLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, 200, UI.artistHeight]);
  if (aLbl) {
    safeCall(aLbl, "setText:", "");
    safeCall(aLbl, "setNumberOfLines:", 1);
    safeCall(aLbl, "setLineBreakMode:", 4);
    safeCall(aLbl, "setUserInteractionEnabled:", false);
    const f = makeFont(UI.artistFontSize, UI.artistFontWeight, false);
    if (f) safeCall(aLbl, "setFont:", f);
    safeCall(body, "addSubview:", aLbl);
  }

  // 4. Delicate 6-bar GPU CoreAnimation equalizer (top-right)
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
    safeCall(body, "addSubview:", eqHost);
  }

  // 5. Compact monospaced Semibold time labels + vibrancy capsule progress bar
  const timeFont = makeFont(UI.timeFontSize, UI.timeFontWeight, true);
  const eLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, UI.elapsedLabelWidth, UI.timeLabelHeight]);
  if (eLbl) {
    safeCall(eLbl, "setText:", "--:--");
    safeCall(eLbl, "setTextAlignment:", 0);
    safeCall(eLbl, "setNumberOfLines:", 1);
    safeCall(eLbl, "setUserInteractionEnabled:", false);
    if (timeFont) safeCall(eLbl, "setFont:", timeFont);
    safeCall(body, "addSubview:", eLbl);
  }

  const rLbl = safeAllocInit("UILabel", "initWithFrame:", [0, 0, UI.remainingLabelWidth, UI.timeLabelHeight]);
  if (rLbl) {
    safeCall(rLbl, "setText:", "--:--");
    safeCall(rLbl, "setTextAlignment:", 2);
    safeCall(rLbl, "setNumberOfLines:", 1);
    safeCall(rLbl, "setUserInteractionEnabled:", false);
    if (timeFont) safeCall(rLbl, "setFont:", timeFont);
    safeCall(body, "addSubview:", rLbl);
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
    safeCall(body, "addSubview:", track);
  }

  // 6. Transport buttons (Prev / Hero Play-Pause / Next)
  const UIButton = safeClass("UIButton");
  const makeBtn = (action, tag) => {
    if (!UIButton) return null;
    const btn = safeCall(UIButton, "buttonWithType:", 0) ||
      safeAllocInit("UIButton", "initWithFrame:", [0, 0, UI.buttonHitWidth, UI.buttonHitHeight]);
    if (!btn) return null;
    safeCall(btn, "setUserInteractionEnabled:", true);
    wireButton(btn, action, tag);
    safeCall(body, "addSubview:", btn);
    return btn;
  };

  cardView = card;
  glassBody = body;
  ambientArtView = amb;
  blurView = bv;
  scrimView = scrim;
  rimGradientLayer = null;
  rimMaskLayer = null;
  artworkShadowView = artShadow;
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
      const btnHeroColor = makeColor(currentBlurChoice, "btnHero");
      setButtonSymbol(
        toggleButton,
        mediaState.isPlaying ? "pause.fill" : "play.fill",
        UI.playPauseIconSize,
        mediaState.isPlaying ? "⏸" : "▶",
        btnHeroColor
      );
    }

    if (artworkView && mediaState.artworkKey !== lastRenderedArtworkKey) {
      lastRenderedArtworkKey = mediaState.artworkKey;
      let appliedImg = null;
      let ambientImg = null;
      if (artData) {
        const UIImage = safeClass("UIImage");
        const full = UIImage ? safeCall(UIImage, "imageWithData:", artData) : null;
        if (full) {
          appliedImg = (canCall(full, "imageByPreparingThumbnailOfSize:") &&
            safeCall(full, "imageByPreparingThumbnailOfSize:", [UI.artworkThumbPx, UI.artworkThumbPx])) || full;
          // Tiny 24x24 thumbnail bilinearly stretched behind ultra-thin blur for soft ambient glass tint
          ambientImg = (canCall(full, "imageByPreparingThumbnailOfSize:") &&
            safeCall(full, "imageByPreparingThumbnailOfSize:", [UI.ambientThumbPx, UI.ambientThumbPx])) || appliedImg;
        }
      }
      if (appliedImg) {
        safeCall(artworkView, "setContentMode:", 2); // ScaleAspectFill
        safeCall(artworkView, "setImage:", appliedImg);
        if (ambientArtView) safeCall(ambientArtView, "setImage:", ambientImg);
      } else {
        safeCall(artworkView, "setContentMode:", 4); // Center
        const placeholderImg = makeSymbolImage("music.note", UI.placeholderSymbolSize, 5);
        safeCall(artworkView, "setImage:", placeholderImg);
        if (ambientArtView) safeCall(ambientArtView, "setImage:", null);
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
    if (rootFolderView && rootFolderView !== parentView) removeLeftoverCards(rootFolderView);
    if (homeScrollView && homeScrollView !== parentView) removeLeftoverCards(homeScrollView);
    rootFolderView = null;
    homeScrollView = null;
    parentView = null;
    cardView = null;
    glassBody = null;
    ambientArtView = null;
    blurView = null;
    scrimView = null;
    rimGradientLayer = null;
    rimMaskLayer = null;
    artworkShadowView = null;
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
    lastVisibilityLogKey = "";
    isCardVisible = true;
    pausedSinceMs = 0;
    autoHidden = false;
    autoHideTimerToken++;
    overlayFlags.today = false;
    overlayFlags.library = false;
    overlayFlags.spotlight = false;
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

    const resolved = resolveAttachmentTarget(found);
    if (!resolved || !resolved.parent || !resolved.cardFrame) {
      log("View add FAILED (" + reason + "): invalid bounds on root=" + found.actualClass);
      return false;
    }

    rootFolderView = resolved.rootView;
    homeScrollView = resolved.scrollView;
    page1X = resolved.page1X;

    const parent = resolved.parent;
    const frame = resolved.cardFrame;

    removeLeftoverCards(rootFolderView);
    if (homeScrollView) removeLeftoverCards(homeScrollView);

    const card = buildCard(frame);
    if (!card) {
      log("View add FAILED (" + reason + "): could not create card for parent=" + classNameOf(parent));
      return false;
    }

    safeCall(parent, "addSubview:", card);
    safeCall(parent, "bringSubviewToFront:", card);
    safe("whenGone", () => whenGone(card, "setHidden:", 1));

    const actualSuper = safeCall(card, "superview");
    const ok = !!actualSuper;
    const actualParentClass = ok ? classNameOf(actualSuper) : classNameOf(parent);

    if (ok) {
      parentView = parent;
      cardView = card;
      isCardVisible = true; // matches freshly built card (alpha=1, userInteractionEnabled=true)
      lastParentBounds = safeCall(rootFolderView, "bounds");
      const parentFrame = safeCall(parent, "frame");
      log("View add SUCCESS (" + reason + "): parent=" + actualParentClass +
        " parentFrame=" + JSON.stringify(parentFrame) +
        " cardFrame=" + JSON.stringify(frame) +
        " (" + resolved.detail + ")");
      probeMediaControlSelectorsOnce();
      probeVisibilityAPIsOnce();
      registerObserversAndHooks();
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("attach", false);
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

    const b = safeCall(rootFolderView || parentView, "bounds");
    const boundsChanged = isValidRect(b) && !sameRect(b, lastParentBounds);
    const choice = prefBlurChoice();
    const styleChanged = choice !== currentBlurChoice;
    if (styleChanged) currentBlurChoice = choice;

    if (force || boundsChanged || styleChanged) {
      const frame = computeCurrentCardFrame();
      if (frame) {
        safeCall(cardView, "setFrame:", frame);
        layoutCardSubviews(frame[2], frame[3]);
        lastParentBounds = b;
      }
    }

    if (force || styleChanged) {
      if (blurView) {
        const eff = makeBlurEffect(choice);
        if (eff) safeCall(blurView, "setEffect:", eff);
      }
      applyThemeColors(choice);
    }

    if (safeCall(cardView, "isHidden")) safeCall(cardView, "setHidden:", false);

    if (isCardVisible) {
      const subs = safeCall(parentView, "subviews");
      if (Array.isArray(subs) && subs.length > 0) {
        const lastSub = subs[subs.length - 1];
        if (!lastSub || safeCall(lastSub, "tag") !== TAG) {
          safeCall(parentView, "bringSubviewToFront:", cardView);
        }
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

  // If detached, try reattaching
  if (!cardView || !parentView) {
    attach("heartbeat");
    return;
  }

  reconcileStaleOverlayFlags();
  // Catch auto-hide elapsed while device slept or screen was off
  if (!mediaState.isPlaying && !autoHidden && pausedSinceMs > 0) {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);
    if (mins > 0 && (Date.now() - pausedSinceMs) >= mins * 60000) {
      autoHidden = true;
      log("Auto-hide triggered (heartbeat) after " + mins + " min paused/idle");
    }
  }
  applyCardPageVisibility("heartbeat", true);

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
  log("Prefs changed: updating card layout/style/auto-hide");
  updateLayoutAndStyle(true);
  updateAutoHideState("prefs", true);
});

onSwitch(on => {
  active = !!on;
  if (active) {
    log("Switched ON");
    lastLoggedSignature = "";
    pausedSinceMs = 0;
    autoHidden = false;
    autoHideTimerToken++;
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
