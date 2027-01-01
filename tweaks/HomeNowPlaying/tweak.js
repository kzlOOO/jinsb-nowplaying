// HomeNowPlaying (v0.4.8) for jinsb
// Target: iPhone 17 Pro / iOS 27.2.1 (SpringBoard Home Screen Page 1 dock area)
// Native iOS 27 Liquid Glass Now Playing card:
//   - Attached directly to SBRootFolderView for guaranteed button & scrub bar hit-testing
//   - Decoupled page/overlay (isPageHidden) & auto-hide (isIdleHidden) visibility with 0.5s heartbeat cooldown
//   - Pure UIGlassEffect (zero duplicate custom rim/shadow) with MTMaterialView / UIBlurEffect fallbacks
//   - Zero periodic card/glass/border redraws; transform-safe bounds+center geometry updates
//   - Calm, never-resetting 120Hz GPU 6-bar equalizer (16pt max, 2.0-2.9s cycles, staggered wave offsets)
//   - Multi-tier track skip (SBMediaController / MediaRemote / MPMusicPlayerController) + interactive seek bar
// Compatible with both resident mode (resident.js) and bridge mode (Script.m).

const VERSION = "0.4.8";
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

  // Ultra-clear Liquid Glass depth, subtle ambient glow, 0.5pt glass rim & soft card shadow
  darkScrimAlpha: 0.0,         // zero muddy dark overlay on clear glass & ultra-thin blur
  darkThinScrimAlpha: 0.04,    // barely perceptible tint only when user explicitly selects "Dark Thin"
  ambientArtworkAlpha: 0.09,   // delicate 8..12% album color harmony without darkening wallpaper
  ambientThumbPx: 24,          // tiny blurred-on-upscale thumbnail (zero CPU filter cost)
  rimWidth: 0.5,               // pt (0.5pt refined glass specular rim)
  rimTopAlpha: 0.26,           // 0.22..0.28 luminous top-edge highlight
  rimCornerAlpha: 0.14,        // gentle corner catch-light
  rimMidAlpha: 0.07,
  rimBottomAlpha: 0.04,        // fades softly to 0.04 at bottom so glass contour stays crisp
  topHighlightFallbackAlpha: 0.24,
  textShadowOpacity: 0.20,     // micro text/button legibility shadow over bright wallpapers
  textShadowRadius: 2.0,
  textShadowOffsetY: 0.5,
  cardShadowOpacity: 0.20,
  cardShadowRadius: 20,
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
  artworkShadowOpacity: 0.26,  // soft depth shadow behind artwork
  artworkShadowRadius: 8,
  artworkShadowOffsetY: 4,
  placeholderSymbolSize: 23,

  titleFontSize: 16.5,         // SF Pro Semibold 16..17pt
  titleFontWeight: 0.3,        // UIFontWeightSemibold
  titleAlpha: 0.92,
  titleHeight: 21,
  artistFontSize: 14.5,        // SF Pro Regular 14..15pt
  artistFontWeight: 0.0,       // UIFontWeightRegular
  artistAlpha: 0.58,
  artistHeight: 19,
  titleArtistGap: 2.5,         // tight Apple typography spacing (2..3pt)

  // Calm, native-style 120Hz GPU 6-bar Equalizer (16pt max height, 2.5pt rounded capsules)
  // 4-5 smooth easeInEaseOut keyframes with 2.0-2.9s cycles, restrained band amplitudes, and staggered offsets.
  // Strictly guarded by isWaveformAnimating so periodic 1s updates NEVER reset or touch running animations.
  eqBarCount: 6,
  eqBarWidth: 2.5,
  eqBarGap: 2.2,
  eqHeight: 18,
  eqBaseHeight: 16,            // 16pt max bar height scaled symmetrically via anchorPoint (0.5, 0.5)
  eqPausedScaleY: 0.18,        // ~2.9pt resting dot when paused
  eqPlayingRestScaleY: 0.42,   // calm mid-height model transform while playing
  eqAlphaPlaying: 0.74,        // translucent vibrancy presence
  eqAlphaPaused: 0.24,
  eqPauseAnimDuration: 0.22,
  eqBarsSpec: [
    // Bar 0 (left outer): 0.20..0.42, 2.30s keyframe / 1.35s basic half-cycle
    {
      minScale: 0.20, maxScale: 0.42, duration: 2.30, basicDuration: 1.35, timeOffset: 0.00,
      values: [0.22, 0.42, 0.20, 0.36, 0.22],
      times:  [0.00, 0.28, 0.55, 0.80, 1.00]
    },
    // Bar 1 (left mid): 0.24..0.60, 2.70s keyframe / 1.55s basic half-cycle
    {
      minScale: 0.24, maxScale: 0.60, duration: 2.70, basicDuration: 1.55, timeOffset: 0.55,
      values: [0.26, 0.58, 0.24, 0.52, 0.26],
      times:  [0.00, 0.26, 0.54, 0.79, 1.00]
    },
    // Bar 2 (center-left): 0.28..0.78, 2.90s keyframe / 1.70s basic half-cycle
    {
      minScale: 0.28, maxScale: 0.78, duration: 2.90, basicDuration: 1.70, timeOffset: 1.15,
      values: [0.30, 0.78, 0.28, 0.64, 0.30],
      times:  [0.00, 0.25, 0.52, 0.78, 1.00]
    },
    // Bar 3 (center-right): 0.28..0.78, 2.00s keyframe / 1.15s basic half-cycle
    {
      minScale: 0.28, maxScale: 0.78, duration: 2.00, basicDuration: 1.15, timeOffset: 1.70,
      values: [0.32, 0.74, 0.28, 0.68, 0.32],
      times:  [0.00, 0.27, 0.56, 0.82, 1.00]
    },
    // Bar 4 (right mid): 0.24..0.60, 2.50s keyframe / 1.45s basic half-cycle
    {
      minScale: 0.24, maxScale: 0.60, duration: 2.50, basicDuration: 1.45, timeOffset: 0.85,
      values: [0.24, 0.60, 0.28, 0.50, 0.24],
      times:  [0.00, 0.24, 0.53, 0.77, 1.00]
    },
    // Bar 5 (right outer): 0.20..0.42, 2.10s keyframe / 1.25s basic half-cycle
    {
      minScale: 0.20, maxScale: 0.42, duration: 2.10, basicDuration: 1.25, timeOffset: 1.45,
      values: [0.20, 0.40, 0.24, 0.42, 0.20],
      times:  [0.00, 0.29, 0.58, 0.81, 1.00]
    }
  ],

  // Middle row: interactive vibrancy capsule progress bar + restrained monospaced time labels
  timeFontSize: 11.5,          // 11..12pt monospacedDigit Semibold
  timeFontWeight: 0.3,         // UIFontWeightSemibold
  timeAlpha: 0.52,
  timeLabelHeight: 15,
  elapsedLabelWidth: 38,
  remainingLabelWidth: 44,     // extra room for leading "-"
  timeBarGap: 7,               // tight cohesion with bar
  progressHeight: 6.0,         // slim resting capsule
  progressScrubHeight: 9.5,    // expanded capsule while scrubbing (native Apple Music feel)
  progressHitHeight: 30,       // generous transparent vertical hit zone (28..32pt)
  progressHitPadX: 8,          // generous horizontal hit forgiveness on bar edges
  progressTrackAlpha: 0.16,    // delicate frosted vibrancy groove
  progressFillAlpha: 0.68,     // translucent vibrancy fill at rest
  progressFillScrubAlpha: 0.90,// brightened fill while actively scrubbing
  progressScrubAnimDuration: 0.14,

  // Bottom row: tighter Apple-proportioned transport controls + spring press physics
  buttonHitWidth: 58,
  buttonHitHeight: 46,
  buttonSpacing: 62,           // tighter centered spacing (Apple Lock Screen / Music proportion)
  playPauseIconSize: 32,       // clear hero centerpiece
  playPauseAlpha: 0.92,
  sideIconSize: 21,            // refined subordinate prev/next size (~0.65x of hero)
  sideButtonAlpha: 0.78,
  buttonSymbolWeight: 6,       // UIImageSymbolWeightSemibold
  buttonPressScale: 0.85,      // tactile press scale (0.85 -> 1.0 spring)
  buttonPressDownDuration: 0.08,
  buttonSpringStiffness: 380.0,
  buttonSpringDamping: 18.0,

  // Snappy visibility fade durations & Auto-Hide defaults
  fadeOutDuration: 0.11,       // crisp 110ms fade-out on drag start / folder open / overlay
  fadeInDuration: 0.13,        // snappy 130ms predictive fade-in on return to Page 1
  defaultAutoHideMinutes: 3    // 0 = disabled
};

const BLUR_STYLES = {
  "Liquid Glass": 16,         // Ultra-clear UIGlassEffect(Clear->Regular) -> MTMaterialView -> Dark Ultra Thin
  "Liquid Glass Regular": 16, // Frosted UIGlassEffect(Regular) -> MTMaterialView -> Dark Ultra Thin
  "Liquid Glass Clear": 16,   // Alias for Clear UIGlassEffect
  "Dark Ultra Thin": 16,      // Legacy default -> UIGlassEffect -> MTMaterialView -> UIBlurEffect(16)
  "Dark Thin": 17,            // UIBlurEffectStyleSystemThinMaterialDark
  "System Material": 8,       // UIBlurEffectStyleSystemMaterial
  "Light Thin": 12            // UIBlurEffectStyleSystemThinMaterialLight
};

// MediaRemote info dictionary keys & command constants
const MR_TITLE = "kMRMediaRemoteNowPlayingInfoTitle";
const MR_ARTIST = "kMRMediaRemoteNowPlayingInfoArtist";
const MR_ALBUM = "kMRMediaRemoteNowPlayingInfoAlbum";
const MR_ARTWORK = "kMRMediaRemoteNowPlayingInfoArtworkData";
const MR_ARTWORK_ID = "kMRMediaRemoteNowPlayingInfoArtworkIdentifier";
const MR_DURATION = "kMRMediaRemoteNowPlayingInfoDuration";
const MR_ELAPSED = "kMRMediaRemoteNowPlayingInfoElapsedTime";
const MR_TIMESTAMP = "kMRMediaRemoteNowPlayingInfoTimestamp";
const MR_RATE = "kMRMediaRemoteNowPlayingInfoPlaybackRate";
const MR_CMD_TOGGLE = 2;             // kMRTogglePlayPause
const MR_CMD_NEXT = 4;               // kMRNextTrack
const MR_CMD_PREV = 5;               // kMRPreviousTrack
const MR_CMD_CHANGE_POSITION = 24;   // kMRChangePlaybackPositionCommand
const MR_OPT_PLAYBACK_POSITION = "kMRMediaRemoteOptionPlaybackPosition";

let active = true;
let rootFolderView = null;   // SBRootFolderView (Home Screen root container)
let homeScrollView = null;   // SBIconScrollView (read-only reference for Page 1 offset checks)
let parentView = null;       // direct superview of cardView (SBRootFolderView)
let page1X = 0;              // Page 1 horizontal origin inside homeScrollView
let cardView = null;         // outer shadow host (clipsToBounds = false)
let glassBody = null;        // inner clipped continuous-curve glass surface
let ambientArtView = null;   // diffused artwork color bleed behind glass
let blurView = null;         // active backdrop view (UIVisualEffectView or MTMaterialView)
let activeMaterialKind = "none";
let scrimView = null;
let rimOverlayView = null;   // unified rim host inside glassBody (prevents independent border flash)
let rimGradientLayer = null; // 0.5pt glass specular rim inside rimOverlayView
let rimMaskLayer = null;     // continuous-curve hairline border mask
let topHighlightView = null; // 0.5pt top-only highlight fallback inside rimOverlayView
let artworkShadowView = null;
let artworkView = null;
let titleLabel = null;
let artistLabel = null;
let eqContainer = null;
let eqBars = [];
let isWaveformAnimating = false;
let eqTrackSeed = 0;
let eqAppliedTrackKey = "";
let mcControlsProbed = false;
let elapsedLabel = null;
let remainingLabel = null;
let progressHitView = null;  // 30pt tall interactive touch target for tap & drag scrubbing
let progressTrack = null;
let progressFill = null;
let scrubPressGesture = null;
let scrubTapGesture = null;
let isScrubbing = false;
let scrubRatio = 0;
let scrubHoldUntilMs = 0;
let prevButton = null;
let toggleButton = null;
let nextButton = null;

let lastParentBounds = null;
let currentBlurChoice = "";
let lastTrackWidth = 0;
let lastTrackY = 0;

