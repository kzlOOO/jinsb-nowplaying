// HomeNowPlaying (v1.3.2) for jinsb
// Target: iPhone 17 Pro / iOS 27.2.1 (SpringBoard Home Screen icon pages dock area)
// Native iOS 27 Liquid Glass Now Playing card:
//   - Attached directly to SBRootFolderView for guaranteed button & scrub bar hit-testing across all icon pages
//   - Minimal single-source hooks (SBRootFolderView scroll hooks + verified live properties only; zero hook conflicts)
//   - Flicker-free bottom-edge slide (transform.translationY, alpha=1.0 always) + predictive icon-page landing lock
//   - Pure UIGlassEffect (zero duplicate custom rim/shadow) with MTMaterialView / UIBlurEffect fallbacks
//   - Expressive 6-bar equalizer: read-only Dynamic Island MRUWaveformView mirroring + asymmetric attack/release
//     band-profiled CAKeyframeAnimation (2.4-3.3s seamless phrases, Calm/Balanced/Dynamic presets) + artwork accent color
//   - Unified transport controls, artwork tap-to-open app, long-press rewind/fast-forward, interactive seek bar, and jiggle-mode guard
//   - Battery-optimized event-driven media sync (zero periodic MediaRemote polling; complete sleep off-screen/in-app/locked)
//   - Production logging (1-line startup summary + errors only by default; optional Debug Logging switch)
// Compatible with both resident mode (resident.js) and bridge mode (Script.m).

const VERSION = "1.3.2";
const TAG = 0x484E50;          // "HNP" (4738640)
const BTN_PREV_TAG = 0x484E51;
const BTN_TOGGLE_TAG = 0x484E52;
const BTN_NEXT_TAG = 0x484E53;
const BTN_ARTWORK_TAG = 0x484E54;
const EQ_ANIM_KEY = "hnp_eq_bar";
const BTN_SPRING_KEY = "hnp_btn_spring";
const MARQUEE_ANIM_KEY = "hnp_marquee";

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

  // Inner padding & vertical rhythm (compact 180pt height preserved with 67pt artwork)
  padX: 16,                    // concentric: cardCorner(32) - padX(16) = artworkCorner(16)
  padTop: 16,
  padBottom: 11,
  topToMidGap: 14,
  midToBottomGap: 8,

  // Top row: concentric artwork (+15% -> 67pt) with soft shadow, tight typography, delicate 6-bar equalizer
  artworkSize: 67,             // pt (58 * 1.15 = 66.7 -> integer 67pt square)
  artworkCornerRadius: 16,     // concentric continuous curve (16/67 = 23.9%)
  artworkGap: 14,
  artworkThumbPx: 201,         // @3x thumbnail target for 67pt (67 * 3)
  artworkShadowOpacity: 0.26,  // soft depth shadow behind artwork
  artworkShadowRadius: 8,
  artworkShadowOffsetY: 4,
  placeholderSymbolSize: 26,

  titleFontSize: 16.5,         // SF Pro Semibold 16..17pt
  titleFontWeight: 0.3,        // UIFontWeightSemibold
  titleAlpha: 0.92,
  titleHeight: 21,
  artistFontSize: 14.5,        // SF Pro Regular 14..15pt
  artistFontWeight: 0.0,       // UIFontWeightRegular
  artistAlpha: 0.58,
  artistHeight: 19,
  titleArtistGap: 2.5,         // tight Apple typography spacing (2..3pt)
  marqueeGap: 36,              // pt gap between looping marquee copies
  marqueePauseDuration: 2.5,   // sec leading pause before scrolling
  marqueeSpeed: 32,            // pt/sec smooth marquee scroll speed (30..35)
  marqueeLeftPad: 10,          // pt left clip expansion inside artworkGap (4pt clear of artwork)
  marqueeFadeWidth: 12,        // pt trailing edge fade mask width when overflowing

  // Expressive 6-bar Equalizer (24pt host, 21pt max bars, 2.5pt rounded capsules, ~3.4pt resting dots)
  // Priority 1: Read-only live mirroring from an existing visible MRUWaveformView (Dynamic Island; ZERO alloc/init)
  // Priority 2: Asymmetric attack/release band-profiled CAKeyframeAnimation (seamless start==end loops, 2.41..3.31s)
  // Priority 3: Verified CABasicAnimation (0.37..0.56s) -> UIViewTimer (0.26s) if CA duration ever mismatches
  eqBarCount: 6,
  eqBarWidth: 2.5,
  eqBarGap: 2.2,
  eqHeight: 24,                // 24pt container height (clipsToBounds = false)
  eqBaseHeight: 21,            // 21pt max bar height scaled symmetrically via anchorPoint (0.5, 0.5)
  eqPausedScaleY: 0.16,        // ~3.36pt resting dot when paused
  eqPlayingRestScaleY: 0.48,   // mid-height model transform while playing
  eqAlphaPlaying: 0.82,        // luminous vibrancy / artwork accent presence
  eqAlphaPaused: 0.24,
  eqPauseAnimDuration: 0.22,
  eqMirrorInterval: 0.10,      // 10Hz lightweight read-only mirror when live Dynamic Island waveform exists
  eqMirrorAnimDuration: 0.09,
  eqFallbackInterval: 0.26,    // 0.24..0.28s timer fallback if CA setDuration: mismatches
  eqFallbackAnimDuration: 0.24,
  eqStylePresets: {
    "Calm":     { ampScale: 0.76, durMult: 1.32 },
    "Balanced": { ampScale: 1.00, durMult: 1.00 },
    "Dynamic":  { ampScale: 1.12, durMult: 0.78 }
  },
  eqBarsSpec: [
    // Bar 0 (Bass): grounded heavy swell (0.20..0.65), fast attack dt=0.10 / slow release dt=0.24, 3.31s seamless loop
    {
      minScale: 0.20, maxScale: 0.65, kfDuration: 3.31, basicDuration: 0.37, timeOffset: 0.00,
      values: [0.22, 0.65, 0.24, 0.50, 0.20, 0.58, 0.22],
      times:  [0.00, 0.10, 0.34, 0.44, 0.68, 0.78, 1.00]
    },
    // Bar 1 (Kick): sharp attack punch (0.22..0.85), dt_attack=0.08 / dt_release=0.21, 2.71s seamless loop
    {
      minScale: 0.22, maxScale: 0.85, kfDuration: 2.71, basicDuration: 0.52, timeOffset: 0.43,
      values: [0.24, 0.85, 0.26, 0.66, 0.22, 0.80, 0.28, 0.24],
      times:  [0.00, 0.08, 0.29, 0.38, 0.60, 0.68, 0.89, 1.00]
    },
    // Bar 2 (Vocal / Lead L): widest expressive phrasing (0.25..1.00), strong peak + breath, 3.13s seamless loop
    {
      minScale: 0.25, maxScale: 1.00, kfDuration: 3.13, basicDuration: 0.41, timeOffset: 0.91,
      values: [0.28, 1.00, 0.34, 0.76, 0.25, 0.94, 0.38, 0.64, 0.28],
      times:  [0.00, 0.09, 0.28, 0.37, 0.57, 0.66, 0.83, 0.91, 1.00]
    },
    // Bar 3 (Vocal / Lead R): counter-phrased melody (0.25..1.00), 2.57s seamless loop
    {
      minScale: 0.25, maxScale: 1.00, kfDuration: 2.57, basicDuration: 0.47, timeOffset: 0.27,
      values: [0.30, 0.78, 0.25, 1.00, 0.32, 0.70, 0.26, 0.88, 0.30],
      times:  [0.00, 0.09, 0.29, 0.38, 0.58, 0.67, 0.82, 0.90, 1.00]
    },
    // Bar 4 (Mid-High): nimble melodic detail (0.22..0.82), 2.89s seamless loop
    {
      minScale: 0.22, maxScale: 0.82, kfDuration: 2.89, basicDuration: 0.56, timeOffset: 0.67,
      values: [0.24, 0.82, 0.30, 0.62, 0.22, 0.76, 0.34, 0.54, 0.24],
      times:  [0.00, 0.08, 0.26, 0.35, 0.54, 0.63, 0.80, 0.88, 1.00]
    },
    // Bar 5 (Hi-Hat / Air): delicate crisp shimmer (0.18..0.58), 2.41s seamless loop
    {
      minScale: 0.18, maxScale: 0.58, kfDuration: 2.41, basicDuration: 0.39, timeOffset: 1.13,
      values: [0.20, 0.58, 0.22, 0.44, 0.18, 0.54, 0.24, 0.40, 0.20],
      times:  [0.00, 0.08, 0.24, 0.33, 0.52, 0.60, 0.77, 0.86, 1.00]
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
  sideIconSize: 21,            // refined subordinate prev/next size (~0.65x of hero)
  buttonAlpha: 0.92,           // unified brightness & opacity across prev / play-pause / next
  buttonSymbolWeight: 6,       // UIImageSymbolWeightSemibold
  buttonPressScale: 0.85,      // tactile press scale (0.85 -> 1.0 spring)
  buttonPressDownDuration: 0.08,
  buttonSpringStiffness: 380.0,
  buttonSpringDamping: 18.0,
  artworkTapScale: 0.92,       // subtle shrink pulse when tapping artwork to open Now Playing app
  artworkTapDownDuration: 0.08,
  seekLongPressDuration: 0.35, // prev/next long-press threshold for rewind/fast-forward
  seekNativeSyncInterval: 0.20,// native seek MRMediaRemoteGetNowPlayingInfo UI sync interval (sec)
  seekUiPreviewInterval: 0.12, // smooth timer-fallback local UI preview interval (0.10..0.15s)
  seekDispatchIntervalMs: 450, // throttled elapsed-time send interval during timer fallback (0.4..0.5s)
  seekRateNormal: 12.0,        // timer-fallback speed during first 2s (3s per 0.25s = 12s/s)
  seekRateFast: 24.0,          // accelerated timer-fallback speed after 2s hold (6s per 0.25s = 24s/s)
  seekAccelDelayMs: 2000,      // hold duration before accelerating 3s -> 6s equivalent speed
  seekPlayHoldGraceSec: 0.6,   // post-seek grace window preserving preSeekIsPlaying against rebuffer flicker
  jiggleBlockDuration: 0.25,   // custom card-root long-press duration to block Home Screen jiggle mode
  jiggleBlockMovement: 10.0,   // allowable movement (pt) before cancelling jiggle-block recognizer

  // Smooth bottom-edge slide durations (alpha stays 1.0 always -> zero glass/border flicker!)
  slideOutDuration: 0.16,      // crisp slide off bottom edge
  slideInDuration: 0.20,       // smooth rise back into dock area
  slideExtraMargin: 48,        // extra pt past bottom edge to guarantee full clearance
  defaultAutoHideMinutes: 5,   // 5 min (300s) default idle/standby auto-hide; 0 = disabled
  heartbeatInterval: 15        // low-frequency safety heartbeat (active on Home Screen only; zero MediaRemote polling)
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
const MR_CMD_PLAY = 0;               // kMRPlay
const MR_CMD_TOGGLE = 2;             // kMRTogglePlayPause
const MR_CMD_NEXT = 4;               // kMRNextTrack
const MR_CMD_PREV = 5;               // kMRPreviousTrack
const MR_CMD_BEGIN_FF = 8;           // kMRBeginFastForward
const MR_CMD_END_FF = 9;             // kMREndFastForward
const MR_CMD_BEGIN_REW = 10;         // kMRBeginRewind
const MR_CMD_END_REW = 11;           // kMREndRewind
const MR_CMD_CHANGE_POSITION = 24;   // kMRChangePlaybackPositionCommand
const MR_OPT_PLAYBACK_POSITION = "kMRMediaRemoteOptionPlaybackPosition";

// Standby cache & Apple Music mis-launch prevention sets
const STANDBY_DEFAULTS_PREFIX = "hnp_standby_";
const STANDBY_MAX_ART_BYTES = 512 * 1024;
const NATIVE_MEDIA_BUNDLES = new Set([
  "com.apple.Music",
  "com.apple.podcasts",
  "com.apple.iBooks",
  "com.apple.music.classical"
]);
const MUSIC_AUDIO_BUNDLES = new Set([
  "com.apple.Music",
  "com.apple.podcasts",
  "com.apple.iBooks",
  "com.apple.music.classical",
  "com.spotify.client",
  "com.google.ios.youtubemusic",
  "com.amazon.mp3.AmazonCloudPlayer",
  "com.soundcloud.TouchApp",
  "com.aspiro.TIDAL",
  "com.deezer.Deezer",
  "jp.linecorp.linemusic",
  "jp.awa.awa",
  "com.audible.iphone",
  "au.com.shiftyjelly.podcasts"
]);

let active = true;
let rootFolderView = null;   // SBRootFolderView (Home Screen root container)
let homeScrollView = null;   // SBIconScrollView (read-only reference for icon-page offset checks)
let parentView = null;       // direct superview of cardView (SBRootFolderView)
let page1X = 0;              // First icon page horizontal origin inside homeScrollView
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
let artworkButton = null;      // transparent front UIButton over artwork for guaranteed hit-testing
let titleMarquee = null;       // HNPMarqueeLabel state for song title
let artistMarquee = null;      // HNPMarqueeLabel state for artist name
let eqContainer = null;
let eqBars = [];
let isWaveformAnimating = false;
let eqActiveMode = "idle";   // "idle" | "mirror" | "keyframe" | "basic" | "timer"
let eqMirrorTimerStop = null;
let eqMirrorView = null;
let eqMirrorSilentTicks = 0;
let eqMirrorDisabled = false;
let eqFallbackTimerStop = null;
let eqFallbackPhaseStep = 0;
let eqTrackSeed = 0;
let eqAppliedTrackKey = "";
let eqAppliedStyle = "";
let eqArtworkAccentColor = null;
let eqArtworkAccentKey = "";
let mcControlsProbed = false;
let nativeWaveformProbed = false;
let elapsedLabel = null;
let remainingLabel = null;
let progressHitView = null;  // 30pt tall interactive touch target for tap & drag scrubbing
let progressTrack = null;
let progressFill = null;
let scrubPressGesture = null;
let scrubTapGesture = null;
let prevLongPressGesture = null;
let nextLongPressGesture = null;
let jiggleBlockGesture = null;
let jiggleBlockGestureClass = null;
let impactGenerator = null;
let isScrubbing = false;
let scrubRatio = 0;
let scrubHoldUntilMs = 0;
let preSeekIsPlaying = null;   // preserved play/pause state during scrub/seek + 0.6s post-seek grace window
let seekPlayHoldUntilMs = 0;
let seekPlayHoldToken = 0;
let isSeeking = false;
let seekDirection = 0;         // -1 = rewind, +1 = fast-forward, 0 = idle
let seekMode = "none";         // "none" | "pending" | "native" | "timer"
let seekStartMs = 0;
let seekLastTickMs = 0;
let seekLastDispatchMs = 0;
let seekCurrentSec = 0;
let seekTimerStop = null;
let seekNativeSyncStop = null;
let seekToken = 0;
let seekSuppressTapUntilMs = 0;
let prevButton = null;
let toggleButton = null;
let nextButton = null;

let lastParentBounds = null;
let lastCardHeight = UI.defaultHeight;
let currentBlurChoice = "";
let lastTrackWidth = 0;

// Visibility / overlay tracking (strictly decoupled: single-source page/overlay vs idle auto-hide)
let isCardVisible = true;
let isPageHidden = false;
let isIdleHidden = false;
let lastPageHiddenReason = "home-icon-page";
let lastPageHookMs = 0;
let isHomeDragging = false;
let isBoundaryDragHidden = false;
let lastBoundaryCheckMs = 0;
let homeDragToken = 0;
let folderCloseSeq = 0;
let predictiveLockUntilMs = 0;
let dismissingSpotlightUntilMs = 0;
let dismissingLibraryUntilMs = 0;
let spotlightOverlayActive = false;
let scrollDelegateLogged = false;
const installedHookKeys = new Set();
let detectedProbesLogged = false;

// Auto-Hide when paused / idle
let pausedSinceMs = 0;
let autoHideTimerToken = 0;
let autoHideDeadlineMs = 0;
let autoHideTimerStop = null;

// Event / target / bridge handles
let actionTarget = null;
let observersRegistered = false;
let bridgeBtnHookInstalled = false;
let darwinStops = [];
let homeScreenActive = true;
let displayOff = false;
let screenCheckToken = 0;
let mediaDirtyWhileSleeping = false;
let startupSummaryLogged = false;

// MediaRemote C API bridge (already-loaded symbols only; NO dlopen, strictly guarded by active session)
let mrTools = null;
let mrHasGetInfo = false;
let mrHasSendCmd = false;
let mrHasGetClient = false;
let mrHasClientBundleId = false;
let mrHasClientParentBundleId = false;
let mrHasGetSupportedCmds = false;
let mrHasCmdInfoGetCmd = false;
let mrHasCmdInfoGetEnabled = false;
let mrHasSetElapsedTime = false;
let mrMainQueue = 0n;
let mrCallbackBlock = null;
let mrClientCallbackBlock = null;
let mrClientPendingCb = null;
let mrClientInFlight = false;
let mrSupportedCmdsBlock = null;
let mrSupportedCmdsPendingCb = null;
let mrCmdsInFlight = false;
let mrClientLastMs = 0;
let mrCmdsLastMs = 0;
let appLaunchSeq = 0;
let resumeSeq = 0;
let lastClientCaptureTrackKey = "";
let mrInFlight = false;
let mrLastRequestMs = 0;
let mrRequestMode = "fallback"; // "fallback" | "supplement"

// Power-saving timers
let progressTimerStop = null;
let heartbeatTimerStop = null;
let refreshDebouncePending = false;
let lastTrackEndSyncKey = "";

// Cached media state
const mediaState = {
  api: "none",
  hasTrack: false,
  isStandby: false,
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

// Persistent standby cache (keeps last track/artwork/bundleId when player app terminates)
const standbyCache = {
  loaded: false,
  title: "",
  artist: "",
  bundleId: "",
  parentBundleId: "",
  artData: null,
  artBytes: 0,
  artKey: "",
  appliedImg: null,
  ambientImg: null,
  accentColor: null
};
let lastPersistedTitle = null;
let lastPersistedArtist = null;
let lastPersistedBundleId = null;
let lastPersistedParentId = null;
let lastPersistedArtKey = null;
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

function prefWaveformStyle() {
  return safe("pref:waveformStyle", () => {
    const raw = pref("waveformStyle");
    return (typeof raw === "string" && raw in UI.eqStylePresets) ? raw : "Balanced";
  }, "Balanced");
}

function prefWaveformColorMode() {
  return safe("pref:waveformColor", () => {
    const raw = pref("waveformColor");
    return (raw === "White" || raw === "Artwork") ? raw : "Artwork";
  }, "Artwork");
}

function prefDebugLogging() {
  return safe("pref:debugLogging", () => !!pref("debugLogging"), false);
}

function debugLog(msg) {
  if (prefDebugLogging()) log(msg);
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

// ---------------- Icon page range & overlay visibility detection ----------------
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
      "scrollView", "currentPageIndex", "firstIconPageIndex", "lastIconPageIndex",
      "iconListViewCount", "iconListViews", "firstIconListView",
      "leadingCustomViewVisibilityProgress", "trailingCustomViewVisibilityProgress",
      "todayViewVisibilityProgress", "searchVisibilityProgress", "isTodayViewVisible"
    ]);
    debugLog("Visibility API probes: " + (found.length ? found.join(" | ") : "none"));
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

// Computes live normal icon page bounds: [firstIdx..lastIdx] and scroll X [minIconX..maxIconX],
// excluding leading Today View and trailing App Library.
function getIconPageRange(rfv, sv) {
  return safe("iconPageRange", () => {
    const sb = sv ? safeCall(sv, "bounds") : null;
    const pageW = (isValidRect(sb) && sb[2] > 100) ? sb[2] : ((device && device.width) || 390);
    const firstIdx = (rfv && canCall(rfv, "firstIconPageIndex"))
      ? toSafeNumber(safeCall(rfv, "firstIconPageIndex"), NaN)
      : NaN;

    let listCount = NaN;
    if (rfv) {
      if (canCall(rfv, "iconListViewCount")) {
        listCount = toSafeNumber(safeCall(rfv, "iconListViewCount"), NaN);
      }
      if (!(listCount > 0) && canCall(rfv, "iconListViews")) {
        const lists = safeCall(rfv, "iconListViews");
        if (Array.isArray(lists) && lists.length > 0) listCount = lists.length;
      }
      if (!(listCount > 0) && canCall(rfv, "folder")) {
        const folder = safeCall(rfv, "folder");
        if (folder && canCall(folder, "lists")) {
          const lists = safeCall(folder, "lists");
          if (Array.isArray(lists) && lists.length > 0) listCount = lists.length;
        }
      }
    }

    let lastIdx = NaN;
    if (rfv && canCall(rfv, "lastIconPageIndex")) {
      const li = toSafeNumber(safeCall(rfv, "lastIconPageIndex"), NaN);
      if (Number.isFinite(li) && (!Number.isFinite(firstIdx) || li >= firstIdx)) {
        lastIdx = li;
      }
    }
    if (Number.isFinite(firstIdx) && Number.isFinite(listCount) && listCount >= 1) {
      const countBasedLast = firstIdx + Math.floor(listCount) - 1;
      lastIdx = Number.isFinite(lastIdx) ? Math.min(lastIdx, countBasedLast) : countBasedLast;
    }

    const minIconX = Number.isFinite(page1X) ? page1X : (Number.isFinite(firstIdx) ? firstIdx * pageW : 0);
    let maxIconX = NaN;
    if (Number.isFinite(firstIdx) && Number.isFinite(lastIdx) && lastIdx >= firstIdx && pageW > 100) {
      maxIconX = minIconX + (lastIdx - firstIdx) * pageW;
    } else if (rfv && sv && canCall(rfv, "iconListViews")) {
      const lists = safeCall(rfv, "iconListViews");
      if (Array.isArray(lists) && lists.length > 0) {
        const lastList = lists[lists.length - 1];
        if (lastList && canCall(lastList, "convertRect:toView:")) {
          const b = safeCall(lastList, "bounds");
          if (isValidRect(b)) {
            const r = safeCall(lastList, "convertRect:toView:", b, sv);
            if (isValidRect(r) && Number.isFinite(r[0]) && pageW > 100) {
              maxIconX = Math.max(minIconX, Math.round(r[0] / pageW) * pageW);
            }
          }
        }
      }
    }
    if (!Number.isFinite(maxIconX)) maxIconX = minIconX;

    return { firstIdx, lastIdx, minIconX, maxIconX, pageW };
  }, { firstIdx: NaN, lastIdx: NaN, minIconX: page1X || 0, maxIconX: page1X || 0, pageW: (device && device.width) || 390 });
}

// Returns { visible: boolean, reason: string } using ONLY verified native SpringBoard properties:
//   - Visible across ALL normal icon pages (firstIconPageIndex .. lastIconPageIndex) with zero swipe flicker
//   - Hidden on Today View (leading), App Library (trailing), open Folders, and Spotlight
function evaluateHomeIconPageState() {
  return safe("evalIconPages", () => {
    // 0. Hide during horizontal drag ONLY when crossing into Today View or App Library (never between icon pages!)
    if (isBoundaryDragHidden) {
      return { visible: false, reason: "scroll:boundary" };
    }

    const now = Date.now();
    const predictiveLocked = now < predictiveLockUntilMs;
    const skipSpotlight = now < dismissingSpotlightUntilMs;
    const skipLibrary = now < dismissingLibraryUntilMs;

    const ic = getIconController();
    const im = getIconManager();
    const rfv = rootFolderView;

    // 1. Folder check (verified native property ONLY)
    if (im && canCall(im, "hasOpenFolder") && safeCall(im, "hasOpenFolder")) {
      return { visible: false, reason: "folder:SBHIconManager.hasOpenFolder" };
    }

    // 2. Spotlight / Search checks
    if (!skipSpotlight) {
      if (spotlightOverlayActive) {
        return { visible: false, reason: "spotlight:active" };
      }
      if (ic && canCall(ic, "isSpotlightVisible") && safeCall(ic, "isSpotlightVisible")) {
        return { visible: false, reason: "spotlight:SBIconController.isSpotlightVisible" };
      }
      if (im && canCall(im, "isSpotlightVisible") && safeCall(im, "isSpotlightVisible")) {
        return { visible: false, reason: "spotlight:SBHIconManager.isSpotlightVisible" };
      }
      if (rfv && canCall(rfv, "searchVisibilityProgress")) {
        const p = toSafeNumber(safeCall(rfv, "searchVisibilityProgress"), 0);
        if (p > 0.05) return { visible: false, reason: "spotlight:rfv.searchVisibilityProgress=" + p.toFixed(2) };
      }
      const winOverlay = checkVisibleOverlayWindows();
      if (winOverlay && /^spotlight:/.test(winOverlay)) {
        return { visible: false, reason: winOverlay };
      }
    }

    // When predictive icon-page landing lock is active, block intermediate-offset / mid-slide HIDDEN overwrites
    if (predictiveLocked) {
      return { visible: true, reason: "home-icon-page:predictive" };
    }

    // 3. Today View check (verified native properties ONLY — NO todayViewController.view false positives!)
    if (im && canCall(im, "isOverlayTodayViewVisible") && safeCall(im, "isOverlayTodayViewVisible")) {
      return { visible: false, reason: "today:SBHIconManager.isOverlayTodayViewVisible" };
    }
    if (rfv && canCall(rfv, "todayViewVisibilityProgress")) {
      const p = toSafeNumber(safeCall(rfv, "todayViewVisibilityProgress"), 0);
      if (p > 0.05) return { visible: false, reason: "today:rfv.todayViewVisibilityProgress=" + p.toFixed(2) };
    }
    if (rfv && canCall(rfv, "leadingCustomViewVisibilityProgress")) {
      const p = toSafeNumber(safeCall(rfv, "leadingCustomViewVisibilityProgress"), 0);
      if (p > 0.05) return { visible: false, reason: "today:rfv.leadingCustomViewVisibilityProgress=" + p.toFixed(2) };
    }

    // 4. App Library check (verified native properties ONLY)
    if (!skipLibrary) {
      if (im && canCall(im, "isMainDisplayLibraryViewVisible") && safeCall(im, "isMainDisplayLibraryViewVisible")) {
        return { visible: false, reason: "library:SBHIconManager.isMainDisplayLibraryViewVisible" };
      }
      if (rfv && canCall(rfv, "trailingCustomViewVisibilityProgress")) {
        const p = toSafeNumber(safeCall(rfv, "trailingCustomViewVisibilityProgress"), 0);
        if (p > 0.05) return { visible: false, reason: "library:rfv.trailingCustomViewVisibilityProgress=" + p.toFixed(2) };
      }
    }

    // 5. Normal icon page range check: allow firstIconPageIndex .. lastIconPageIndex (hide only < first or > last)
    const range = getIconPageRange(rfv, homeScrollView);
    if (rfv && canCall(rfv, "currentPageIndex") && Number.isFinite(range.firstIdx)) {
      const curIdx = toSafeNumber(safeCall(rfv, "currentPageIndex"), NaN);
      if (Number.isFinite(curIdx)) {
        if (curIdx < range.firstIdx) {
          return { visible: false, reason: "today:pageIndex(" + curIdx + "<" + range.firstIdx + ")" };
        }
        if (Number.isFinite(range.lastIdx) && curIdx > range.lastIdx) {
          return { visible: false, reason: "library:pageIndex(" + curIdx + ">" + range.lastIdx + ")" };
        }
      }
    }

    if (homeScrollView) {
      const off = safeCall(homeScrollView, "contentOffset");
      if (Array.isArray(off) && off.length >= 2 && Number.isFinite(off[0])) {
        const ox = off[0];
        if (ox < range.minIconX - 18) {
          return { visible: false, reason: "today:scrollOffset(ox=" + Math.round(ox) + ",minX=" + Math.round(range.minIconX) + ")" };
        }
        if (ox > range.maxIconX + 18) {
          return { visible: false, reason: "library:scrollOffset(ox=" + Math.round(ox) + ",maxX=" + Math.round(range.maxIconX) + ")" };
        }
      }
    }

    return { visible: true, reason: "home-icon-page" };
  }, { visible: true, reason: "eval-fallback" });
}

// ---------------- Seek Play/Pause State Hold (prevents rebuffer icon/spectrum flicker) ----------------
function isSeekPlayHoldActive() {
  return preSeekIsPlaying !== null && (isScrubbing || isSeeking || Date.now() < seekPlayHoldUntilMs);
}

function effectiveDisplayIsPlaying() {
  return (mediaState.hasTrack && isSeekPlayHoldActive()) ? !!preSeekIsPlaying : !!mediaState.isPlaying;
}

function clearSeekPlayStateHold() {
  preSeekIsPlaying = null;
  seekPlayHoldUntilMs = 0;
  seekPlayHoldToken++;
}

function beginSeekPlayStateHold() {
  if (preSeekIsPlaying === null) {
    preSeekIsPlaying = !!mediaState.isPlaying;
  }
  seekPlayHoldUntilMs = 0;
  seekPlayHoldToken++;
}

function extendSeekPlayStateHold(graceSec) {
  if (preSeekIsPlaying === null) {
    preSeekIsPlaying = !!mediaState.isPlaying;
  }
  const waitSec = (typeof graceSec === "number" && graceSec > 0) ? graceSec : UI.seekPlayHoldGraceSec;
  seekPlayHoldUntilMs = Date.now() + Math.round(waitSec * 1000);
  const token = ++seekPlayHoldToken;
  after(waitSec + 0.02, () => {
    if (!active || token !== seekPlayHoldToken) return;
    if (isScrubbing || isSeeking) return;
    preSeekIsPlaying = null;
    seekPlayHoldUntilMs = 0;
    const mc = getMediaController();
    if (mc && canCall(mc, "isPlaying")) {
      const livePlaying = !!safeCall(mc, "isPlaying");
      if (mediaState.hasTrack && livePlaying !== mediaState.isPlaying) {
        mediaState.isPlaying = livePlaying;
        mediaState.playbackRate = livePlaying ? 1 : 0;
      }
    }
    renderMediaState(null);
    updateAutoHideState("seek-grace-end", true);
    if (!isSleepingForMedia()) {
      refreshMedia("seek-grace-end", true);
    }
  });
}

function cancelAutoHideTimer() {
  autoHideTimerToken++;
  autoHideDeadlineMs = 0;
  if (autoHideTimerStop) {
    const fn = autoHideTimerStop;
    autoHideTimerStop = null;
    if (typeof fn === "function") safe("stopAutoHideTimer", () => fn());
  }
}

// Auto-Hide manager: ONLY updates isIdleHidden — NEVER evaluates page/Today/Library/Folder state!
function updateAutoHideState(trigger, animated) {
  safe("autoHide", () => {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);

    if (effectiveDisplayIsPlaying()) {
      const wasIdleHidden = isIdleHidden;
      pausedSinceMs = 0;
      cancelAutoHideTimer();
      isIdleHidden = false;
      if (wasIdleHidden) {
        debugLog("Auto-hide cleared: playback resumed");
      }
      applyCardVisibility(trigger || "play-resume", "play-resume", animated !== false);
      syncProgressTimerState();
      return;
    }

    if (mins <= 0) {
      cancelAutoHideTimer();
      if (isIdleHidden) {
        isIdleHidden = false;
        debugLog("Auto-hide disabled (0 min): restoring card");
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
    const targetDeadlineMs = pausedSinceMs + timeoutMs;
    if (elapsedMs >= timeoutMs) {
      cancelAutoHideTimer();
      if (!isIdleHidden) {
        isIdleHidden = true;
        debugLog("Auto-hide triggered after " + mins + " min paused/idle");
      }
      applyCardVisibility(trigger || "autoHide-timeout", "autoHide:paused", animated !== false);
    } else {
      isIdleHidden = false;
      if (Math.abs(autoHideDeadlineMs - targetDeadlineMs) > 1000) {
        cancelAutoHideTimer();
        autoHideDeadlineMs = targetDeadlineMs;
        const token = autoHideTimerToken;
        const waitSec = Math.max(0.5, (timeoutMs - elapsedMs) / 1000);
        autoHideTimerStop = after(waitSec, () => {
          if (!active || token !== autoHideTimerToken) return;
          autoHideTimerStop = null;
          autoHideDeadlineMs = 0;
          updateAutoHideState("autoHide-timer", true);
        });
      }
      applyCardVisibility(trigger || "autoHide-armed", "autoHide-armed", animated !== false);
    }
    syncProgressTimerState();
  });
}

function computeCardSlideOffY() {
  const bottomOff = prefNumber("bottomOffset", UI.minBottomOffset, UI.maxBottomOffset, UI.defaultBottomOffset);
  return Math.round((lastCardHeight || UI.defaultHeight) + bottomOff + UI.slideExtraMargin);
}

// Unified visibility applier: combines decoupled isPageHidden & isIdleHidden.
// Keeps alpha=1.0 ALWAYS and slides card cleanly off the bottom edge via transform.translationY
// so UIGlassEffect never loses its backdrop pipeline or flashes borders!
function applyCardVisibility(trigger, reason, animated) {
  if (!cardView) return;
  safe("applyVisibility", () => {
    const shouldShow = active && !isPageHidden && !isIdleHidden;
    if (shouldShow === isCardVisible) return;

    const effReason = isPageHidden
      ? (lastPageHiddenReason || reason || "page-hidden")
      : (isIdleHidden ? "autoHide:paused" : (reason || "home-icon-page"));
    debugLog("Visibility -> " + (shouldShow ? "VISIBLE" : "HIDDEN") +
      " [reason=" + effReason + ", trigger=" + trigger + "]");

    isCardVisible = shouldShow;
    if (!shouldShow) {
      stopActiveSeek("card-hidden");
    }
    safeCall(cardView, "setUserInteractionEnabled:", shouldShow);
    safeCall(cardView, "setAlpha:", 1.0);

    const targetY = shouldShow ? 0 : computeCardSlideOffY();
    const slideDur = shouldShow ? UI.slideInDuration : UI.slideOutDuration;
    const UIV = animated ? safeClass("UIView") : null;
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", slideDur);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
      if (canCall(UIV, "setAnimationCurve:")) {
        safeCall(UIV, "setAnimationCurve:", 2); // UIViewAnimationCurveEaseOut
      }
    }
    safeCall(cardView, "setTransform:", [1, 0, 0, 1, 0, targetY]);
    if (canAnim) safeCall(UIV, "commitAnimations");

    syncProgressTimerState();
  });
}

// Page/overlay visibility evaluator: ONLY called by minimal single-source hooks (and heartbeat after 0.5s cooldown).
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

    const pageState = evaluateHomeIconPageState();
    isPageHidden = !pageState.visible;
    lastPageHiddenReason = pageState.reason;
    applyCardVisibility(trigger, pageState.reason, animated);
  });
}

