// ClassicAnims v1.1.0 (经典 iOS 18 动画 - 精调优化版) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Restores classic iOS 16-18 graceful-yet-brisk app launch/close springs, authentic TopRow/BottomRow
// velocity-matched return arcs, iconic wallpaper zoom (1.20x), Home Screen depth pullback (0.88x),
// Spotlight center-zoom polish, bottom-bar dosido transitions, and silky folder/unlock springs.
// Architecture: Zero timers, zero animation-frame hooks, zero battery drain, instant live-apply!

let active = true;
const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined || String(v) === "" ? d : String(v); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) ? n : d; };
const cap = s => s ? (s[0].toUpperCase() + s.slice(1)) : "";

// Verified iOS 16-18 & iOS 26-27 spring property names on SBFluidSwitcherAnimationSettings
const OPEN_CENTER_SPRINGS = [
  "homeGestureCenterRowZoomUpSettings",
  "genieFullScreenCenterRowZoomUpSettings",
  "genieWindowedCenterRowZoomUpSettings",
  "zoomUpSettings",
  "launchAppFromSwitcherSettings",
  "centerZoomSettings"
];
const OPEN_EDGE_SPRINGS = [
  "homeGestureEdgeRowZoomUpSettings",
  "genieFullScreenEdgeRowZoomUpSettings",
  "genieWindowedEdgeRowZoomUpSettings"
];

// Separate TopRow vs BottomRow vs Widget zoom-down groups to match Apple's authentic iOS 18 differential arc physics
const CLOSE_TOP_LAY = ["homeGestureTopRowZoomDownLayoutSettings", "genieFullScreenTopRowZoomDownLayoutSettings", "iconZoomDownSettings"];
const CLOSE_TOP_POS = ["homeGestureTopRowZoomDownPositionSettings", "genieFullScreenTopRowZoomDownPositionSettings"];
const CLOSE_TOP_SCL = ["homeGestureTopRowZoomDownScaleSettings", "genieFullScreenTopRowZoomDownScaleSettings"];

const CLOSE_BOT_LAY = ["homeGestureBottomRowZoomDownLayoutSettings", "genieFullScreenBottomRowZoomDownLayoutSettings"];
const CLOSE_BOT_POS = ["homeGestureBottomRowZoomDownPositionSettings", "genieFullScreenBottomRowZoomDownPositionSettings"];
const CLOSE_BOT_SCL = ["homeGestureBottomRowZoomDownScaleSettings", "genieFullScreenBottomRowZoomDownScaleSettings"];

const CLOSE_WIDGET_LAY = [
  "homeGestureSmallWidgetZoomDownLayoutSettings",
  "homeGestureMediumWidgetZoomDownLayoutSettings",
  "homeGestureLargeWidgetZoomDownLayoutSettings"
];
const CLOSE_WIDGET_POS = [
  "homeGestureSmallWidgetZoomDownPositionSettings",
  "homeGestureMediumWidgetZoomDownPositionSettings",
  "homeGestureLargeWidgetZoomDownPositionSettings"
];
const CLOSE_WIDGET_SCL = [
  "homeGestureSmallWidgetZoomDownScaleSettings",
  "homeGestureMediumWidgetZoomDownScaleSettings",
  "homeGestureLargeWidgetZoomDownScaleSettings"
];

const SWITCHER_SPRINGS = [
  "layoutSettings",
  "toggleAppSwitcherSettings",
  "dosidoSettings",
  "dosidoScaleDownSettings",
  "dosidoScaleUpSettings",
  "crossblurDosidoSettings",
  "slideUpSettings",
  "appSelectionSquishSettings",
  "coverSheetFlyInScaleSettings",
  "backdropBlurSettings"
];

const DEPTH_SPRINGS = [
  "wallpaperScaleSettings",
  "homeScreenScaleSettings",
  "homeScreenOpacitySettings"
];