// Visibility / overlay tracking (strictly decoupled: page/overlay vs idle auto-hide)
let isCardVisible = true;
let isPageHidden = false;
let isIdleHidden = false;
let lastPageHiddenReason = "home-page1";
let lastPageHookMs = 0;
let isHomeDragging = false;
let homeDragToken = 0;
let predictiveShowUntilMs = 0;
const dismissingOverlayUntilMs = {
  today: 0,
  library: 0,
  spotlight: 0,
  folder: 0
};
let scrollNotifTargetBound = false;
let scrollDelegateLogged = false;
const installedHookKeys = new Set();
const overlayFlags = {
  today: false,
  library: false,
  spotlight: false,
  folder: false
};
let detectedProbesLogged = false;

// Auto-Hide when paused / idle
let pausedSinceMs = 0;
let autoHideTimerToken = 0;

// Event / target / bridge handles
let actionTarget = null;
let observersRegistered = false;
let hooksInstalled = false;
let bridgeBtnHookInstalled = false;
let darwinStops = [];
let displayOff = false;

// MediaRemote C API bridge (already-loaded symbols only; NO dlopen, strictly guarded by active session)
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
let lastRenderedTitle = null;
let lastRenderedArtist = null;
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
    return (typeof raw === "string" && raw in BLUR_STYLES) ? raw : "Liquid Glass";
  }, "Liquid Glass");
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
    // 0. Immediate hide during active Home Screen horizontal page drag
    if (isHomeDragging) {
      return { visible: false, reason: "scroll:dragging" };
    }

    const now = Date.now();
    const skipToday = now < dismissingOverlayUntilMs.today;
    const skipLibrary = now < dismissingOverlayUntilMs.library;
    const skipSpotlight = now < dismissingOverlayUntilMs.spotlight;
    const skipFolder = now < dismissingOverlayUntilMs.folder;
    const predictiveReturn = now < predictiveShowUntilMs;

    const ic = getIconController();
    const im = getIconManager();
    const rfc = getRootFolderController();
    const rfv = rootFolderView;

    // 1. Today View (Widgets page) checks (skipped briefly while Today View is actively dismissing)
    if (!skipToday) {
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
    }

    // 2. App Library checks
    if (!skipLibrary) {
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
    }

    // 3. Spotlight / Search checks
    if (!skipSpotlight) {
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
        if (!(skipToday && /^today:/.test(winOverlay)) && !(skipLibrary && /^library:/.test(winOverlay))) {
          return { visible: false, reason: winOverlay };
        }
      }
    }

    // 4. Open folder check (hide while inside a folder opened from Page 1)
    if (!skipFolder) {
      if (im && ((canCall(im, "hasOpenFolder") && safeCall(im, "hasOpenFolder")) ||
          (canCall(im, "isFolderOpen") && safeCall(im, "isFolderOpen")))) {
        return { visible: false, reason: "folder:SBHIconManager" };
      }
      if (rfc && canCall(rfc, "hasOpenFolder") && safeCall(rfc, "hasOpenFolder")) {
        return { visible: false, reason: "folder:SBRootFolderController" };
      }
      if (overlayFlags.folder) {
        return { visible: false, reason: "folder:hookFlag" };
      }
    }

    // 5. Scroll position & page index check (skipped during brief predictive Page 1 deceleration window)
    if (!predictiveReturn) {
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
    }

    return { visible: true, reason: predictiveReturn ? "home-page1:predictive" : "home-page1" };
  }, { visible: true, reason: "eval-fallback" });
}

// Auto-Hide manager: ONLY updates isIdleHidden — NEVER evaluates page/Today/Library/Folder state!
function updateAutoHideState(trigger, animated) {
  safe("autoHide", () => {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);

    if (mediaState.isPlaying) {
      const wasIdleHidden = isIdleHidden;
      pausedSinceMs = 0;
      autoHideTimerToken++;
      isIdleHidden = false;
      if (wasIdleHidden) {
        log("Auto-hide cleared: playback resumed");
      }
      applyCardVisibility(trigger || "play-resume", "play-resume", animated !== false);
      syncProgressTimerState();
      return;
    }

    if (mins <= 0) {
      autoHideTimerToken++;
      if (isIdleHidden) {
        isIdleHidden = false;
        log("Auto-hide disabled (0 min): restoring card");
      }
      applyCardVisibility(trigger || "autoHide-off", "autoHide-off", animated !== false);
      syncProgressTimerState();
      return;
    }

    if (pausedSinceMs <= 0) {
      pausedSinceMs = Date.now();
    }

    const timeoutMs = mins * 60000;
    const elapsedMs = Date.now() - pausedSinceMs;
    if (elapsedMs >= timeoutMs) {
      autoHideTimerToken++;
      if (!isIdleHidden) {
        isIdleHidden = true;
        log("Auto-hide triggered after " + mins + " min paused/idle");
      }
      applyCardVisibility(trigger || "autoHide-timeout", "autoHide:paused", animated !== false);
    } else {
      isIdleHidden = false;
      const token = ++autoHideTimerToken;
      const waitSec = Math.max(0.5, (timeoutMs - elapsedMs) / 1000);
      after(waitSec, () => {
        if (!active || token !== autoHideTimerToken) return;
        updateAutoHideState("autoHide-timer", true);
      });
      applyCardVisibility(trigger || "autoHide-armed", "autoHide-armed", animated !== false);
    }
    syncProgressTimerState();
  });
}

// Unified visibility applier: combines decoupled isPageHidden & isIdleHidden.
// Strictly caches isCardVisible and NEVER touches alpha, frame, hidden, or z-order unless state transitions.
function applyCardVisibility(trigger, reason, animated) {
  if (!cardView) return;
  safe("applyVisibility", () => {
    const shouldShow = active && !isPageHidden && !isIdleHidden;
    if (shouldShow === isCardVisible) return;

    const effReason = isPageHidden
      ? (lastPageHiddenReason || reason || "page-hidden")
      : (isIdleHidden ? "autoHide:paused" : (reason || "home-page1"));
    log("Visibility -> " + (shouldShow ? "VISIBLE" : "HIDDEN") +
      " [reason=" + effReason + ", trigger=" + trigger + "]");

    isCardVisible = shouldShow;
    safeCall(cardView, "setUserInteractionEnabled:", shouldShow);

    const fadeDur = shouldShow ? UI.fadeInDuration : UI.fadeOutDuration;
    const UIV = animated ? safeClass("UIView") : null;
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", fadeDur);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
      if (canCall(UIV, "setAnimationCurve:")) {
        safeCall(UIV, "setAnimationCurve:", 2); // UIViewAnimationCurveEaseOut
      }
    }
    safeCall(cardView, "setAlpha:", shouldShow ? 1.0 : 0.0);
    if (canAnim) safeCall(UIV, "commitAnimations");

    syncProgressTimerState();
  });
}

// Page/overlay visibility evaluator: ONLY called by scroll/page/overlay/folder hooks (and heartbeat after 0.5s cooldown).
function applyCardPageVisibility(trigger, animated) {
  if (!cardView) return;
  safe("applyPageVisibility", () => {
    const now = Date.now();
    // 0.5s cooldown: never allow heartbeat to override a recent page/overlay hook mid-transition
    if (trigger === "heartbeat" && (now - lastPageHookMs) < 500) {
      return;
    }
    if (trigger !== "heartbeat") {
      lastPageHookMs = now;
    }

    const pageState = evaluateHomePage1State();
    isPageHidden = !pageState.visible;
    lastPageHiddenReason = pageState.reason;
    applyCardVisibility(trigger, pageState.reason, animated);
  });
}

// Target identity helpers (strictly match Home Screen page scrollView / rootFolderView only)
function isTargetHomeScrollView(sv) {
  if (!sv || !homeScrollView || isScrubbing) return false;
  return safe("isTargetHomeSV", () => {
    if (sv === homeScrollView) return true;
    if (canCall(sv, "isEqual:")) return !!safeCall(sv, "isEqual:", homeScrollView);
    return false;
  }, false);
}

function isTargetRootFolder(obj) {
  if (!obj || !rootFolderView) return false;
  return safe("isTargetRootFolder", () => {
    if (obj === rootFolderView) return true;
    if (canCall(obj, "isEqual:")) return !!safeCall(obj, "isEqual:", rootFolderView);
    return false;
  }, false);
}

// Discrete Home Screen scroll / page transition handlers (1-shot per gesture; ZERO per-frame work)
function predictWillLandOnPage1(sv, velocity) {
  if (!sv) return false;
  return safe("predictPage1", () => {
    const off = safeCall(sv, "contentOffset");
    if (!Array.isArray(off) || off.length < 2 || !Number.isFinite(off[0])) return false;
    const ox = off[0];
    const sb = safeCall(sv, "bounds");
    const pageW = (isValidRect(sb) && sb[2] > 100) ? sb[2] : ((device && device.width) || 390);
    const vx = (Array.isArray(velocity) && velocity.length >= 1 && Number.isFinite(velocity[0])) ? velocity[0] : 0;
    const dist = ox - page1X;

    // Flicking right from Page 2 back toward Page 1
    if (dist > 12 && dist <= pageW * 1.15 && vx < -0.12) return true;
    // Flicking left from Today View back toward Page 1
    if (dist < -12 && dist >= -pageW * 1.15 && vx > 0.12) return true;
    // Slow release past halfway into Page 1
    if (Math.abs(dist) < pageW * 0.48 && Math.abs(vx) <= 0.18) return true;
    // Rubber-band snap back onto Page 1
    if (Math.abs(dist) < pageW * 0.35 && ((dist >= 0 && vx <= 0.20) || (dist <= 0 && vx >= -0.20))) return true;
    return false;
  }, false);
}