// Target identity helper (strictly matches root SBRootFolderView's own SBIconScrollView only;
// prevents horizontal swipes inside multi-page app folders or scrub bar from affecting Home page state)
function isSameObj(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (typeof a.p === "bigint" && typeof b.p === "bigint") return a.p === b.p;
  if (canCall(a, "isEqual:")) return !!safeCall(a, "isEqual:", b);
  return false;
}

function isTargetHomeScrollView(sv, delegateSelf) {
  if (!sv || !homeScrollView || isScrubbing) return false;
  return safe("isTargetHomeSV", () => {
    if (delegateSelf && rootFolderView && !isSameObj(delegateSelf, rootFolderView)) {
      return false;
    }
    const rootSV = (rootFolderView && canCall(rootFolderView, "scrollView"))
      ? (safeCall(rootFolderView, "scrollView") || homeScrollView)
      : homeScrollView;
    if (!isSameObj(sv, rootSV)) return false;
    if (safeClass("SBIconScrollView") && !isKindOf(sv, "SBIconScrollView")) return false;
    return true;
  }, false);
}

function cancelFolderCloseRecheck() {
  folderCloseSeq++;
}

function scheduleFolderCloseRecheck(trigger) {
  if (!active || !cardView) return;
  const seq = ++folderCloseSeq;
  applyCardPageVisibility(trigger, true);

  // One-shot delayed re-checks (0.20s & 0.45s max, zero loops) catch the exact moment
  // SBHIconManager.hasOpenFolder flips to false after the folder close animation completes.
  for (const delaySec of [0.20, 0.45]) {
    after(delaySec, () => {
      if (!active || !cardView || seq !== folderCloseSeq) return;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility(trigger + "+recheck(" + delaySec + "s)", true);
      const im = getIconManager();
      const stillOpen = !!(im && canCall(im, "hasOpenFolder") && safeCall(im, "hasOpenFolder"));
      if (!stillOpen && seq === folderCloseSeq) {
        folderCloseSeq++;
      }
    });
  }
}

// Single-source Home Screen scroll transition handlers (SBRootFolderView delegate ONLY)
// Keeps card rock-solid visible across all normal icon pages (1 <-> 2 <-> 3...),
// and smoothly slides out/in only when crossing into Today View (leading) or App Library (trailing).
function predictWillLandOnIconPage(sv, velocity) {
  if (!sv) return true;
  return safe("predictIconPage", () => {
    const off = safeCall(sv, "contentOffset");
    if (!Array.isArray(off) || off.length < 2 || !Number.isFinite(off[0])) return true;
    const ox = off[0];
    const range = getIconPageRange(rootFolderView, sv);
    const pageW = range.pageW > 100 ? range.pageW : ((device && device.width) || 390);
    const vx = (Array.isArray(velocity) && velocity.length >= 1 && Number.isFinite(velocity[0])) ? velocity[0] : 0;

    const rel = (ox - range.minIconX) / pageW;
    const maxRel = Math.max(0, Math.round((range.maxIconX - range.minIconX) / pageW));
    let targetRel;
    if (vx > 0.12) targetRel = Math.ceil(rel - 0.03);
    else if (vx < -0.12) targetRel = Math.floor(rel + 0.03);
    else targetRel = Math.round(rel);

    return targetRel >= 0 && targetRel <= maxRel;
  }, true);
}

function isScrollOffsetInBoundary(sv) {
  if (!sv) return false;
  return safe("scrollBoundaryCheck", () => {
    const off = safeCall(sv, "contentOffset");
    const range = getIconPageRange(rootFolderView, sv);
    if (Array.isArray(off) && off.length >= 2 && Number.isFinite(off[0])) {
      const ox = off[0];
      if (ox < range.minIconX - 10 || ox > range.maxIconX + 10) return true;
    }
    const rfv = rootFolderView;
    if (rfv && canCall(rfv, "todayViewVisibilityProgress")) {
      if (toSafeNumber(safeCall(rfv, "todayViewVisibilityProgress"), 0) > 0.04) return true;
    }
    if (rfv && canCall(rfv, "leadingCustomViewVisibilityProgress")) {
      if (toSafeNumber(safeCall(rfv, "leadingCustomViewVisibilityProgress"), 0) > 0.04) return true;
    }
    if (rfv && canCall(rfv, "trailingCustomViewVisibilityProgress")) {
      if (toSafeNumber(safeCall(rfv, "trailingCustomViewVisibilityProgress"), 0) > 0.04) return true;
    }
    return false;
  }, false);
}