const DEPTH_NUMBERS = [
  "wallpaperScaleInApplication",
  "wallpaperScaleInSwitcher",
  "homeScreenScaleInApplication",
  "homeScreenScaleInSwitcher",
  "homeScreenOpacityInApplication",
  "homeScreenOpacityInSwitcher",
  "homeScreenBlurInApplication",
  "homeScreenBlurInSwitcher",
  "dimmingAlphaInApplication",
  "dimmingAlphaInSwitcher"
];

const EXTRA_CLASSIC_NUMBERS = [
  "dosidoScale",
  "dosidoScaleUpDelay",
  "homeScreenCenterZoomInitialScale"
];

// Presets tuned directly against official iOS 18.2 SpringBoard defaults (SBFluidSwitcherAnimationSettings.m)
const PRESETS = {
  "iOS 16-18 经典优雅": {
    openCenter: { d: 1.06, r: 0.405, ri: 0.016 },
    openEdge:   { d: 1.06, r: 0.365, ri: 0.016 },
    topLay:     { d: 1.08, r: 0.39,  ri: 0.016 },
    topPos:     { d: 0.85, r: 0.46,  ri: 0.020 },
    topScl:     { d: 0.90, r: 0.50,  ri: 0.018 },
    botLay:     { d: 1.08, r: 0.355, ri: 0.016 },
    botPos:     { d: 0.86, r: 0.50,  ri: 0.020 },
    botScl:     { d: 0.90, r: 0.50,  ri: 0.018 },
    switcherR:  0.97,
    switcherD:  null,
    hsScaleApp: 0.88,
    hsScaleSw:  0.95,
    wpResp:     0.68,
    wpDamp:     1.28,
    hsResp:     0.62,
    hsDamp:     0.88,
    opResp:     0.32,
    folderStiff: 365,
    folderDamp:  38.0
  },
  "iOS 16 极致舒缓": {
    openCenter: { d: 1.12, r: 0.54,  ri: 0.018 },
    openEdge:   { d: 1.12, r: 0.49,  ri: 0.018 },
    topLay:     { d: 1.10, r: 0.50,  ri: 0.018 },
    topPos:     { d: 0.89, r: 0.58,  ri: 0.022 },
    topScl:     { d: 0.94, r: 0.62,  ri: 0.020 },
    botLay:     { d: 1.10, r: 0.46,  ri: 0.018 },
    botPos:     { d: 0.90, r: 0.62,  ri: 0.022 },
    botScl:     { d: 0.94, r: 0.62,  ri: 0.020 },
    switcherR:  1.14,
    switcherD:  null,
    hsScaleApp: 0.86,
    hsScaleSw:  0.94,
    wpResp:     0.84,
    wpDamp:     1.32,
    hsResp:     0.78,
    hsDamp:     0.90,
    opResp:     0.42,
    folderStiff: 255,
    folderDamp:  33.0
  },
  "iOS 18 原厂参数": {
    openCenter: { d: 1.10, r: 0.40,  ri: 0.016 },
    openEdge:   { d: 1.10, r: 0.34,  ri: 0.016 },
    topLay:     { d: 1.10, r: 0.40,  ri: 0.016 },
    topPos:     { d: 0.86, r: 0.48,  ri: 0.020 },
    topScl:     { d: 0.90, r: 0.55,  ri: 0.018 },
    botLay:     { d: 1.10, r: 0.375, ri: 0.016 },
    botPos:     { d: 0.86, r: 0.55,  ri: 0.020 },
    botScl:     { d: 0.90, r: 0.55,  ri: 0.018 },
    switcherR:  1.00,
    switcherD:  null,
    hsScaleApp: 0.88,
    hsScaleSw:  0.95,
    wpResp:     0.75,
    wpDamp:     1.30,
    hsResp:     0.70,
    hsDamp:     0.88,
    opResp:     0.36,
    folderStiff: 341.51,
    folderDamp:  36.96
  },
  "柔和微弹经典": {
    openCenter: { d: 0.88, r: 0.41,  ri: 0.014 },
    openEdge:   { d: 0.88, r: 0.37,  ri: 0.014 },
    topLay:     { d: 0.92, r: 0.39,  ri: 0.014 },
    topPos:     { d: 0.82, r: 0.47,  ri: 0.018 },
    topScl:     { d: 0.88, r: 0.50,  ri: 0.016 },
    botLay:     { d: 0.92, r: 0.36,  ri: 0.014 },
    botPos:     { d: 0.83, r: 0.50,  ri: 0.018 },
    botScl:     { d: 0.88, r: 0.50,  ri: 0.016 },
    switcherR:  0.98,
    switcherD:  0.86,
    hsScaleApp: 0.88,
    hsScaleSw:  0.95,
    wpResp:     0.68,
    wpDamp:     1.14,
    hsResp:     0.62,
    hsDamp:     0.84,
    opResp:     0.33,
    folderStiff: 355,
    folderDamp:  33.5
  }
};