function onHomeDragBegan(trigger) {
  if (!active || !cardView || isScrubbing) return;
  const token = ++homeDragToken;
  predictiveShowUntilMs = 0;
  isHomeDragging = true;
  applyCardPageVisibility(trigger, true);

  // Watchdog: clear dragging state if gesture was cancelled by system overlay without end callback
  after(2.5, () => {
    if (!active || token !== homeDragToken || !isHomeDragging) return;
    const stillMoving = homeScrollView && (
      (canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging")) ||
      (canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating"))
    );
    if (!stillMoving) {
      isHomeDragging = false;
      predictiveShowUntilMs = 0;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("drag-watchdog", true);
    }
  });
}

function onHomeWillEndDragging(trigger, sv, velocity) {
  if (!active || !cardView || isScrubbing) return;
  if (!predictWillLandOnPage1(sv, velocity)) return;

  // Target is confirmed to be Page 1: start snappy 0.13s fade-in IMMEDIATELY without waiting for deceleration!
  const token = ++homeDragToken;
  isHomeDragging = false;
  overlayFlags.today = false;
  overlayFlags.library = false;
  predictiveShowUntilMs = Date.now() + 650;
  dismissingOverlayUntilMs.today = Date.now() + 550;
  dismissingOverlayUntilMs.library = Date.now() + 550;
  applyCardPageVisibility(trigger + "->page1", true);

  // Reconcile after deceleration finishes in case user cancelled or landed elsewhere
  after(0.70, () => {
    if (!active || token !== homeDragToken) return;
    predictiveShowUntilMs = 0;
    reconcileStaleOverlayFlags();
    applyCardPageVisibility("predictive-verify", true);
  });
}

function onHomeDragEnded(trigger, willDecelerate) {
  if (!active || !cardView) return;
  if (willDecelerate) {
    // Keep predictive fade-in untouched while decelerating; verify once settled
    const token = ++homeDragToken;
    after(0.75, () => {
      if (!active || token !== homeDragToken) return;
      const stillMoving = homeScrollView && (
        (canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging")) ||
        (canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating"))
      );
      if (!stillMoving) {
        predictiveShowUntilMs = 0;
        isHomeDragging = false;
        reconcileStaleOverlayFlags();
        applyCardPageVisibility("decel-settle", true);
      }
    });
    return;
  }

  // Guard against mid-deceleration delegate/notification callbacks clobbering an active predictive fade-in
  const stillDecelerating = homeScrollView && canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating");
  if (stillDecelerating && Date.now() < predictiveShowUntilMs) {
    return;
  }

  isHomeDragging = false;
  predictiveShowUntilMs = 0;
  homeDragToken++;
  reconcileStaleOverlayFlags();
  applyCardPageVisibility(trigger, true);
}

function onPageIndexChanged(trigger) {
  if (!active || !cardView) return;
  // Do not interrupt an in-flight predictive Page 1 fade-in while contentOffset is still sliding
  if (Date.now() < predictiveShowUntilMs) {
    applyCardPageVisibility(trigger, true);
    return;
  }
  isHomeDragging = false;
  homeDragToken++;
  reconcileStaleOverlayFlags();
  applyCardPageVisibility(trigger, true);
  after(0.06, () => {
    if (!active || isHomeDragging || Date.now() < predictiveShowUntilMs) return;
    reconcileStaleOverlayFlags();
    applyCardPageVisibility(trigger + "+settle", true);
  });
}

function onOverlayWillAppear(flagName, trigger) {
  overlayFlags[flagName] = true;
  dismissingOverlayUntilMs[flagName] = 0;
  predictiveShowUntilMs = 0;
  if (active) applyCardPageVisibility(trigger, true);
}

function onOverlayWillDisappear(flagName, trigger) {
  overlayFlags[flagName] = false;
  dismissingOverlayUntilMs[flagName] = Date.now() + 550;
  if (!active) return;
  reconcileStaleOverlayFlags();
  applyCardPageVisibility(trigger, true);
  // Verify after dismissal animation completes in case an interactive gesture was cancelled
  after(0.60, () => {
    if (!active) return;
    dismissingOverlayUntilMs[flagName] = 0;
    reconcileStaleOverlayFlags();
    applyCardPageVisibility(trigger + "+verify", true);
  });
}

function onOverlayDidDisappear(flagName, trigger) {
  overlayFlags[flagName] = false;
  dismissingOverlayUntilMs[flagName] = 0;
  if (!active) return;
  reconcileStaleOverlayFlags();
  applyCardPageVisibility(trigger, true);
}

// Clear potentially stale hook flags after interactive swipe cancellation or folder close
function reconcileStaleOverlayFlags() {
  safe("reconcileFlags", () => {
    if (isHomeDragging && homeScrollView) {
      const dragging = canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging");
      const decel = canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating");
      if (!dragging && !decel) {
        isHomeDragging = false;
      }
    }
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
    if (overlayFlags.folder) {
      const im = getIconManager();
      const rfc = getRootFolderController();
      const liveFolder =
        (im && ((canCall(im, "hasOpenFolder") && !!safeCall(im, "hasOpenFolder")) ||
                (canCall(im, "isFolderOpen") && !!safeCall(im, "isFolderOpen")))) ||
        (rfc && canCall(rfc, "hasOpenFolder") && !!safeCall(rfc, "hasOpenFolder"));
      if (!liveFolder) overlayFlags.folder = false;
    }
  });
}

// ---------------- Visibility & power-saving helpers ----------------
function isHomeScreenVisible() {
  if (!active || displayOff || !cardView || !parentView || !isCardVisible) return false;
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

  // Only run musical equalizer timer when playing + visible + not scrubbing (0% CPU otherwise)
  syncEqualizerState(active && mediaState.hasTrack && mediaState.isPlaying && visible && !isScrubbing);
}

// ---------------- MediaRemote C bridge setup (already-loaded symbols only; no dlopen) ----------------
function initMediaRemoteBridge() {
  safe("initMediaRemote", () => {
    if (typeof __jinsb === "undefined" || !__jinsb || !__jinsb.tools) return;
    const tools = __jinsb.tools;
    if (typeof tools.C !== "function" || typeof tools.F !== "function") return;
    mrTools = tools;

    let hasGet = false;
    let hasSend = false;
    try { hasGet = !!tools.F("MRMediaRemoteGetNowPlayingInfo"); } catch (e) {}
    try { hasSend = !!tools.F("MRMediaRemoteSendCommand"); } catch (e) {}
    mrHasSendCmd = hasSend;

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
    const sameTrack = hasTrack && title === mediaState.title && artist === mediaState.artist;
    const holdSeekPos = !isScrubbing && sameTrack && Date.now() < scrubHoldUntilMs;
    if (!sameTrack) scrubHoldUntilMs = 0;

    mediaState.api = apiName;
    mediaState.hasTrack = hasTrack;
    mediaState.isPlaying = hasTrack && playing;
    mediaState.title = title;
    mediaState.artist = artist;
    mediaState.duration = duration;
    if (!holdSeekPos) {
      mediaState.elapsedBase = elapsedRaw;
      mediaState.timestampSec = timestampSec > 0 ? timestampSec : (Date.now() / 1000);
    }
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
    const nextTrackKey = hasTrack ? (title + "|" + artist) : "";
    if (nextTrackKey && nextTrackKey !== eqAppliedTrackKey) {
      eqAppliedTrackKey = nextTrackKey;
      eqTrackSeed = hashString(nextTrackKey);
    }
    // Only updates auto-hide (isIdleHidden) and playback timers; NEVER touches page visibility!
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
    const sbCandidates = [
      "togglePlayPauseForEventSource:",
      "togglePlayPause",
      "_sendMediaCommand:options:",
      "_sendMediaCommand:options:eventSource:",
      "_sendMediaCommand:",
      "playForEventSource:",
      "pauseForEventSource:",
      "changeTrack:eventSource:",
      "nowPlayingApplication",
      "hasTrack",
      "isPlaying",
      "isPaused"
    ];
    const sbHits = mc ? sbCandidates.filter(s => canCall(mc, s)) : [];

    const mrInfo = [];
    const MRReq = safeClass("MRNowPlayingRequest");
    if (MRReq) {
      const clsSels = [
        "sendCommand:options:",
        "sendCommand:toDestination:options:appOptions:queue:completion:"
      ].filter(s => canCall(MRReq, s));
      const instSels = [
        "sendCommand:options:",
        "sendCommand:options:queue:completion:",
        "sendCommand:options:appOptions:queue:completion:"
      ].filter(s => canCall(MRReq, "instancesRespondToSelector:") && !!safeCall(MRReq, "instancesRespondToSelector:", s));
      mrInfo.push("MRNowPlayingRequest(cls:[" + clsSels.join(",") + "],inst:[" + instSels.join(",") + "])");
    }
    for (const cname of ["MRCommand", "MRNowPlayingController", "MRMediaRemoteService"]) {
      if (safeClass(cname)) mrInfo.push(cname);
    }

    const MP = safeClass("MPMusicPlayerController");
    const mpPlayer = (MP && canCall(MP, "systemMusicPlayer")) ? safeCall(MP, "systemMusicPlayer") : null;
    const mpHits = mpPlayer
      ? ["skipToNextItem", "skipToPreviousItem", "setCurrentPlaybackTime:"].filter(s => canCall(mpPlayer, s))
      : [];

    log("Media control probes: SBMediaController[" + (sbHits.length ? sbHits.join(",") : "none") + "]" +
      " | MediaRemoteC[sendCmd=" + (mrHasSendCmd ? "yes" : "no") + ",getInfo=" + (mrHasGetInfo ? "yes" : "no") + "]" +
      " | MediaRemoteObjC[" + (mrInfo.length ? mrInfo.join(",") : "none") + "]" +
      " | MPMusicPlayerController[" + (mpHits.length ? mpHits.join(",") : "none") + "]");
  });
}

function hasLiveMediaSession(mc) {
  const canCheckLive = !!(mc && (canCall(mc, "hasTrack") || canCall(mc, "nowPlayingApplication") || canCall(mc, "_nowPlayingInfo")));
  const sbHasTrack = (mc && canCall(mc, "hasTrack")) ? !!safeCall(mc, "hasTrack") : false;
  const sbIsPlaying = (mc && canCall(mc, "isPlaying")) ? !!safeCall(mc, "isPlaying") : false;
  const nowPlayingApp = (mc && canCall(mc, "nowPlayingApplication")) ? safeCall(mc, "nowPlayingApplication") : null;
  const sbHasInfo = (mc && canCall(mc, "_nowPlayingInfo")) ? infoHasAnyData(safeCall(mc, "_nowPlayingInfo")) : false;
  const hasActiveSession = canCheckLive
    ? !!(sbHasTrack || sbIsPlaying || nowPlayingApp || sbHasInfo)
    : !!mediaState.hasTrack;
  const summary = "sbHasTrack=" + sbHasTrack +
    " sbIsPlaying=" + sbIsPlaying +
    " nowPlayingApp=" + (nowPlayingApp ? classNameOf(nowPlayingApp) : "nil") +
    " sbHasInfo=" + sbHasInfo +
    " cachedHasTrack=" + mediaState.hasTrack;
  return { hasActiveSession, sbHasTrack, sbIsPlaying, nowPlayingApp, sbHasInfo, summary };
}

function sendMediaRemoteCommand(mc, cmdCode, optionsDict, attempts) {
  // Tier 1: SBMediaController internal command dispatch
  if (mc) {
    if (canCall(mc, "_sendMediaCommand:options:")) {
      const res = safeCall(mc, "_sendMediaCommand:options:", cmdCode, optionsDict || null);
      attempts.push("SBMediaController._sendMediaCommand:options:(" + cmdCode + ")->" + String(res));
      if (res === true || res === 1 || res === undefined) {
        return { ok: true, winner: "SBMediaController._sendMediaCommand:options:" };
      }
    } else {
      attempts.push("SBMediaController._sendMediaCommand:options:=no");
    }

    if (canCall(mc, "_sendMediaCommand:options:eventSource:")) {
      const res = safeCall(mc, "_sendMediaCommand:options:eventSource:", cmdCode, optionsDict || null, 0);
      attempts.push("SBMediaController._sendMediaCommand:options:eventSource:(" + cmdCode + ")->" + String(res));
      if (res === true || res === 1 || res === undefined) {
        return { ok: true, winner: "SBMediaController._sendMediaCommand:options:eventSource:" };
      }
    }

    if (!optionsDict && canCall(mc, "_sendMediaCommand:")) {
      const res = safeCall(mc, "_sendMediaCommand:", cmdCode);
      attempts.push("SBMediaController._sendMediaCommand:(" + cmdCode + ")->" + String(res));
      if (res === true || res === 1 || res === undefined) {
        return { ok: true, winner: "SBMediaController._sendMediaCommand:" };
      }
    }
  }

  // Tier 2a: MediaRemote Objective-C MRNowPlayingRequest (safe synchronous 2-arg selector if exposed)
  const MRReq = safeClass("MRNowPlayingRequest");
  if (MRReq && canCall(MRReq, "sendCommand:options:")) {
    const res = safeCall(MRReq, "sendCommand:options:", cmdCode, optionsDict || null);
    attempts.push("MRNowPlayingRequest+sendCommand:options:(" + cmdCode + ")->" + String(res));
    if (res === true || res === 1 || res === undefined) {
      return { ok: true, winner: "MRNowPlayingRequest.sendCommand:options:" };
    }
  }

  // Tier 2b: MediaRemote C API MRMediaRemoteSendCommand (only when already loaded & active session confirmed)
  if (mrHasSendCmd && mrTools && typeof mrTools.C === "function") {
    try {
      let optsPtr = 0n;
      let keptDict = null;
      if (optionsDict) {
        if (typeof mrTools.keep !== "function" || typeof mrTools.unwrap !== "function") {
          attempts.push("MRMediaRemoteSendCommand(" + cmdCode + ")=no-keep-helper");
          return { ok: false, winner: "" };
        }
        keptDict = mrTools.keep(mrTools.unwrap(optionsDict));
        if (!keptDict || !keptDict.p || keptDict.p === 0n) {
          attempts.push("MRMediaRemoteSendCommand(" + cmdCode + ")=null-options-ptr");
          return { ok: false, winner: "" };
        }
        optsPtr = keptDict.p;
      }
      const raw = mrTools.C("MRMediaRemoteSendCommand", BigInt(cmdCode), optsPtr);
      // Keep invocation alive until after C call completes
      if (keptDict && keptDict.inv === null) { /* keep reference */ }
      const ok = Number(raw & 0xffn) !== 0;
      attempts.push("MRMediaRemoteSendCommand(" + cmdCode + (optionsDict ? ",opts" : ",0") + ")->" + (ok ? "1" : "0"));
      if (ok) {
        return { ok: true, winner: "MediaRemote.MRMediaRemoteSendCommand(" + cmdCode + ")" };
      }
    } catch (e) {
      attempts.push("MRMediaRemoteSendCommand(" + cmdCode + ")=ERR:" + e);
    }
  } else {
    attempts.push("MRMediaRemoteSendCommand=unavailable");
  }

  return { ok: false, winner: "" };
}

function sendPlaybackCommand(action) {
  safe("cmd:" + action, () => {
    if (!active) return;

    log("[BTN 1/5] Tap detected: action=" + action);
    if (action === "prev") springButtonRelease(prevButton);
    else if (action === "toggle") springButtonRelease(toggleButton);
    else if (action === "next") springButtonRelease(nextButton);

    const mc = getMediaController();
    const session = hasLiveMediaSession(mc);
    log("[BTN 2/5] Pre-command state [" + action + "]: " + session.summary);

    // Crash-prevention guard: when no active media app or track exists ("Not Playing"),
    // skip sending media commands so SpringBoard never crashes on nil client state.
    if (!session.hasActiveSession) {
      log("[BTN 3/5] Skipped [" + action + "]: no active Now Playing app/track (safe idle guard)");
      log("[BTN 4/5] No command executed");
      log("[BTN 5/5] Done (idle state preserved)");
      return;
    }

    const attempts = [];
    let executed = false;
    let winner = "";

    if (action === "toggle") {
      // Proven crash-free path on iOS 27.2.1
      if (mc && canCall(mc, "togglePlayPauseForEventSource:")) {
        log("[BTN 3/5] Calling SBMediaController.togglePlayPauseForEventSource:(0)");
        const res = safeCall(mc, "togglePlayPauseForEventSource:", 0);
        attempts.push("SBMediaController.togglePlayPauseForEventSource:(0)->" + String(res));
        executed = true;
        winner = "SBMediaController.togglePlayPauseForEventSource:";
      } else if (mc && canCall(mc, "togglePlayPause")) {
        log("[BTN 3/5] Calling SBMediaController.togglePlayPause");
        const res = safeCall(mc, "togglePlayPause");
        attempts.push("SBMediaController.togglePlayPause->" + String(res));
        executed = true;
        winner = "SBMediaController.togglePlayPause";
      } else {
        const mrRes = sendMediaRemoteCommand(mc, MR_CMD_TOGGLE, null, attempts);
        executed = mrRes.ok;
        winner = mrRes.winner;
      }
    } else {
      // Track skip (prev/next): bypass unreliable changeTrack:eventSource:
      // Priority 1: SBMediaController internal _sendMediaCommand:options: / _sendMediaCommand:
      // Priority 2: MediaRemote (MRNowPlayingRequest / MRMediaRemoteSendCommand)
      // Priority 3: MPMusicPlayerController.systemMusicPlayer fallback
      const cmdCode = action === "prev" ? MR_CMD_PREV : MR_CMD_NEXT;
      log("[BTN 3/5] Dispatching track skip [" + action + "] (kMR=" + cmdCode + ")");
      const mrRes = sendMediaRemoteCommand(mc, cmdCode, null, attempts);
      if (mrRes.ok) {
        executed = true;
        winner = mrRes.winner;
      } else {
        const MP = safeClass("MPMusicPlayerController");
        const player = (MP && canCall(MP, "systemMusicPlayer")) ? safeCall(MP, "systemMusicPlayer") : null;
        const mpSel = action === "prev" ? "skipToPreviousItem" : "skipToNextItem";
        if (player && canCall(player, mpSel)) {
          safeCall(player, mpSel);
          attempts.push("MPMusicPlayerController.systemMusicPlayer." + mpSel + "->called");
          executed = true;
          winner = "MPMusicPlayerController.systemMusicPlayer." + mpSel;
        } else {
          attempts.push("MPMusicPlayerController." + mpSel + "=unavailable");
        }
      }
    }

    log("[BTN 4/5] Command finished [" + action + "]: ok=" + executed +
      (winner ? (" via " + winner) : "") +
      " | tried: " + (attempts.length ? attempts.join("; ") : "none"));

    // Do NOT start equalizer immediately; wait for real SBMediaController state confirmation
    after(0.3, () => {
      if (active) {
        log("[BTN 5/5] Refreshing media state after [" + action + "] (0.3s)");
        refreshMedia("cmd-fast-" + action, true);
      }
    });
    after(1.0, () => {
      if (active) refreshMedia("cmd-settle-" + action, true);
    });
    log("[BTN 5/5] Post-command refresh scheduled for [" + action + "]");
  });
}

function seekToPlaybackPosition(targetSec) {
  safe("seek", () => {
    if (!active) return;
    if (!mediaState.hasTrack || !(mediaState.duration > 0) || !Number.isFinite(targetSec)) {
      log("[SEEK] Skipped: no active track or invalid duration (hasTrack=" + mediaState.hasTrack + ", dur=" + mediaState.duration + ")");
      return;
    }

    const mc = getMediaController();
    const session = hasLiveMediaSession(mc);
    if (!session.hasActiveSession) {
      log("[SEEK] Skipped: no active Now Playing session (" + session.summary + ")");
      return;
    }

    const clamped = Math.min(mediaState.duration, Math.max(0, targetSec));
    const pct = Math.round((clamped / mediaState.duration) * 100);
    const attempts = [];
    let executed = false;
    let winner = "";

    const NSDict = safeClass("NSDictionary");
    const posNum = makeNSNumber(clamped);
    const optsDict = (NSDict && posNum && canCall(NSDict, "dictionaryWithObject:forKey:"))
      ? safeCall(NSDict, "dictionaryWithObject:forKey:", posNum, MR_OPT_PLAYBACK_POSITION)
      : null;

    if (optsDict) {
      const mrRes = sendMediaRemoteCommand(mc, MR_CMD_CHANGE_POSITION, optsDict, attempts);
      if (mrRes.ok) {
        executed = true;
        winner = mrRes.winner;
      }
    } else {
      attempts.push("optionsDict=unavailable");
    }

    if (!executed) {
      const MP = safeClass("MPMusicPlayerController");
      const player = (MP && canCall(MP, "systemMusicPlayer")) ? safeCall(MP, "systemMusicPlayer") : null;
      if (player && canCall(player, "setCurrentPlaybackTime:")) {
        safeCall(player, "setCurrentPlaybackTime:", clamped);
        attempts.push("MPMusicPlayerController.setCurrentPlaybackTime:(" + clamped.toFixed(1) + ")->called");
        executed = true;
        winner = "MPMusicPlayerController.systemMusicPlayer.setCurrentPlaybackTime:";
      } else {
        attempts.push("MPMusicPlayerController.setCurrentPlaybackTime:=unavailable");
      }
    }

    log("[SEEK] Target=" + formatTime(clamped) + "/" + formatTime(mediaState.duration) + " (" + pct + "%) ok=" + executed +
      (winner ? (" via " + winner) : "") +
      " | tried: " + (attempts.length ? attempts.join("; ") : "none"));

    if (executed) {
      mediaState.elapsedBase = clamped;
      mediaState.timestampSec = Date.now() / 1000;
      scrubHoldUntilMs = Date.now() + 1400;
      after(0.45, () => { if (active && !isScrubbing) refreshMedia("seek-fast", true); });
      after(1.3, () => { if (active && !isScrubbing) refreshMedia("seek-settle", true); });
    } else {
      scrubHoldUntilMs = 0;
      renderProgressOnly();
    }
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
        "hnp_scrub:": ["v24@0:8@16", (self, orig, gesture) => handleScrubGesture(gesture)],
        "hnp_scrubTap:": ["v24@0:8@16", (self, orig, gesture) => handleScrubTap(gesture)],
        "hnp_mediaChanged:": ["v24@0:8@16", () => scheduleMediaRefresh(0.15, "notif")],
        "hnp_scrollBegin:": ["v24@0:8@16", () => {
          if (!active || isScrubbing) return;
          onHomeDragBegan("notif:scrollBegin");
        }],
        "hnp_scrollEndDrag:": ["v24@0:8@16", () => {
          if (!active) return;
          const isDecel = !!(homeScrollView && canCall(homeScrollView, "isDecelerating") && safeCall(homeScrollView, "isDecelerating"));
          onHomeDragEnded("notif:scrollEndDrag", isDecel);
        }],
        "hnp_scrollEvent:": ["v24@0:8@16", () => {
          if (!active) return;
          onHomeDragEnded("notif:scrollEnd", false);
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

  // Bind 1-shot scroll start/end notifications on homeScrollView only (ZERO per-frame notifications)
  if (target && homeScrollView && !scrollNotifTargetBound) {
    safe("registerScrollNotifs", () => {
      const NC = safeClass("NSNotificationCenter");
      const nc = NC ? safeCall(NC, "defaultCenter") : null;
      if (!nc) return;
      safeCall(nc, "addObserver:selector:name:object:", target, "hnp_scrollBegin:", "_UIScrollViewWillBeginDraggingNotification", homeScrollView);
      safeCall(nc, "addObserver:selector:name:object:", target, "hnp_scrollEndDrag:", "_UIScrollViewDidEndDraggingNotification", homeScrollView);
      safeCall(nc, "addObserver:selector:name:object:", target, "hnp_scrollEvent:", "_UIScrollViewDidEndDeceleratingNotification", homeScrollView);
      safeCall(nc, "addObserver:selector:name:object:", target, "hnp_scrollEvent:", "_UIScrollViewAnimationEndedNotification", homeScrollView);
      scrollNotifTargetBound = true;
    });
  }

  if (typeof hook === "function") {
    const svCls = homeScrollView ? classNameOf(homeScrollView) : "";
    const svDel = (homeScrollView && canCall(homeScrollView, "delegate")) ? safeCall(homeScrollView, "delegate") : null;
    const delCls = svDel ? classNameOf(svDel) : "";
    if (!scrollDelegateLogged && (svCls || delCls)) {
      scrollDelegateLogged = true;
      log("Home scroll target: scrollView=" + (svCls || "<none>") + ", delegate=" + (delCls || "<none>"));
    }

    const newlyHooked = [];
    const tryHook = (clsName, sel, fn) => {
      if (!clsName || clsName.charAt(0) === "<") return;
      const key = clsName + "." + sel;
      if (installedHookKeys.has(key)) return;
      safe("hook:" + key, () => {
        if (!safeClass(clsName)) return;
        if (hook(clsName, sel, fn)) {
          installedHookKeys.add(key);
          newlyHooked.push(key);
        }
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
        isHomeDragging = false;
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

    // 1. ScrollView-level 1-shot hooks on SBIconScrollView (NO per-frame scrollViewDidScroll:!)
    // Strictly filtered to homeScrollView via isTargetHomeScrollView(self) so scrub bar & folders never interfere.
    const scrollViewClasses = [];
    for (const c of [svCls, "SBIconScrollView"]) {
      if (c && c.charAt(0) !== "<" && !scrollViewClasses.includes(c)) scrollViewClasses.push(c);
    }
    for (const c of scrollViewClasses) {
      tryHook(c, "_bs_willBeginScrolling", (self, orig) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragBegan(c + "._bs_willBeginScrolling");
      });
      tryHook(c, "_bs_didEndScrolling", (self, orig) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragEnded(c + "._bs_didEndScrolling", false);
      });
      tryHook(c, "_scrollViewWillBeginDragging", (self, orig) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragBegan(c + "._scrollViewWillBeginDragging");
      });
      tryHook(c, "_scrollViewDidEndDraggingForDelegateWithDeceleration:", (self, orig, decel) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragEnded(c + "._scrollViewDidEndDragging", !!decel);
      });
      tryHook(c, "_scrollViewDidEndDeceleratingForDelegate", (self, orig) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragEnded(c + "._scrollViewDidEndDecelerating", false);
      });
      tryHook(c, "_scrollViewAnimationEnded:finished:", (self, orig) => {
        orig();
        if (isTargetHomeScrollView(self)) onHomeDragEnded(c + "._scrollViewAnimationEnded", false);
      });
    }

    // 2. Delegate scroll & page-index 1-shot hooks on live delegate + SBRootFolderView + SBFolderView
    const delegateClasses = [];
    for (const c of [delCls, "SBRootFolderView", "SBFolderView", "SBRootFolderController"]) {
      if (c && c.charAt(0) !== "<" && !delegateClasses.includes(c)) delegateClasses.push(c);
    }
    for (const c of delegateClasses) {
      tryHook(c, "scrollViewWillBeginDragging:", (self, orig, sv) => {
        orig();
        if (isTargetHomeScrollView(sv)) onHomeDragBegan(c + ".scrollViewWillBeginDragging:");
      });
      tryHook(c, "scrollViewWillEndDragging:withVelocity:targetContentOffset:", (self, orig, sv, velocity) => {
        orig();
        if (isTargetHomeScrollView(sv)) onHomeWillEndDragging(c + ".scrollViewWillEndDragging:", sv, velocity);
      });
      tryHook(c, "scrollViewDidEndDragging:willDecelerate:", (self, orig, sv, decel) => {
        orig();
        if (isTargetHomeScrollView(sv)) onHomeDragEnded(c + ".scrollViewDidEndDragging:", !!decel);
      });
      tryHook(c, "scrollViewDidEndDecelerating:", (self, orig, sv) => {
        orig();
        if (isTargetHomeScrollView(sv)) onHomeDragEnded(c + ".scrollViewDidEndDecelerating:", false);
      });
      tryHook(c, "scrollViewDidEndScrollingAnimation:", (self, orig, sv) => {
        orig();
        if (isTargetHomeScrollView(sv)) onHomeDragEnded(c + ".scrollViewDidEndScrollingAnimation:", false);
      });
      tryHook(c, "setCurrentPageIndex:animated:", (self, orig) => {
        orig();
        if (isTargetRootFolder(self) || isKindOf(self, "SBRootFolderController")) {
          onPageIndexChanged(c + ".setCurrentPageIndex:animated:");
        }
      });
      tryHook(c, "setCurrentPageIndex:animated:completion:", (self, orig) => {
        orig();
        if (isTargetRootFolder(self) || isKindOf(self, "SBRootFolderController")) {
          onPageIndexChanged(c + ".setCurrentPageIndex:animated:completion:");
        }
      });
      tryHook(c, "_currentPageIndexDidChange", (self, orig) => {
        orig();
        if (isTargetRootFolder(self) || isKindOf(self, "SBRootFolderController")) {
          onPageIndexChanged(c + "._currentPageIndexDidChange");
        }
      });
      tryHook(c, "currentPageIndexDidChange", (self, orig) => {
        orig();
        if (isTargetRootFolder(self) || isKindOf(self, "SBRootFolderController")) {
          onPageIndexChanged(c + ".currentPageIndexDidChange");
        }
      });
    }

    // 3. Instant Folder open / close hooks (predictive show on close/viewWillDisappear)
    const onFolderOpen = (trig) => onOverlayWillAppear("folder", trig);
    const onFolderClose = (trig) => onOverlayWillDisappear("folder", trig);

    for (const sel of [
      "openFolderIcon:location:animated:withCompletion:",
      "pushExpandedIcon:location:context:animated:completionHandler:"
    ]) {
      tryHook("SBHIconManager", sel, (self, orig) => {
        orig();
        onFolderOpen("SBHIconManager." + sel);
      });
    }
    for (const sel of [
      "closeFolderAnimated:withCompletion:",
      "popExpandedIconAnimated:completionHandler:"
    ]) {
      tryHook("SBHIconManager", sel, (self, orig) => {
        orig();
        onFolderClose("SBHIconManager." + sel);
      });
    }
    for (const sel of [
      "openFolder:animated:completion:",
      "pushNestedViewController:animated:withCompletion:"
    ]) {
      tryHook("SBRootFolderController", sel, (self, orig) => {
        orig();
        onFolderOpen("SBRootFolderController." + sel);
      });
    }
    for (const sel of [
      "closeFolderAnimated:completion:",
      "popNestedViewControllerAnimated:withCompletion:"
    ]) {
      tryHook("SBRootFolderController", sel, (self, orig) => {
        orig();
        onFolderClose("SBRootFolderController." + sel);
      });
    }
    for (const folderCls of ["SBFloatyFolderController", "SBFolderController"]) {
      tryHook(folderCls, "viewWillAppear:", (self, orig) => {
        orig();
        if (!isKindOf(self, "SBRootFolderController")) onFolderOpen(folderCls + ".viewWillAppear:");
      });
      tryHook(folderCls, "viewWillDisappear:", (self, orig) => {
        orig();
        if (!isKindOf(self, "SBRootFolderController")) onFolderClose(folderCls + ".viewWillDisappear:");
      });
      tryHook(folderCls, "viewDidDisappear:", (self, orig) => {
        orig();
        if (!isKindOf(self, "SBRootFolderController")) onOverlayDidDisappear("folder", folderCls + ".viewDidDisappear:");
      });
    }

    // 4. Discrete Today View overlay hooks (predictive show on viewWillDisappear / dismiss)
    for (const todayCls of ["SBTodayViewController", "SBHTodayViewController", "SBHOverlayTodayViewController"]) {
      tryHook(todayCls, "viewWillAppear:", (self, orig) => {
        orig();
        onOverlayWillAppear("today", todayCls + ".viewWillAppear:");
      });
      tryHook(todayCls, "viewWillDisappear:", (self, orig) => {
        orig();
        onOverlayWillDisappear("today", todayCls + ".viewWillDisappear:");
      });
      tryHook(todayCls, "viewDidDisappear:", (self, orig) => {
        orig();
        onOverlayDidDisappear("today", todayCls + ".viewDidDisappear:");
      });
    }
    tryHook("SBIconController", "presentTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      onOverlayWillAppear("today", "SBIconController.presentTodayViewOverlay");
    });
    tryHook("SBIconController", "dismissTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      onOverlayWillDisappear("today", "SBIconController.dismissTodayViewOverlay");
    });
    tryHook("SBRootFolderController", "setTodayViewVisible:", (self, orig, vis) => {
      orig();
      if (vis) onOverlayWillAppear("today", "SBRootFolderController.setTodayViewVisible:1");
      else onOverlayWillDisappear("today", "SBRootFolderController.setTodayViewVisible:0");
    });

    // 5. Discrete App Library hooks (predictive show on viewWillDisappear / dismiss)
    tryHook("SBHLibraryViewController", "viewWillAppear:", (self, orig) => {
      orig();
      onOverlayWillAppear("library", "SBHLibraryViewController.viewWillAppear:");
    });
    tryHook("SBHLibraryViewController", "viewWillDisappear:", (self, orig) => {
      orig();
      onOverlayWillDisappear("library", "SBHLibraryViewController.viewWillDisappear:");
    });
    tryHook("SBHLibraryViewController", "viewDidDisappear:", (self, orig) => {
      orig();
      onOverlayDidDisappear("library", "SBHLibraryViewController.viewDidDisappear:");
    });
    tryHook("SBHModalLibraryPresenter", "presentLibraryAnimated:completion:", (self, orig) => {
      orig();
      onOverlayWillAppear("library", "SBHModalLibraryPresenter.presentLibrary");
    });
    tryHook("SBHModalLibraryPresenter", "dismissLibraryAnimated:completion:", (self, orig) => {
      orig();
      onOverlayWillDisappear("library", "SBHModalLibraryPresenter.dismissLibrary");
    });
    tryHook("SBHIconManager", "presentModalLibraryViewControllerAnimated:", (self, orig) => {
      orig();
      onOverlayWillAppear("library", "SBHIconManager.presentModalLibrary");
    });
    tryHook("SBHIconManager", "dismissModalLibraryViewControllerAnimated:", (self, orig) => {
      orig();
      onOverlayWillDisappear("library", "SBHIconManager.dismissModalLibrary");
    });

    // 6. Discrete Spotlight / Search hooks (predictive show on viewWillDisappear!)
    for (const spotCls of [
      "SBSpotlightMultiplexingViewController",
      "SPUIRemoteSearchViewController",
      "SBHSearchPresentableViewController",
      "SBSearchViewController"
    ]) {
      tryHook(spotCls, "viewWillAppear:", (self, orig) => {
        orig();
        onOverlayWillAppear("spotlight", spotCls + ".viewWillAppear:");
      });
      tryHook(spotCls, "viewWillDisappear:", (self, orig) => {
        orig();
        onOverlayWillDisappear("spotlight", spotCls + ".viewWillDisappear:");
      });
      tryHook(spotCls, "viewDidDisappear:", (self, orig) => {
        orig();
        onOverlayDidDisappear("spotlight", spotCls + ".viewDidDisappear:");
      });
    }

    hooksInstalled = true;
    if (newlyHooked.length) {
      log("Installed low-frequency hooks (" + newlyHooked.length + ", total=" + installedHookKeys.size + "): " + newlyHooked.join(", "));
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
  return choice === "Liquid Glass" || choice === "Liquid Glass Clear" ||
    choice === "Liquid Glass Regular" || choice === "Dark Ultra Thin" || choice === "Dark Thin";
}

function wantsGlassBackdrop(choice) {
  return choice === "Liquid Glass" || choice === "Liquid Glass Clear" ||
    choice === "Liquid Glass Regular" || choice === "Dark Ultra Thin";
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
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.12 : 1.0, UI.progressFillAlpha);
  }
  if (role === "fillScrub") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, UI.progressFillScrubAlpha);
  }
  if (role === "artPlaceholderBg") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.1 : 0.25, light ? 0.12 : 0.36);
  }
  if (role === "artPlaceholderIcon") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.2 : 1.0, 0.50);
  }
  if (role === "waveform") {
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.12 : 1.0, 0.86);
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
    // Keep UIGlassEffect, MTMaterialView & UltraThin blur crystal clear (zero muddy dark slab!)
    if (choice === "Dark Thin" && activeMaterialKind === "UIBlurEffect") {
      return safeCall(UIColor, "colorWithWhite:alpha:", 0.0, UI.darkThinScrimAlpha);
    }
    return safeCall(UIColor, "clearColor");
  }
  return safeCall(UIColor, "clearColor");
}

