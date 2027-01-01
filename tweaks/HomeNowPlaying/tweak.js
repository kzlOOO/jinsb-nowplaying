// HomeNowPlaying (Step 1 prototype) for jinsb
// Target: iPhone 17 Pro / iOS 27.2.1 (SpringBoard Home Screen dock area)
// Compatible with both resident mode (resident.js) and bridge mode (Script.m).

const TAG = 0x484E50; // "HNP" (4738640)
const DUMMY_TEXT = "Now Playing Test";
const BLUR_STYLES = {
  "Dark Thin": 17,       // UIBlurEffectStyleSystemThinMaterialDark
  "Dark Ultra Thin": 16, // UIBlurEffectStyleSystemUltraThinMaterialDark
  "System Material": 8,  // UIBlurEffectStyleSystemMaterial
  "Light Thin": 12       // UIBlurEffectStyleSystemThinMaterialLight
};

let active = true;
let parentView = null;
let parentMatchedClass = "";
let cardView = null;
let blurView = null;
let titleLabel = null;
let lastParentBounds = null;
let currentBlurChoice = "";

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

// ---------------- Parent view discovery ----------------
// Priority favors SBRootFolderView (stays fixed on the Home Screen across page swipes,
// disappears automatically inside apps, and still exists even if SBDockView is hidden).
// Adding our card directly to this parent with a frame strictly matching the card rect
// guarantees native UIKit touch passthrough for every point outside the card area.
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
      // Still allow a valid attached SBRootFolderView even if currently behind the jinsb app,
      // while strongly preferring visible views when multiple exist.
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

  log("FAIL: no suitable parent view found (checked candidates; seen: " +
    (seen.length ? seen.join(", ") : "none") + ")");
  return null;
}

// ---------------- Layout & card construction ----------------
function computeCardFrame(parent) {
  const b = safeCall(parent, "bounds");
  if (!isValidRect(b) || b[2] <= 0 || b[3] <= 0) return null;

  const pw = b[2];
  const ph = b[3];
  const sideInset = prefNumber("sideInset", 8, 48, 16);
  const desiredH = prefNumber("cardHeight", 64, 180, 92);

  let defaultBottom = 20;
  const insets = safeCall(parent, "safeAreaInsets");
  if (isValidRect(insets) && insets[2] > 0 && insets[2] < 80) {
    defaultBottom = Math.max(18, Math.round(insets[2] - 12));
  }
  const bottomOffset = prefNumber("bottomOffset", 0, 100, defaultBottom);

  const cardW = Math.max(160, Math.round(pw - sideInset * 2));
  const x = Math.round((pw - cardW) / 2);

  if (ph < 220) {
    const cardH = Math.max(44, Math.min(desiredH, Math.round(ph - 8)));
    const y = Math.max(0, Math.round((ph - cardH) / 2));
    return [x, y, cardW, cardH];
  }

  const cardH = Math.min(desiredH, Math.round(ph * 0.35));
  const y = Math.max(0, Math.round(ph - cardH - bottomOffset));
  return [x, y, cardW, cardH];
}

function makeBlurEffect(choice) {
  const UIBlurEffect = safeClass("UIBlurEffect");
  if (!UIBlurEffect) return null;
  const primary = BLUR_STYLES[choice] !== undefined ? BLUR_STYLES[choice] : 17;
  const fallbacks = [primary, 8, 2, 1];
  for (const style of fallbacks) {
    const eff = safeCall(UIBlurEffect, "effectWithStyle:", style);
    if (eff) return eff;
  }
  return null;
}