function onHomeDragBegan(trigger) {
  if (!active || !cardView || isScrubbing) return;
  cancelFolderCloseRecheck();
  const token = ++homeDragToken;
  predictiveLockUntilMs = 0;
  isHomeDragging = true;
  lastBoundaryCheckMs = 0;
  // Do NOT hide immediately on drag start: normal Page 1 <-> Page 2 <-> Page 3 swipes stay visible!
  // Only hide if already crossing into Today View or App Library.
  const inBoundary = isScrollOffsetInBoundary(homeScrollView);
  if (inBoundary !== isBoundaryDragHidden) {
    isBoundaryDragHidden = inBoundary;
    applyCardPageVisibility(trigger, true);
  }

  // Watchdog: clear dragging state if gesture was cancelled by system overlay without DidEnd callback
  after(2.0, () => {
    if (!active || token !== homeDragToken || !isHomeDragging) return;
    const stillMoving = homeScrollView && (
      (canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging")) ||
      (canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating"))
    );
    if (!stillMoving) {
      isHomeDragging = false;
      isBoundaryDragHidden = false;
      predictiveLockUntilMs = 0;
      applyCardPageVisibility("drag-watchdog", true);
    }
  });
}

function onHomeDidScroll(sv) {
  if (!active || !cardView || isScrubbing || !isHomeDragging) return;
  const now = Date.now();
  if (now < predictiveLockUntilMs) return;
  if ((now - lastBoundaryCheckMs) < 40) return;
  lastBoundaryCheckMs = now;

  const inBoundary = isScrollOffsetInBoundary(sv);
  if (inBoundary !== isBoundaryDragHidden) {
    isBoundaryDragHidden = inBoundary;
    applyCardPageVisibility(inBoundary ? "scroll-boundary-out" : "scroll-boundary-in", true);
  }
}

function onHomeWillEndDragging(trigger, sv, velocity) {
  if (!active || !cardView || isScrubbing) return;
  const token = ++homeDragToken;

  if (predictWillLandOnIconPage(sv, velocity)) {
    // Landing on a normal icon page (Page 1, 2, 3...) confirmed:
    // keep visible with zero flicker (or slide right back in if returning from Today View / App Library)!
    const wasHidden = !isCardVisible || isBoundaryDragHidden;
    isHomeDragging = false;
    isBoundaryDragHidden = false;
    if (wasHidden) {
      predictiveLockUntilMs = Date.now() + 550;
      applyCardPageVisibility(trigger + "->iconPage", true);
      after(0.60, () => {
        if (!active || token !== homeDragToken) return;
        predictiveLockUntilMs = 0;
        applyCardPageVisibility("predictive-verify", true);
      });
    }
    return;
  }

  // Leaving normal icon pages toward Today View or App Library: slide out immediately and settle
  isBoundaryDragHidden = true;
  predictiveLockUntilMs = 0;
  applyCardPageVisibility(trigger + "->boundary", true);

  after(0.65, () => {
    if (!active || token !== homeDragToken || !isHomeDragging) return;
    const stillMoving = homeScrollView && (
      (canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging")) ||
      (canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating"))
    );
    if (!stillMoving) {
      isHomeDragging = false;
      isBoundaryDragHidden = false;
      applyCardPageVisibility("scroll-settle", true);
    }
  });
}

function onHomeScrollSettled(trigger) {
  if (!active || !cardView) return;
  isHomeDragging = false;
  isBoundaryDragHidden = false;
  predictiveLockUntilMs = 0;
  homeDragToken++;
  reconcileStaleOverlayFlags();
  applyCardPageVisibility(trigger, true);
}

// Reconcile only dragging & Spotlight state (Today/Library/Folder use live native properties directly)
function reconcileStaleOverlayFlags() {
  safe("reconcileFlags", () => {
    if ((isHomeDragging || isBoundaryDragHidden) && homeScrollView) {
      const dragging = canCall(homeScrollView, "isDragging") && !!safeCall(homeScrollView, "isDragging");
      const decel = canCall(homeScrollView, "isDecelerating") && !!safeCall(homeScrollView, "isDecelerating");
      if (!dragging && !decel) {
        isHomeDragging = false;
        isBoundaryDragHidden = false;
      }
    }
    if (spotlightOverlayActive) {
      const ic = getIconController();
      const im = getIconManager();
      const liveSpot =
        (ic && canCall(ic, "isSpotlightVisible") && !!safeCall(ic, "isSpotlightVisible")) ||
        (im && canCall(im, "isSpotlightVisible") && !!safeCall(im, "isSpotlightVisible")) ||
        /^spotlight:/.test(checkVisibleOverlayWindows());
      if (!liveSpot) spotlightOverlayActive = false;
    }
  });
}

// ---------------- Visibility & power-saving helpers ----------------
function isScreenOnAndUnlocked() {
  return safe("screenUnlocked", () => {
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
    return true;
  }, true);
}

function isFrontMostAppActive() {
  return safe("frontApp", () => {
    const UIApp = safeClass("UIApplication");
    if (!UIApp) return false;
    const app = safeCall(UIApp, "sharedApplication");
    if (app && canCall(app, "_accessibilityFrontMostApplication")) {
      return !!safeCall(app, "_accessibilityFrontMostApplication");
    }
    return false;
  }, false);
}

function isHomeScreenVisible() {
  if (!active || !homeScreenActive || !cardView || !parentView || !isCardVisible) return false;
  return safe("visibility", () => {
    if (!isScreenOnAndUnlocked()) {
      displayOff = true;
      return false;
    }
    displayOff = false;

    if (safeCall(cardView, "isHidden")) return false;
    const isWin = isKindOf(parentView, "UIWindow");
    const win = isWin ? parentView : safeCall(parentView, "window");
    if (!win) return false;
    if (safeCall(parentView, "isHidden") || safeCall(win, "isHidden")) return false;

    const pAlpha = safeCall(parentView, "alpha");
    if (typeof pAlpha === "number" && pAlpha <= 0.01) return false;
    const wAlpha = safeCall(win, "alpha");
    if (typeof wAlpha === "number" && wAlpha <= 0.01) return false;

    if (isFrontMostAppActive()) return false;
    return true;
  }, false);
}

function isSleepingForMedia() {
  if (!active) return true;
  if (!homeScreenActive) return true;
  if (!isScreenOnAndUnlocked()) {
    displayOff = true;
    return true;
  }
  displayOff = false;
  if (isFrontMostAppActive()) return true;
  return false;
}

function markUserInteractiveWake() {
  displayOff = false;
  if (!homeScreenActive) {
    homeScreenActive = true;
  }
  // Reset idle/standby auto-hide countdown cleanly on any button tap, seek, scrub, or artwork tap
  pausedSinceMs = 0;
  cancelAutoHideTimer();
  if (!effectiveDisplayIsPlaying()) {
    updateAutoHideState("user-interaction", false);
  }
  startHeartbeatTimer();
}

function stopProgressTimer() {
  if (progressTimerStop) {
    safe("stopProgressTimer", () => progressTimerStop());
    progressTimerStop = null;
  }
}

function stopHeartbeatTimer() {
  if (heartbeatTimerStop) {
    safe("stopHeartbeatTimer", () => heartbeatTimerStop());
    heartbeatTimerStop = null;
  }
}

function runHeartbeatTick() {
  const hasDarwinWake = typeof onPost === "function";
  const screenLive = isScreenOnAndUnlocked();
  displayOff = !screenLive;

  if (!active || !homeScreenActive || (hasDarwinWake && !screenLive)) {
    stopHeartbeatTimer();
    stopProgressTimer();
    syncEqualizerState(false);
    syncMarqueeState(false);
    return;
  }
  if (!screenLive) {
    // Bridge mode (no onPost): skip work while display is off; Script.m jinsb_resting suspends the timer
    stopProgressTimer();
    syncEqualizerState(false);
    syncMarqueeState(false);
    return;
  }

  // If detached while on Home Screen, try reattaching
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
  if (!effectiveDisplayIsPlaying() && !isIdleHidden && pausedSinceMs > 0) {
    const mins = prefNumber("autoHideMinutes", 0, 30, UI.defaultAutoHideMinutes);
    if (mins > 0 && (Date.now() - pausedSinceMs) >= mins * 60000) {
      cancelAutoHideTimer();
      isIdleHidden = true;
      debugLog("Auto-hide triggered (heartbeat) after " + mins + " min paused/idle");
      applyCardVisibility("heartbeat", "autoHide:paused", true);
    }
  }

  const visible = isHomeScreenVisible();
  if (!visible) {
    stopProgressTimer();
    syncEqualizerState(false);
    syncMarqueeState(false);
    return;
  }

  // If a media notification arrived while sleeping (e.g. inside another app), sync once now that Home is visible
  if (mediaDirtyWhileSleeping) {
    mediaDirtyWhileSleeping = false;
    refreshMedia("wake-dirty", true);
  }

  // Event-driven architecture: heartbeat NEVER polls MediaRemote — only steady-state layout & timer guard
  updateLayoutAndStyle(false);
  syncProgressTimerState();
}

function startHeartbeatTimer() {
  const hasDarwinWake = typeof onPost === "function";
  if (!active || !homeScreenActive || (hasDarwinWake && displayOff) || heartbeatTimerStop) return;
  heartbeatTimerStop = every(UI.heartbeatInterval, () => runHeartbeatTick());
}

function syncProgressTimerState() {
  const visible = isHomeScreenVisible();
  const displayPlaying = effectiveDisplayIsPlaying();
  const shouldTick = active &&
    mediaState.hasTrack &&
    mediaState.isPlaying &&
    mediaState.duration > 0 &&
    !isSeeking &&
    !isScrubbing &&
    visible;

  if (shouldTick && !progressTimerStop) {
    progressTimerStop = every(1, () => {
      if (!active || !mediaState.isPlaying || isSeeking || isScrubbing || !isHomeScreenVisible()) {
        stopProgressTimer();
        syncEqualizerState(active && mediaState.hasTrack && effectiveDisplayIsPlaying() && isHomeScreenVisible());
        return;
      }
      renderProgressOnly();
      // Event-driven track-end sync: trigger one MediaRemote refresh when local interpolation reaches track end
      if (!isScrubbing && !isSeeking && mediaState.duration > 0) {
        const liveEl = computeLiveElapsed();
        const trackEndKey = mediaState.title + "|" + mediaState.artist + "|" + Math.round(mediaState.duration);
        if (liveEl >= mediaState.duration - 0.3) {
          if (trackEndKey !== lastTrackEndSyncKey) {
            lastTrackEndSyncKey = trackEndKey;
            scheduleMediaRefresh(0.8, "track-end");
          }
        } else if (lastTrackEndSyncKey && liveEl < mediaState.duration - 2.0) {
          lastTrackEndSyncKey = "";
        }
      }
    });
  } else if (!shouldTick && progressTimerStop) {
    stopProgressTimer();
  }

  // Keep equalizer aligned with effectiveDisplayIsPlaying (holds preSeekIsPlaying during scrub/seek & 0.6s grace)
  syncEqualizerState(active && mediaState.hasTrack && displayPlaying && visible);
  // Only run marquee scrolling while card is actually visible on Home Screen (0% CPU when hidden/locked/in-app)
  syncMarqueeState(visible);
}

// ---------------- MediaRemote C bridge setup (already-loaded symbols only; no dlopen) ----------------
// Core v1.0.2 Now Playing info / command bridge kept strictly isolated so extras can never disrupt media sync.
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
              if (mode === "seek-sync") {
                applyNativeSeekSyncInfo(info);
                return;
              }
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

    initMediaRemoteExtras(tools);
  });
}

function initMediaRemoteExtras(tools) {
  safe("initMediaRemoteExtras", () => {
    if (!tools || typeof tools.F !== "function") return;
    const hasSym = (name) => {
      try { return !!tools.F(name); } catch (e) { return false; }
    };

    const hasGetClient = hasSym("MRMediaRemoteGetNowPlayingClient");
    mrHasClientBundleId = hasSym("MRNowPlayingClientGetBundleIdentifier");
    mrHasClientParentBundleId = hasSym("MRNowPlayingClientGetParentApplicationBundleIdentifier");
    const hasGetSupported = hasSym("MRMediaRemoteGetSupportedCommands");
    mrHasCmdInfoGetCmd = hasSym("MRMediaRemoteCommandInfoGetCommand");
    mrHasCmdInfoGetEnabled = hasSym("MRMediaRemoteCommandInfoGetEnabled");
    mrHasSetElapsedTime = hasSym("MRMediaRemoteSetElapsedTime");

    if (typeof tools.block !== "function") return;
    if (!mrMainQueue) {
      try { mrMainQueue = tools.F("_dispatch_main_q"); } catch (e) { mrMainQueue = 0n; }
    }
    if (!mrMainQueue) return;

    if (hasGetClient) {
      try {
        mrClientCallbackBlock = tools.block(rawClient => {
          mrClientInFlight = false;
          const cb = mrClientPendingCb;
          mrClientPendingCb = null;
          if (!active || typeof cb !== "function") return undefined;
          safe("mrClientCallback", () => cb(rawClient));
          return undefined;
        }, "@");
        mrHasGetClient = !!(mrClientCallbackBlock && mrClientCallbackBlock.p);
      } catch (e) {
        log("WARN: MediaRemote client block init failed: " + e);
      }
    }

    if (hasGetSupported) {
      try {
        mrSupportedCmdsBlock = tools.block(rawCmds => {
          mrCmdsInFlight = false;
          const cb = mrSupportedCmdsPendingCb;
          mrSupportedCmdsPendingCb = null;
          if (!active || typeof cb !== "function") return undefined;
          safe("mrSupportedCmdsCallback", () => cb(rawCmds));
          return undefined;
        }, "@");
        mrHasGetSupportedCmds = !!(mrSupportedCmdsBlock && mrSupportedCmdsBlock.p);
      } catch (e) {
        log("WARN: MediaRemote supported-commands block init failed: " + e);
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
  const minGap = mode === "seek-end-sync" ? 0 : (mode === "seek-sync" ? 150 : 3000);
  if (minGap > 0 && mrInFlight && (now - mrLastRequestMs) < minGap) return true;
  mrInFlight = true;
  mrLastRequestMs = now;
  mrRequestMode = mode || "fallback";
  return safe("MRGetNowPlayingInfo", () => {
    mrTools.C("MRMediaRemoteGetNowPlayingInfo", mrMainQueue, mrCallbackBlock.p);
    return true;
  }, false);
}

// ---------------- Persistent Standby Cache (survives player termination & respring) ----------------
function getLiveNowPlayingBundleId(mc) {
  if (!mc || !canCall(mc, "nowPlayingApplication")) return "";
  return safe("liveBundleId", () => {
    const npApp = safeCall(mc, "nowPlayingApplication");
    if (!npApp) return "";
    let bid = canCall(npApp, "bundleIdentifier") ? toSafeString(safeCall(npApp, "bundleIdentifier")).trim() : "";
    if (!bid && canCall(npApp, "applicationBundleIdentifier")) {
      bid = toSafeString(safeCall(npApp, "applicationBundleIdentifier")).trim();
    }
    return bid;
  }, "");
}

function hasStandbyTrack() {
  return !!(standbyCache.title || standbyCache.artist);
}

function getStandbyBundleCandidates() {
  const out = [];
  if (standbyCache.bundleId) out.push(standbyCache.bundleId);
  if (standbyCache.parentBundleId && !out.includes(standbyCache.parentBundleId)) {
    out.push(standbyCache.parentBundleId);
  }
  return out;
}

function loadStandbyCache() {
  if (standbyCache.loaded) return;
  standbyCache.loaded = true;
  safe("loadStandbyCache", () => {
    const UD = safeClass("NSUserDefaults");
    const ud = UD ? safeCall(UD, "standardUserDefaults") : null;
    if (!ud || !canCall(ud, "objectForKey:")) return;

    const t = toSafeString(safeCall(ud, "objectForKey:", STANDBY_DEFAULTS_PREFIX + "title")).trim();
    const a = toSafeString(safeCall(ud, "objectForKey:", STANDBY_DEFAULTS_PREFIX + "artist")).trim();
    const b = toSafeString(safeCall(ud, "objectForKey:", STANDBY_DEFAULTS_PREFIX + "bundleId")).trim();
    const p = toSafeString(safeCall(ud, "objectForKey:", STANDBY_DEFAULTS_PREFIX + "parentBundleId")).trim();
    const d = safeCall(ud, "objectForKey:", STANDBY_DEFAULTS_PREFIX + "artData");

    let dBytes = 0;
    let validData = null;
    if (d && canCall(d, "length")) {
      const len = toSafeNumber(safeCall(d, "length"), 0);
      if (len > 0 && len <= STANDBY_MAX_ART_BYTES) {
        dBytes = len;
        validData = d;
      }
    }

    standbyCache.title = t;
    standbyCache.artist = a;
    standbyCache.bundleId = b;
    standbyCache.parentBundleId = p;
    standbyCache.artData = validData;
    standbyCache.artBytes = dBytes;
    standbyCache.artKey = (dBytes > 0) ? ("cache|" + t + "|" + a + "|" + dBytes) : "";

    lastPersistedTitle = t;
    lastPersistedArtist = a;
    lastPersistedBundleId = b;
    lastPersistedParentId = p;
    lastPersistedArtKey = standbyCache.artKey;

    if (t || a || b) {
      debugLog("Loaded standby cache: title=" + JSON.stringify(t) + " bundle=" + (b || p || "(none)") +
        " art=" + (dBytes > 0 ? (dBytes + "B") : "no"));
    }
  });
}

function persistStandbyDefaults() {
  safe("persistStandbyCache", () => {
    const UD = safeClass("NSUserDefaults");
    const ud = UD ? safeCall(UD, "standardUserDefaults") : null;
    if (!ud || !canCall(ud, "setObject:forKey:")) return;

    if (standbyCache.title !== lastPersistedTitle) {
      safeCall(ud, "setObject:forKey:", standbyCache.title, STANDBY_DEFAULTS_PREFIX + "title");
      lastPersistedTitle = standbyCache.title;
    }
    if (standbyCache.artist !== lastPersistedArtist) {
      safeCall(ud, "setObject:forKey:", standbyCache.artist, STANDBY_DEFAULTS_PREFIX + "artist");
      lastPersistedArtist = standbyCache.artist;
    }
    if (standbyCache.bundleId !== lastPersistedBundleId) {
      safeCall(ud, "setObject:forKey:", standbyCache.bundleId, STANDBY_DEFAULTS_PREFIX + "bundleId");
      lastPersistedBundleId = standbyCache.bundleId;
    }
    if (standbyCache.parentBundleId !== lastPersistedParentId) {
      safeCall(ud, "setObject:forKey:", standbyCache.parentBundleId, STANDBY_DEFAULTS_PREFIX + "parentBundleId");
      lastPersistedParentId = standbyCache.parentBundleId;
    }
    if (standbyCache.artKey !== lastPersistedArtKey) {
      if (standbyCache.artData && standbyCache.artBytes > 0 && standbyCache.artBytes <= STANDBY_MAX_ART_BYTES) {
        safeCall(ud, "setObject:forKey:", standbyCache.artData, STANDBY_DEFAULTS_PREFIX + "artData");
      } else if (canCall(ud, "removeObjectForKey:")) {
        // Always clear stale persisted artwork if new artwork is missing or exceeds size cap
        safeCall(ud, "removeObjectForKey:", STANDBY_DEFAULTS_PREFIX + "artData");
      }
      lastPersistedArtKey = standbyCache.artKey;
    }
  });
}

function updateStandbyCache(title, artist, bundleId, parentBundleId, artData, artBytes, artKey) {
  let changed = false;
  const sameMeta = title === standbyCache.title && artist === standbyCache.artist;

  if (title && title !== standbyCache.title) {
    standbyCache.title = title;
    changed = true;
  }
  if ((artist || !sameMeta) && artist !== standbyCache.artist) {
    standbyCache.artist = artist;
    changed = true;
  }
  if (bundleId && bundleId !== standbyCache.bundleId) {
    standbyCache.bundleId = bundleId;
    if (!parentBundleId) standbyCache.parentBundleId = "";
    changed = true;
  }
  if (parentBundleId && parentBundleId !== standbyCache.parentBundleId) {
    standbyCache.parentBundleId = parentBundleId;
    changed = true;
  }
  if (artData && artBytes > 0 && artKey && artKey !== standbyCache.artKey) {
    standbyCache.artData = (artBytes <= STANDBY_MAX_ART_BYTES) ? artData : null;
    standbyCache.artBytes = artBytes;
    standbyCache.artKey = artKey;
    standbyCache.appliedImg = null;
    standbyCache.ambientImg = null;
    standbyCache.accentColor = null;
    changed = true;
  } else if (!sameMeta && !artKey && standbyCache.artKey) {
    // New track without artwork yet: keep previous cache until new artwork arrives or clears
  }

  if (changed) persistStandbyDefaults();
}

function captureActiveClientBundleId(mc, trackKey) {
  const sbBid = getLiveNowPlayingBundleId(mc);
  if (sbBid) {
    updateStandbyCache("", "", sbBid, "", null, 0, "");
  }
  if (mrHasGetClient && (!sbBid || (trackKey && trackKey !== lastClientCaptureTrackKey))) {
    lastClientCaptureTrackKey = trackKey || lastClientCaptureTrackKey;
    requestNowPlayingClientBundleIds((mrIds) => {
      if (!active || !mrIds) return;
      const b = mrIds.bundleId || sbBid;
      const p = mrIds.parentBundleId || "";
      if (b || p) {
        updateStandbyCache("", "", b, p, null, 0, "");
      }
    });
  }
}

// ---------------- Media info extraction & state update ----------------
function computeLiveElapsed() {
  if (!mediaState.hasTrack) return 0;
  let elapsed = mediaState.elapsedBase;
  if (mediaState.isPlaying && mediaState.timestampSec > 0) {
    const rate = (Number.isFinite(mediaState.playbackRate) && Math.abs(mediaState.playbackRate) > 0.001)
      ? mediaState.playbackRate : 1;
    const delta = Math.max(0, Date.now() / 1000 - mediaState.timestampSec);
    elapsed = mediaState.elapsedBase + delta * rate;
  }
  if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
  if (mediaState.duration > 0 && elapsed > mediaState.duration) elapsed = mediaState.duration;
  return elapsed;
}

function applyMediaInfo(info, apiName, mcHint, preserveCachedArtwork) {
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

    const rawHasData = !!(title || artist || artBytes > 0 || duration > 0);
    const hasTrack = !!(rawHasData || ((mcHint && mcHint.hasTrack) && !hasStandbyTrack()));
    const effectiveRate = Number.isFinite(rateRaw) ? rateRaw : (playing ? 1 : 0);
    const sameTrack = hasTrack && title === mediaState.title && artist === mediaState.artist;
    const holdSeekPos = !isScrubbing && sameTrack && (isSeeking || Date.now() < scrubHoldUntilMs);
    if (!sameTrack) {
      scrubHoldUntilMs = 0;
      lastTrackEndSyncKey = "";
    }

    if (!hasTrack && hasStandbyTrack()) {
      clearSeekPlayStateHold();
      // Player terminated / idle: preserve last cached track in Standby state (never revert to "Unknown Title")
      mediaState.api = apiName;
      mediaState.hasTrack = false;
      mediaState.isStandby = true;
      mediaState.isPlaying = false;
      mediaState.title = standbyCache.title;
      mediaState.artist = standbyCache.artist;
      mediaState.duration = 0;
      mediaState.elapsedBase = 0;
      mediaState.timestampSec = 0;
      mediaState.playbackRate = 0;
      mediaState.hasArtwork = !!(standbyCache.appliedImg || standbyCache.artData);
      mediaState.artworkBytes = standbyCache.artBytes;
      mediaState.artworkKey = standbyCache.artKey;

      const standbySig = [apiName, "standby", standbyCache.title, standbyCache.artist, standbyCache.artKey].join("|");
      if (standbySig !== lastLoggedSignature) {
        lastLoggedSignature = standbySig;
        debugLog("Media update [api=" + apiName + "]: state=standby title=" +
          JSON.stringify(standbyCache.title || "(none)") +
          " bundle=" + (standbyCache.bundleId || standbyCache.parentBundleId || "(none)"));
      }

      renderMediaState(standbyCache.artData);
      updateAutoHideState("media-standby", true);
      return;
    }

    // Preserve already-cached artwork on same-track SBMediaController updates that omit ArtworkData
    const keepArtwork = !!(preserveCachedArtwork && sameTrack && artBytes === 0 && mediaState.hasArtwork && mediaState.artworkKey);
    // Strict cache key: avoids UIImage re-decode & accent re-extraction whenever track & artwork payload are unchanged
    const artKey = keepArtwork
      ? mediaState.artworkKey
      : (artBytes > 0 ? (title + "|" + artist + "|" + artBytes + (artId ? ("|" + artId) : "")) : "");
    const effectiveArtBytes = keepArtwork ? mediaState.artworkBytes : artBytes;

    mediaState.api = apiName;
    mediaState.hasTrack = hasTrack;
    mediaState.isStandby = false;
    mediaState.isPlaying = hasTrack && playing;
    mediaState.title = title;
    mediaState.artist = artist;
    mediaState.duration = duration;
    if (!holdSeekPos) {
      mediaState.elapsedBase = elapsedRaw;
      mediaState.timestampSec = timestampSec > 0 ? timestampSec : (Date.now() / 1000);
    }
    mediaState.playbackRate = effectiveRate;
    mediaState.hasArtwork = effectiveArtBytes > 0;
    mediaState.artworkBytes = effectiveArtBytes;
    mediaState.artworkKey = artKey;

    if (hasTrack && (title || artist)) {
      const mcNow = getMediaController();
      const sbBid = getLiveNowPlayingBundleId(mcNow);
      updateStandbyCache(title, artist, sbBid, "", artBytes > 0 ? artData : null, effectiveArtBytes, artKey);
      captureActiveClientBundleId(mcNow, title + "|" + artist);
    }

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
        debugLog("Media update [api=" + apiName + "]: state=" + (mediaState.isPlaying ? "playing" : "paused") +
          " title=" + JSON.stringify(title || "(none)") +
          " artist=" + JSON.stringify(artist || "(none)") +
          " artwork=" + (effectiveArtBytes > 0 ? "yes(" + effectiveArtBytes + "B)" : "no") +
          " elapsed=" + formatTime(liveEl) +
          " remaining=" + (rem >= 0 ? "-" + formatTime(rem) : "--:--") +
          " duration=" + formatTime(duration));
      } else {
        debugLog("Media update [api=" + apiName + "]: state=idle (no active track)");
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
    mediaDirtyWhileSleeping = false;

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
        applyMediaInfo(sbInfo, "SBMediaController", sbHint, !!allowFallbackMR);
        if (allowFallbackMR && mrHasGetInfo && sbHint.hasTrack && (!mediaState.title || !mediaState.hasArtwork)) {
          requestMediaRemoteInfo("supplement");
        }
        return;
      }
    }

    if (mrHasGetInfo && requestMediaRemoteInfo("fallback")) {
      return;
    }

    applyMediaInfo(null, mc ? "SBMediaController" : "none", sbHint, false);
  });
}

function scheduleMediaRefresh(delaySec, reason, passiveNotification) {
  if (!active) return;
  // Pause passive notification refreshes while actively seeking so old timestamps never push back seek position
  if (passiveNotification && isSeeking) return;
  if (passiveNotification && isSleepingForMedia()) {
    // True sleep while locked/off-screen/in-app: skip UIImage decode, accent extraction & MediaRemote IPC
    mediaDirtyWhileSleeping = true;
    safe("sleepPlayCheck", () => {
      const mc = getMediaController();
      if (mc && canCall(mc, "isPlaying")) {
        if (safeCall(mc, "isPlaying")) {
          pausedSinceMs = 0;
          isIdleHidden = false;
          cancelAutoHideTimer();
        } else if (pausedSinceMs <= 0) {
          pausedSinceMs = Date.now();
        }
      }
    });
    return;
  }
  if (refreshDebouncePending) return;
  refreshDebouncePending = true;
  after(delaySec, () => {
    refreshDebouncePending = false;
    if (!active) return;
    if (passiveNotification && isSleepingForMedia()) {
      mediaDirtyWhileSleeping = true;
      return;
    }
    refreshMedia(reason, true);
  });
}

// ---------------- Tactile spring press & playback commands ----------------
function baseAlphaForButton(btn) {
  return btn ? UI.buttonAlpha : 1.0;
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
    const btnColor = makeColor(currentBlurChoice, "btn");
    if (btnColor) safeCall(btn, "setTintColor:", btnColor);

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
      "beginSeek:",
      "endSeek:",
      "beginSeek:eventSource:",
      "endSeek:eventSource:",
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

    debugLog("Media control probes: SBMediaController[" + (sbHits.length ? sbHits.join(",") : "none") + "]" +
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

  // Tier 2b: MediaRemote C API MRMediaRemoteSendCommand (skip cmdCode===0 because resident.js forbids first arg 0n)
  if (cmdCode !== 0 && mrHasSendCmd && mrTools && typeof mrTools.C === "function") {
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

function sendPlayCommandOnly(mc, attempts) {
  if (mc && canCall(mc, "playForEventSource:")) {
    const res = safeCall(mc, "playForEventSource:", 0);
    attempts.push("SBMediaController.playForEventSource:(0)->" + String(res));
    if (res === true || res === 1 || res === undefined) {
      return { ok: true, winner: "SBMediaController.playForEventSource:" };
    }
  }
  const mrPlay = sendMediaRemoteCommand(mc, MR_CMD_PLAY, null, attempts);
  if (mrPlay.ok) return mrPlay;

  // Fallback only when confirmed not playing so we never accidentally pause
  const currentlyPlaying = !!(mc && canCall(mc, "isPlaying") && safeCall(mc, "isPlaying"));
  if (!currentlyPlaying) {
    if (mc && canCall(mc, "togglePlayPauseForEventSource:")) {
      const res = safeCall(mc, "togglePlayPauseForEventSource:", 0);
      attempts.push("SBMediaController.togglePlayPauseForEventSource:(0)->" + String(res));
      return { ok: true, winner: "SBMediaController.togglePlayPauseForEventSource:" };
    }
    return sendMediaRemoteCommand(mc, MR_CMD_TOGGLE, null, attempts);
  }
  return { ok: false, winner: "" };
}

function launchAppAndDelayedPlay(candidates, rSeq, isNative, isMusicApp) {
  if (!active || rSeq !== resumeSeq || !candidates.length) return;
  const lSeq = ++appLaunchSeq;
  debugLog("[RESUME] Launching cached app: " + candidates.join(" -> ") +
    " (native=" + isNative + ", musicApp=" + isMusicApp + ")");
  launchBundleIdCandidates(candidates, 0, lSeq, null);

  const tryDelayedPlay = (attemptNum) => {
    if (!active || rSeq !== resumeSeq) return;
    const mcNow = getMediaController();
    const playingNow = !!(mcNow && canCall(mcNow, "isPlaying") && safeCall(mcNow, "isPlaying"));
    if (playingNow) {
      debugLog("[RESUME] Playback already active after launch");
      refreshMedia("resume-active", true);
      return;
    }
    const liveNow = hasLiveMediaSession(mcNow);
    const liveBid = getLiveNowPlayingBundleId(mcNow);
    // Guard against Apple Music hijack: for 3rd-party apps, ONLY send delayed kMRPlay once a live
    // Now Playing session is actually registered (and not hijacked by com.apple.Music)
    const wrongNativeHijack = !isNative && liveBid && NATIVE_MEDIA_BUNDLES.has(liveBid);
    const safeForPlay = isNative || (liveNow.hasActiveSession && !wrongNativeHijack);
    if (safeForPlay) {
      const playAttempts = [];
      const res = sendPlayCommandOnly(mcNow, playAttempts);
      debugLog("[RESUME] Delayed kMRPlay (try=" + attemptNum + "): ok=" + res.ok +
        (res.winner ? (" via " + res.winner) : "") + " | live=" + liveNow.hasActiveSession);
      after(0.4, () => {
        if (active) refreshMedia("resume-post-play", true);
      });
    } else if (isMusicApp && attemptNum < 3) {
      // Cold-starting 3rd-party music app may take 1.2..2.2s to register its Now Playing session
      after(attemptNum === 1 ? 0.6 : 0.7, () => tryDelayedPlay(attemptNum + 1));
    } else {
      debugLog("[RESUME] Skipped blind kMRPlay (no live 3rd-party session; Apple Music mis-launch prevented)");
    }
  };

  after(0.9, () => tryDelayedPlay(1));
}

function resumeFromStandby(mc) {
  const candidates = getStandbyBundleCandidates();
  if (!candidates.length) {
    debugLog("[RESUME] Skipped: no cached lastBundleID");
    return false;
  }
  const rSeq = ++resumeSeq;
  const isNative = candidates.some(b => NATIVE_MEDIA_BUNDLES.has(b));
  const isMusicApp = isNative || candidates.some(b => MUSIC_AUDIO_BUNDLES.has(b));

  if (isNative) {
    // Stage 1 (Native Apple media app): try background kMRPlay first; if not playing after 0.9s, launch & replay
    const attempts = [];
    const bgRes = sendPlayCommandOnly(mc, attempts);
    debugLog("[RESUME] Stage 1 (native bg play): ok=" + bgRes.ok +
      (bgRes.winner ? (" via " + bgRes.winner) : "") + " | bundle=" + candidates[0]);
    after(0.9, () => {
      if (!active || rSeq !== resumeSeq) return;
      const mc2 = getMediaController();
      const playingNow = !!(mc2 && canCall(mc2, "isPlaying") && safeCall(mc2, "isPlaying"));
      if (playingNow) {
        debugLog("[RESUME] Stage 1 succeeded in background");
        refreshMedia("resume-bg-ok", true);
        return;
      }
      debugLog("[RESUME] Stage 1 still idle after 0.9s -> launching native app");
      launchAppAndDelayedPlay(candidates, rSeq, true, true);
    });
    return true;
  }

  // Stage 2 (3rd-party app with dead client): NEVER send raw kMRPlay first (prevents Apple Music mis-launch!)
  debugLog("[RESUME] Stage 2 (3rd-party dead client): launching " + candidates[0] + " safely after 0.05s");
  after(0.05, () => launchAppAndDelayedPlay(candidates, rSeq, false, isMusicApp));
  return true;
}

function sendPlaybackCommand(action) {
  safe("cmd:" + action, () => {
    if (!active) return;
    if (isSeeking || Date.now() < seekSuppressTapUntilMs) {
      debugLog("[BTN] Suppressed tap [" + action + "]: long-press seek active/just ended");
      return;
    }
    markUserInteractiveWake();
    resumeSeq++;
    // Explicit Play/Pause tap immediately cancels any post-seek play-state hold so UI updates right away
    if (action === "toggle" && preSeekIsPlaying !== null) {
      clearSeekPlayStateHold();
      renderMediaState(null);
      syncProgressTimerState();
    }

    debugLog("[BTN 1/5] Tap detected: action=" + action);
    if (action === "prev") springButtonRelease(prevButton);
    else if (action === "toggle") springButtonRelease(toggleButton);
    else if (action === "next") springButtonRelease(nextButton);

    const mc = getMediaController();
    const session = hasLiveMediaSession(mc);
    debugLog("[BTN 2/5] Pre-command state [" + action + "]: " + session.summary);

    // Standby resume: when no live media client exists and user taps Play, run 2-stage app resume
    if (!session.hasActiveSession) {
      if (action === "toggle" && resumeFromStandby(mc)) {
        return;
      }
      debugLog("[BTN 3/5] Skipped [" + action + "]: no active Now Playing app/track (safe idle guard)");
      debugLog("[BTN 4/5] No command executed");
      debugLog("[BTN 5/5] Done (idle state preserved)");
      return;
    }

    const wasPlayingBeforeToggle = (action === "toggle") && !!session.sbIsPlaying;
    const attempts = [];
    let executed = false;
    let winner = "";

    if (action === "toggle") {
      // Proven crash-free path on iOS 27.2.1
      if (mc && canCall(mc, "togglePlayPauseForEventSource:")) {
        debugLog("[BTN 3/5] Calling SBMediaController.togglePlayPauseForEventSource:(0)");
        const res = safeCall(mc, "togglePlayPauseForEventSource:", 0);
        attempts.push("SBMediaController.togglePlayPauseForEventSource:(0)->" + String(res));
        executed = true;
        winner = "SBMediaController.togglePlayPauseForEventSource:";
      } else if (mc && canCall(mc, "togglePlayPause")) {
        debugLog("[BTN 3/5] Calling SBMediaController.togglePlayPause");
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
      debugLog("[BTN 3/5] Dispatching track skip [" + action + "] (kMR=" + cmdCode + ")");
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

    debugLog("[BTN 4/5] Command finished [" + action + "]: ok=" + executed +
      (winner ? (" via " + winner) : "") +
      " | tried: " + (attempts.length ? attempts.join("; ") : "none"));

    // Stage 1 fallback for alive-but-stale client: if user tapped Play (not Pause) and after 0.9s
    // playback still hasn't started (e.g., suspended/dying client), launch lastBundleID & send delayed kMRPlay
    if (action === "toggle" && !wasPlayingBeforeToggle) {
      const rSeq = resumeSeq;
      const liveBid = getLiveNowPlayingBundleId(mc);
      const fallbackCandidates = [];
      if (liveBid) fallbackCandidates.push(liveBid);
      for (const cb of getStandbyBundleCandidates()) {
        if (!fallbackCandidates.includes(cb)) fallbackCandidates.push(cb);
      }
      if (fallbackCandidates.length) {
        const isNative = fallbackCandidates.some(b => NATIVE_MEDIA_BUNDLES.has(b));
        const isMusicApp = isNative || fallbackCandidates.some(b => MUSIC_AUDIO_BUNDLES.has(b));
        after(0.9, () => {
          if (!active || rSeq !== resumeSeq || isSeeking || isScrubbing) return;
          const mc2 = getMediaController();
          const playingNow = !!(mc2 && canCall(mc2, "isPlaying") && safeCall(mc2, "isPlaying"));
          if (playingNow) return;
          const live2 = hasLiveMediaSession(mc2);
          if (!live2.hasActiveSession || !live2.sbHasTrack || mediaState.isStandby) {
            debugLog("[RESUME] Live client failed to resume after 0.9s -> launching " + fallbackCandidates[0]);
            launchAppAndDelayedPlay(fallbackCandidates, rSeq, isNative, isMusicApp);
          }
        });
      }
    }

    // Do NOT start equalizer immediately; wait for real SBMediaController state confirmation
    after(0.3, () => {
      if (active) {
        debugLog("[BTN 5/5] Refreshing media state after [" + action + "] (0.3s)");
        refreshMedia("cmd-fast-" + action, true);
      }
    });
    after(1.0, () => {
      if (active) refreshMedia("cmd-settle-" + action, true);
    });
    debugLog("[BTN 5/5] Post-command refresh scheduled for [" + action + "]");
  });
}

function seekToPlaybackPosition(targetSec) {
  safe("seek", () => {
    if (!active) return;
    if (!mediaState.hasTrack || !(mediaState.duration > 0) || !Number.isFinite(targetSec)) {
      debugLog("[SEEK] Skipped: no active track or invalid duration (hasTrack=" + mediaState.hasTrack + ", dur=" + mediaState.duration + ")");
      return;
    }

    const mc = getMediaController();
    const session = hasLiveMediaSession(mc);
    if (!session.hasActiveSession) {
      debugLog("[SEEK] Skipped: no active Now Playing session (" + session.summary + ")");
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

    debugLog("[SEEK] Target=" + formatTime(clamped) + "/" + formatTime(mediaState.duration) + " (" + pct + "%) ok=" + executed +
      (winner ? (" via " + winner) : "") +
      " | tried: " + (attempts.length ? attempts.join("; ") : "none"));

    if (executed) {
      mediaState.elapsedBase = clamped;
      mediaState.timestampSec = Date.now() / 1000;
      lastTrackEndSyncKey = "";
      scrubHoldUntilMs = Date.now() + 1400;
      after(0.45, () => { if (active && !isScrubbing && !isSeeking) refreshMedia("seek-fast", true); });
      after(1.3, () => { if (active && !isScrubbing && !isSeeking) refreshMedia("seek-settle", true); });
    } else {
      scrubHoldUntilMs = 0;
      renderProgressOnly();
    }
  });
}

// ---------------- Haptics, Artwork Tap -> Launch Now Playing App ----------------
function triggerLightHaptic() {
  safe("hapticLight", () => {
    if (!impactGenerator) {
      impactGenerator = safeAllocInit("UIImpactFeedbackGenerator", "initWithStyle:", 0); // UIImpactFeedbackStyleLight
    }
    if (!impactGenerator) return;
    if (canCall(impactGenerator, "prepare")) safeCall(impactGenerator, "prepare");
    if (canCall(impactGenerator, "impactOccurred")) safeCall(impactGenerator, "impactOccurred");
  });
}

function isHomeEditingMode() {
  return safe("isEditingMode", () => {
    const ic = getIconController();
    if (ic && canCall(ic, "isEditing") && !!safeCall(ic, "isEditing")) return true;
    const im = getIconManager();
    if (im && canCall(im, "isEditing") && !!safeCall(im, "isEditing")) return true;
    return false;
  }, false);
}

function pressArtworkDown() {
  const targetView = artworkShadowView || artworkView;
  if (!targetView) return;
  safe("artworkTapDown", () => {
    const s = UI.artworkTapScale;
    const UIV = safeClass("UIView");
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.artworkTapDownDuration);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
    }
    safeCall(targetView, "setTransform:", [s, 0, 0, s, 0, 0]);
    if (canAnim) safeCall(UIV, "commitAnimations");
  });
}

function releaseArtworkTransform() {
  const targetView = artworkShadowView || artworkView;
  if (!targetView) return;
  safe("artworkTapRelease", () => {
    const UIV = safeClass("UIView");
    const canAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", 0.18);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
      if (canCall(UIV, "setAnimationCurve:")) {
        safeCall(UIV, "setAnimationCurve:", 2); // EaseOut
      }
    }
    safeCall(targetView, "setTransform:", [1, 0, 0, 1, 0, 0]);
    if (canAnim) safeCall(UIV, "commitAnimations");
  });
}

function resetJiggleBlockGesture() {
  if (!jiggleBlockGesture) return;
  safe("resetJiggleBlock", () => {
    safeCall(jiggleBlockGesture, "setEnabled:", false);
    safeCall(jiggleBlockGesture, "setEnabled:", true);
  });
}

function launchSingleBundleId(bundleId) {
  if (!bundleId) return false;
  return safe("launchApp:" + bundleId, () => {
    // Explicitly reset our card long-press blocker before handing off to an app so SpringBoard gesture state stays clean
    resetJiggleBlockGesture();

    // Priority 1: [[UIApplication sharedApplication] launchApplicationWithIdentifier:bundleID suspended:NO]
    const UIApp = safeClass("UIApplication");
    if (UIApp && canCall(UIApp, "sharedApplication")) {
      const app = safeCall(UIApp, "sharedApplication");
      if (app && canCall(app, "launchApplicationWithIdentifier:suspended:")) {
        const ok = !!safeCall(app, "launchApplicationWithIdentifier:suspended:", bundleId, false);
        debugLog("[APP] UIApplication.launchApplicationWithIdentifier:(" + bundleId + ") -> " + ok);
        if (ok) return true;
      }
    }

    // Priority 2: [[LSApplicationWorkspace defaultWorkspace] openApplicationWithBundleID:bundleID]
    const LSW = safeClass("LSApplicationWorkspace");
    if (LSW && canCall(LSW, "defaultWorkspace")) {
      const ws = safeCall(LSW, "defaultWorkspace");
      if (ws && canCall(ws, "openApplicationWithBundleID:")) {
        const ok = !!safeCall(ws, "openApplicationWithBundleID:", bundleId);
        debugLog("[APP] LSApplicationWorkspace.openApplicationWithBundleID:(" + bundleId + ") -> " + ok);
        if (ok) return true;
      }
    }
    return false;
  }, false);
}

function isInstalledApplicationBundleId(bundleId) {
  if (!bundleId) return false;
  return safe("checkAppInstalled", () => {
    const Proxy = safeClass("LSApplicationProxy");
    if (!Proxy || !canCall(Proxy, "applicationProxyForIdentifier:")) return true;
    const proxy = safeCall(Proxy, "applicationProxyForIdentifier:", bundleId);
    if (!proxy) return false;
    if (canCall(proxy, "appState")) {
      const st = safeCall(proxy, "appState");
      if (st && canCall(st, "isInstalled") && !safeCall(st, "isInstalled")) return false;
      if (st && canCall(st, "isValid") && !safeCall(st, "isValid")) return false;
    }
    return true;
  }, true);
}

function launchBundleIdCandidates(candidates, index, seq, onAllFailed) {
  if (!active || seq !== appLaunchSeq) return;
  if (!Array.isArray(candidates) || index >= candidates.length) {
    if (typeof onAllFailed === "function") onAllFailed();
    return;
  }
  const bid = candidates[index];
  if (!bid) {
    launchBundleIdCandidates(candidates, index + 1, seq, onAllFailed);
    return;
  }

  if (!isInstalledApplicationBundleId(bid) && (index + 1 < candidates.length || typeof onAllFailed === "function")) {
    debugLog("[APP] Skipping non-installed bundleId: " + bid);
    launchBundleIdCandidates(candidates, index + 1, seq, onAllFailed);
    return;
  }

  if (!launchSingleBundleId(bid)) {
    launchBundleIdCandidates(candidates, index + 1, seq, onAllFailed);
  }
}

function extractMRClientBundleIds(rawClient) {
  const out = { bundleId: "", parentBundleId: "" };
  if (!rawClient) return out;
  return safe("extractMRClient", () => {
    // 1. Try ObjC properties on MRClient if bridged
    if (mrTools && typeof mrTools.wrap === "function") {
      const obj = mrTools.wrap(rawClient);
      if (obj) {
        if (canCall(obj, "bundleIdentifier")) {
          out.bundleId = toSafeString(safeCall(obj, "bundleIdentifier")).trim();
        }
        if (canCall(obj, "parentApplicationBundleIdentifier")) {
          out.parentBundleId = toSafeString(safeCall(obj, "parentApplicationBundleIdentifier")).trim();
        }
      }
    }
    // 2. Dynamic MediaRemote C API fallback (MRNowPlayingClientGetBundleIdentifier / ParentApplicationBundleIdentifier)
    if (mrTools && typeof mrTools.keep === "function" && typeof mrTools.C === "function" &&
        typeof mrTools.nativeAt === "function" && typeof mrTools.wrap === "function") {
      const kept = mrTools.keep(rawClient);
      if (kept && kept.p && kept.p !== 0n) {
        if (!out.bundleId && mrHasClientBundleId) {
          const cfStr = mrTools.C("MRNowPlayingClientGetBundleIdentifier", kept.p);
          if (cfStr && cfStr !== 0n) {
            out.bundleId = toSafeString(mrTools.wrap(mrTools.nativeAt(cfStr))).trim();
          }
        }
        if (!out.parentBundleId && mrHasClientParentBundleId) {
          const cfParent = mrTools.C("MRNowPlayingClientGetParentApplicationBundleIdentifier", kept.p);
          if (cfParent && cfParent !== 0n) {
            out.parentBundleId = toSafeString(mrTools.wrap(mrTools.nativeAt(cfParent))).trim();
          }
        }
        if (kept.inv === null) { /* keep reference alive */ }
      }
    }
    return out;
  }, out);
}

function requestNowPlayingClientBundleIds(cb) {
  if (!mrHasGetClient || !mrTools || !mrMainQueue || !mrClientCallbackBlock || !mrClientCallbackBlock.p) {
    cb({ bundleId: "", parentBundleId: "" });
    return;
  }
  const now = Date.now();
  if (mrClientInFlight && (now - mrClientLastMs) < 3000) {
    cb({ bundleId: "", parentBundleId: "" });
    return;
  }
  mrClientInFlight = true;
  mrClientLastMs = now;
  mrClientPendingCb = (rawClient) => cb(extractMRClientBundleIds(rawClient));
  const ok = safe("MRGetNowPlayingClient", () => {
    mrTools.C("MRMediaRemoteGetNowPlayingClient", mrMainQueue, mrClientCallbackBlock.p);
    return true;
  }, false);
  if (!ok) {
    mrClientInFlight = false;
    mrClientPendingCb = null;
    cb({ bundleId: "", parentBundleId: "" });
  }
}

function handleArtworkTap(sender) {
  safe("handleArtworkTap", () => {
    if (!active || isSeeking || isScrubbing) {
      releaseArtworkTransform();
      return;
    }
    if (isHomeEditingMode()) {
      releaseArtworkTransform();
      debugLog("[APP] Artwork tap ignored: Home Screen is in editing (jiggle) mode");
      return;
    }
    markUserInteractiveWake();

    const mc = getMediaController();
    const session = hasLiveMediaSession(mc);
    const cachedCandidates = getStandbyBundleCandidates();
    if (!session.hasActiveSession && !mediaState.hasTrack && !cachedCandidates.length) {
      releaseArtworkTransform();
      debugLog("[APP] Artwork tap ignored: no active Now Playing app/track or standby cache");
      return;
    }

    // Crisp tactile feedback: ensure shrink pulse is visible then ease smoothly back to 1.0
    triggerLightHaptic();
    pressArtworkDown();
    after(UI.artworkTapDownDuration, () => {
      if (active) releaseArtworkTransform();
    });

    // Priority 1: SBMediaController.sharedInstance.nowPlayingApplication.bundleIdentifier
    const sbBundleId = getLiveNowPlayingBundleId(mc);

    const launchSeq = ++appLaunchSeq;
    const launchCachedFallback = (excludeBid) => {
      if (!active || launchSeq !== appLaunchSeq) return;
      const list = cachedCandidates.filter(b => b && b !== excludeBid);
      if (!list.length) {
        debugLog("[APP] Could not resolve fallback Now Playing bundle identifier");
        return;
      }
      debugLog("[APP] Launching cached standby bundleId: " + list.join(" -> "));
      launchBundleIdCandidates(list, 0, launchSeq, null);
    };

    const fallbackViaMediaRemote = (excludeBid) => {
      if (!active || launchSeq !== appLaunchSeq) return;
      if (!session.hasActiveSession && cachedCandidates.length) {
        launchCachedFallback(excludeBid);
        return;
      }
      requestNowPlayingClientBundleIds((mrIds) => {
        if (!active || launchSeq !== appLaunchSeq) return;
        const list = [];
        if (mrIds.bundleId && mrIds.bundleId !== excludeBid) list.push(mrIds.bundleId);
        if (mrIds.parentBundleId && mrIds.parentBundleId !== excludeBid && !list.includes(mrIds.parentBundleId)) {
          list.push(mrIds.parentBundleId);
        }
        for (const cb of cachedCandidates) {
          if (cb && cb !== excludeBid && !list.includes(cb)) list.push(cb);
        }
        if (!list.length) {
          debugLog("[APP] Could not resolve fallback Now Playing bundle identifier");
          return;
        }
        debugLog("[APP] Resolved Now Playing bundleId: " + list.join(" -> "));
        launchBundleIdCandidates(list, 0, launchSeq, null);
      });
    };

    // Defer app launch by 0.05s so UIKit touch handling finishes completely before SpringBoard transitions apps
    after(0.05, () => {
      if (!active || launchSeq !== appLaunchSeq) return;
      if (sbBundleId) {
        debugLog("[APP] Launching Now Playing app via SBMediaController: " + sbBundleId);
        launchBundleIdCandidates([sbBundleId], 0, launchSeq, () => fallbackViaMediaRemote(sbBundleId));
      } else {
        fallbackViaMediaRemote("");
      }
    });
  });
}

// ---------------- Long-Press Rewind / Fast-Forward Seek ----------------
function onLocalElapsedTimePreview(previewSec) {
  if (!cardView || !Number.isFinite(previewSec)) return;
  safe("seekPreviewUI", () => {
    const hasDur = mediaState.hasTrack && mediaState.duration > 0;
    const clamped = hasDur
      ? Math.min(mediaState.duration, Math.max(0, previewSec))
      : Math.max(0, previewSec);

    mediaState.elapsedBase = clamped;
    mediaState.timestampSec = Date.now() / 1000;

    const remaining = hasDur ? Math.max(0, Math.round(mediaState.duration) - Math.floor(clamped)) : -1;
    const eText = formatTime(clamped);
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
      const ratio = hasDur ? Math.min(1, Math.max(0, clamped / mediaState.duration)) : 0;
      const fillW = Math.round(lastTrackWidth * ratio);
      if (fillW !== lastRenderedFillWidth) {
        safeCall(progressFill, "setFrame:", [0, 0, fillW, UI.progressHeight]);
        lastRenderedFillWidth = fillW;
      }
    }
  });
}

function applyNativeSeekSyncInfo(info) {
  if (!active || !isSeeking || seekMode !== "native" || !info) return;
  safe("nativeSeekSync", () => {
    const dur = Math.max(0, toSafeNumber(dictGet(info, MR_DURATION), mediaState.duration));
    const elapsedRaw = toSafeNumber(dictGet(info, MR_ELAPSED), NaN);
    const tsSec = toTimestampSec(dictGet(info, MR_TIMESTAMP));
    const rateRaw = toSafeNumber(dictGet(info, MR_RATE), NaN);
    if (!Number.isFinite(elapsedRaw)) return;

    if (dur > 0) mediaState.duration = dur;
    const rate = Number.isFinite(rateRaw) ? rateRaw : 0;
    const nowSec = Date.now() / 1000;
    const delta = tsSec > 0 ? Math.max(0, nowSec - tsSec) : 0;
    // Supports negative playbackRate (rewind) as well as positive (fast-forward), clamped to [0, duration]
    let pos = elapsedRaw + delta * rate;
    if (!Number.isFinite(pos) || pos < 0) pos = 0;
    if (mediaState.duration > 0 && pos > mediaState.duration) pos = mediaState.duration;

    mediaState.playbackRate = rate;
    seekCurrentSec = pos;
    onLocalElapsedTimePreview(pos);
  });
}

function stopNativeSeekSyncTimer() {
  if (seekNativeSyncStop) {
    safe("stopNativeSeekSync", () => seekNativeSyncStop());
    seekNativeSyncStop = null;
  }
}

function startNativeSeekSyncTimer(seq) {
  stopNativeSeekSyncTimer();
  const pollNow = () => {
    if (!active || !isSeeking || seekMode !== "native" || seq !== seekToken) {
      stopNativeSeekSyncTimer();
      return;
    }
    if (mrHasGetInfo) {
      requestMediaRemoteInfo("seek-sync");
    } else {
      const mc = getMediaController();
      const sbInfo = (mc && canCall(mc, "_nowPlayingInfo")) ? safeCall(mc, "_nowPlayingInfo") : null;
      if (sbInfo) applyNativeSeekSyncInfo(sbInfo);
    }
  };
  pollNow();
  seekNativeSyncStop = every(UI.seekNativeSyncInterval, pollNow);
}
function parseSupportedSeekCommands(rawCmds) {
  const enabled = new Set();
  if (!rawCmds) return enabled;
  return safe("parseSupportedCmds", () => {
    const wrapped = (mrTools && typeof mrTools.wrap === "function") ? mrTools.wrap(rawCmds) : rawCmds;
    let items = null;
    if (Array.isArray(wrapped)) {
      items = wrapped;
    } else if (wrapped && canCall(wrapped, "count") && canCall(wrapped, "objectAtIndex:")) {
      const n = Math.min(128, Math.max(0, toSafeNumber(safeCall(wrapped, "count"), 0)));
      items = [];
      for (let i = 0; i < n; i++) {
        items.push(safeCall(wrapped, "objectAtIndex:", i));
      }
    }
    if (!items) return enabled;

    for (const item of items) {
      if (!item) continue;
      let cmd = -1;
      let isEn = false;

      // Try C API MRMediaRemoteCommandInfoGetCommand / Enabled via tools.C
      if (mrTools && mrHasCmdInfoGetCmd && mrHasCmdInfoGetEnabled &&
          typeof mrTools.keep === "function" && typeof mrTools.unwrap === "function") {
        try {
          const kept = mrTools.keep(mrTools.unwrap(item));
          if (kept && kept.p && kept.p !== 0n) {
            cmd = Number(mrTools.C("MRMediaRemoteCommandInfoGetCommand", kept.p) & 0xffffffffn);
            isEn = Number(mrTools.C("MRMediaRemoteCommandInfoGetEnabled", kept.p) & 0xffn) !== 0;
            if (kept.inv === null) { /* keep alive */ }
          }
        } catch (e) {}
      }

      // ObjC MRCommandInfo property fallback
      if (cmd < 0 && canCall(item, "command")) {
        cmd = toSafeNumber(safeCall(item, "command"), -1);
        isEn = canCall(item, "isEnabled") ? !!safeCall(item, "isEnabled") : true;
      }

      if (cmd >= 0 && isEn) {
        enabled.add(cmd);
      }
    }
    return enabled;
  }, enabled);
}

function querySupportedCommandsAsync(cb) {
  if (!mrHasGetSupportedCmds || !mrTools || !mrMainQueue || !mrSupportedCmdsBlock || !mrSupportedCmdsBlock.p) {
    cb(null);
    return;
  }
  const now = Date.now();
  if (mrCmdsInFlight && (now - mrCmdsLastMs) < 3000) {
    cb(null);
    return;
  }
  mrCmdsInFlight = true;
  mrCmdsLastMs = now;
  mrSupportedCmdsPendingCb = (rawCmds) => cb(parseSupportedSeekCommands(rawCmds));
  const ok = safe("MRGetSupportedCommands", () => {
    mrTools.C("MRMediaRemoteGetSupportedCommands", mrMainQueue, mrSupportedCmdsBlock.p);
    return true;
  }, false);
  if (!ok) {
    mrCmdsInFlight = false;
    mrSupportedCmdsPendingCb = null;
    cb(null);
  }
}

function dispatchElapsedTimeSeek(targetSec) {
  safe("seekElapsedStep", () => {
    if (!active || !Number.isFinite(targetSec)) return;
    const clamped = Math.max(0, mediaState.duration > 0 ? Math.min(mediaState.duration, targetSec) : targetSec);
    const mc = getMediaController();
    const attempts = [];
    let executed = false;

    const NSDict = safeClass("NSDictionary");
    const posNum = makeNSNumber(clamped);
    const optsDict = (NSDict && posNum && canCall(NSDict, "dictionaryWithObject:forKey:"))
      ? safeCall(NSDict, "dictionaryWithObject:forKey:", posNum, MR_OPT_PLAYBACK_POSITION)
      : null;

    // Sends kMRChangePlaybackPositionCommand (24) — the ARM64-safe MediaRemote equivalent of MRMediaRemoteSetElapsedTime
    if (optsDict) {
      const mrRes = sendMediaRemoteCommand(mc, MR_CMD_CHANGE_POSITION, optsDict, attempts);
      if (mrRes.ok) executed = true;
    }

    if (!executed) {
      const MP = safeClass("MPMusicPlayerController");
      const player = (MP && canCall(MP, "systemMusicPlayer")) ? safeCall(MP, "systemMusicPlayer") : null;
      if (player && canCall(player, "setCurrentPlaybackTime:")) {
        safeCall(player, "setCurrentPlaybackTime:", clamped);
        executed = true;
      }
    }
    if (!executed) {
      debugLog("[SEEK-LP] Elapsed time step dispatch failed (" + formatTime(clamped) + "): " + attempts.join("; "));
    }
  });
}

function performTimerSeekStep(dir, seq, forceDispatch) {
  if (!active || !isSeeking || seekMode !== "timer" || seq !== seekToken) {
    stopActiveSeek("timer-guard");
    return;
  }
  const nowMs = Date.now();
  const heldMs = nowMs - seekStartMs;
  const dtSec = seekLastTickMs > 0 ? Math.min(0.35, Math.max(0.05, (nowMs - seekLastTickMs) / 1000)) : UI.seekUiPreviewInterval;
  seekLastTickMs = nowMs;

  const ratePerSec = heldMs >= UI.seekAccelDelayMs ? UI.seekRateFast : UI.seekRateNormal;
  const maxDur = mediaState.duration > 0 ? mediaState.duration : Number.POSITIVE_INFINITY;
  seekCurrentSec = Math.max(0, Math.min(maxDur, seekCurrentSec + dir * ratePerSec * dtSec));

  // Smooth 0.12s local preview of BOTH progress bar fill width AND elapsed/remaining time labels
  scrubHoldUntilMs = nowMs + 1800;
  lastTrackEndSyncKey = "";
  onLocalElapsedTimePreview(seekCurrentSec);

  // Throttle actual elapsed-time dispatch to every 0.45s (prevents rewind decoder buffer stall/jumping)
  if (forceDispatch || (nowMs - seekLastDispatchMs) >= UI.seekDispatchIntervalMs) {
    seekLastDispatchMs = nowMs;
    dispatchElapsedTimeSeek(seekCurrentSec);
  }
}

function startTimerSeek(dir, seq, reason) {
  if (!active || !isSeeking || seq !== seekToken) return;
  if (seekMode === "timer") return;
  stopNativeSeekSyncTimer();
  seekMode = "timer";
  seekCurrentSec = computeLiveElapsed();
  seekLastTickMs = Date.now();
  seekLastDispatchMs = 0;

  const dirLabel = dir > 0 ? "FF" : "REW";
  debugLog("[SEEK-LP] dir=" + dirLabel + " mode=HNPSeekModeTimerFallback (" + (reason || "fallback") +
    ", ui=" + UI.seekUiPreviewInterval + "s, send=" + UI.seekDispatchIntervalMs + "ms)");

  // Initial immediate step (3s equivalent) + dispatch so response feels instant
  const maxDur = mediaState.duration > 0 ? mediaState.duration : Number.POSITIVE_INFINITY;
  seekCurrentSec = Math.max(0, Math.min(maxDur, seekCurrentSec + dir * 2.0));
  seekLastDispatchMs = Date.now();
  scrubHoldUntilMs = seekLastDispatchMs + 1800;
  lastTrackEndSyncKey = "";
  onLocalElapsedTimePreview(seekCurrentSec);
  dispatchElapsedTimeSeek(seekCurrentSec);

  if (seekTimerStop) {
    safe("stopPrevSeekTimer", () => seekTimerStop());
    seekTimerStop = null;
  }
  seekTimerStop = every(UI.seekUiPreviewInterval, () => performTimerSeekStep(dir, seq, false));
}

function startNativeSeek(dir, seq) {
  if (!active || !isSeeking || seq !== seekToken) return false;
  const mc = getMediaController();
  const dirLabel = dir > 0 ? "FF" : "REW";
  // Use explicit unambiguous MRCommand IDs (8=BeginFF, 9=EndFF, 10=BeginRew, 11=EndRew)
  // via SBMediaController._sendMediaCommand:options: -> MRNowPlayingRequest -> MRMediaRemoteSendCommand.
  // Avoids SBMediaController.beginSeek:(int) whose undocumented direction enum reverses FF into REW on iOS 27!
  const beginCmd = dir > 0 ? MR_CMD_BEGIN_FF : MR_CMD_BEGIN_REW;
  const attempts = [];
  const res = sendMediaRemoteCommand(mc, beginCmd, null, attempts);
  if (!res.ok) return false;

  seekMode = "native";
  const via = res.winner || "MediaRemote";
  debugLog("[SEEK-LP] dir=" + dirLabel + " mode=HNPSeekModeNativeCommand (cmd=" + beginCmd + ", via=" + via + ", sync=" + UI.seekNativeSyncInterval + "s)");

  // Sync progress bar & time labels every 0.2s via MRMediaRemoteGetNowPlayingInfo while native seeking
  startNativeSeekSyncTimer(seq);
  return true;
}

function stopActiveSeek(reason) {
  if (!isSeeking && !seekTimerStop && !seekNativeSyncStop) return;
  safe("stopSeek:" + reason, () => {
    const wasSeeking = isSeeking;
    const prevMode = seekMode;
    const prevDir = seekDirection;
    const finalTargetSec = seekCurrentSec;
    seekToken++;

    stopNativeSeekSyncTimer();
    if (seekTimerStop) {
      safe("stopSeekTimer", () => seekTimerStop());
      seekTimerStop = null;
    }

    if (wasSeeking && prevMode === "native" && prevDir !== 0) {
      const mc = getMediaController();
      const endCmd = prevDir > 0 ? MR_CMD_END_FF : MR_CMD_END_REW;
      const attempts = [];
      const res = sendMediaRemoteCommand(mc, endCmd, null, attempts);
      debugLog("[SEEK-LP] Ended native seek via cmd=" + endCmd + " on " + reason + ": ok=" + res.ok);
    } else if (wasSeeking && prevMode === "timer") {
      // Commit final previewed position once cleanly on finger release
      dispatchElapsedTimeSeek(finalTargetSec);
      onLocalElapsedTimePreview(finalTargetSec);
      debugLog("[SEEK-LP] Committed final timer-seek position " + formatTime(finalTargetSec) + " on " + reason);
    }

    if (active && wasSeeking && reason !== "detach" && reason !== "card-hidden" && reason !== "home-disappear" && reason !== "screen-off") {
      extendSeekPlayStateHold(UI.seekPlayHoldGraceSec);
    } else {
      clearSeekPlayStateHold();
    }

    isSeeking = false;
    seekDirection = 0;
    seekMode = "none";
    seekStartMs = 0;
    seekLastTickMs = 0;
    seekLastDispatchMs = 0;
    seekSuppressTapUntilMs = Date.now() + 350;
    // Restore normal playbackRate immediately so negative/fast seek rate never lingers before seek-end-sync returns
    mediaState.playbackRate = mediaState.isPlaying ? 1 : 0;

    springButtonRelease(prevButton);
    springButtonRelease(nextButton);

    if (active && wasSeeking && reason !== "detach" && reason !== "card-hidden" && reason !== "home-disappear" && reason !== "screen-off") {
      // Immediate & 0.25s post-seek MRMediaRemoteGetNowPlayingInfo resync back to live playback
      if (prevMode === "native") {
        scrubHoldUntilMs = 0;
        if (!requestMediaRemoteInfo("seek-end-sync")) refreshMedia("seek-end-now", true);
      } else {
        // Hold preview briefly while final elapsed-time seek settles in target player, then resync at 0.25s
        scrubHoldUntilMs = Date.now() + 220;
        if (!requestMediaRemoteInfo("seek-end-sync")) refreshMedia("seek-end-now", true);
      }
      after(0.25, () => {
        if (!active || isSeeking || isScrubbing) return;
        scrubHoldUntilMs = 0;
        if (!requestMediaRemoteInfo("seek-end-sync")) {
          refreshMedia("seek-end-250ms", true);
        }
      });
    }
    syncProgressTimerState();
  });
}

function handleButtonLongPress(dir, gesture) {
  safe("btnLongPress", () => {
    if (!active || !gesture) return;
    const state = toSafeNumber(safeCall(gesture, "state"), 0);

    if (state === 1) { // UIGestureRecognizerStateBegan
      markUserInteractiveWake();
      if (isSeeking) stopActiveSeek("restart");

      const mc = getMediaController();
      const session = hasLiveMediaSession(mc);
      if (!session.hasActiveSession) {
        debugLog("[SEEK-LP] Ignored long-press: no active Now Playing session");
        return;
      }

      beginSeekPlayStateHold();
      isSeeking = true;
      seekDirection = dir;
      seekMode = "pending";
      seekStartMs = Date.now();
      seekLastTickMs = seekStartMs;
      seekLastDispatchMs = 0;
      seekCurrentSec = computeLiveElapsed();
      const seq = ++seekToken;

      triggerLightHaptic();
      stopProgressTimer();

      if (mrHasGetSupportedCmds) {
        after(0.14, () => {
          if (active && isSeeking && seekMode === "pending" && seq === seekToken) {
            startTimerSeek(dir, seq, "supported-cmds-timeout");
          }
        });
        querySupportedCommandsAsync((enabledSet) => {
          if (!active || !isSeeking || seekMode !== "pending" || seq !== seekToken) return;
          const supportsStd = !!(enabledSet && (dir > 0
            ? (enabledSet.has(MR_CMD_BEGIN_FF) || enabledSet.has(MR_CMD_END_FF))
            : (enabledSet.has(MR_CMD_BEGIN_REW) || enabledSet.has(MR_CMD_END_REW))));

          if (supportsStd && startNativeSeek(dir, seq)) {
            return;
          }
          startTimerSeek(dir, seq, supportsStd ? "native-dispatch-failed" : "unsupported-8-11");
        });
      } else {
        if (!startNativeSeek(dir, seq)) {
          startTimerSeek(dir, seq, "no-supported-cmds-api");
        }
      }
    } else if (state === 3 || state === 4 || state === 5) { // Ended / Cancelled / Failed
      stopActiveSeek("gesture-state-" + state);
    }
  });
}

// ---------------- Jiggle-Mode (Home Screen Editing) Long-Press Blocker ----------------
function shouldJiggleBlockPreventGesture(self, other) {
  if (!other || !active || !cardView) return false;
  return safe("jiggleCanPrevent", () => {
    // STRICTLY block ONLY external UILongPressGestureRecognizers (jiggle/editing mode).
    // NEVER block UIPan, UISwipe, system home-bar / fluid-switcher, or any non-long-press gesture!
    if (!isKindOf(other, "UILongPressGestureRecognizer")) {
      return false;
    }
    // Never block gestures attached to cardView itself or any descendant view (scrub bar, prev/next long-press)
    const otherView = canCall(other, "view") ? safeCall(other, "view") : null;
    if (otherView && isViewInsideCard(otherView)) {
      return false;
    }
    return true;
  }, false);
}

function shouldJiggleBlockBePreventedBy(self, other) {
  if (!other || !active || !cardView) return true;
  return safe("jiggleCanBePrevented", () => {
    // Only refuse prevention by UILongPressGestureRecognizers or widget child gestures;
    // ALWAYS allow system gestures, home-bar gestures, pan, swipe, etc. to supersede cleanly!
    if (isKindOf(other, "UILongPressGestureRecognizer")) {
      return false;
    }
    const otherView = canCall(other, "view") ? safeCall(other, "view") : null;
    if (otherView && isViewInsideCard(otherView)) {
      return false;
    }
    return true;
  }, true);
}

function ensureJiggleBlockGestureClass() {
  if (jiggleBlockGestureClass) return jiggleBlockGestureClass;
  if (typeof newClass === "function") {
    safe("newClassJiggleBlock", () => {
      jiggleBlockGestureClass = newClass("JinsbHNPJiggleBlockGestureRecognizer", "UILongPressGestureRecognizer", {
        "canPreventGestureRecognizer:": ["B24@0:8@16", (self, orig, other) => shouldJiggleBlockPreventGesture(self, other)],
        "canBePreventedByGestureRecognizer:": ["B24@0:8@16", (self, orig, other) => shouldJiggleBlockBePreventedBy(self, other)]
      });
    });
  }
  return jiggleBlockGestureClass;
}

function wireJiggleBlockGesture(rootCard) {
  if (!rootCard) return;
  const target = ensureActionTarget();
  if (!target) return;
  safe("wireJiggleBlock", () => {
    let gr = null;
    const CustomCls = ensureJiggleBlockGestureClass();
    if (CustomCls && canCall(CustomCls, "alloc")) {
      const raw = safeCall(CustomCls, "alloc");
      if (raw && canCall(raw, "initWithTarget:action:")) {
        gr = safeCall(raw, "initWithTarget:action:", target, "hnp_jiggleBlock:");
      }
    }
    if (!gr) {
      gr = safeAllocInit("UILongPressGestureRecognizer", "initWithTarget:action:", target, "hnp_jiggleBlock:");
    }
    if (!gr) return;
    safeCall(gr, "setMinimumPressDuration:", UI.jiggleBlockDuration);
    safeCall(gr, "setAllowableMovement:", UI.jiggleBlockMovement);
    safeCall(gr, "setCancelsTouchesInView:", false);
    safeCall(rootCard, "addGestureRecognizer:", gr);
    jiggleBlockGesture = gr;
  });
}

function isViewInsideCard(view) {
  if (!view || !cardView) return false;
  if (isSameObj(view, cardView)) return true;
  return !!(canCall(view, "isDescendantOfView:") && safeCall(view, "isDescendantOfView:", cardView));
}

function shouldBlockAncestorLongPressTouch(gr, touch) {
  if (!active || !cardView || !isCardVisible || !gr || !touch) return false;
  return safe("jiggleShouldReceiveTouch", () => {
    // NEVER block pan or swipe recognizers (preserves Home Screen page swipe, Today View, App Library, Spotlight)
    if (isKindOf(gr, "UIPanGestureRecognizer") || isKindOf(gr, "UISwipeGestureRecognizer")) {
      return false;
    }
    // Only block UILongPressGestureRecognizer (Home Screen jiggle/editing mode)
    if (!isKindOf(gr, "UILongPressGestureRecognizer")) {
      return false;
    }
    // Never block recognizers owned by cardView or its subviews (scrub bar, prev/next long-press, card jiggle blocker)
    const grView = canCall(gr, "view") ? safeCall(gr, "view") : null;
    if (grView && isViewInsideCard(grView)) {
      return false;
    }
    // Block when touch.view is inside cardView (including any subview)
    const touchView = canCall(touch, "view") ? safeCall(touch, "view") : null;
    if (touchView && isViewInsideCard(touchView)) {
      return true;
    }
    return false;
  }, false);
}

// Inspects ancestor views' UILongPressGestureRecognizers and hooks
// gestureRecognizer:shouldReceiveTouch: on SpringBoard's editing-mode delegate classes.
function inspectAndHookAncestorLongPressDelegates() {
  safe("inspectJiggleGestures", () => {
    const discoveredDelegates = new Set();
    const visitedViews = [];
    const addViewIfNew = (v) => {
      if (!v) return;
      for (const existing of visitedViews) {
        if (isSameObj(existing, v)) return;
      }
      visitedViews.push(v);
    };

    // Walk ancestor chain from parentView up to UIWindow
    let cur = parentView || rootFolderView;
    for (let depth = 0; cur && depth < 20; depth++) {
      addViewIfNew(cur);
      cur = canCall(cur, "superview") ? safeCall(cur, "superview") : null;
    }
    // Also inspect Home Screen scrollView & firstIconListView (SBIconListView)
    addViewIfNew(homeScrollView);
    if (rootFolderView && canCall(rootFolderView, "firstIconListView")) {
      addViewIfNew(safeCall(rootFolderView, "firstIconListView"));
    }

    for (const v of visitedViews) {
      const grs = canCall(v, "gestureRecognizers") ? safeCall(v, "gestureRecognizers") : null;
      if (!Array.isArray(grs) || !grs.length) continue;
      for (const gr of grs) {
        if (!gr || !isKindOf(gr, "UILongPressGestureRecognizer")) continue;
        const del = canCall(gr, "delegate") ? safeCall(gr, "delegate") : null;
        const delCls = del ? classNameOf(del) : "";
        if (delCls && delCls.charAt(0) !== "<" && !/^Jinsb/.test(delCls) && delCls !== "UIView" && delCls !== "NSObject") {
          discoveredDelegates.add(delCls);
        }
      }
    }

    // Add well-known SpringBoard folder/icon-list delegate classes
    for (const knownCls of [
      "SBRootFolderView",
      "SBFolderView",
      "SBIconListView",
      "SBRootFolderController",
      "SBHIconManager",
      "SBIconController"
    ]) {
      discoveredDelegates.add(knownCls);
    }

    const hookedDelegates = [];
    if (typeof hook === "function") {
      const sel = "gestureRecognizer:shouldReceiveTouch:";
      for (const clsName of discoveredDelegates) {
        const key = clsName + "." + sel;
        if (installedHookKeys.has(key)) continue;
        safe("hookJiggle:" + key, () => {
          const K = safeClass(clsName);
          if (!K) return;
          if (canCall(K, "instancesRespondToSelector:") && !safeCall(K, "instancesRespondToSelector:", sel)) {
            return;
          }
          if (hook(clsName, sel, (self, orig, gr, touch) => {
            if (shouldBlockAncestorLongPressTouch(gr, touch)) {
              return false;
            }
            return orig();
          })) {
            installedHookKeys.add(key);
            hookedDelegates.push(clsName);
          }
        });
      }
    }

    if (hookedDelegates.length) {
      debugLog("Hooked jiggle-guard shouldReceiveTouch on: [" + hookedDelegates.join(", ") + "]");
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
        "hnp_artDown:": ["v24@0:8@16", () => pressArtworkDown()],
        "hnp_artCancel:": ["v24@0:8@16", () => releaseArtworkTransform()],
        "hnp_prevLongPress:": ["v24@0:8@16", (self, orig, gesture) => handleButtonLongPress(-1, gesture)],
        "hnp_nextLongPress:": ["v24@0:8@16", (self, orig, gesture) => handleButtonLongPress(1, gesture)],
        "hnp_artworkTap:": ["v24@0:8@16", (self, orig, sender) => handleArtworkTap(sender)],
        "hnp_jiggleBlock:": ["v24@0:8@16", () => {}],
        "hnp_scrub:": ["v24@0:8@16", (self, orig, gesture) => handleScrubGesture(gesture)],
        "hnp_scrubTap:": ["v24@0:8@16", (self, orig, gesture) => handleScrubTap(gesture)],
        "hnp_mediaChanged:": ["v24@0:8@16", () => scheduleMediaRefresh(0.15, "notif", true)]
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

    if (actionName === "prev" || actionName === "next") {
      const lpSel = actionName === "prev" ? "hnp_prevLongPress:" : "hnp_nextLongPress:";
      const lp = safeAllocInit("UILongPressGestureRecognizer", "initWithTarget:action:", target, lpSel);
      if (lp) {
        safeCall(lp, "setMinimumPressDuration:", UI.seekLongPressDuration);
        safeCall(lp, "setCancelsTouchesInView:", true);
        safeCall(btn, "addGestureRecognizer:", lp);
        if (actionName === "prev") prevLongPressGesture = lp;
        else nextLongPressGesture = lp;
      }
    }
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
            if (t === BTN_ARTWORK_TAG) { handleArtworkTap(self); return; }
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
      debugLog("Registered NSNotificationCenter observers (" + names.length + ")");
    });
  }

  // Minimal single-source low-frequency hooks ONLY (zero overlapping scroll/folder/notification hooks)
  if (typeof hook === "function") {
    const svCls = homeScrollView ? classNameOf(homeScrollView) : "";
    const svDel = (homeScrollView && canCall(homeScrollView, "delegate")) ? safeCall(homeScrollView, "delegate") : null;
    const delCls = svDel ? classNameOf(svDel) : "";
    if (!scrollDelegateLogged && (svCls || delCls)) {
      scrollDelegateLogged = true;
      debugLog("Home scroll target: scrollView=" + (svCls || "<none>") + ", delegate=" + (delCls || "<none>"));
    }

    const newlyHooked = [];
    const tryHook = (clsName, sel, fn) => {
      if (!clsName || clsName.charAt(0) === "<") return;
      const key = clsName + "." + sel;
      if (installedHookKeys.has(key)) return;
      safe("hook:" + key, () => {
        const K = safeClass(clsName);
        if (!K) return;
        if (canCall(K, "instancesRespondToSelector:") && !safeCall(K, "instancesRespondToSelector:", sel)) {
          return;
        }
        if (hook(clsName, sel, fn)) {
          installedHookKeys.add(key);
          newlyHooked.push(key);
        }
      });
    };

    // Media change hooks (passive notifications: sleep automatically when off-screen/in-app/locked)
    tryHook("SBMediaController", "_mediaRemoteNowPlayingInfoDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-info-change", true);
    });
    tryHook("SBMediaController", "_mediaRemoteNowPlayingApplicationIsPlayingDidChange:", (self, orig) => {
      orig();
      if (active) scheduleMediaRefresh(0.15, "sb-play-change", true);
    });

    // Home Screen lifecycle hooks (full sleep while in another app; immediate resume on return)
    const onHomeAppear = (trigger) => {
      if (!active) return;
      homeScreenActive = true;
      displayOff = !isScreenOnAndUnlocked();
      isHomeDragging = false;
      isBoundaryDragHidden = false;
      predictiveLockUntilMs = 0;
      reconcileStaleOverlayFlags();
      applyCardPageVisibility(trigger, false);
      startHeartbeatTimer();
      if (!displayOff) {
        syncProgressTimerState();
        scheduleMediaRefresh(0.1, trigger);
      }
    };
    tryHook("SBRootFolderController", "viewWillAppear:", (self, orig) => {
      orig();
      onHomeAppear("home-will-appear");
    });
    tryHook("SBRootFolderController", "viewDidAppear:", (self, orig) => {
      orig();
      onHomeAppear("home-appear");
    });
    tryHook("SBRootFolderController", "viewDidDisappear:", (self, orig) => {
      orig();
      cancelFolderCloseRecheck();
      stopActiveSeek("home-disappear");
      homeScreenActive = false;
      stopProgressTimer();
      syncEqualizerState(false);
      syncMarqueeState(false);
      stopHeartbeatTimer();
    });

    // 1. Single-source scroll delegate hooks on SBRootFolderView ONLY
    //    (throttled 40ms boundary check in scrollViewDidScroll: ONLY while actively dragging!)
    tryHook("SBRootFolderView", "scrollViewWillBeginDragging:", (self, orig, sv) => {
      orig();
      if (isTargetHomeScrollView(sv, self)) onHomeDragBegan("SBRootFolderView.scrollViewWillBeginDragging:");
    });
    tryHook("SBRootFolderView", "scrollViewDidScroll:", (self, orig, sv) => {
      orig();
      if (isHomeDragging && isTargetHomeScrollView(sv, self)) onHomeDidScroll(sv);
    });
    tryHook("SBRootFolderView", "scrollViewWillEndDragging:withVelocity:targetContentOffset:", (self, orig, sv, velocity) => {
      orig();
      if (isTargetHomeScrollView(sv, self)) onHomeWillEndDragging("SBRootFolderView.scrollViewWillEndDragging:", sv, velocity);
    });
    tryHook("SBRootFolderView", "scrollViewDidEndDecelerating:", (self, orig, sv) => {
      orig();
      if (isTargetHomeScrollView(sv, self)) onHomeScrollSettled("SBRootFolderView.scrollViewDidEndDecelerating:");
    });
    tryHook("SBRootFolderView", "scrollViewDidEndScrollingAnimation:", (self, orig, sv) => {
      orig();
      if (isTargetHomeScrollView(sv, self)) onHomeScrollSettled("SBRootFolderView.scrollViewDidEndScrollingAnimation:");
    });

    // 2. Folder open / close via SBHIconManager + SBRootFolderController + app-folder-only SBFloatyFolderController
    // (NEVER hook parent SBFolderController, which would also catch SBRootFolderController!)
    for (const sel of [
      "openFolderIcon:location:animated:withCompletion:",
      "pushExpandedIcon:location:context:animated:completionHandler:"
    ]) {
      tryHook("SBHIconManager", sel, (self, orig) => {
        orig();
        if (!active) return;
        cancelFolderCloseRecheck();
        predictiveLockUntilMs = 0;
        applyCardPageVisibility("SBHIconManager." + sel, true);
      });
    }
    for (const sel of [
      "closeFolderAnimated:withCompletion:",
      "popExpandedIconAnimated:completionHandler:"
    ]) {
      tryHook("SBHIconManager", sel, (self, orig) => {
        orig();
        if (!active) return;
        scheduleFolderCloseRecheck("SBHIconManager." + sel);
      });
    }
    tryHook("SBRootFolderController", "popNestedViewControllerAnimated:withCompletion:", (self, orig) => {
      orig();
      if (!active) return;
      scheduleFolderCloseRecheck("SBRootFolderController.popNestedViewControllerAnimated:withCompletion:");
    });
    tryHook("SBFloatyFolderController", "viewDidDisappear:", (self, orig) => {
      orig();
      if (!active) return;
      reconcileStaleOverlayFlags();
      const im = getIconManager();
      const stillOpen = !!(im && canCall(im, "hasOpenFolder") && safeCall(im, "hasOpenFolder"));
      if (!stillOpen) {
        cancelFolderCloseRecheck();
        applyCardPageVisibility("SBFloatyFolderController.viewDidDisappear:", true);
      } else {
        scheduleFolderCloseRecheck("SBFloatyFolderController.viewDidDisappear:");
      }
    });

    // 3. Today View overlay toggle via SBIconController (evaluates live native properties)
    tryHook("SBIconController", "presentTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      if (!active) return;
      cancelFolderCloseRecheck();
      predictiveLockUntilMs = 0;
      applyCardPageVisibility("SBIconController.presentTodayViewOverlay", true);
    });
    tryHook("SBIconController", "dismissTodayViewOverlayAnimated:", (self, orig) => {
      orig();
      if (!active) return;
      applyCardPageVisibility("SBIconController.dismissTodayViewOverlay", true);
    });

    // 4. App Library discrete hooks via SBHLibraryViewController
    tryHook("SBHLibraryViewController", "viewWillAppear:", (self, orig) => {
      orig();
      if (!active) return;
      cancelFolderCloseRecheck();
      predictiveLockUntilMs = 0;
      dismissingLibraryUntilMs = 0;
      applyCardPageVisibility("SBHLibraryViewController.viewWillAppear:", true);
    });
    tryHook("SBHLibraryViewController", "viewWillDisappear:", (self, orig) => {
      orig();
      if (!active) return;
      dismissingLibraryUntilMs = Date.now() + 450;
      applyCardPageVisibility("SBHLibraryViewController.viewWillDisappear:", true);
    });

    // 5. Spotlight / Search discrete hooks (predictive show on viewWillDisappear)
    for (const spotCls of [
      "SBSpotlightMultiplexingViewController",
      "SPUIRemoteSearchViewController",
      "SBHSearchPresentableViewController",
      "SBSearchViewController"
    ]) {
      tryHook(spotCls, "viewWillAppear:", (self, orig) => {
        orig();
        cancelFolderCloseRecheck();
        spotlightOverlayActive = true;
        dismissingSpotlightUntilMs = 0;
        predictiveLockUntilMs = 0;
        if (active) applyCardPageVisibility(spotCls + ".viewWillAppear:", true);
      });
      tryHook(spotCls, "viewWillDisappear:", (self, orig) => {
        orig();
        spotlightOverlayActive = false;
        dismissingSpotlightUntilMs = Date.now() + 500;
        if (active) applyCardPageVisibility(spotCls + ".viewWillDisappear:", true);
      });
    }

    if (newlyHooked.length) {
      debugLog("Installed single-source hooks (" + newlyHooked.length + ", total=" + installedHookKeys.size + "): " + newlyHooked.join(", "));
    }
  }

  if (!darwinStops.length && typeof onPost === "function") {
    safe("onPost", () => {
      const evaluateScreenWake = (trigger, token, allowRetry) => {
        if (!active || token !== screenCheckToken) return;
        const screenLive = isScreenOnAndUnlocked();
        displayOff = !screenLive;
        if (!screenLive) {
          stopActiveSeek("screen-off");
          stopProgressTimer();
          syncEqualizerState(false);
          syncMarqueeState(false);
          stopHeartbeatTimer();
          if (allowRetry) {
            // Secondary check catches Face ID / CoverSheet unlock animations that settle after 0.2s
            after(0.65, () => evaluateScreenWake(trigger + "-retry", token, false));
          }
          return;
        }
        // Self-heal homeScreenActive if unlock returns directly to Home without viewWillAppear:
        if (!homeScreenActive && !isFrontMostAppActive()) {
          homeScreenActive = true;
        }
        reconcileStaleOverlayFlags();
        applyCardPageVisibility(trigger, false);
        if (homeScreenActive) startHeartbeatTimer();
        if (isHomeScreenVisible()) {
          syncProgressTimerState();
          scheduleMediaRefresh(0.1, trigger);
        } else {
          stopProgressTimer();
          syncEqualizerState(false);
          syncMarqueeState(false);
        }
      };
      const handleScreenStateChange = (trigger) => {
        if (!active) return;
        const token = ++screenCheckToken;
        after(0.2, () => evaluateScreenWake(trigger, token, true));
      };
      darwinStops.push(onPost("com.apple.springboard.lockstate", () => handleScreenStateChange("unlock")));
      darwinStops.push(onPost("com.apple.iokit.hid.displayStatus", () => handleScreenStateChange("display-on")));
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

function unregisterDarwinObservers() {
  if (!darwinStops.length) return;
  for (const stop of darwinStops) {
    if (typeof stop === "function") safe("stopDarwin", () => stop());
  }
  darwinStops = [];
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
  if (role === "btn") {
    if (choice === "System Material") return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
    // Pure full-luminance tint; unified opacity (UI.buttonAlpha) is applied once on view.alpha (zero double-alpha!)
    return safeCall(UIColor, "colorWithWhite:alpha:", light ? 0.06 : 1.0, 1.0);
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
      debugLog("Material selected: UIGlassEffect (style=" + usedStyle + ", tint=nil, choice=" + choice + ")");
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
      debugLog("Material selected: MTMaterialView (" + desc + ", choice=" + choice + ")");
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
      debugLog("Material selected: UIBlurEffect (style=" + blur.styleId + ", choice=" + choice + ")");
      return { view: bv, kind: "UIBlurEffect" };
    }
  }

  debugLog("Material selected: fallback solid translucent (choice=" + choice + ")");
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
    const UIColor = safeClass("UIColor");
    if (next.view) {
      if (UIColor) {
        const clear = safeCall(UIColor, "clearColor");
        if (clear) safeCall(glassBody, "setBackgroundColor:", clear);
      }
      blurView = next.view;
      if (scrimView && canCall(glassBody, "insertSubview:belowSubview:")) {
        safeCall(glassBody, "insertSubview:belowSubview:", blurView, scrimView);
      } else if (ambientArtView && canCall(glassBody, "insertSubview:aboveSubview:")) {
        safeCall(glassBody, "insertSubview:aboveSubview:", blurView, ambientArtView);
      } else {
        safeCall(glassBody, "addSubview:", blurView);
      }
    } else if (UIColor) {
      const fallbackBg = safeCall(UIColor, "colorWithWhite:alpha:", 0.14, 0.56);
      if (fallbackBg) safeCall(glassBody, "setBackgroundColor:", fallbackBg);
    }
  });
}

function makeSymbolImage(symbolName, pointSize, weight) {
  const UIImage = safeClass("UIImage");
  if (!UIImage) return null;
  const Config = safeClass("UIImageSymbolConfiguration");
  let img = null;
  if (Config) {
    let cfg = safeCall(Config, "configurationWithPointSize:weight:", pointSize, weight) ||
      safeCall(Config, "configurationWithPointSize:", pointSize);
    // Explicitly prefer Monochrome rendering so all SF Symbols tint identically
    if (cfg && canCall(Config, "configurationPreferringMonochrome") && canCall(cfg, "configurationByApplyingConfiguration:")) {
      const mono = safeCall(Config, "configurationPreferringMonochrome");
      if (mono) cfg = safeCall(cfg, "configurationByApplyingConfiguration:", mono) || cfg;
    }
    if (cfg && canCall(UIImage, "systemImageNamed:withConfiguration:")) {
      img = safeCall(UIImage, "systemImageNamed:withConfiguration:", symbolName, cfg);
    }
  }
  if (!img && canCall(UIImage, "systemImageNamed:")) {
    img = safeCall(UIImage, "systemImageNamed:", symbolName);
  }
  if (img && canCall(img, "imageWithRenderingMode:")) {
    img = safeCall(img, "imageWithRenderingMode:", 2) || img; // UIImageRenderingModeAlwaysTemplate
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

// Unified appearance helper for all 3 transport buttons (prev / play-pause / next)
function applyTransportButtonAppearance(btn, symbolName, pointSize, fallbackTitle, choice) {
  if (!btn) return;
  const btnColor = makeColor(choice, "btn");
  const UIColor = safeClass("UIColor");
  const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
  if (clearColor) safeCall(btn, "setBackgroundColor:", clearColor);
  setButtonSymbol(btn, symbolName, pointSize, fallbackTitle, btnColor);
  applyMicroTextShadow(btn, !isLightStyle(choice));
  safeCall(btn, "setAlpha:", UI.buttonAlpha);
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

// ---------------- Artwork Accent Color Extraction (Dynamic Island style, zero malloc) ----------------
function decodeBase64Bytes(b64) {
  if (!b64 || typeof b64 !== "string") return null;
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "");
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = chars.indexOf(clean.charAt(i));
    const c2 = chars.indexOf(clean.charAt(i + 1));
    const c3 = clean.charAt(i + 2) === "=" ? -1 : chars.indexOf(clean.charAt(i + 2));
    const c4 = clean.charAt(i + 3) === "=" ? -1 : chars.indexOf(clean.charAt(i + 3));
    if (c1 < 0 || c2 < 0) break;
    out.push((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) out.push(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 >= 0) out.push(((c3 & 3) << 6) | c4);
  }
  return out;
}

function rgbToHsb(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max > 1e-6 ? (d / max) : 0;
  return { h, s, b: max };
}

function extractArtworkAccentColor(fullImage) {
  if (!fullImage) return null;
  return safe("extractAccentColor", () => {
    if (!mrTools || typeof mrTools.C !== "function" || typeof mrTools.wrap !== "function" || typeof mrTools.nativeAt !== "function") {
      return null;
    }
    const tiny = (canCall(fullImage, "imageByPreparingThumbnailOfSize:") &&
      safeCall(fullImage, "imageByPreparingThumbnailOfSize:", [8, 8])) || fullImage;
    const cgImg = safeCall(tiny, "CGImage");
    const cgPtr = (cgImg && typeof cgImg.p === "bigint") ? cgImg.p : 0n;
    if (!cgPtr) return null;

    const w = Number(mrTools.C("CGImageGetWidth", cgPtr));
    const h = Number(mrTools.C("CGImageGetHeight", cgPtr));
    const bpp = Number(mrTools.C("CGImageGetBitsPerPixel", cgPtr));
    const bpc = Number(mrTools.C("CGImageGetBitsPerComponent", cgPtr));
    const bpr = Number(mrTools.C("CGImageGetBytesPerRow", cgPtr));
    const bitmapInfo = Number(mrTools.C("CGImageGetBitmapInfo", cgPtr));
    if (!(w > 0 && w <= 64 && h > 0 && h <= 64 && bpp === 32 && bpc === 8 && bpr >= w * 4)) {
      return null;
    }

    const prov = mrTools.C("CGImageGetDataProvider", cgPtr);
    if (!prov) return null;
    const cfData = mrTools.C("CGDataProviderCopyData", prov);
    if (!cfData) return null;

    let bytes = null;
    try {
      const nsData = mrTools.wrap(mrTools.nativeAt(cfData));
      const len = toSafeNumber(safeCall(nsData, "length"), 0);
      if (len >= w * h * 4 && len <= 65536 && canCall(nsData, "base64EncodedStringWithOptions:")) {
        const b64 = toSafeString(safeCall(nsData, "base64EncodedStringWithOptions:", 0));
        bytes = decodeBase64Bytes(b64);
      }
    } finally {
      try { mrTools.C("CFRelease", cfData); } catch (e) {}
    }

    if (!bytes || bytes.length < w * h * 4) return null;

    const alphaInfo = bitmapInfo & 0x1F;
    const byteOrder = bitmapInfo & 0x7000;
    const isLittle32 = (byteOrder === 0x2000);
    const alphaFirst = (alphaInfo === 2 || alphaInfo === 4 || alphaInfo === 6);
    const skipAlpha = (alphaInfo === 5 || alphaInfo === 6);
    let rIdx = 0, gIdx = 1, bIdx = 2, aIdx = 3;
    if (isLittle32 && alphaFirst) { rIdx = 2; gIdx = 1; bIdx = 0; aIdx = 3; }
    else if (isLittle32 && !alphaFirst) { rIdx = 3; gIdx = 2; bIdx = 1; aIdx = 0; }
    else if (!isLittle32 && alphaFirst) { rIdx = 1; gIdx = 2; bIdx = 3; aIdx = 0; }

    let sinSum = 0, cosSum = 0, satSum = 0, briSum = 0, wSum = 0;
    for (let y = 0; y < h; y++) {
      const row = y * bpr;
      for (let x = 0; x < w; x++) {
        const off = row + x * 4;
        if (off + 3 >= bytes.length) continue;
        const a = skipAlpha ? 255 : bytes[off + aIdx];
        if (a < 128) continue;
        const r = bytes[off + rIdx] / 255;
        const g = bytes[off + gIdx] / 255;
        const b = bytes[off + bIdx] / 255;
        const hsb = rgbToHsb(r, g, b);
        if (hsb.s < 0.14 || hsb.b < 0.12) continue;
        // Favor saturated, mid-to-bright hues so accent pops cleanly on dark glass
        const weight = hsb.s * hsb.s * (0.35 + 0.65 * Math.min(1, hsb.b * 1.15));
        const rad = hsb.h * Math.PI * 2;
        sinSum += Math.sin(rad) * weight;
        cosSum += Math.cos(rad) * weight;
        satSum += hsb.s * weight;
        briSum += hsb.b * weight;
        wSum += weight;
      }
    }

    if (wSum <= 0.01) {
      debugLog("Waveform accent color: monochrome artwork -> vibrancy white");
      return null;
    }

    let hue = Math.atan2(sinSum, cosSum) / (Math.PI * 2);
    if (hue < 0) hue += 1;
    const avgSat = satSum / wSum;
    const avgBri = briSum / wSum;
    // Dynamic Island dark-glass boost: vibrant saturation + high luminance so bars never sink into dark glass
    const outSat = Math.min(0.88, Math.max(0.56, avgSat * 1.22));
    const outBri = Math.min(1.00, Math.max(0.88, avgBri * 1.25));

    const UIColor = safeClass("UIColor");
    if (!UIColor || !canCall(UIColor, "colorWithHue:saturation:brightness:alpha:")) return null;
    const col = safeCall(UIColor, "colorWithHue:saturation:brightness:alpha:", hue, outSat, outBri, 0.94);
    if (col) {
      debugLog("Waveform accent color: HSB(h=" + Math.round(hue * 360) + "deg, s=" + outSat.toFixed(2) + ", b=" + outBri.toFixed(2) + ")");
    }
    return col;
  }, null);
}

function applyWaveformBarColor(choice) {
  if (!eqBars.length) return;
  const colorMode = prefWaveformColorMode();
  const useAccent = (colorMode === "Artwork") && !!eqArtworkAccentColor;
  const waveColor = useAccent ? eqArtworkAccentColor : makeColor(choice || currentBlurChoice, "waveform");
  if (!waveColor) return;
  for (const bar of eqBars) {
    if (bar) safeCall(bar, "setBackgroundColor:", waveColor);
  }
}

// ---------------- Expressive 6-bar Equalizer (Live MRUWaveformView mirror + Asymmetric CAKeyframeAnimation) ----------------
function equalizerWidth() {
  return Math.ceil(UI.eqBarCount * UI.eqBarWidth + (UI.eqBarCount - 1) * UI.eqBarGap);
}

function stopEqMirrorTimer() {
  if (eqMirrorTimerStop) {
    safe("stopEqMirror", () => eqMirrorTimerStop());
    eqMirrorTimerStop = null;
  }
  eqMirrorView = null;
  eqMirrorSilentTicks = 0;
}

function stopEqFallbackTimer() {
  if (eqFallbackTimerStop) {
    safe("stopEqFallback", () => eqFallbackTimerStop());
    eqFallbackTimerStop = null;
  }
}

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

function scaleValueForPreset(rawScale, minScale, preset) {
  const amp = preset ? preset.ampScale : 1.0;
  const base = minScale * 0.92;
  const scaled = base + (rawScale - base) * amp;
  return Number(Math.min(1.0, Math.max(0.16, scaled)).toFixed(3));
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
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, UI.eqBaseHeight]);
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

// Priority 1 (Optional, strict read-only): Find an already-living visible MRUWaveformView (Dynamic Island) — ZERO alloc/init!
function readLiveMRUAmplitudes(wfView) {
  if (!wfView || eqMirrorDisabled) return null;
  try {
    if (safeCall(wfView, "isHidden")) return null;
    const alpha = safeCall(wfView, "alpha");
    if (typeof alpha === "number" && alpha <= 0.05) return null;
    const win = safeCall(wfView, "window");
    if (!win || safeCall(win, "isHidden")) return null;

    // 1a. Try read-only waveformData.amplitudes (or data.amplitudes)
    const wfData = canCall(wfView, "waveformData") ? safeCall(wfView, "waveformData") : null;
    if (wfData) {
      let rawAmps = null;
      if (canCall(wfData, "amplitudes")) rawAmps = safeCall(wfData, "amplitudes");
      else if (canCall(wfData, "data")) rawAmps = safeCall(wfData, "data");
      if (Array.isArray(rawAmps) && rawAmps.length >= 4) {
        let maxV = 0;
        const out = [];
        for (let i = 0; i < UI.eqBarCount; i++) {
          const idx = Math.min(rawAmps.length - 1, Math.floor((i * rawAmps.length) / UI.eqBarCount));
          const v = Math.min(1, Math.max(0, toSafeNumber(rawAmps[idx], 0)));
          if (v > maxV) maxV = v;
          out.push(v);
        }
        if (maxV > 0.025) return out;
      }
    }

    // 1b. Try read-only bar subview heights normalized to MRUWaveformView height
    const hostB = safeCall(wfView, "bounds");
    const hostH = (isValidRect(hostB) && hostB[3] > 6) ? hostB[3] : 0;
    const barList = (canCall(wfView, "bars") ? safeCall(wfView, "bars") : null) || safeCall(wfView, "subviews");
    if (hostH > 6 && Array.isArray(barList) && barList.length >= UI.eqBarCount) {
      let maxV = 0;
      const out = [];
      for (let i = 0; i < UI.eqBarCount; i++) {
        const b = barList[i];
        if (!b) { out.push(0); continue; }
        const layer = safeCall(b, "layer");
        const pres = (layer && canCall(layer, "presentationLayer")) ? safeCall(layer, "presentationLayer") : null;
        const rect = (pres && canCall(pres, "frame") ? safeCall(pres, "frame") : null) || safeCall(b, "frame");
        const h = (isValidRect(rect) && rect[3] > 0) ? rect[3] : 0;
        const v = Math.min(1, Math.max(0, h / hostH));
        if (v > maxV) maxV = v;
        out.push(v);
      }
      if (maxV > 0.12) return out;
    }
    return null;
  } catch (e) {
    eqMirrorDisabled = true;
    log("Waveform mirror disabled after read error (safe fallback): " + e);
    return null;
  }
}

function findLiveMRUWaveformView() {
  if (eqMirrorDisabled || typeof views !== "function") return null;
  if (!safeClass("MRUWaveformView")) return null;
  try {
    const list = views("MRUWaveformView");
    if (!Array.isArray(list) || !list.length) return null;
    for (const v of list) {
      const amps = readLiveMRUAmplitudes(v);
      if (amps) return { view: v, amps };
    }
  } catch (e) {
    eqMirrorDisabled = true;
    log("Waveform mirror scan disabled (safe fallback): " + e);
  }
  return null;
}

function applyMirroredAmplitudes(amps) {
  if (!eqBars.length || !Array.isArray(amps)) return;
  const preset = UI.eqStylePresets[prefWaveformStyle()] || UI.eqStylePresets["Balanced"];
  safe("eqMirrorApply", () => {
    const UIV = safeClass("UIView");
    const canUIAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canUIAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.eqMirrorAnimDuration);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
      if (canCall(UIV, "setAnimationCurve:")) {
        safeCall(UIV, "setAnimationCurve:", 2);
      }
    }
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      if (!bar) continue;
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const raw = spec.minScale + amps[i] * (spec.maxScale - spec.minScale);
      const s = scaleValueForPreset(raw, spec.minScale, preset);
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, UI.eqBaseHeight]);
      safeCall(bar, "setTransform:", [1, 0, 0, s, 0, 0]);
    }
    if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
    if (canUIAnim) safeCall(UIV, "commitAnimations");
  });
}