function makeBlurEffect(choice) {
  const UIBlurEffect = safeClass("UIBlurEffect");
  if (!UIBlurEffect) return { effect: null, styleId: -1 };
  const primary = BLUR_STYLES[choice] !== undefined ? BLUR_STYLES[choice] : 16;
  for (const style of [primary, 16, 17, 8, 2]) {
    const eff = safeCall(UIBlurEffect, "effectWithStyle:", style);
    if (eff) return { effect: eff, styleId: style };
  }
  return { effect: null, styleId: -1 };
}

function configureBackdropLayer(view, w, h, cornerRadius) {
  if (!view) return;
  safeCall(view, "setFrame:", [0, 0, w, h]);
  safeCall(view, "setAutoresizingMask:", 2 | 16);
  safeCall(view, "setUserInteractionEnabled:", false);
  safeCall(view, "setClipsToBounds:", true);
  const layer = safeCall(view, "layer");
  if (layer) {
    safeCall(layer, "setMasksToBounds:", true);
    safeCall(layer, "setCornerRadius:", cornerRadius);
    safeCall(layer, "setCornerCurve:", "continuous");
  }
}

// 3-tier native Liquid Glass backdrop selection:
//   1. iOS 26/27 UIGlassEffect inside UIVisualEffectView
//   2. SpringBoard MaterialKit MTMaterialView (Control Center / Lock Screen glass platter)
//   3. UIBlurEffect (SystemUltraThinMaterialDark / chosen style) fallback
function createBackdropView(choice, w, h, cornerRadius) {
  if (wantsGlassBackdrop(choice)) {
    // Tier 1: iOS 26/27 UIGlassEffect (prefer Clear for maximum wallpaper transparency)
    const glassView = safe("UIGlassEffect", () => {
      const UIGlass = safeClass("UIGlassEffect");
      if (!UIGlass) return null;
      // 1 = Clear (ultra-transparent Liquid Glass), 0 = Regular (slightly frostier adaptive glass)
      const desiredStyle = (choice === "Liquid Glass Regular" || choice === "Dark Ultra Thin") ? 0 : 1;
      let eff = null;
      let usedStyle = "init";
      if (canCall(UIGlass, "effectWithStyle:")) {
        eff = safeCall(UIGlass, "effectWithStyle:", desiredStyle);
        if (eff) {
          usedStyle = String(desiredStyle);
        } else if (desiredStyle !== 0) {
          eff = safeCall(UIGlass, "effectWithStyle:", 0);
          if (eff) usedStyle = "0";
        }
      }
      if (!eff) {
        eff = safeAllocInit("UIGlassEffect", "init");
      }
      if (!eff) return null;
      if (canCall(eff, "setInteractive:")) safeCall(eff, "setInteractive:", false);
      // Keep tintColor nil so no muddy dark veil dims the wallpaper
      if (canCall(eff, "setTintColor:")) safeCall(eff, "setTintColor:", null);
      const bv = safeAllocInit("UIVisualEffectView", "initWithEffect:", eff);
      if (!bv) return null;
      configureBackdropLayer(bv, w, h, cornerRadius);
      log("Material selected: UIGlassEffect (style=" + usedStyle + ", tint=nil, choice=" + choice + ")");
      return bv;
    }, null);
    if (glassView) return { view: glassView, kind: "UIGlassEffect" };

    // Tier 2: SpringBoard MaterialKit MTMaterialView
    const mtView = safe("MTMaterialView", () => {
      const MT = safeClass("MTMaterialView");
      if (!MT) return null;
      let mv = null;
      let desc = "";
      if (canCall(MT, "materialViewWithRecipe:configuration:")) {
        mv = safeCall(MT, "materialViewWithRecipe:configuration:", 1, 1);
        desc = "recipe=1,cfg=1";
      }
      if (!mv && canCall(MT, "materialViewWithRecipe:options:")) {
        mv = safeCall(MT, "materialViewWithRecipe:options:", 1, 0);
        desc = "recipe=1,opts=0";
      }
      if (!mv && canCall(MT, "materialViewWithRecipe:")) {
        mv = safeCall(MT, "materialViewWithRecipe:", 1);
        desc = "recipe=1";
      }
      if (!mv || !isKindOf(mv, "UIView")) return null;
      if (canCall(mv, "setWeighting:")) safeCall(mv, "setWeighting:", 1.0);
      configureBackdropLayer(mv, w, h, cornerRadius);
      log("Material selected: MTMaterialView (" + desc + ", choice=" + choice + ")");
      return mv;
    }, null);
    if (mtView) return { view: mtView, kind: "MTMaterialView" };
  }

  // Tier 3: UIBlurEffect (SystemUltraThinMaterialDark or explicit style)
  const blur = makeBlurEffect(choice);
  if (blur.effect) {
    const bv = safeAllocInit("UIVisualEffectView", "initWithEffect:", blur.effect);
    if (bv) {
      configureBackdropLayer(bv, w, h, cornerRadius);
      log("Material selected: UIBlurEffect (style=" + blur.styleId + ", choice=" + choice + ")");
      return { view: bv, kind: "UIBlurEffect" };
    }
  }

  log("Material selected: fallback solid translucent (choice=" + choice + ")");
  return { view: null, kind: "fallback" };
}