// Captured untouched iOS 27 stock values for 100% clean restore when toggled off
let switcherSettings = null;
let homeIconSettings = null;
let capturingFresh = false;
let resetHookInstalled = false;
const stockSprings = new Map();    // key -> { obj, d, r, ri, td, tr }
const stockNumbers = new Map();    // key -> { host, key, val }
const stockCA = new Map();         // key -> { obj, mass, stiffness, damping }
const extraOpenSprings = [];       // auto-discovered iOS 27 ZoomUp springs

function readSpringProps(sp) {
  const rec = { d: null, r: null, ri: null, td: null, tr: null };
  if (!sp) return rec;
  if (sp.respondsToSelector_("dampingRatio")) rec.d = Number(sp.dampingRatio());
  if (sp.respondsToSelector_("response")) rec.r = Number(sp.response());
  if (sp.respondsToSelector_("retargetImpulse")) rec.ri = Number(sp.retargetImpulse());
  if (sp.respondsToSelector_("trackingDampingRatio")) rec.td = Number(sp.trackingDampingRatio());
  if (sp.respondsToSelector_("trackingResponse")) rec.tr = Number(sp.trackingResponse());
  return rec;
}

function writeSpring(sp, vals) {
  if (!sp || !vals) return;
  safe("writeSp", () => {
    if (vals.d !== null && vals.d !== undefined && Number.isFinite(vals.d) && sp.respondsToSelector_("setDampingRatio:")) {
      sp.setDampingRatio_(vals.d);
    }
    if (vals.r !== null && vals.r !== undefined && Number.isFinite(vals.r) && sp.respondsToSelector_("setResponse:")) {
      sp.setResponse_(vals.r);
    }
    if (vals.ri !== null && vals.ri !== undefined && Number.isFinite(vals.ri) && sp.respondsToSelector_("setRetargetImpulse:")) {
      sp.setRetargetImpulse_(vals.ri);
    }
    if (vals.td !== null && vals.td !== undefined && Number.isFinite(vals.td) && sp.respondsToSelector_("setTrackingDampingRatio:")) {
      sp.setTrackingDampingRatio_(vals.td);
    }
    if (vals.tr !== null && vals.tr !== undefined && Number.isFinite(vals.tr) && sp.respondsToSelector_("setTrackingResponse:")) {
      sp.setTrackingResponse_(vals.tr);
    }
  });
}

function getProp(host, key) {
  if (!host || !host.respondsToSelector_(key)) return null;
  try { return host.call(key); } catch (e) { return null; }
}

function setNumProp(host, key, val) {
  const setter = "set" + cap(key) + ":";
  if (!host || !host.respondsToSelector_(setter) || !Number.isFinite(val)) return false;
  try { host.call(setter, val); return true; } catch (e) { return false; }
}

function installResetGuard() {
  if (resetHookInstalled || typeof hook !== "function") return;
  if (!cls("SBFluidSwitcherAnimationSettings")) return;
  // Fires ONLY if iOS resets settings defaults (e.g., Reduce Motion / display mode change); 0 calls during animations!
  resetHookInstalled = !!hook("SBFluidSwitcherAnimationSettings", "setDefaultValues", (self, orig) => {
    orig();
    if (!active || capturingFresh) return;
    if (switcherSettings && self && self.isEqual_ && self.isEqual_(switcherSettings)) {
      after(0.05, () => { if (active) applyAll(); });
    }
  });
}