function stepEqMirror() {
  if (!active || !isWaveformAnimating || eqActiveMode !== "mirror" || !effectiveDisplayIsPlaying() || !isHomeScreenVisible()) {
    stopEqMirrorTimer();
    return;
  }
  const amps = readLiveMRUAmplitudes(eqMirrorView);
  if (amps) {
    eqMirrorSilentTicks = 0;
    applyMirroredAmplitudes(amps);
    return;
  }
  eqMirrorSilentTicks++;
  if (eqMirrorSilentTicks >= 5 || eqMirrorDisabled) {
    stopEqMirrorTimer();
    debugLog("Equalizer mode -> Procedural (Dynamic Island mirror inactive)");
    startProceduralEqualizer();
  }
}

function stepEqFallbackTimer() {
  if (!active || !isWaveformAnimating || eqActiveMode !== "timer" || !mediaState.hasTrack || !effectiveDisplayIsPlaying() || !isHomeScreenVisible()) {
    syncEqualizerState(false);
    return;
  }
  const preset = UI.eqStylePresets[prefWaveformStyle()] || UI.eqStylePresets["Balanced"];
  safe("eqFallbackTick", () => {
    eqFallbackPhaseStep++;
    const t = eqFallbackPhaseStep * UI.eqFallbackInterval;
    const UIV = safeClass("UIView");
    const canUIAnim = !!(UIV && canCall(UIV, "beginAnimations:context:") &&
      canCall(UIV, "setAnimationDuration:") && canCall(UIV, "commitAnimations"));
    if (canUIAnim) {
      safeCall(UIV, "beginAnimations:context:", null, null);
      safeCall(UIV, "setAnimationDuration:", UI.eqFallbackAnimDuration);
      if (canCall(UIV, "setAnimationBeginsFromCurrentState:")) {
        safeCall(UIV, "setAnimationBeginsFromCurrentState:", true);
      }
      if (canCall(UIV, "setAnimationCurve:")) {
        safeCall(UIV, "setAnimationCurve:", 0);
      }
    }
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      if (!bar) continue;
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const period = spec.basicDuration * 2 * preset.durMult;
      const wave = 0.5 + 0.5 * Math.sin(((t + spec.timeOffset) / period) * Math.PI * 2);
      const raw = spec.minScale + wave * (spec.maxScale - spec.minScale);
      const s = scaleValueForPreset(raw, spec.minScale, preset);
      const h = Number((UI.eqBaseHeight * s).toFixed(2));
      safeCall(bar, "setTransform:", [1, 0, 0, 1, 0, 0]);
      safeCall(bar, "setBounds:", [0, 0, UI.eqBarWidth, h]);
    }
    if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
    if (canUIAnim) safeCall(UIV, "commitAnimations");
  });
}