function swapBackdropView(choice, w, h, cornerRadius) {
  if (!glassBody) return;
  safe("swapBackdrop", () => {
    const next = createBackdropView(choice, w, h, cornerRadius);
    if (blurView) {
      safeCall(blurView, "removeFromSuperview");
      blurView = null;
    }
    activeMaterialKind = next.kind;
    if (next.view) {
      blurView = next.view;
      if (scrimView && canCall(glassBody, "insertSubview:belowSubview:")) {
        safeCall(glassBody, "insertSubview:belowSubview:", blurView, scrimView);
      } else if (ambientArtView && canCall(glassBody, "insertSubview:aboveSubview:")) {
        safeCall(glassBody, "insertSubview:aboveSubview:", blurView, ambientArtView);
      } else {
        safeCall(glassBody, "addSubview:", blurView);
      }
    }
  });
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

function applyMicroTextShadow(view, enabled) {
  if (!view) return;
  safe("microShadow", () => {
    const layer = safeCall(view, "layer");
    if (!layer) return;
    if (!enabled) {
      safeCall(layer, "setShadowOpacity:", 0.0);
      return;
    }
    const UIColor = safeClass("UIColor");
    const black = UIColor ? safeCall(UIColor, "blackColor") : null;
    const cgBlack = black ? safeCall(black, "CGColor") : null;
    if (cgBlack) safeCall(layer, "setShadowColor:", cgBlack);
    safeCall(layer, "setShadowOpacity:", UI.textShadowOpacity);
    safeCall(layer, "setShadowRadius:", UI.textShadowRadius);
    safeCall(layer, "setShadowOffset:", [0, UI.textShadowOffsetY]);
    safeCall(layer, "setMasksToBounds:", false);
  });
}

// Refined 0.5pt specular rim for fallback materials (MTMaterialView / UIBlurEffect ONLY).
// When UIGlassEffect is active, NO custom rim/gradient/shadow is created so native iOS 27 glass renders cleanly without double-border flicker!
function clearCustomCardShadow() {
  if (!cardView) return;
  safe("clearCardShadow", () => {
    const layer = safeCall(cardView, "layer");
    if (!layer) return;
    safeCall(layer, "setShadowOpacity:", 0.0);
    if (canCall(layer, "setShadowPath:")) safeCall(layer, "setShadowPath:", null);
  });
}

function removeCustomRimLayers() {
  if (rimGradientLayer) {
    safe("removeRimGrad", () => safeCall(rimGradientLayer, "removeFromSuperlayer"));
    rimGradientLayer = null;
    rimMaskLayer = null;
  }
  if (topHighlightView) {
    safe("removeTopHighlight", () => safeCall(topHighlightView, "removeFromSuperview"));
    topHighlightView = null;
  }
  if (rimOverlayView) {
    safe("removeRimOverlay", () => safeCall(rimOverlayView, "removeFromSuperview"));
    rimOverlayView = null;
  }
}

function updateSpecularRim(w, h, cornerRadius, choice) {
  if (!glassBody) return;
  const glassLayer = safeCall(glassBody, "layer");
  if (glassLayer) safeCall(glassLayer, "setBorderWidth:", 0);

  // Pure native UIGlassEffect: never draw a second custom border or gradient rim on top!
  if (activeMaterialKind === "UIGlassEffect") {
    removeCustomRimLayers();
    clearCustomCardShadow();
    return;
  }

  if (!rimOverlayView) {
    safe("createRimOverlay", () => {
      const UIColor = safeClass("UIColor");
      const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
      const overlay = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
      if (!overlay) return;
      safeCall(overlay, "setClipsToBounds:", true);
      safeCall(overlay, "setUserInteractionEnabled:", false);
      safeCall(overlay, "setAutoresizingMask:", 2 | 16);
      if (clearColor) safeCall(overlay, "setBackgroundColor:", clearColor);
      const rl = safeCall(overlay, "layer");
      if (rl) {
        safeCall(rl, "setMasksToBounds:", true);
        safeCall(rl, "setCornerRadius:", cornerRadius);
        safeCall(rl, "setCornerCurve:", "continuous");
        safeCall(rl, "setAllowsGroupOpacity:", true);
      }
      if (scrimView && canCall(glassBody, "insertSubview:aboveSubview:")) {
        safeCall(glassBody, "insertSubview:aboveSubview:", overlay, scrimView);
      } else {
        safeCall(glassBody, "addSubview:", overlay);
      }
      rimOverlayView = overlay;
    });
  }

  const rimHost = rimOverlayView || glassBody;
  const rimHostLayer = safeCall(rimHost, "layer");
  if (!rimHostLayer) return;

  if (rimOverlayView) {
    safeCall(rimOverlayView, "setFrame:", [0, 0, w, h]);
    safeCall(rimHostLayer, "setCornerRadius:", cornerRadius);
  }

  const builtGradient = safe("specularRim", () => {
    const UIColor = safeClass("UIColor");
    const CAGradient = safeClass("CAGradientLayer");
    const CALayer = safeClass("CALayer");
    if (!UIColor || !CAGradient || !CALayer) return false;

    const light = isLightStyle(choice);
    const white = light ? 0.0 : 1.0;
    const c1 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.16 : UI.rimTopAlpha);
    const c2 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.08 : UI.rimCornerAlpha);
    const c3 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.04 : UI.rimMidAlpha);
    const c4 = safeCall(UIColor, "colorWithWhite:alpha:", white, light ? 0.02 : UI.rimBottomAlpha);
    const cg1 = c1 ? safeCall(c1, "CGColor") : null;
    const cg2 = c2 ? safeCall(c2, "CGColor") : null;
    const cg3 = c3 ? safeCall(c3, "CGColor") : null;
    const cg4 = c4 ? safeCall(c4, "CGColor") : null;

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
      safeCall(rimGradientLayer, "setLocations:", [0.0, 0.22, 0.62, 1.0]);
      safeCall(rimGradientLayer, "setZPosition:", 0);
      safeCall(rimHostLayer, "addSublayer:", rimGradientLayer);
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
    if (topHighlightView) safeCall(topHighlightView, "setHidden:", true);
    return true;
  }, false);

  if (!builtGradient) {
    safe("rimTopFallback", () => {
      const UIColor = safeClass("UIColor");
      if (!UIColor) return;
      if (!topHighlightView) {
        topHighlightView = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, 0.5]);
        if (topHighlightView) {
          safeCall(topHighlightView, "setUserInteractionEnabled:", false);
          safeCall(rimHost, "addSubview:", topHighlightView);
        }
      }
      if (!topHighlightView) return;
      const inset = Math.round(cornerRadius * 0.72);
      const lineW = Math.max(20, w - inset * 2);
      safeCall(topHighlightView, "setFrame:", [inset, 0.5, lineW, UI.rimWidth]);
      const alpha = isLightStyle(choice) ? 0.14 : UI.topHighlightFallbackAlpha;
      const c = safeCall(UIColor, "colorWithWhite:alpha:", isLightStyle(choice) ? 0.0 : 1.0, alpha);
      if (c) safeCall(topHighlightView, "setBackgroundColor:", c);
      safeCall(topHighlightView, "setHidden:", false);
    });
  }
}