function labelColorForChoice(choice) {
  const UIColor = safeClass("UIColor");
  if (!UIColor) return null;
  if (choice === "Light Thin") {
    return safeCall(UIColor, "blackColor") || safeCall(UIColor, "labelColor");
  }
  if (choice === "System Material") {
    return safeCall(UIColor, "labelColor") || safeCall(UIColor, "whiteColor");
  }
  return safeCall(UIColor, "whiteColor");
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
  const cornerRadius = Math.min(28, Math.round(h * 0.3));
  const choice = prefBlurChoice();
  currentBlurChoice = choice;

  safeCall(card, "setTag:", TAG);
  safeCall(card, "setClipsToBounds:", true);
  // Card itself owns only its exact frame; everything outside this rect passes touches through natively.
  safeCall(card, "setUserInteractionEnabled:", true);
  safeCall(card, "setAutoresizingMask:", 2 | 8); // FlexibleWidth | FlexibleTopMargin

  const UIColor = safeClass("UIColor");
  const clearColor = UIColor ? safeCall(UIColor, "clearColor") : null;
  if (clearColor) safeCall(card, "setBackgroundColor:", clearColor);

  const layer = safeCall(card, "layer");
  if (layer) {
    safeCall(layer, "setCornerRadius:", cornerRadius);
    safeCall(layer, "setCornerCurve:", "continuous");
    safe("border", () => {
      if (!UIColor) return;
      const borderColor = safeCall(UIColor, "colorWithWhite:alpha:", 1.0, 0.16);
      const cgColor = borderColor ? safeCall(borderColor, "CGColor") : null;
      if (cgColor) {
        safeCall(layer, "setBorderWidth:", 0.5);
        safeCall(layer, "setBorderColor:", cgColor);
      }
    });
  }

  let bv = null;
  const effect = makeBlurEffect(choice);
  if (effect) {
    bv = safeAllocInit("UIVisualEffectView", "initWithEffect:", effect);
  }
  if (bv) {
    safeCall(bv, "setFrame:", [0, 0, w, h]);
    safeCall(bv, "setAutoresizingMask:", 2 | 16); // FlexibleWidth | FlexibleHeight
    safeCall(bv, "setUserInteractionEnabled:", false);
    safeCall(card, "addSubview:", bv);
  } else if (UIColor) {
    // Graceful fallback if UIVisualEffectView is unavailable
    const fallbackBg = safeCall(UIColor, "colorWithWhite:alpha:", 0.12, 0.72);
    if (fallbackBg) safeCall(card, "setBackgroundColor:", fallbackBg);
  }

  const label = safeAllocInit("UILabel", "initWithFrame:", [16, 0, Math.max(40, w - 32), h]);
  if (label) {
    safeCall(label, "setText:", DUMMY_TEXT);
    safeCall(label, "setTextAlignment:", 1); // NSTextAlignmentCenter
    safeCall(label, "setNumberOfLines:", 1);
    safeCall(label, "setAutoresizingMask:", 2 | 16);
    safeCall(label, "setUserInteractionEnabled:", false);

    const UIFont = safeClass("UIFont");
    if (UIFont) {
      const font = safeCall(UIFont, "systemFontOfSize:weight:", 16, 0.23) ||
        safeCall(UIFont, "systemFontOfSize:", 16);
      if (font) safeCall(label, "setFont:", font);
    }
    const textColor = labelColorForChoice(choice);
    if (textColor) safeCall(label, "setTextColor:", textColor);

    const contentHost = bv ? safeCall(bv, "contentView") : null;
    safeCall(contentHost || card, "addSubview:", label);
  }

  blurView = bv;
  titleLabel = label;
  return card;
}

// ---------------- Attach / Update / Remove ----------------
function detach(reason) {
  safe("detach", () => {
    if (cardView) {
      safeCall(cardView, "setHidden:", true);
      safeCall(cardView, "removeFromSuperview");
    }
    if (parentView) removeLeftoverCards(parentView);
    cardView = null;
    blurView = null;
    titleLabel = null;
    lastParentBounds = null;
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
      parentMatchedClass = found.matchedClass;
      cardView = card;
      lastParentBounds = safeCall(parent, "bounds");
      log("View add SUCCESS (" + reason + "): parent=" + actualParentClass +
        " (matched=" + found.matchedClass + ")" +
        " cardFrame=" + JSON.stringify(frame) +
        " parentBounds=" + JSON.stringify(lastParentBounds));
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
        const cornerRadius = Math.min(28, Math.round(frame[3] * 0.3));
        const layer = safeCall(cardView, "layer");
        if (layer) safeCall(layer, "setCornerRadius:", cornerRadius);
        if (blurView) safeCall(blurView, "setFrame:", [0, 0, frame[2], frame[3]]);
        if (titleLabel) safeCall(titleLabel, "setFrame:", [16, 0, Math.max(40, frame[2] - 32), frame[3]]);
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
      if (titleLabel) {
        const textColor = labelColorForChoice(choice);
        if (textColor) safeCall(titleLabel, "setTextColor:", textColor);
      }
    }

    if (safeCall(cardView, "isHidden")) safeCall(cardView, "setHidden:", false);

    // Keep card above sibling dock/scroll views if SpringBoard reordered subviews
    const subs = safeCall(parentView, "subviews");
    if (Array.isArray(subs) && subs.length > 0) {
      const lastSub = subs[subs.length - 1];
      if (!lastSub || safeCall(lastSub, "tag") !== TAG) {
        safeCall(parentView, "bringSubviewToFront:", cardView);
      }
    }
  });
}

// ---------------- Lifecycle ----------------
log("Starting HomeNowPlaying v0.1.0 on " +
  (device ? (device.model + " iOS " + device.system + " (" + device.width + "x" + device.height + " @" + device.scale + "x)") : "unknown device"));

if (!attach("start")) {
  after(1.5, () => {
    if (active && !cardView) attach("retry-1.5s");
  });
}

every(5, () => {
  if (active) updateLayoutAndStyle(false);
});

onPrefs(() => {
  log("Prefs changed: updating card layout/style");
  updateLayoutAndStyle(true);
});

onSwitch(on => {
  active = !!on;
  if (active) {
    log("Switched ON");
    if (!cardView) attach("switch-on");
    else updateLayoutAndStyle(true);
  } else {
    log("Switched OFF");
    detach("switch-off");
  }
});