// Priority 2: Asymmetric Attack/Release Band-Profiled CAKeyframeAnimation (seamless start==end loops, 2.41..3.31s)
function applyBarKeyframeAnimation(bar, spec, barIndex, preset) {
  const layer = safeCall(bar, "layer");
  if (!layer || !canCall(layer, "addAnimation:forKey:")) return { ok: false, actualDur: NaN, durMismatch: false };

  return safe("eqKeyframe", () => {
    const CAKeyframe = safeClass("CAKeyframeAnimation");
    if (!CAKeyframe || !canCall(CAKeyframe, "animationWithKeyPath:")) return { ok: false, actualDur: NaN, durMismatch: false };
    const anim = safeCall(CAKeyframe, "animationWithKeyPath:", "transform.scale.y");
    if (!anim) return { ok: false, actualDur: NaN, durMismatch: false };

    const seedJitter = (((eqTrackSeed || 0) >>> (barIndex * 3)) % 30) / 100;
    const targetDur = Number((spec.kfDuration * preset.durMult).toFixed(2));
    const offset = Number(((spec.timeOffset + seedJitter) % targetDur).toFixed(2));
    const scaledValues = spec.values.map(v => scaleValueForPreset(v, spec.minScale, preset));
    // Guarantee exact seamless loop endpoint equality (start === end)
    scaledValues[scaledValues.length - 1] = scaledValues[0];

    const nsVals = makeNSNumberArray(scaledValues);
    const nsTimes = makeNSNumberArray(spec.times);
    if (!nsVals || !nsTimes) return { ok: false, actualDur: NaN, durMismatch: false };

    safeCall(anim, "setValues:", nsVals);
    safeCall(anim, "setKeyTimes:", nsTimes);
    safeCall(anim, "setDuration:", targetDur);
    safeCall(anim, "setRepeatCount:", 1e9);
    safeCall(anim, "setRemovedOnCompletion:", false);
    safeCall(anim, "setTimeOffset:", offset);
    safeCall(anim, "setCalculationMode:", "linear");

    // Verify real anim.duration readback (guards against 0.25s bridge default bug!)
    const actualDur = canCall(anim, "duration") ? toSafeNumber(safeCall(anim, "duration"), NaN) : targetDur;
    const durMismatch = !Number.isFinite(actualDur) || Math.abs(actualDur - targetDur) > 0.08;
    if (durMismatch) {
      return { ok: false, actualDur, durMismatch: true };
    }

    const CAMTF = safeClass("CAMediaTimingFunction");
    if (CAMTF) {
      const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
      if (ease) safeCall(anim, "setTimingFunction:", ease);
    }

    safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
    safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
    const attached = canCall(layer, "animationForKey:") ? !!safeCall(layer, "animationForKey:", EQ_ANIM_KEY) : true;
    return { ok: attached, actualDur, durMismatch: false };
  }, { ok: false, actualDur: NaN, durMismatch: false });
}