// ---------------- Calm 120Hz GPU 6-bar Equalizer (strict isWaveformAnimating no-reset guard) ----------------
function equalizerWidth() {
  return Math.ceil(UI.eqBarCount * UI.eqBarWidth + (UI.eqBarCount - 1) * UI.eqBarGap);
}

// Build a genuine native ObjC NSMutableArray<NSNumber *> so CAKeyframeAnimation receives native NSArray values
function makeNSNumberArray(nums) {
  const NSMutArr = safeClass("NSMutableArray");
  if (NSMutArr && canCall(NSMutArr, "arrayWithCapacity:")) {
    const arr = safeCall(NSMutArr, "arrayWithCapacity:", nums.length);
    if (arr && canCall(arr, "addObject:")) {
      for (let i = 0; i < nums.length; i++) {
        const n = makeNSNumber(nums[i]);
        if (n !== null && n !== undefined) safeCall(arr, "addObject:", n);
      }
      if (!canCall(arr, "count") || toSafeNumber(safeCall(arr, "count"), 0) === nums.length) {
        return arr;
      }
    }
  }
  return nums.map(v => makeNSNumber(v));
}

function setEqBarsScale(scaleY, targetAlpha, animate) {
  if (!eqBars.length) return;
  safe("eqScale", () => {
    const UIV = animate ? safeClass("UIView") : null;
    const canUIAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canUIAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.eqPauseAnimDuration);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
    }
    const xf = [1, 0, 0, scaleY, 0, 0];
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      if (!bar) continue;
      safeCall(bar, "setTransform:", xf);
    }
    if (eqContainer && typeof targetAlpha === "number") {
      safeCall(eqContainer, "setAlpha:", targetAlpha);
    }
    if (canUIAnim) {
      safeCall(UIV, "commitAnimations");
    }
  });
}

function applyBarGPUAnimation(bar, spec, barIndex) {
  const layer = safeCall(bar, "layer");
  if (!layer || !canCall(layer, "addAnimation:forKey:")) return { mode: "", duration: 0 };

  const seedJitter = (((eqTrackSeed || 0) >>> (barIndex * 3)) % 25) / 100; // subtle 0..0.24s offset variation
  const kfDuration = spec.duration;
  const kfOffset = Number(((spec.timeOffset + seedJitter) % kfDuration).toFixed(2));

  // Primary: Calm 4-5 keyframe CAKeyframeAnimation on transform.scale.y (2.0..2.9s smooth wave)
  const keyframeOk = safe("eqKeyframe", () => {
    const CAKeyframe = safeClass("CAKeyframeAnimation");
    if (!CAKeyframe || !canCall(CAKeyframe, "animationWithKeyPath:")) return false;
    const anim = safeCall(CAKeyframe, "animationWithKeyPath:", "transform.scale.y");
    if (!anim) return false;

    const nsVals = makeNSNumberArray(spec.values);
    const nsTimes = makeNSNumberArray(spec.times);
    if (!nsVals || !nsTimes) return false;

    safeCall(anim, "setValues:", nsVals);
    safeCall(anim, "setKeyTimes:", nsTimes);
    safeCall(anim, "setDuration:", kfDuration);
    safeCall(anim, "setRepeatCount:", 1e20);
    safeCall(anim, "setRemovedOnCompletion:", false);
    safeCall(anim, "setTimeOffset:", kfOffset);
    safeCall(anim, "setCalculationMode:", "linear");

    const CAMTF = safeClass("CAMediaTimingFunction");
    if (CAMTF) {
      const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
      if (ease) safeCall(anim, "setTimingFunction:", ease);
    }

    safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
    safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);

    if (canCall(layer, "animationForKey:")) {
      return !!safeCall(layer, "animationForKey:", EQ_ANIM_KEY);
    }
    return true;
  }, false);

  if (keyframeOk) return { mode: "keyframe", duration: kfDuration };

  // Fallback: Calm CABasicAnimation on transform.scale.y (1.15..1.70s half-cycle, autoreverses, restrained band range)
  const basicDur = spec.basicDuration;
  const basicOffset = Number(((spec.timeOffset + seedJitter) % (basicDur * 2)).toFixed(2));
  const basicOk = safe("eqBasicFallback", () => {
    const CABasic = safeClass("CABasicAnimation");
    if (!CABasic || !canCall(CABasic, "animationWithKeyPath:")) return false;
    const anim = safeCall(CABasic, "animationWithKeyPath:", "transform.scale.y");
    if (!anim) return false;

    safeCall(anim, "setFromValue:", makeNSNumber(spec.minScale));
    safeCall(anim, "setToValue:", makeNSNumber(spec.maxScale));
    safeCall(anim, "setDuration:", basicDur);
    safeCall(anim, "setAutoreverses:", true);
    safeCall(anim, "setRepeatCount:", 1e20);
    safeCall(anim, "setRemovedOnCompletion:", false);
    safeCall(anim, "setTimeOffset:", basicOffset);

    const CAMTF = safeClass("CAMediaTimingFunction");
    if (CAMTF) {
      const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
      if (ease) safeCall(anim, "setTimingFunction:", ease);
    }

    safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
    safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
    return true;
  }, false);

  return basicOk ? { mode: "basic", duration: basicDur } : { mode: "", duration: 0 };
}