function captureAll() {
  if (stockSprings.size > 0 || stockNumbers.size > 0) return true;

  // 1. SBAppSwitcherDomain -> SBFluidSwitcherAnimationSettings
  safe("capSwitcher", () => {
    const dom = cls("SBAppSwitcherDomain");
    if (!dom || !dom.respondsToSelector_("rootSettings")) return;
    const root = dom.rootSettings();
    if (!root || !root.respondsToSelector_("animationSettings")) return;
    switcherSettings = root.animationSettings();
    if (!switcherSettings) return;

    // Create a fresh untouched settings instance so we ALWAYS know authentic stock iOS 27 values!
    let fresh = null;
    capturingFresh = true;
    try {
      const SCls = cls("SBFluidSwitcherAnimationSettings");
      if (SCls && SCls.instancesRespondToSelector_("initWithDefaultValues")) {
        fresh = SCls.alloc().initWithDefaultValues();
      }
    } catch (e) {} finally {
      capturingFresh = false;
    }
    const stockSrc = fresh || switcherSettings;

    // Auto-discover any brand-new iOS 27 ZoomUp / Genie launch springs via PTSettings archiveDictionary
    extraOpenSprings.length = 0;
    const extraWpKeys = [];
    const allKnown = new Set([
      ...OPEN_CENTER_SPRINGS, ...OPEN_EDGE_SPRINGS,
      ...CLOSE_TOP_LAY, ...CLOSE_TOP_POS, ...CLOSE_TOP_SCL,
      ...CLOSE_BOT_LAY, ...CLOSE_BOT_POS, ...CLOSE_BOT_SCL,
      ...CLOSE_WIDGET_LAY, ...CLOSE_WIDGET_POS, ...CLOSE_WIDGET_SCL,
      ...SWITCHER_SPRINGS, ...DEPTH_SPRINGS
    ]);
    const knownNumSet = new Set([...DEPTH_NUMBERS, ...EXTRA_CLASSIC_NUMBERS]);
    try {
      if (switcherSettings.respondsToSelector_("archiveDictionary")) {
        const arch = switcherSettings.archiveDictionary();
        if (arch && typeof arch === "object") {
          for (const k of Object.keys(arch)) {
            const low = k.toLowerCase();
            if (!allKnown.has(k) && (low.includes("zoomup") || low.includes("applaunch") || (low.includes("genie") && low.includes("up"))) && low.includes("settings")) {
              const cand = getProp(switcherSettings, k);
              if (cand && cand.respondsToSelector_("response") && cand.respondsToSelector_("setResponse:")) {
                extraOpenSprings.push(k);
                allKnown.add(k);
              }
            } else if (!knownNumSet.has(k) && low.includes("wallpaperscale") && !low.includes("settings")) {
              extraWpKeys.push(k);
            }
          }
        }
      }
    } catch (e) {}
    if (extraWpKeys.length) log("发现额外壁纸参数: " + extraWpKeys.join(", "));

    for (const key of allKnown) {
      const liveSp = getProp(switcherSettings, key);
      if (!liveSp || !liveSp.respondsToSelector_("setResponse:")) continue;
      const origSp = getProp(stockSrc, key) || liveSp;
      const rec = readSpringProps(origSp);
      rec.obj = liveSp;
      stockSprings.set(key, rec);
    }

    for (const key of [...DEPTH_NUMBERS, ...EXTRA_CLASSIC_NUMBERS]) {
      const setter = "set" + cap(key) + ":";
      if (!switcherSettings.respondsToSelector_(key) || !switcherSettings.respondsToSelector_(setter)) continue;
      const raw = getProp(stockSrc, key);
      const val = Number(raw);
      if (Number.isFinite(val)) {
        stockNumbers.set(key, { host: switcherSettings, key, val });
      }
    }
  });

  // 2. SBHHomeScreenDomain -> iconAnimationSettings (wallpaper scale + folder & unlock springs)
  safe("capHome", () => {
    const dom = cls("SBHHomeScreenDomain");
    if (!dom || !dom.respondsToSelector_("rootSettings")) return;
    const root = dom.rootSettings();
    if (!root || !root.respondsToSelector_("iconAnimationSettings")) return;
    homeIconSettings = root.iconAnimationSettings();
    if (!homeIconSettings) return;

    let freshH = null;
    try {
      const HCls = cls("SBHIconAnimationRootSettings");
      if (HCls && HCls.instancesRespondToSelector_("initWithDefaultValues")) {
        freshH = HCls.alloc().initWithDefaultValues();
      }
    } catch (e) {}
    const hSrc = freshH || homeIconSettings;

    if (homeIconSettings.respondsToSelector_("maxAppLaunchWallpaperScale") &&
        homeIconSettings.respondsToSelector_("setMaxAppLaunchWallpaperScale:")) {
      const v = Number(getProp(hSrc, "maxAppLaunchWallpaperScale"));
      if (Number.isFinite(v)) {
        stockNumbers.set("home.maxAppLaunchWallpaperScale", { host: homeIconSettings, key: "maxAppLaunchWallpaperScale", val: v });
      }
    }

    for (const subKey of ["folderOpenSettings", "folderCloseSettings", "unlockSettings"]) {
      const liveSub = getProp(homeIconSettings, subKey);
      const origSub = getProp(hSrc, subKey) || liveSub;
      if (!liveSub || !liveSub.respondsToSelector_("centralAnimationSettings")) continue;
      const liveCA = liveSub.centralAnimationSettings();
      const origCA = origSub && origSub.respondsToSelector_("centralAnimationSettings") ? origSub.centralAnimationSettings() : liveCA;
      if (!liveCA || !liveCA.respondsToSelector_("setStiffness:") || !liveCA.respondsToSelector_("setDamping:")) continue;
      stockCA.set(subKey, {
        obj: liveCA,
        mass: liveCA.respondsToSelector_("mass") ? Number(origCA.mass()) : 1.0,
        stiffness: Number(origCA.stiffness()),
        damping: Number(origCA.damping())
      });
    }
  });

  if (stockSprings.size > 0 || stockNumbers.size > 0) {
    installResetGuard();
    const sample = [];
    for (const k of ["homeGestureCenterRowZoomUpSettings", "genieFullScreenCenterRowZoomUpSettings", "wallpaperScaleInApplication", "homeScreenScaleInApplication"]) {
      if (stockSprings.has(k)) {
        const s = stockSprings.get(k);
        sample.push(k.replace("Settings", "") + "=" + (s.r !== null ? s.r.toFixed(2) : "?") + "/" + (s.d !== null ? s.d.toFixed(2) : "?"));
      } else if (stockNumbers.has(k)) {
        sample.push(k + "=" + stockNumbers.get(k).val.toFixed(2));
      }
    }
    log("经典 iOS 18 动画 v1.1.0 就绪: 捕获 " + stockSprings.size + " 组弹簧 / " + stockNumbers.size + " 项参数" +
        (extraOpenSprings.length ? " (+发现 " + extraOpenSprings.join(",") + ")" : "") +
        (sample.length ? " | 原厂: " + sample.join(", ") : ""));
    return true;
  }
  return false;
}