// Priority 3: Verified CABasicAnimation fallback (v0.4.10 balanced timing + actualDur check)
function applyBarBasicAnimation(bar, spec, barIndex, preset) {
  const layer = safeCall(bar, "layer");
  if (!layer || !canCall(layer, "addAnimation:forKey:")) return { ok: false, actualDur: NaN, durMismatch: false };

  return safe("eqBasic", () => {
    const CABasic = safeClass("CABasicAnimation");
    if (!CABasic || !canCall(CABasic, "animationWithKeyPath:")) return { ok: false, actualDur: NaN, durMismatch: false };
    const anim = safeCall(CABasic, "animationWithKeyPath:", "transform.scale.y");
    if (!anim) return { ok: false, actualDur: NaN, durMismatch: false };

    const seedJitter = (((eqTrackSeed || 0) >>> (barIndex * 3)) % 20) / 100;
    const targetDur = Number((spec.basicDuration * preset.durMult).toFixed(2));
    const offset = Number(((spec.timeOffset + seedJitter) % (targetDur * 2)).toFixed(2));
    const fromVal = scaleValueForPreset(spec.minScale, spec.minScale, preset);
    const toVal = scaleValueForPreset(spec.maxScale, spec.minScale, preset);

    safeCall(anim, "setFromValue:", makeNSNumber(fromVal));
    safeCall(anim, "setToValue:", makeNSNumber(toVal));
    safeCall(anim, "setDuration:", targetDur);
    safeCall(anim, "setAutoreverses:", true);
    safeCall(anim, "setRepeatCount:", 1e9);
    safeCall(anim, "setRemovedOnCompletion:", false);
    safeCall(anim, "setTimeOffset:", offset);

    const actualDur = canCall(anim, "duration") ? toSafeNumber(safeCall(anim, "duration"), NaN) : targetDur;
    const durMismatch = !Number.isFinite(actualDur) || Math.abs(actualDur - targetDur) > 0.08;
    if (durMismatch) {
      return { ok: false, actualDur, durMismatch: true };
    }

    const CAMTF = safeClass("CAMediaTimingFunction");
    if (CAMTF) {
      const ease = safeCall(CAMTF, "functionWithName:", "easeInEaseOut");
      if (ease) safeCall(anim, "setTimingFunction:", ease);
    }

    safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
    safeCall(layer, "addAnimation:forKey:", anim, EQ_ANIM_KEY);
    const attached = canCall(layer, "animationForKey:") ? !!safeCall(layer, "animationForKey:", EQ_ANIM_KEY) : true;
    return { ok: attached, actualDur, durMismatch: false };
  }, { ok: false, actualDur: NaN, durMismatch: false });
}