function syncEqualizerState(shouldAnimate) {
  if (!eqContainer || !eqBars.length) return;
  const want = !!shouldAnimate;

  // Strict no-reset guard: if already animating while playing & visible, NEVER touch waveform views or animations!
  if (want === isWaveformAnimating) return;

  if (want) {
    let keyframeCount = 0;
    let basicCount = 0;
    const durs = [];
    safe("eqStart", () => {
      setEqBarsScale(UI.eqPlayingRestScaleY, UI.eqAlphaPlaying, false);
      for (let i = 0; i < eqBars.length; i++) {
        const bar = eqBars[i];
        const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
        const res = bar ? applyBarGPUAnimation(bar, spec, i) : { mode: "", duration: 0 };
        if (res.mode === "keyframe") { keyframeCount++; durs.push(res.duration.toFixed(2) + "s"); }
        else if (res.mode === "basic") { basicCount++; durs.push(res.duration.toFixed(2) + "s"); }
      }
      if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
    });
    isWaveformAnimating = true;
    const total = keyframeCount + basicCount;
    if (total > 0) {
      const label = keyframeCount === total ? "CAKeyframeAnimation"
        : (basicCount === total ? "CABasicAnimation" : ("mixed(" + keyframeCount + "kf/" + basicCount + "basic)"));
      log("Equalizer active: " + label + " (" + total + "/" + eqBars.length + " bars, durations=[" + durs.join(",") + "])");
    } else {
      log("WARN: CoreAnimation equalizer unavailable; using static 6-bar fallback");
    }
  } else {
    isWaveformAnimating = false;
    safe("eqStop", () => {
      for (const bar of eqBars) {
        if (!bar) continue;
        const layer = safeCall(bar, "layer");
        if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      }
      // Smoothly collapse to ~3pt resting dots (scale.y = 0.18) when paused/hidden
      setEqBarsScale(UI.eqPausedScaleY, UI.eqAlphaPaused, true);
    });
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

// ---------------- Interactive Progress Bar Scrubbing (Tap & Drag) ----------------
function scrubRatioFromGesture(gesture) {
  if (!gesture || !progressTrack || lastTrackWidth <= 0) return null;
  const pt = safeCall(gesture, "locationInView:", progressTrack);
  if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0])) return null;
  return Math.min(1, Math.max(0, pt[0] / lastTrackWidth));
}

function setProgressBarExpanded(expanded, animated) {
  if (!progressTrack || !progressFill || lastTrackWidth <= 0) return;
  safe("scrubExpand", () => {
    const targetH = expanded ? UI.progressScrubHeight : UI.progressHeight;
    const trackY = (UI.progressHitHeight - targetH) / 2;
    const ratio = expanded
      ? scrubRatio
      : (mediaState.hasTrack && mediaState.duration > 0
          ? Math.min(1, Math.max(0, computeLiveElapsed() / mediaState.duration))
          : 0);
    const fillW = Math.round(lastTrackWidth * ratio);
    const fillColor = makeColor(currentBlurChoice, expanded ? "fillScrub" : "fill");

    const UIV = animated ? safeClass("UIView") : null;
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.progressScrubAnimDuration);
    }

    safeCall(progressTrack, "setFrame:", [UI.progressHitPadX, trackY, lastTrackWidth, targetH]);
    const tl = safeCall(progressTrack, "layer");
    if (tl) safeCall(tl, "setCornerRadius:", targetH / 2);

    safeCall(progressFill, "setFrame:", [0, 0, fillW, targetH]);
    const fl = safeCall(progressFill, "layer");
    if (fl) safeCall(fl, "setCornerRadius:", targetH / 2);
    if (fillColor) safeCall(progressFill, "setBackgroundColor:", fillColor);
    lastRenderedFillWidth = fillW;

    if (canAnim) safeCall(UIV, "commitAnimations");
  });
}

function renderScrubPreview(ratio) {
  if (!cardView || lastTrackWidth <= 0) return;
  safe("scrubPreview", () => {
    const clampedR = Math.min(1, Math.max(0, ratio));
    const hasDur = mediaState.hasTrack && mediaState.duration > 0;
    const previewSec = hasDur ? (clampedR * mediaState.duration) : 0;
    const remaining = hasDur ? Math.max(0, Math.round(mediaState.duration) - Math.floor(previewSec)) : -1;
    const eText = hasDur ? formatTime(previewSec) : "--:--";
    const rText = hasDur ? ("-" + formatTime(remaining)) : "--:--";

    if (elapsedLabel && eText !== lastRenderedElapsedText) {
      safeCall(elapsedLabel, "setText:", eText);
      lastRenderedElapsedText = eText;
    }
    if (remainingLabel && rText !== lastRenderedRemainingText) {
      safeCall(remainingLabel, "setText:", rText);
      lastRenderedRemainingText = rText;
    }
    if (progressFill) {
      const h = isScrubbing ? UI.progressScrubHeight : UI.progressHeight;
      const fillW = Math.round(lastTrackWidth * clampedR);
      safeCall(progressFill, "setFrame:", [0, 0, fillW, h]);
      lastRenderedFillWidth = fillW;
    }
  });
}

function handleScrubGesture(gesture) {
  safe("handleScrub", () => {
    if (!active || !gesture) return;
    const state = toSafeNumber(safeCall(gesture, "state"), 0);

    // Safety guard: never scrub or seek when Not Playing or duration <= 0
    if (!mediaState.hasTrack || !(mediaState.duration > 0)) {
      if (isScrubbing) {
        isScrubbing = false;
        setProgressBarExpanded(false, true);
      }
      if (state === 1) {
        log("[SEEK] Ignored scrub: no active track or duration=0");
      }
      return;
    }

    if (state === 1) { // UIGestureRecognizerStateBegan (fires immediately on touch-down)
      isScrubbing = true;
      syncEqualizerState(false); // 0% equalizer CPU while scrubbing
      const r = scrubRatioFromGesture(gesture);
      if (r !== null) scrubRatio = r;
      setProgressBarExpanded(true, true);
      renderScrubPreview(scrubRatio);
    } else if (state === 2) { // UIGestureRecognizerStateChanged
      if (!isScrubbing) return;
      const r = scrubRatioFromGesture(gesture);
      if (r !== null) {
        scrubRatio = r;
        renderScrubPreview(scrubRatio);
      }
    } else if (state === 3) { // UIGestureRecognizerStateEnded
      if (!isScrubbing) return;
      const r = scrubRatioFromGesture(gesture);
      if (r !== null) scrubRatio = r;
      const targetSec = Math.min(mediaState.duration, Math.max(0, scrubRatio * mediaState.duration));
      // Optimistically hold elapsed position before collapsing bar so there is zero snap-back flicker
      mediaState.elapsedBase = targetSec;
      mediaState.timestampSec = Date.now() / 1000;
      scrubHoldUntilMs = Date.now() + 1400;
      renderScrubPreview(scrubRatio);
      isScrubbing = false;
      setProgressBarExpanded(false, true);
      seekToPlaybackPosition(targetSec);
      syncProgressTimerState();
    } else if (state === 4 || state === 5) { // Cancelled / Failed
      if (isScrubbing) {
        isScrubbing = false;
        setProgressBarExpanded(false, true);
        renderProgressOnly();
        syncProgressTimerState();
      }
    }
  });
}

function handleScrubTap(gesture) {
  safe("handleScrubTap", () => {
    if (!active || !gesture || isScrubbing) return;
    if (!mediaState.hasTrack || !(mediaState.duration > 0)) {
      log("[SEEK] Ignored tap: no active track or duration=0");
      return;
    }
    const r = scrubRatioFromGesture(gesture);
    if (r === null) return;
    scrubRatio = r;
    const targetSec = Math.min(mediaState.duration, Math.max(0, r * mediaState.duration));
    mediaState.elapsedBase = targetSec;
    mediaState.timestampSec = Date.now() / 1000;
    scrubHoldUntilMs = Date.now() + 1400;
    renderScrubPreview(r);
    seekToPlaybackPosition(targetSec);
  });
}

function wireScrubGestures(hitView) {
  if (!hitView) return;
  const target = ensureActionTarget();
  if (!target) {
    log("WARN: Scrub gestures skipped (no action target available)");
    return;
  }
  safe("wireScrubGestures", () => {
    // UILongPressGestureRecognizer with minimumPressDuration=0 enters Began immediately on touch-down:
    // handles BOTH tap-to-jump AND smooth horizontal drag while preventing SBIconScrollView page swipe capture.
    const lp = safeAllocInit("UILongPressGestureRecognizer", "initWithTarget:action:", target, "hnp_scrub:");
    if (lp) {
      safeCall(lp, "setMinimumPressDuration:", 0.0);
      safeCall(lp, "setAllowableMovement:", 10000.0);
      safeCall(lp, "setCancelsTouchesInView:", true);
      safeCall(hitView, "addGestureRecognizer:", lp);
      scrubPressGesture = lp;
    }
    // Backup tap recognizer for ultra-fast taps (only fires if longPress did not begin)
    const tap = safeAllocInit("UITapGestureRecognizer", "initWithTarget:action:", target, "hnp_scrubTap:");
    if (tap) {
      if (lp && canCall(tap, "requireGestureRecognizerToFail:")) {
        safeCall(tap, "requireGestureRecognizerToFail:", lp);
      }
      safeCall(hitView, "addGestureRecognizer:", tap);
      scrubTapGesture = tap;
    }
  });
}

// Transform-safe geometry helper: uses bounds + center instead of setFrame: so non-identity transforms never corrupt layout
function setViewGeometrySafe(view, rect) {
  if (!view || !isValidRect(rect)) return;
  safeCall(view, "setBounds:", [0, 0, rect[2], rect[3]]);
  safeCall(view, "setCenter:", [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2]);
}