function restoreAllStock() {
  for (const rec of stockSprings.values()) {
    writeSpring(rec.obj, rec);
  }
  for (const item of stockNumbers.values()) {
    setNumProp(item.host, item.key, item.val);
  }
  for (const ca of stockCA.values()) {
    safe("restCA", () => {
      if (ca.obj.respondsToSelector_("setMass:")) ca.obj.setMass_(ca.mass);
      ca.obj.setStiffness_(ca.stiffness);
      ca.obj.setDamping_(ca.damping);
    });
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function applySpringGroup(keys, spec, spd, lo, hi) {
  for (const key of keys) {
    const rec = stockSprings.get(key);
    if (!rec) continue;
    writeSpring(rec.obj, {
      d: spec.d,
      r: clamp(spec.r * spd, lo, hi),
      ri: spec.ri
    });
  }
}

function applyAll() {
  if (!captureAll()) return;
  if (!active) {
    restoreAllStock();
    log("已恢复 iOS 27 原版默认动画");
    return;
  }

  // Always reset to stock first so toggling sub-options cleanly reverts disabled groups!
  restoreAllStock();

  const presetName = strPref("preset", "iOS 16-18 经典优雅");
  const P = PRESETS[presetName] || PRESETS["iOS 16-18 经典优雅"];
  const spd = clamp(numPref("speedScale", 1.0), 0.60, 1.50);
  const wpOn = boolPref("wallpaperZoom", true);
  const wpScale = clamp(numPref("wallpaperScale", 1.20), 1.00, 1.34);
  const fullOn = boolPref("fullRestore", true);

  // 1. App Open (Zoom Up) springs -> brisk yet unmistakably graceful iOS 16-18 glide!
  applySpringGroup([...OPEN_CENTER_SPRINGS, ...extraOpenSprings], P.openCenter, spd, 0.22, 0.90);
  applySpringGroup(OPEN_EDGE_SPRINGS, P.openEdge, spd, 0.20, 0.85);

  // 2. Classic Wallpaper Zoom & Home Screen Pullback Depth!
  if (wpOn && switcherSettings) {
    const swWp = wpScale > 1.0 ? (1.0 + (wpScale - 1.0) * 0.5) : 1.0; // e.g., 1.20 -> 1.10 in switcher
    setNumProp(switcherSettings, "wallpaperScaleInApplication", wpScale);
    setNumProp(switcherSettings, "wallpaperScaleInSwitcher", swWp);
    setNumProp(switcherSettings, "homeScreenScaleInApplication", P.hsScaleApp);
    setNumProp(switcherSettings, "homeScreenScaleInSwitcher", P.hsScaleSw);
    setNumProp(switcherSettings, "homeScreenOpacityInApplication", 0.95);
    setNumProp(switcherSettings, "homeScreenOpacityInSwitcher", 0.60);
    setNumProp(switcherSettings, "homeScreenBlurInApplication", 1.0);
    setNumProp(switcherSettings, "homeScreenBlurInSwitcher", 0.60);
    setNumProp(switcherSettings, "dimmingAlphaInApplication", 0.50);
    setNumProp(switcherSettings, "dimmingAlphaInSwitcher", 0.25);

    const wpSp = stockSprings.get("wallpaperScaleSettings");
    if (wpSp) writeSpring(wpSp.obj, { d: P.wpDamp, r: clamp(P.wpResp * spd, 0.40, 1.25), ri: 0.028 });
    const hsSp = stockSprings.get("homeScreenScaleSettings");
    if (hsSp) writeSpring(hsSp.obj, { d: P.hsDamp, r: clamp(P.hsResp * spd, 0.38, 1.15) });
    const opSp = stockSprings.get("homeScreenOpacitySettings");
    if (opSp) writeSpring(opSp.obj, { d: 1.0, r: clamp(P.opResp * spd, 0.20, 0.68) });

    if (homeIconSettings && stockNumbers.has("home.maxAppLaunchWallpaperScale")) {
      setNumProp(homeIconSettings, "maxAppLaunchWallpaperScale", Math.max(1.10, wpScale * 0.95));
    }
  }

  // 3. Full Restore: Authentic TopRow / BottomRow / Widget Return Arcs + Switcher + Dosido + Folders/Unlock
  if (fullOn) {
    applySpringGroup(CLOSE_TOP_LAY, P.topLay, spd, 0.22, 0.85);
    applySpringGroup(CLOSE_TOP_POS, P.topPos, spd, 0.26, 0.92);
    applySpringGroup(CLOSE_TOP_SCL, P.topScl, spd, 0.28, 0.95);

    applySpringGroup(CLOSE_BOT_LAY, P.botLay, spd, 0.20, 0.82);
    applySpringGroup(CLOSE_BOT_POS, P.botPos, spd, 0.26, 0.95);
    applySpringGroup(CLOSE_BOT_SCL, P.botScl, spd, 0.28, 0.95);

    applySpringGroup(CLOSE_WIDGET_LAY, P.topLay, spd, 0.22, 0.85);
    applySpringGroup(CLOSE_WIDGET_POS, P.topPos, spd, 0.26, 0.92);
    applySpringGroup(CLOSE_WIDGET_SCL, P.topScl, spd, 0.28, 0.95);

    // Classic bottom-bar quick-switch depth & Spotlight center-zoom scale
    if (switcherSettings) {
      setNumProp(switcherSettings, "dosidoScale", 0.80);
      setNumProp(switcherSettings, "dosidoScaleUpDelay", 0.137);
      setNumProp(switcherSettings, "homeScreenCenterZoomInitialScale", 0.86);
    }

    // Authentic iOS 18.2 Switcher & Dosido transitions
    const switcherTargets = {
      layoutSettings: { d: P.switcherD || 0.845, r: 0.50 * P.switcherR * spd, td: 0.577, tr: 0.145 },
      toggleAppSwitcherSettings: { d: P.switcherD || 1.0, r: 0.40 * P.switcherR * spd },
      dosidoSettings: { d: P.switcherD || 1.0, r: 0.42 * P.switcherR * spd },
      dosidoScaleDownSettings: { d: P.switcherD || 1.0, r: 0.315 * P.switcherR * spd },
      dosidoScaleUpSettings: { d: P.switcherD || 1.0, r: 0.465 * P.switcherR * spd },
      crossblurDosidoSettings: { d: P.switcherD || 1.0, r: 0.42 * P.switcherR * spd },
      slideUpSettings: { d: P.switcherD || 1.0, r: 0.40 * P.switcherR * spd },
      appSelectionSquishSettings: { d: 0.975, r: 0.35 * P.switcherR * spd },
      coverSheetFlyInScaleSettings: { d: P.switcherD || 1.0, r: 0.44 * P.switcherR * spd },
      backdropBlurSettings: { d: 1.0, r: 0.42 * P.switcherR * spd }
    };
    for (const [key, tgt] of Object.entries(switcherTargets)) {
      const rec = stockSprings.get(key);
      if (!rec) continue;
      writeSpring(rec.obj, {
        d: tgt.d,
        r: clamp(tgt.r, 0.20, 0.95),
        td: tgt.td,
        tr: tgt.tr
      });
    }

    // Folder open/close & unlock icon fly-in (scale stiffness inversely with spd^2 so natural period scales linearly!)
    const invSq = 1 / (spd * spd);
    const invLin = 1 / spd;
    for (const subKey of ["folderOpenSettings", "folderCloseSettings"]) {
      const ca = stockCA.get(subKey);
      if (!ca) continue;
      safe("applyFolderCA", () => {
        if (ca.obj.respondsToSelector_("setMass:")) ca.obj.setMass_(1.0);
        ca.obj.setStiffness_(clamp(P.folderStiff * invSq, 120, 680));
        ca.obj.setDamping_(clamp(P.folderDamp * invLin, 18, 72));
      });
    }
    const unlockCA = stockCA.get("unlockSettings");
    if (unlockCA && Number.isFinite(unlockCA.stiffness) && unlockCA.stiffness > 0) {
      safe("applyUnlockCA", () => {
        const factor = P.switcherR * spd;
        unlockCA.obj.setStiffness_(clamp(unlockCA.stiffness / (factor * factor), 80, 1200));
        unlockCA.obj.setDamping_(clamp(unlockCA.damping / factor, 14, 120));
      });
    }
  }

  log("已应用「" + presetName + "」(舒缓度 " + spd.toFixed(2) + "x, 壁纸缩放=" + (wpOn ? wpScale.toFixed(2) + "x" : "原厂") + ")");
}

// Ultra-safe deferred startup (0 hooks at inject time, automatic retry if domain initializes late)
after(1.5, () => {
  if (!active) return;
  if (!captureAll()) {
    after(3.0, () => { if (active) applyAll(); });
  } else {
    applyAll();
  }
});

onPrefs(() => {
  applyAll();
});

onSwitch(on => {
  active = !!on;
  applyAll();
});