// Read-only non-destructive probe for native MediaControls waveform classes & existing views.
// STRICTLY NO alloc/init, NO dlopen, NO mutating calls — diagnostics log only.
function probeNativeWaveformReadOnlyOnce() {
  if (nativeWaveformProbed) return;
  nativeWaveformProbed = true;
  safe("probeNativeWaveformRO", () => {
    const targetClasses = ["MRUWaveformController", "MRUWaveformDataSource", "MRUWaveformView"];
    const singletonSels = ["sharedInstance", "sharedController", "sharedDataSource", "defaultDataSource", "currentController"];
    const foundClasses = [];
    const foundSingletons = [];

    for (const cname of targetClasses) {
      const K = safeClass(cname);
      if (!K) continue;
      foundClasses.push(cname);
      const hits = singletonSels.filter(s => canCall(K, s));
      if (hits.length) foundSingletons.push(cname + "[" + hits.join(",") + "]");
    }

    let existingViewCount = 0;
    if (foundClasses.includes("MRUWaveformView") && typeof views === "function") {
      try {
        const list = views("MRUWaveformView");
        if (Array.isArray(list)) existingViewCount = list.length;
      } catch (e) {}
    }

    debugLog("Waveform probe (read-only): classes=[" + (foundClasses.length ? foundClasses.join(",") : "none") + "]" +
      " singletons=[" + (foundSingletons.length ? foundSingletons.join(",") : "none") + "]" +
      " existingMRUWaveformViews=" + existingViewCount);
  });
}

function startProceduralEqualizer() {
  stopEqMirrorTimer();
  stopEqFallbackTimer();
  const styleName = prefWaveformStyle();
  const colorMode = prefWaveformColorMode();
  const preset = UI.eqStylePresets[styleName] || UI.eqStylePresets["Balanced"];
  eqAppliedStyle = styleName;

  // Try Priority 2: Asymmetric Attack/Release CAKeyframeAnimation
  let kfOkCount = 0;
  let kfMismatch = false;
  const kfActualDurs = [];
  safe("eqStartKeyframe", () => {
    setEqBarsScale(UI.eqPlayingRestScaleY, UI.eqAlphaPlaying, false);
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const res = bar ? applyBarKeyframeAnimation(bar, spec, i, preset) : { ok: false, actualDur: NaN, durMismatch: false };
      if (res.durMismatch) kfMismatch = true;
      if (res.ok) kfOkCount++;
      kfActualDurs.push(Number.isFinite(res.actualDur) ? (res.actualDur.toFixed(2) + "s") : "NaN");
    }
    if (eqContainer) safeCall(eqContainer, "setAlpha:", UI.eqAlphaPlaying);
  });

  if (!kfMismatch && kfOkCount === eqBars.length) {
    eqActiveMode = "keyframe";
    debugLog("Equalizer active: mode=CAKeyframeAnimation style=" + styleName + " color=" + colorMode +
      " actualDur=[" + kfActualDurs.join(",") + "]");
    return;
  }

  // Try Priority 3: Verified CABasicAnimation fallback (v0.4.10 balance)
  let basicOkCount = 0;
  let basicMismatch = false;
  const basicActualDurs = [];
  safe("eqStartBasic", () => {
    for (let i = 0; i < eqBars.length; i++) {
      const bar = eqBars[i];
      const spec = UI.eqBarsSpec[i] || UI.eqBarsSpec[0];
      const res = bar ? applyBarBasicAnimation(bar, spec, i, preset) : { ok: false, actualDur: NaN, durMismatch: false };
      if (res.durMismatch) basicMismatch = true;
      if (res.ok) basicOkCount++;
      basicActualDurs.push(Number.isFinite(res.actualDur) ? (res.actualDur.toFixed(2) + "s") : "NaN");
    }
  });

  if (!basicMismatch && basicOkCount === eqBars.length) {
    eqActiveMode = "basic";
    debugLog("Equalizer active: mode=CABasicAnimation style=" + styleName + " color=" + colorMode +
      " actualDur=[" + basicActualDurs.join(",") + "] (kfFallback=" + (kfMismatch ? "durMismatch" : "unavailable") + ")");
    return;
  }

  // Final fallback: 0.26s UIViewTimer
  safe("eqClearForFallback", () => {
    for (const bar of eqBars) {
      if (!bar) continue;
      const layer = safeCall(bar, "layer");
      if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
    }
  });
  eqActiveMode = "timer";
  eqFallbackPhaseStep = 0;
  stepEqFallbackTimer();
  eqFallbackTimerStop = every(UI.eqFallbackInterval, () => stepEqFallbackTimer());
  debugLog("Equalizer active: mode=UIViewTimer style=" + styleName + " color=" + colorMode +
    " actualDur=[" + UI.eqFallbackInterval + "s/" + UI.eqFallbackAnimDuration + "s]");
}

function syncEqualizerState(shouldAnimate) {
  if (!eqContainer || !eqBars.length) return;
  const want = !!shouldAnimate;

  // Strict no-reset guard: if already animating while playing & visible, NEVER touch waveform views or animations!
  if (want === isWaveformAnimating) return;

  if (want) {
    isWaveformAnimating = true;
    applyWaveformBarColor(currentBlurChoice);

    // Priority 1: Optional read-only mirroring from already-living visible MRUWaveformView (Dynamic Island)
    const liveMirror = findLiveMRUWaveformView();
    if (liveMirror && liveMirror.view && liveMirror.amps) {
      stopEqFallbackTimer();
      stopEqMirrorTimer();
      safe("eqClearForMirror", () => {
        for (const bar of eqBars) {
          if (!bar) continue;
          const layer = safeCall(bar, "layer");
          if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
        }
      });
      eqActiveMode = "mirror";
      eqMirrorView = liveMirror.view;
      eqMirrorSilentTicks = 0;
      eqAppliedStyle = prefWaveformStyle();
      applyMirroredAmplitudes(liveMirror.amps);
      eqMirrorTimerStop = every(UI.eqMirrorInterval, () => stepEqMirror());
      debugLog("Equalizer active: mode=LiveMirror(MRUWaveformView) style=" + eqAppliedStyle + " color=" + prefWaveformColorMode());
      return;
    }

    // Priority 2/3: Asymmetric CAKeyframeAnimation -> CABasicAnimation -> UIViewTimer
    startProceduralEqualizer();
  } else {
    isWaveformAnimating = false;
    eqActiveMode = "idle";
    stopEqMirrorTimer();
    stopEqFallbackTimer();
    safe("eqStop", () => {
      for (const bar of eqBars) {
        if (!bar) continue;
        const layer = safeCall(bar, "layer");
        if (layer) safeCall(layer, "removeAnimationForKey:", EQ_ANIM_KEY);
      }
      // Smoothly collapse to ~3.4pt resting dots (scale.y = 0.16) when paused/hidden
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
// while holding a read-only reference to SBIconScrollView for icon-page scroll-offset checks.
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
        clearSeekPlayStateHold();
        isScrubbing = false;
        setProgressBarExpanded(false, true);
        renderMediaState(null);
        syncProgressTimerState();
      }
      if (state === 1) {
        debugLog("[SEEK] Ignored scrub: no active track or duration=0");
      }
      return;
    }

    if (state === 1) { // UIGestureRecognizerStateBegan (fires immediately on touch-down)
      markUserInteractiveWake();
      beginSeekPlayStateHold();
      isScrubbing = true;
      stopProgressTimer();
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
      // Optimistically hold elapsed position & preSeekIsPlaying before collapsing bar (zero snap-back/icon flicker)
      mediaState.elapsedBase = targetSec;
      mediaState.timestampSec = Date.now() / 1000;
      scrubHoldUntilMs = Date.now() + 1400;
      renderScrubPreview(scrubRatio);
      extendSeekPlayStateHold(UI.seekPlayHoldGraceSec);
      isScrubbing = false;
      setProgressBarExpanded(false, true);
      seekToPlaybackPosition(targetSec);
      syncProgressTimerState();
    } else if (state === 4 || state === 5) { // Cancelled / Failed
      if (isScrubbing) {
        clearSeekPlayStateHold();
        isScrubbing = false;
        setProgressBarExpanded(false, true);
        renderMediaState(null);
        syncProgressTimerState();
      }
    }
  });
}