function layoutCardSubviews(w, h) {
  const padX = UI.padX;
  const delta = h - UI.defaultHeight;
  const topY = Math.max(12, Math.round(UI.padTop + delta * 0.18));
  const artSize = UI.artworkSize;
  const cornerRadius = prefCornerRadius(h);

  // Outer shadow ONLY on fallback materials (UIGlassEffect renders its own native glass shadow & optical rim!)
  if (activeMaterialKind === "UIGlassEffect") {
    clearCustomCardShadow();
  } else {
    applySoftShadow(cardView, w, h, cornerRadius, UI.cardShadowOpacity, UI.cardShadowRadius, UI.cardShadowOffsetY);
  }
  if (glassBody) {
    safeCall(glassBody, "setFrame:", [0, 0, w, h]);
    const gl = safeCall(glassBody, "layer");
    if (gl) safeCall(gl, "setCornerRadius:", cornerRadius);
  }
  if (ambientArtView) safeCall(ambientArtView, "setFrame:", [0, 0, w, h]);
  if (blurView) configureBackdropLayer(blurView, w, h, cornerRadius);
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

  // ---- Row 2: Compact Elapsed + Interactive Vibrancy Progress Bar (30pt hit target) + Compact Remaining ----
  const topGap = Math.max(10, Math.round(UI.topToMidGap + delta * 0.28));
  const progRowY = topY + artSize + topGap;
  const eW = UI.elapsedLabelWidth;
  const rW = UI.remainingLabelWidth;
  const trackX = padX + eW + UI.timeBarGap;
  const trackW = Math.max(60, w - padX * 2 - eW - rW - UI.timeBarGap * 2);
  const trackH = isScrubbing ? UI.progressScrubHeight : UI.progressHeight;
  const trackCenterY = progRowY + UI.timeLabelHeight / 2;
  lastTrackWidth = trackW;
  lastTrackY = trackCenterY;

  if (elapsedLabel) safeCall(elapsedLabel, "setFrame:", [padX, progRowY, eW, UI.timeLabelHeight]);
  if (remainingLabel) safeCall(remainingLabel, "setFrame:", [w - padX - rW, progRowY, rW, UI.timeLabelHeight]);
  if (progressHitView) {
    safeCall(progressHitView, "setFrame:", [
      trackX - UI.progressHitPadX,
      Math.round(trackCenterY - UI.progressHitHeight / 2),
      trackW + UI.progressHitPadX * 2,
      UI.progressHitHeight
    ]);
  }
  if (progressTrack) {
    const innerY = (UI.progressHitHeight - trackH) / 2;
    safeCall(progressTrack, "setFrame:", [UI.progressHitPadX, innerY, trackW, trackH]);
    const tl = safeCall(progressTrack, "layer");
    if (tl) safeCall(tl, "setCornerRadius:", trackH / 2);
  }
  if (progressFill) {
    const ratio = isScrubbing
      ? scrubRatio
      : (mediaState.duration > 0 ? Math.min(1, Math.max(0, computeLiveElapsed() / mediaState.duration)) : 0);
    const fillW = Math.round(trackW * ratio);
    safeCall(progressFill, "setFrame:", [0, 0, fillW, trackH]);
    const fl = safeCall(progressFill, "layer");
    if (fl) safeCall(fl, "setCornerRadius:", trackH / 2);
    lastRenderedFillWidth = fillW;
  }

  // ---- Row 3: Tighter Apple-Proportioned Centered Transport Controls ----
  const midGap = Math.max(4, Math.round(UI.midToBottomGap + delta * 0.22));
  const btnAreaTop = progRowY + UI.timeLabelHeight + midGap;
  const padBottom = Math.max(6, Math.round(UI.padBottom + delta * 0.12));
  const availH = Math.max(38, h - btnAreaTop - padBottom);
  const btnW = UI.buttonHitWidth;
  const btnH = Math.min(UI.buttonHitHeight, availH);
  const btnY = Math.min(h - btnH - 6, Math.round(btnAreaTop + (availH - btnH) / 2));
  const cx = Math.round(w / 2);
  const spacing = Math.min(UI.buttonSpacing, Math.max(52, Math.round(w * 0.175)));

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
  if (ambientArtView) {
    const ambAlpha = isLightStyle(choice) ? 0.08 : UI.ambientArtworkAlpha;
    safeCall(ambientArtView, "setAlpha:", ambAlpha);
  }
  const useTextShadow = !isLightStyle(choice);
  if (titleLabel && titleColor) safeCall(titleLabel, "setTextColor:", titleColor);
  if (artistLabel && artistColor) safeCall(artistLabel, "setTextColor:", artistColor);
  if (elapsedLabel && timeColor) safeCall(elapsedLabel, "setTextColor:", timeColor);
  if (remainingLabel && timeColor) safeCall(remainingLabel, "setTextColor:", timeColor);
  applyMicroTextShadow(titleLabel, useTextShadow);
  applyMicroTextShadow(artistLabel, useTextShadow);
  applyMicroTextShadow(elapsedLabel, useTextShadow);
  applyMicroTextShadow(remainingLabel, useTextShadow);
  if (progressTrack && trackColor) safeCall(progressTrack, "setBackgroundColor:", trackColor);
  const activeFillColor = isScrubbing ? makeColor(choice, "fillScrub") : fillColor;
  if (progressFill && activeFillColor) safeCall(progressFill, "setBackgroundColor:", activeFillColor);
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
  applyMicroTextShadow(prevButton, useTextShadow);
  applyMicroTextShadow(toggleButton, useTextShadow);
  applyMicroTextShadow(nextButton, useTextShadow);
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
  const cardLayer = safeCall(card, "layer");
  if (cardLayer) {
    // Composite glass, rim, shadow, and content as ONE unified group during alpha fades (prevents border flash!)
    safeCall(cardLayer, "setAllowsGroupOpacity:", true);
  }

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
    safeCall(bodyLayer, "setAllowsGroupOpacity:", true);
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

  // 1b. Native Liquid Glass backdrop: UIGlassEffect -> MTMaterialView -> UIBlurEffect
  const backdrop = createBackdropView(choice, w, h, cornerRadius);
  const bv = backdrop.view;
  activeMaterialKind = backdrop.kind;
  if (bv) {
    safeCall(body, "addSubview:", bv);
  } else if (UIColor) {
    const fallbackBg = safeCall(UIColor, "colorWithWhite:alpha:", 0.14, 0.56);
    if (fallbackBg) safeCall(body, "setBackgroundColor:", fallbackBg);
  }

  // 1c. Ultra-light glass scrim (clear on Liquid Glass)
  const scrim = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
  if (scrim) {
    safeCall(scrim, "setAutoresizingMask:", 2 | 16);
    safeCall(scrim, "setUserInteractionEnabled:", false);
    safeCall(body, "addSubview:", scrim);
  }

  // 1d. Unified rim overlay view ONLY when NOT using native UIGlassEffect (prevents double-border flicker)
  let rimOverlay = null;
  if (activeMaterialKind !== "UIGlassEffect") {
    rimOverlay = safeAllocInit("UIView", "initWithFrame:", [0, 0, w, h]);
    if (rimOverlay) {
      safeCall(rimOverlay, "setClipsToBounds:", true);
      safeCall(rimOverlay, "setUserInteractionEnabled:", false);
      safeCall(rimOverlay, "setAutoresizingMask:", 2 | 16);
      if (clearColor) safeCall(rimOverlay, "setBackgroundColor:", clearColor);
      const rl = safeCall(rimOverlay, "layer");
      if (rl) {
        safeCall(rl, "setMasksToBounds:", true);
        safeCall(rl, "setCornerRadius:", cornerRadius);
        safeCall(rl, "setCornerCurve:", "continuous");
        safeCall(rl, "setAllowsGroupOpacity:", true);
      }
      safeCall(body, "addSubview:", rimOverlay);
    }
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

  // 4. Dynamic 120Hz GPU 6-bar Equalizer (26pt tall container, 24pt full-height base capsule bars scaled symmetrically)
  const eqW = equalizerWidth();
  const eqHost = safeAllocInit("UIView", "initWithFrame:", [0, 0, eqW, UI.eqHeight]);
  const builtBars = [];
  if (eqHost) {
    safeCall(eqHost, "setClipsToBounds:", false);
    safeCall(eqHost, "setUserInteractionEnabled:", false);
    safeCall(eqHost, "setAlpha:", UI.eqAlphaPaused);
    if (clearColor) safeCall(eqHost, "setBackgroundColor:", clearColor);
    const cy = UI.eqHeight / 2;
    const pausedXf = [1, 0, 0, UI.eqPausedScaleY, 0, 0];
    for (let i = 0; i < UI.eqBarCount; i++) {
      const cx = i * (UI.eqBarWidth + UI.eqBarGap) + UI.eqBarWidth / 2;
      const bar = safeAllocInit("UIView", "initWithFrame:", [0, 0, UI.eqBarWidth, UI.eqBaseHeight]);
      if (!bar) continue;
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, UI.eqBaseHeight]);
      safeCall(bar, "setCenter:", [cx, cy]);
      safeCall(bar, "setUserInteractionEnabled:", false);
      const bl = safeCall(bar, "layer");
      if (bl) {
        safeCall(bl, "setAnchorPoint:", [0.5, 0.5]);
        safeCall(bl, "setCornerRadius:", UI.eqBarWidth / 2);
        safeCall(bl, "setMasksToBounds:", true);
      }
      safeCall(bar, "setTransform:", pausedXf);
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

  const hitView = safeAllocInit("UIView", "initWithFrame:", [0, 0, 200, UI.progressHitHeight]);
  let track = null;
  let fill = null;
  if (hitView) {
    safeCall(hitView, "setClipsToBounds:", false);
    safeCall(hitView, "setUserInteractionEnabled:", true);
    if (clearColor) safeCall(hitView, "setBackgroundColor:", clearColor);
    wireScrubGestures(hitView);

    track = safeAllocInit("UIView", "initWithFrame:", [UI.progressHitPadX, (UI.progressHitHeight - UI.progressHeight) / 2, 200, UI.progressHeight]);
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
      safeCall(hitView, "addSubview:", track);
    }
    safeCall(body, "addSubview:", hitView);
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
  rimOverlayView = rimOverlay;
  rimGradientLayer = null;
  rimMaskLayer = null;
  topHighlightView = null;
  artworkShadowView = artShadow;
  artworkView = art;
  titleLabel = tLbl;
  artistLabel = aLbl;
  eqContainer = eqHost;
  eqBars = builtBars;
  isWaveformAnimating = false;
  elapsedLabel = eLbl;
  remainingLabel = rLbl;
  progressHitView = hitView;
  progressTrack = track;
  progressFill = fill;
  isScrubbing = false;
  scrubRatio = 0;
  scrubHoldUntilMs = 0;
  prevButton = makeBtn("prev", BTN_PREV_TAG);
  toggleButton = makeBtn("toggle", BTN_TOGGLE_TAG);
  nextButton = makeBtn("next", BTN_NEXT_TAG);

  lastRenderedTitle = null;
  lastRenderedArtist = null;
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
  // Never overwrite user's live scrub preview while dragging; ONLY updates time labels & progress bar width
  if (!cardView || isScrubbing) return;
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

    if (titleLabel && titleText !== lastRenderedTitle) {
      safeCall(titleLabel, "setText:", titleText);
      lastRenderedTitle = titleText;
    }
    if (artistLabel && artistText !== lastRenderedArtist) {
      safeCall(artistLabel, "setText:", artistText);
      lastRenderedArtist = artistText;
    }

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
    activeMaterialKind = "none";
    scrimView = null;
    rimOverlayView = null;
    rimGradientLayer = null;
    rimMaskLayer = null;
    topHighlightView = null;
    artworkShadowView = null;
    artworkView = null;
    titleLabel = null;
    artistLabel = null;
    eqContainer = null;
    eqBars = [];
    isWaveformAnimating = false;
    eqAppliedTrackKey = "";
    elapsedLabel = null;
    remainingLabel = null;
    progressHitView = null;
    progressTrack = null;
    progressFill = null;
    scrubPressGesture = null;
    scrubTapGesture = null;
    isScrubbing = false;
    scrubRatio = 0;
    scrubHoldUntilMs = 0;
    prevButton = null;
    toggleButton = null;
    nextButton = null;
    lastParentBounds = null;
    lastRenderedTitle = null;
    lastRenderedArtist = null;
    lastRenderedArtworkKey = "";
    lastRenderedPlaying = null;
    isCardVisible = true;
    isPageHidden = false;
    isIdleHidden = false;
    lastPageHiddenReason = "home-page1";
    lastPageHookMs = 0;
    isHomeDragging = false;
    homeDragToken++;
    predictiveShowUntilMs = 0;
    dismissingOverlayUntilMs.today = 0;
    dismissingOverlayUntilMs.library = 0;
    dismissingOverlayUntilMs.spotlight = 0;
    dismissingOverlayUntilMs.folder = 0;
    pausedSinceMs = 0;
    autoHideTimerToken++;
    overlayFlags.today = false;
    overlayFlags.library = false;
    overlayFlags.spotlight = false;
    overlayFlags.folder = false;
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

    // Steady-state periodic guard: NEVER touch cardView frame/bounds/alpha/hidden/effect/rim/z-order unless actually changed!
    if (!force && !boundsChanged && !styleChanged) {
      return;
    }

    if (styleChanged) currentBlurChoice = choice;

    const frame = computeCurrentCardFrame();
    if (frame) {
      if (styleChanged) {
        swapBackdropView(choice, frame[2], frame[3], prefCornerRadius(frame[3]));
      }
      // Transform-safe geometry update (uses bounds + center instead of setFrame:)
      setViewGeometrySafe(cardView, frame);
      layoutCardSubviews(frame[2], frame[3]);
      lastParentBounds = b;
    }

    if (force || styleChanged) {
      applyThemeColors(choice);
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

// Low-frequency maintenance heartbeat (6s fallback only; respects 0.5s page-hook cooldown & never redraws steady-state card).
every(6, () => {
  if (!active) return;
  heartbeatCounter++;

  // If detached, try reattaching
  if (!cardView || !parentView) {
    attach("heartbeat");
    return;
  }

  // Respect 0.5s cooldown after any recent page/overlay hook before running fallback reconciliation
  if ((Date.now() - lastPageHookMs) >= 500) {
    reconcileStaleOverlayFlags();
    applyCardPageVisibility("heartbeat", true);
  }

  // Catch auto-hide elapsed while device slept or screen was off (decoupled from page visibility)
  if (!mediaState.isPlaying && !isIdleHidden && pausedSinceMs > 0) {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);
    if (mins > 0 && (Date.now() - pausedSinceMs) >= mins * 60000) {
      isIdleHidden = true;
      log("Auto-hide triggered (heartbeat) after " + mins + " min paused/idle");
      applyCardVisibility("heartbeat", "autoHide:paused", true);
    }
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
    isIdleHidden = false;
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