function handleScrubTap(gesture) {
  safe("handleScrubTap", () => {
    if (!active || !gesture || isScrubbing) return;
    markUserInteractiveWake();
    if (!mediaState.hasTrack || !(mediaState.duration > 0)) {
      debugLog("[SEEK] Ignored tap: no active track or duration=0");
      return;
    }
    const r = scrubRatioFromGesture(gesture);
    if (r === null) return;
    scrubRatio = r;
    const targetSec = Math.min(mediaState.duration, Math.max(0, r * mediaState.duration));
    mediaState.elapsedBase = targetSec;
    mediaState.timestampSec = Date.now() / 1000;
    scrubHoldUntilMs = Date.now() + 1400;
    beginSeekPlayStateHold();
    extendSeekPlayStateHold(UI.seekPlayHoldGraceSec);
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

// ---------------- HNPMarqueeLabel (Flicker-Free CAKeyframeAnimation + Fixed Edge-Fade Mask) ----------------
function withDisabledCAActions(fn) {
  const CAT = safeClass("CATransaction");
  const hasCAT = !!(CAT && canCall(CAT, "begin") && canCall(CAT, "setDisableActions:") && canCall(CAT, "commit"));
  if (hasCAT) {
    safeCall(CAT, "begin");
    safeCall(CAT, "setDisableActions:", true);
  }
  try {
    return fn();
  } finally {
    if (hasCAT) safeCall(CAT, "commit");
  }
}

function createMarqueeLabel(font, height, initialText) {
  const UIColor = safeClass("UIColor");
  const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
  const leftPad = Math.min(UI.marqueeLeftPad, Math.max(0, UI.artworkGap - 4));
  const container = safeAllocInit("UIView", "initWithFrame:", [0, 0, 200 + leftPad, height]);
  const track = safeAllocInit("UIView", "initWithFrame:", [0, 0, 200 + leftPad, height]);
  const l1 = safeAllocInit("UILabel", "initWithFrame:", [leftPad, 0, 200, height]);
  const l2 = safeAllocInit("UILabel", "initWithFrame:", [leftPad, 0, 200, height]);
  if (!container || !track || !l1 || !l2) return null;

  safeCall(container, "setClipsToBounds:", true);
  safeCall(container, "setUserInteractionEnabled:", false);
  if (clearColor) safeCall(container, "setBackgroundColor:", clearColor);
  const cLayer = safeCall(container, "layer");
  if (cLayer) safeCall(cLayer, "setMasksToBounds:", true);
  if (canCall(container, "setContentCompressionResistancePriority:forAxis:")) {
    safeCall(container, "setContentCompressionResistancePriority:forAxis:", 250, 0); // Horizontal: yield to artwork & equalizer
    safeCall(container, "setContentCompressionResistancePriority:forAxis:", 750, 1);
  }

  safeCall(track, "setClipsToBounds:", false);
  safeCall(track, "setUserInteractionEnabled:", false);
  if (clearColor) safeCall(track, "setBackgroundColor:", clearColor);
  safeCall(container, "addSubview:", track);

  const text = initialText || "";
  for (const lbl of [l1, l2]) {
    safeCall(lbl, "setText:", text);
    safeCall(lbl, "setNumberOfLines:", 1);
    safeCall(lbl, "setTextAlignment:", 0);
    safeCall(lbl, "setLineBreakMode:", 4);
    safeCall(lbl, "setUserInteractionEnabled:", false);
    if (font) safeCall(lbl, "setFont:", font);
    safeCall(track, "addSubview:", lbl);
  }
  safeCall(l2, "setHidden:", true);

  return {
    container,
    track,
    label1: l1,
    label2: l2,
    maskLayer: null,
    maskActive: false,
    maskWidth: 0,
    leftPad,
    text,
    height,
    visibleWidth: 0,
    containerWidth: 0,
    lastContainerRect: null,
    textWidth: 0,
    distance: 0,
    isOverflowing: false,
    isRunning: false
  };
}

// Single fixed gradient mask: [0..leftPad] fades 0->1, [leftPad..containerW-rightFade] is 100% opaque,
// [containerW-rightFade..containerW] fades 1->0. Because resting label1 starts at x=leftPad,
// leading text is 100% opaque at rest AND fades naturally on scroll without EVER toggling layer.mask!
function syncMarqueeFixedMask(m, enabled) {
  if (!m || !m.container) return;
  const want = !!(enabled && m.containerWidth > 0);
  if (want === m.maskActive && (!want || Math.abs(m.maskWidth - m.containerWidth) < 0.5)) return;
  safe("marqueeMask", () => {
    const cLayer = safeCall(m.container, "layer");
    if (!cLayer) return;
    withDisabledCAActions(() => {
      if (!want) {
        safeCall(cLayer, "setMask:", null);
        m.maskActive = false;
        m.maskWidth = m.containerWidth;
        return;
      }
      const UIColor = safeClass("UIColor");
      const CAGradient = safeClass("CAGradientLayer");
      if (!UIColor || !CAGradient) return;
      const solid = safeCall(UIColor, "whiteColor");
      const clear = safeCall(UIColor, "clearColor");
      const cgSolid = solid ? safeCall(solid, "CGColor") : null;
      const cgClear = clear ? safeCall(clear, "CGColor") : null;
      if (!cgSolid || !cgClear || typeof cgSolid === "number" || typeof cgClear === "number") return;

      if (!m.maskLayer) {
        m.maskLayer = safeCall(CAGradient, "layer");
        if (!m.maskLayer) return;
        safeCall(m.maskLayer, "setStartPoint:", [0.0, 0.5]);
        safeCall(m.maskLayer, "setEndPoint:", [1.0, 0.5]);
      }
      const cW = Math.max(1, m.containerWidth);
      const leftStop = Number(Math.min(0.20, Math.max(0.01, m.leftPad / cW)).toFixed(4));
      const rightFade = Math.min(0.22, Math.max(0.05, UI.marqueeFadeWidth / cW));
      const rightStop = Number(Math.max(leftStop + 0.05, 1.0 - rightFade).toFixed(4));

      safeCall(m.maskLayer, "setFrame:", [0, 0, cW, m.height]);
      safeCall(m.maskLayer, "setColors:", [cgClear, cgSolid, cgSolid, cgClear]);
      safeCall(m.maskLayer, "setLocations:", [0.0, leftStop, rightStop, 1.0]);
      safeCall(cLayer, "setMask:", m.maskLayer);
      m.maskActive = true;
      m.maskWidth = m.containerWidth;
    });
  });
}

function measureMarqueeWidth(m) {
  if (!m || !m.label1 || !m.text) return 0;
  return safe("marqueeMeasure", () => {
    if (canCall(m.label1, "sizeThatFits:")) {
      const sz = safeCall(m.label1, "sizeThatFits:", [10000, m.height]);
      if (Array.isArray(sz) && sz.length >= 2 && Number.isFinite(sz[0]) && sz[0] >= 0) {
        return Math.ceil(sz[0]);
      }
    }
    if (canCall(m.label1, "intrinsicContentSize")) {
      const sz = safeCall(m.label1, "intrinsicContentSize");
      if (Array.isArray(sz) && sz.length >= 2 && Number.isFinite(sz[0]) && sz[0] >= 0) {
        return Math.ceil(sz[0]);
      }
    }
    return 0;
  }, 0);
}

function stopMarquee(m) {
  if (!m || !m.track) return;
  if (!m.isRunning) {
    const tLayer = safeCall(m.track, "layer");
    if (!tLayer || !canCall(tLayer, "animationForKey:") || !safeCall(tLayer, "animationForKey:", MARQUEE_ANIM_KEY)) {
      return;
    }
  }
  m.isRunning = false;
  safe("marqueeStop", () => {
    // Wrap removal + transform reset in CATransaction(disableActions=true) and NEVER touch layer.mask -> zero flicker!
    withDisabledCAActions(() => {
      const tLayer = safeCall(m.track, "layer");
      if (tLayer && canCall(tLayer, "removeAnimationForKey:")) {
        safeCall(tLayer, "removeAnimationForKey:", MARQUEE_ANIM_KEY);
      }
      safeCall(m.track, "setTransform:", [1, 0, 0, 1, 0, 0]);
    });
  });
}

function startMarquee(m) {
  if (!m || !m.track || !m.isOverflowing || !(m.distance > 0) || !active || !isHomeScreenVisible()) return;
  if (m.isRunning) return;

  safe("marqueeStart", () => {
    const tLayer = safeCall(m.track, "layer");
    const CAKeyframe = safeClass("CAKeyframeAnimation");
    if (!tLayer || !CAKeyframe || !canCall(tLayer, "addAnimation:forKey:") || !canCall(CAKeyframe, "animationWithKeyPath:")) {
      return;
    }

    const dist = m.distance; // exact integer: Math.ceil(textWidth) + UI.marqueeGap
    const scrollDur = Math.max(0.8, dist / UI.marqueeSpeed);
    const totalDur = Number((UI.marqueePauseDuration + scrollDur).toFixed(3));
    const pauseRatio = Number((UI.marqueePauseDuration / totalDur).toFixed(4));

    const anim = safeCall(CAKeyframe, "animationWithKeyPath:", "transform.translation.x");
    if (!anim) return;

    const nsVals = makeNSNumberArray([0, 0, -dist]);
    const nsTimes = makeNSNumberArray([0.0, pauseRatio, 1.0]);
    if (!nsVals || !nsTimes) return;

    safeCall(anim, "setValues:", nsVals);
    safeCall(anim, "setKeyTimes:", nsTimes);
    safeCall(anim, "setDuration:", totalDur);
    safeCall(anim, "setRepeatCount:", 1e9);
    safeCall(anim, "setRemovedOnCompletion:", false);
    safeCall(anim, "setCalculationMode:", "linear");

    const CAMTF = safeClass("CAMediaTimingFunction");
    if (CAMTF) {
      const linear = safeCall(CAMTF, "functionWithName:", "linear");
      if (linear && canCall(anim, "setTimingFunctions:")) {
        safeCall(anim, "setTimingFunctions:", [linear, linear]);
      } else if (linear) {
        safeCall(anim, "setTimingFunction:", linear);
      }
    }

    const actualDur = canCall(anim, "duration") ? toSafeNumber(safeCall(anim, "duration"), NaN) : totalDur;
    if (!Number.isFinite(actualDur) || Math.abs(actualDur - totalDur) > 0.15) return;

    withDisabledCAActions(() => {
      safeCall(m.track, "setTransform:", [1, 0, 0, 1, 0, 0]);
      safeCall(tLayer, "removeAnimationForKey:", MARQUEE_ANIM_KEY);
      safeCall(tLayer, "addAnimation:forKey:", anim, MARQUEE_ANIM_KEY);
    });
    m.isRunning = true;
  });
}

function updateMarqueeLayout(m, forceRestart) {
  if (!m || !m.container) return;
  safe("marqueeLayout", () => {
    stopMarquee(m);
    const measured = measureMarqueeWidth(m);
    m.textWidth = measured;
    m.isOverflowing = !!(m.text && m.visibleWidth > 0 && measured > m.visibleWidth + 0.5);

    withDisabledCAActions(() => {
      const lp = m.leftPad;
      if (!m.isOverflowing) {
        const w = Math.max(0, m.visibleWidth);
        m.distance = 0;
        safeCall(m.label1, "setLineBreakMode:", 4);
        safeCall(m.label1, "setFrame:", [lp, 0, w, m.height]);
        safeCall(m.label2, "setHidden:", true);
        safeCall(m.track, "setFrame:", [0, 0, m.containerWidth, m.height]);
      } else {
        // Exact integer pixel alignment so x=-distance matches x=0 with zero 1-frame jump
        const labelW = Math.ceil(Math.max(measured, m.visibleWidth + 1));
        const dist = labelW + UI.marqueeGap;
        m.distance = dist;
        safeCall(m.label1, "setLineBreakMode:", 2); // Clip (no ellipsis)
        safeCall(m.label2, "setLineBreakMode:", 2);
        safeCall(m.label1, "setFrame:", [lp, 0, labelW, m.height]);
        safeCall(m.label2, "setFrame:", [lp + dist, 0, labelW, m.height]);
        safeCall(m.label2, "setHidden:", false);
        safeCall(m.track, "setFrame:", [0, 0, lp + dist + labelW, m.height]);
      }
    });

    syncMarqueeFixedMask(m, m.isOverflowing);
    if (m.isOverflowing && forceRestart && isHomeScreenVisible()) {
      startMarquee(m);
    }
  });
}

function layoutMarqueeFrame(m, rect) {
  if (!m || !m.container) return;
  const lp = m.leftPad;
  const visW = Math.max(0, rect[2]);
  const cRect = [rect[0] - lp, rect[1], visW + lp, rect[3]];
  const rectChanged = !sameRect(cRect, m.lastContainerRect);
  const widthChanged = Math.abs(visW - m.visibleWidth) > 0.5;

  if (rectChanged) {
    withDisabledCAActions(() => {
      safeCall(m.container, "setFrame:", cRect);
    });
    m.lastContainerRect = cRect;
  }
  if (!widthChanged) return;

  m.visibleWidth = visW;
  m.containerWidth = visW + lp;
  updateMarqueeLayout(m, true);
}

function setMarqueeText(m, text) {
  if (!m || !m.label1 || !m.label2) return;
  const next = text || "";
  // Strict same-text guard: never reset labels, layout, mask, or running animation when text is unchanged
  if (next === m.text) return;
  m.text = next;
  safeCall(m.label1, "setText:", next);
  safeCall(m.label2, "setText:", next);
  updateMarqueeLayout(m, true);
}

function applyMarqueeStyle(m, color, useShadow) {
  if (!m) return;
  for (const lbl of [m.label1, m.label2]) {
    if (!lbl) continue;
    if (color) safeCall(lbl, "setTextColor:", color);
    applyMicroTextShadow(lbl, useShadow);
  }
}

function syncMarqueeState(shouldRun) {
  const allow = !!(shouldRun && active);
  for (const m of [titleMarquee, artistMarquee]) {
    if (!m) continue;
    if (allow && m.isOverflowing) {
      startMarquee(m);
    } else {
      stopMarquee(m);
    }
  }
}

function layoutCardSubviews(w, h) {
  lastCardHeight = h;
  const padX = UI.padX;
  const delta = h - UI.defaultHeight;
  const topY = Math.max(10, Math.round(UI.padTop + delta * 0.18));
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
  if (artworkButton) {
    safeCall(artworkButton, "setFrame:", [padX, topY, artSize, artSize]);
  }

  const eqW = equalizerWidth();
  const textX = padX + artSize + UI.artworkGap;
  const textW = Math.max(80, w - textX - padX - eqW - 12);
  const blockH = UI.titleHeight + UI.titleArtistGap + UI.artistHeight;
  const titleY = topY + Math.round((artSize - blockH) / 2);

  if (titleMarquee) layoutMarqueeFrame(titleMarquee, [textX, titleY, textW, UI.titleHeight]);
  if (artistMarquee) layoutMarqueeFrame(artistMarquee, [textX, Math.round(titleY + UI.titleHeight + UI.titleArtistGap), textW, UI.artistHeight]);
  if (eqContainer) {
    safeCall(eqContainer, "setFrame:", [
      w - padX - eqW,
      topY + Math.round((artSize - UI.eqHeight) / 2),
      eqW,
      UI.eqHeight
    ]);
  }

  // ---- Row 2: Compact Elapsed + Interactive Vibrancy Progress Bar (30pt hit target) + Compact Remaining ----
  const topGap = Math.max(8, Math.round(UI.topToMidGap + delta * 0.28));
  const progRowY = topY + artSize + topGap;
  const eW = UI.elapsedLabelWidth;
  const rW = UI.remainingLabelWidth;
  const trackX = padX + eW + UI.timeBarGap;
  const trackW = Math.max(60, w - padX * 2 - eW - rW - UI.timeBarGap * 2);
  const trackH = isScrubbing ? UI.progressScrubHeight : UI.progressHeight;
  const trackCenterY = progRowY + UI.timeLabelHeight / 2;
  lastTrackWidth = trackW;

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
  const scrimColor = makeColor(choice, "scrim");

  if (scrimView && scrimColor) safeCall(scrimView, "setBackgroundColor:", scrimColor);
  if (ambientArtView) {
    const ambAlpha = isLightStyle(choice) ? 0.08 : UI.ambientArtworkAlpha;
    safeCall(ambientArtView, "setAlpha:", ambAlpha);
  }
  const useTextShadow = !isLightStyle(choice);
  applyMarqueeStyle(titleMarquee, titleColor, useTextShadow);
  applyMarqueeStyle(artistMarquee, artistColor, useTextShadow);
  if (elapsedLabel && timeColor) safeCall(elapsedLabel, "setTextColor:", timeColor);
  if (remainingLabel && timeColor) safeCall(remainingLabel, "setTextColor:", timeColor);
  applyMicroTextShadow(elapsedLabel, useTextShadow);
  applyMicroTextShadow(remainingLabel, useTextShadow);
  if (progressTrack && trackColor) safeCall(progressTrack, "setBackgroundColor:", trackColor);
  const activeFillColor = isScrubbing ? makeColor(choice, "fillScrub") : fillColor;
  if (progressFill && activeFillColor) safeCall(progressFill, "setBackgroundColor:", activeFillColor);
  if (artworkView && artBg) safeCall(artworkView, "setBackgroundColor:", artBg);
  if (artworkView && artIconTint) safeCall(artworkView, "setTintColor:", artIconTint);
  applyWaveformBarColor(choice);

  applyTransportButtonAppearance(prevButton, "backward.fill", UI.sideIconSize, "⏮", choice);
  const displayPlaying = effectiveDisplayIsPlaying();
  applyTransportButtonAppearance(
    toggleButton,
    displayPlaying ? "pause.fill" : "play.fill",
    UI.playPauseIconSize,
    displayPlaying ? "⏸" : "▶",
    choice
  );
  applyTransportButtonAppearance(nextButton, "forward.fill", UI.sideIconSize, "⏭", choice);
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
  //    plus a transparent front UIButton overlay for guaranteed tap hit-testing (identical to transport buttons)
  const artShadow = safeAllocInit("UIView", "initWithFrame:", [UI.padX, UI.padTop, UI.artworkSize, UI.artworkSize]);
  const art = safeAllocInit("UIImageView", "initWithFrame:", [0, 0, UI.artworkSize, UI.artworkSize]);
  let artBtn = null;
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

    const UIBtnCls = safeClass("UIButton");
    if (UIBtnCls) {
      artBtn = safeCall(UIBtnCls, "buttonWithType:", 0) ||
        safeAllocInit("UIButton", "initWithFrame:", [UI.padX, UI.padTop, UI.artworkSize, UI.artworkSize]);
      if (artBtn) {
        safeCall(artBtn, "setFrame:", [UI.padX, UI.padTop, UI.artworkSize, UI.artworkSize]);
        safeCall(artBtn, "setTag:", BTN_ARTWORK_TAG);
        safeCall(artBtn, "setUserInteractionEnabled:", true);
        if (clearColor) safeCall(artBtn, "setBackgroundColor:", clearColor);
        const tapTarget = ensureActionTarget();
        if (tapTarget) {
          safeCall(artBtn, "addTarget:action:forControlEvents:", tapTarget, "hnp_artDown:", 1);      // TouchDown
          safeCall(artBtn, "addTarget:action:forControlEvents:", tapTarget, "hnp_artworkTap:", 64);  // TouchUpInside
          safeCall(artBtn, "addTarget:action:forControlEvents:", tapTarget, "hnp_artCancel:", 384);  // TouchUpOutside | TouchCancel
        } else {
          safeCall(artBtn, "addTarget:action:forControlEvents:", artBtn, "isHidden", 64);
        }
        safeCall(body, "addSubview:", artBtn);
      }
    }
  }

  // 3. Title (SF Pro Semibold, alpha 0.92) & Artist (SF Pro Regular, alpha 0.58) with HNPMarqueeLabel
  const initTitle = hasStandbyTrack() ? (standbyCache.title || "Not Playing") : "Not Playing";
  const initArtist = hasStandbyTrack() ? (standbyCache.artist || "") : "";
  const tMarq = createMarqueeLabel(makeFont(UI.titleFontSize, UI.titleFontWeight, false), UI.titleHeight, initTitle);
  if (tMarq && tMarq.container) {
    safeCall(body, "addSubview:", tMarq.container);
  }

  const aMarq = createMarqueeLabel(makeFont(UI.artistFontSize, UI.artistFontWeight, false), UI.artistHeight, initArtist);
  if (aMarq && aMarq.container) {
    safeCall(body, "addSubview:", aMarq.container);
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
    if (clearColor) safeCall(btn, "setBackgroundColor:", clearColor);
    if (canCall(btn, "setAdjustsImageWhenHighlighted:")) {
      safeCall(btn, "setAdjustsImageWhenHighlighted:", false);
    }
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
  artworkButton = artBtn;
  titleMarquee = tMarq;
  artistMarquee = aMarq;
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
  wireJiggleBlockGesture(card);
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
    const titleText = mediaState.hasTrack
      ? (mediaState.title || standbyCache.title || "Not Playing")
      : (mediaState.isStandby ? (standbyCache.title || "Not Playing") : "Not Playing");
    const artistText = mediaState.hasTrack
      ? (mediaState.artist || "")
      : (mediaState.isStandby ? (standbyCache.artist || "") : "");

    if (titleMarquee && titleText !== lastRenderedTitle) {
      setMarqueeText(titleMarquee, titleText);
      lastRenderedTitle = titleText;
    }
    if (artistMarquee && artistText !== lastRenderedArtist) {
      setMarqueeText(artistMarquee, artistText);
      lastRenderedArtist = artistText;
    }

    const displayPlaying = effectiveDisplayIsPlaying();
    if (lastRenderedPlaying !== displayPlaying) {
      lastRenderedPlaying = displayPlaying;
      applyTransportButtonAppearance(
        toggleButton,
        displayPlaying ? "pause.fill" : "play.fill",
        UI.playPauseIconSize,
        displayPlaying ? "⏸" : "▶",
        currentBlurChoice
      );
    }

    if (artworkView && mediaState.artworkKey !== lastRenderedArtworkKey) {
      lastRenderedArtworkKey = mediaState.artworkKey;
      let appliedImg = null;
      let ambientImg = null;
      const useCachedMem = !!(mediaState.artworkKey && mediaState.artworkKey === standbyCache.artKey && standbyCache.appliedImg);
      if (useCachedMem) {
        appliedImg = standbyCache.appliedImg;
        ambientImg = standbyCache.ambientImg || appliedImg;
      } else {
        const srcData = artData || ((mediaState.isStandby || mediaState.artworkKey === standbyCache.artKey) ? standbyCache.artData : null);
        if (srcData) {
          const UIImage = safeClass("UIImage");
          const full = UIImage ? safeCall(UIImage, "imageWithData:", srcData) : null;
          if (full) {
            appliedImg = (canCall(full, "imageByPreparingThumbnailOfSize:") &&
              safeCall(full, "imageByPreparingThumbnailOfSize:", [UI.artworkThumbPx, UI.artworkThumbPx])) || full;
            // Tiny 24x24 thumbnail bilinearly stretched behind ultra-thin blur for soft ambient glass tint
            ambientImg = (canCall(full, "imageByPreparingThumbnailOfSize:") &&
              safeCall(full, "imageByPreparingThumbnailOfSize:", [UI.ambientThumbPx, UI.ambientThumbPx])) || appliedImg;
          }
        }
      }
      if (appliedImg) {
        safeCall(artworkView, "setContentMode:", 2); // ScaleAspectFill
        safeCall(artworkView, "setImage:", appliedImg);
        if (ambientArtView) safeCall(ambientArtView, "setImage:", ambientImg);
        if (mediaState.artworkKey !== eqArtworkAccentKey) {
          eqArtworkAccentKey = mediaState.artworkKey;
          eqArtworkAccentColor = (useCachedMem && standbyCache.accentColor)
            ? standbyCache.accentColor
            : extractArtworkAccentColor(ambientImg || appliedImg);
          applyWaveformBarColor(currentBlurChoice);
        }
        if (mediaState.artworkKey && mediaState.artworkKey === standbyCache.artKey) {
          standbyCache.appliedImg = appliedImg;
          standbyCache.ambientImg = ambientImg;
          standbyCache.accentColor = eqArtworkAccentColor;
        }
      } else {
        safeCall(artworkView, "setContentMode:", 4); // Center
        const placeholderImg = makeSymbolImage("music.note", UI.placeholderSymbolSize, 5);
        safeCall(artworkView, "setImage:", placeholderImg);
        if (ambientArtView) safeCall(ambientArtView, "setImage:", null);
        if (eqArtworkAccentColor || eqArtworkAccentKey) {
          eqArtworkAccentKey = "";
          eqArtworkAccentColor = null;
          applyWaveformBarColor(currentBlurChoice);
        }
      }
    }

    renderProgressOnly();
  });
}

// ---------------- Attach / Update / Remove ----------------
function clearLayerAnimations(view) {
  if (!view) return;
  const layer = safeCall(view, "layer");
  if (layer && canCall(layer, "removeAllAnimations")) {
    safeCall(layer, "removeAllAnimations");
  }
}

function detach(reason) {
  safe("detach", () => {
    stopActiveSeek("detach");
    stopHeartbeatTimer();
    stopProgressTimer();
    syncEqualizerState(false);
    syncMarqueeState(false);
    stopEqMirrorTimer();
    stopEqFallbackTimer();
    unregisterObservers();
    unregisterDarwinObservers();

    // Release gesture recognizers & button target-action links cleanly
    if (cardView && jiggleBlockGesture && canCall(cardView, "removeGestureRecognizer:")) {
      safeCall(cardView, "removeGestureRecognizer:", jiggleBlockGesture);
    }
    if (prevButton && prevLongPressGesture && canCall(prevButton, "removeGestureRecognizer:")) {
      safeCall(prevButton, "removeGestureRecognizer:", prevLongPressGesture);
    }
    if (nextButton && nextLongPressGesture && canCall(nextButton, "removeGestureRecognizer:")) {
      safeCall(nextButton, "removeGestureRecognizer:", nextLongPressGesture);
    }
    if (progressHitView) {
      if (scrubPressGesture && canCall(progressHitView, "removeGestureRecognizer:")) {
        safeCall(progressHitView, "removeGestureRecognizer:", scrubPressGesture);
      }
      if (scrubTapGesture && canCall(progressHitView, "removeGestureRecognizer:")) {
        safeCall(progressHitView, "removeGestureRecognizer:", scrubTapGesture);
      }
    }
    for (const btn of [artworkButton, prevButton, toggleButton, nextButton]) {
      if (!btn) continue;
      clearLayerAnimations(btn);
      if (canCall(btn, "removeTarget:action:forControlEvents:")) {
        safeCall(btn, "removeTarget:action:forControlEvents:", null, null, 0xFFFFFFFF);
      }
    }
    for (const bar of eqBars) clearLayerAnimations(bar);
    if (titleMarquee) clearLayerAnimations(titleMarquee.track);
    if (artistMarquee) clearLayerAnimations(artistMarquee.track);
    clearLayerAnimations(artworkShadowView);
    clearLayerAnimations(glassBody);
    clearLayerAnimations(cardView);

    // Release decoded artwork bitmaps before detaching card
    if (artworkView) safeCall(artworkView, "setImage:", null);
    if (ambientArtView) safeCall(ambientArtView, "setImage:", null);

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
    artworkButton = null;
    titleMarquee = null;
    artistMarquee = null;
    eqContainer = null;
    eqBars = [];
    isWaveformAnimating = false;
    eqActiveMode = "idle";
    eqFallbackPhaseStep = 0;
    eqAppliedTrackKey = "";
    eqAppliedStyle = "";
    eqArtworkAccentColor = null;
    eqArtworkAccentKey = "";
    elapsedLabel = null;
    remainingLabel = null;
    progressHitView = null;
    progressTrack = null;
    progressFill = null;
    scrubPressGesture = null;
    scrubTapGesture = null;
    prevLongPressGesture = null;
    nextLongPressGesture = null;
    jiggleBlockGesture = null;
    impactGenerator = null;
    isScrubbing = false;
    scrubRatio = 0;
    scrubHoldUntilMs = 0;
    clearSeekPlayStateHold();
    isSeeking = false;
    seekDirection = 0;
    seekMode = "none";
    seekStartMs = 0;
    seekLastTickMs = 0;
    seekLastDispatchMs = 0;
    seekCurrentSec = 0;
    seekToken++;
    seekSuppressTapUntilMs = 0;
    prevButton = null;
    toggleButton = null;
    nextButton = null;
    lastParentBounds = null;
    lastCardHeight = UI.defaultHeight;
    currentBlurChoice = "";
    lastTrackWidth = 0;
    lastRenderedTitle = null;
    lastRenderedArtist = null;
    lastRenderedArtworkKey = "";
    lastRenderedPlaying = null;
    lastRenderedElapsedText = "";
    lastRenderedRemainingText = "";
    lastRenderedFillWidth = -1;
    refreshDebouncePending = false;
    mrInFlight = false;
    mrLastRequestMs = 0;
    mrClientInFlight = false;
    mrClientLastMs = 0;
    mrClientPendingCb = null;
    mrCmdsInFlight = false;
    mrCmdsLastMs = 0;
    mrSupportedCmdsPendingCb = null;
    appLaunchSeq++;
    resumeSeq++;
    lastTrackEndSyncKey = "";
    homeScreenActive = true;
    displayOff = false;
    screenCheckToken++;
    mediaDirtyWhileSleeping = false;
    isCardVisible = true;
    isPageHidden = false;
    isIdleHidden = false;
    lastPageHiddenReason = "home-icon-page";
    lastPageHookMs = 0;
    isHomeDragging = false;
    isBoundaryDragHidden = false;
    lastBoundaryCheckMs = 0;
    homeDragToken++;
    folderCloseSeq++;
    predictiveLockUntilMs = 0;
    dismissingSpotlightUntilMs = 0;
    dismissingLibraryUntilMs = 0;
    spotlightOverlayActive = false;
    pausedSinceMs = 0;
    cancelAutoHideTimer();
    startupSummaryLogged = false;
    if (reason) debugLog("Detached (" + reason + ")");
  });
}

function attach(reason) {
  return safe("attach", () => {
    if (!active) return false;

    // Prevent duplicate cards or leaked timers if attach() is called while already attached
    if (cardView) {
      detach(null);
    }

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
      homeScreenActive = true;
      displayOff = !isScreenOnAndUnlocked();
      lastParentBounds = safeCall(rootFolderView, "bounds");
      const parentFrame = safeCall(parent, "frame");
      debugLog("View add SUCCESS (" + reason + "): parent=" + actualParentClass +
        " parentFrame=" + JSON.stringify(parentFrame) +
        " cardFrame=" + JSON.stringify(frame) +
        " (" + resolved.detail + ")");
      probeMediaControlSelectorsOnce();
      probeNativeWaveformReadOnlyOnce();
      probeVisibilityAPIsOnce();
      registerObserversAndHooks();
      inspectAndHookAncestorLongPressDelegates();
      reconcileStaleOverlayFlags();
      applyCardPageVisibility("attach", false);
      syncMarqueeState(isHomeScreenVisible());
      startHeartbeatTimer();
      refreshMedia("attach", true);

      if (!startupSummaryLogged) {
        startupSummaryLogged = true;
        const mLabel = (typeof newClass === "function") ? "resident" : "bridge";
        const devLabel = device ? (device.model + " iOS " + device.system) : "unknown device";
        log("HomeNowPlaying v" + VERSION + " ready [" + mLabel + "] | material=" + activeMaterialKind +
          " | hooks=" + installedHookKeys.size + " | " + devLabel);
      }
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
      if (!isCardVisible) {
        safeCall(cardView, "setTransform:", [1, 0, 0, 1, 0, computeCardSlideOffY()]);
      }
      lastParentBounds = b;
    }

    if (force || styleChanged) {
      applyThemeColors(choice);
    }
  });
}

// ---------------- Startup & Lifecycle ----------------
loadStandbyCache();
initMediaRemoteBridge();
const mcProbe = getMediaController();
const modeLabel = (typeof newClass === "function") ? "resident" : "bridge";
debugLog("Starting HomeNowPlaying v" + VERSION + " [" + modeLabel + "] on " +
  (device ? (device.model + " iOS " + device.system + " (" + device.width + "x" + device.height + " @" + device.scale + "x)") : "unknown device") +
  " | APIs: SBMediaController=" + (mcProbe ? "yes" : "no") +
  ", MRGetInfo=" + (mrHasGetInfo ? "yes" : "no") +
  ", MRSendCmd=" + (mrHasSendCmd ? "yes" : "no") +
  ", MRGetClient=" + (mrHasGetClient ? "yes" : "no") +
  ", MRGetCmds=" + (mrHasGetSupportedCmds ? "yes" : "no") +
  ", MRSetElapsed=" + (mrHasSetElapsedTime ? "yes" : "no"));

if (!attach("start")) {
  after(1.5, () => {
    if (!active || cardView) return;
    if (!attach("retry-1.5s")) {
      after(4.0, () => {
        if (!active || cardView) return;
        if (!attach("retry-5.5s")) {
          startHeartbeatTimer();
        }
      });
    }
  });
}

onPrefs(() => {
  debugLog("Prefs changed: updating card layout/style/waveform/auto-hide");
  updateLayoutAndStyle(true);
  applyWaveformBarColor(currentBlurChoice);
  if (isWaveformAnimating && prefWaveformStyle() !== eqAppliedStyle) {
    if (eqActiveMode !== "mirror") {
      startProceduralEqualizer();
    } else {
      eqAppliedStyle = prefWaveformStyle();
    }
  }
  updateAutoHideState("prefs", true);
});

onSwitch(on => {
  active = !!on;
  if (active) {
    debugLog("Switched ON");
    lastLoggedSignature = "";
    pausedSinceMs = 0;
    isIdleHidden = false;
    cancelAutoHideTimer();
    mediaDirtyWhileSleeping = false;
    homeScreenActive = true;
    displayOff = !isScreenOnAndUnlocked();
    if (!cardView) attach("switch-on");
    else {
      registerObserversAndHooks();
      updateLayoutAndStyle(true);
      startHeartbeatTimer();
      refreshMedia("switch-on", true);
    }
  } else {
    debugLog("Switched OFF");
    detach("switch-off");
  }
});
