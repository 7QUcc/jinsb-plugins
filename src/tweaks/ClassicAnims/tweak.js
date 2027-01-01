// ClassicAnims v1.2.0 (经典 iOS 18 动画 - 丝滑打断精调版) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Restores:
//  1. Brisk-yet-graceful iOS 16-18 app opening (slightly brisker than v1.0.1, never iOS 26/27's robotic rush).
//  2. Unhurried, silky app & widget closing (reverts v1.1.0's overly fast close + softens fast-swipe velocity slam).
//  3. Silky mid-flight interruptibility for apps AND Small/Medium/Large widgets:
//     - Eliminates 0.25s tap lockout during close morph (zero swallowed taps on rapid app/widget switching!).
//     - Restores authentic iOS 18 retargetImpulse across open, close, widget, arc-swipe, corner-radius & wallpaper springs.
//     - Tunes Small/Medium/Large widget springs individually + softens widget scale overshoot for clean mid-air interrupts.
//  4. Classic 1.20x wallpaper zoom + 0.88x Home Screen depth pullback + switcher/folder/unlock polish.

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

// Close (Zoom Down): icons (TopRow / BottomRow) & Widgets (Small / Medium / Large) tuned individually!
const CLOSE_TOP_LAY = ["homeGestureTopRowZoomDownLayoutSettings", "genieFullScreenTopRowZoomDownLayoutSettings", "iconZoomDownSettings"];
const CLOSE_TOP_POS = ["homeGestureTopRowZoomDownPositionSettings", "genieFullScreenTopRowZoomDownPositionSettings"];
const CLOSE_TOP_SCL = ["homeGestureTopRowZoomDownScaleSettings", "genieFullScreenTopRowZoomDownScaleSettings"];

const CLOSE_BOT_LAY = ["homeGestureBottomRowZoomDownLayoutSettings", "genieFullScreenBottomRowZoomDownLayoutSettings"];
const CLOSE_BOT_POS = ["homeGestureBottomRowZoomDownPositionSettings", "genieFullScreenBottomRowZoomDownPositionSettings"];
const CLOSE_BOT_SCL = ["homeGestureBottomRowZoomDownScaleSettings", "genieFullScreenBottomRowZoomDownScaleSettings"];

const WIDGET_SMALL_LAY  = ["homeGestureSmallWidgetZoomDownLayoutSettings", "genieFullScreenSmallWidgetZoomDownLayoutSettings"];
const WIDGET_SMALL_POS  = ["homeGestureSmallWidgetZoomDownPositionSettings", "genieFullScreenSmallWidgetZoomDownPositionSettings"];
const WIDGET_SMALL_SCL  = ["homeGestureSmallWidgetZoomDownScaleSettings", "genieFullScreenSmallWidgetZoomDownScaleSettings"];

const WIDGET_MED_LAY    = ["homeGestureMediumWidgetZoomDownLayoutSettings", "genieFullScreenMediumWidgetZoomDownLayoutSettings"];
const WIDGET_MED_POS    = ["homeGestureMediumWidgetZoomDownPositionSettings", "genieFullScreenMediumWidgetZoomDownPositionSettings"];
const WIDGET_MED_SCL    = ["homeGestureMediumWidgetZoomDownScaleSettings", "genieFullScreenMediumWidgetZoomDownScaleSettings"];

const WIDGET_LARGE_LAY  = ["homeGestureLargeWidgetZoomDownLayoutSettings", "genieFullScreenLargeWidgetZoomDownLayoutSettings"];
const WIDGET_LARGE_POS  = ["homeGestureLargeWidgetZoomDownPositionSettings", "genieFullScreenLargeWidgetZoomDownPositionSettings"];
const WIDGET_LARGE_SCL  = ["homeGestureLargeWidgetZoomDownScaleSettings", "genieFullScreenLargeWidgetZoomDownScaleSettings"];

const INTERRUPT_EXTRA_SPRINGS = [
  "arcSwipeSettings",
  "arcSwipeSwitcherGlancingSettings",
  "appToSwitcherCornerRadiusSettings"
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

const INTERRUPT_NUMBERS = [
  "disableTapDuringMorphFromInAppViewTransitionDelay",
  "disallowAcceleratedHomeButtonPressTransitionPercentage",
  "zoomDownVelocityYLayoutResponseMultiplier",
  "zoomDownVelocityXPositionResponseMultiplier",
  "zoomDownWidgetScaleOvershootMinimumMultiplier",
  "zoomDownWidgetScaleOvershootMaximumMultiplier",
  "zoomDownWidgetScaleOvershootDuration"
];

const EXTRA_CLASSIC_NUMBERS = [
  "dosidoScale",
  "dosidoScaleUpDelay",
  "homeScreenCenterZoomInitialScale"
];

const BOOL_KEYS = [
  "allowIconZoomFromMediumWidgets",
  "allowIconZoomFromLargeWidgets"
];

// Carefully balanced presets:
// Default "iOS 16-18 经典优雅" keeps v1.0.1's loved silky close pace (NEVER lightning-fast!)
// while making app opening just a touch brisker & more effortless than v1.0.1!
const PRESETS = {
  "iOS 16-18 经典优雅": {
    openCenter: { d: 1.07, r: 0.415, ri: 0.018 },
    openEdge:   { d: 1.07, r: 0.375, ri: 0.018 },
    topLay:     { d: 1.08, r: 0.445, ri: 0.018 },
    topPos:     { d: 0.87, r: 0.515, ri: 0.022 },
    topScl:     { d: 0.93, r: 0.560, ri: 0.020 },
    botLay:     { d: 1.08, r: 0.415, ri: 0.018 },
    botPos:     { d: 0.87, r: 0.545, ri: 0.022 },
    botScl:     { d: 0.93, r: 0.560, ri: 0.020 },
    wSmallLay:  { d: 1.08, r: 0.445, ri: 0.018 },
    wMedLay:    { d: 0.98, r: 0.395, ri: 0.018 },
    wLargeLay:  { d: 0.98, r: 0.435, ri: 0.018 },
    wPos:       { d: 0.88, r: 0.490, ri: 0.022 },
    wScl:       { d: 0.96, r: 0.560, ri: 0.020 },
    velYMult:   0.82,
    switcherR:  1.00,
    switcherD:  null,
    hsScaleApp: 0.88,
    hsScaleSw:  0.95,
    wpResp:     0.72,
    wpDamp:     1.28,
    hsResp:     0.66,
    hsDamp:     0.88,
    opResp:     0.35,
    folderStiff: 345,
    folderDamp:  37.2
  },
  "iOS 16 极致舒缓": {
    openCenter: { d: 1.12, r: 0.520, ri: 0.020 },
    openEdge:   { d: 1.12, r: 0.470, ri: 0.020 },
    topLay:     { d: 1.10, r: 0.510, ri: 0.020 },
    topPos:     { d: 0.89, r: 0.590, ri: 0.024 },
    topScl:     { d: 0.95, r: 0.630, ri: 0.022 },
    botLay:     { d: 1.10, r: 0.475, ri: 0.020 },
    botPos:     { d: 0.89, r: 0.620, ri: 0.024 },
    botScl:     { d: 0.95, r: 0.630, ri: 0.022 },
    wSmallLay:  { d: 1.10, r: 0.510, ri: 0.020 },
    wMedLay:    { d: 1.00, r: 0.455, ri: 0.020 },
    wLargeLay:  { d: 1.00, r: 0.495, ri: 0.020 },
    wPos:       { d: 0.90, r: 0.560, ri: 0.024 },
    wScl:       { d: 0.97, r: 0.630, ri: 0.022 },
    velYMult:   0.86,
    switcherR:  1.12,
    switcherD:  null,
    hsScaleApp: 0.86,
    hsScaleSw:  0.94,
    wpResp:     0.84,
    wpDamp:     1.32,
    hsResp:     0.78,
    hsDamp:     0.90,
    opResp:     0.42,
    folderStiff: 260,
    folderDamp:  33.2
  },
  "iOS 18 原厂参数": {
    openCenter: { d: 1.10, r: 0.400, ri: 0.016 },
    openEdge:   { d: 1.10, r: 0.340, ri: 0.016 },
    topLay:     { d: 1.10, r: 0.425, ri: 0.016 },
    topPos:     { d: 0.86, r: 0.500, ri: 0.020 },
    topScl:     { d: 0.92, r: 0.550, ri: 0.018 },
    botLay:     { d: 1.10, r: 0.375, ri: 0.016 },
    botPos:     { d: 0.86, r: 0.550, ri: 0.020 },
    botScl:     { d: 0.92, r: 0.550, ri: 0.018 },
    wSmallLay:  { d: 1.10, r: 0.425, ri: 0.016 },
    wMedLay:    { d: 0.96, r: 0.350, ri: 0.016 },
    wLargeLay:  { d: 0.96, r: 0.400, ri: 0.016 },
    wPos:       { d: 0.88, r: 0.450, ri: 0.020 },
    wScl:       { d: 0.96, r: 0.540, ri: 0.018 },
    velYMult:   0.76,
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
    openCenter: { d: 0.88, r: 0.420, ri: 0.016 },
    openEdge:   { d: 0.88, r: 0.380, ri: 0.016 },
    topLay:     { d: 0.93, r: 0.445, ri: 0.016 },
    topPos:     { d: 0.82, r: 0.515, ri: 0.020 },
    topScl:     { d: 0.89, r: 0.560, ri: 0.018 },
    botLay:     { d: 0.93, r: 0.415, ri: 0.016 },
    botPos:     { d: 0.83, r: 0.545, ri: 0.020 },
    botScl:     { d: 0.89, r: 0.560, ri: 0.018 },
    wSmallLay:  { d: 0.93, r: 0.445, ri: 0.016 },
    wMedLay:    { d: 0.90, r: 0.395, ri: 0.016 },
    wLargeLay:  { d: 0.90, r: 0.435, ri: 0.016 },
    wPos:       { d: 0.84, r: 0.490, ri: 0.020 },
    wScl:       { d: 0.92, r: 0.560, ri: 0.018 },
    velYMult:   0.82,
    switcherR:  1.00,
    switcherD:  0.86,
    hsScaleApp: 0.88,
    hsScaleSw:  0.95,
    wpResp:     0.72,
    wpDamp:     1.14,
    hsResp:     0.66,
    hsDamp:     0.84,
    opResp:     0.35,
    folderStiff: 340,
    folderDamp:  33.0
  }
};

// Captured untouched iOS 27 stock values for 100% clean restore when toggled off
let switcherSettings = null;
let homeIconSettings = null;
let capturingFresh = false;
let resetHookInstalled = false;
const stockSprings = new Map();    // key -> { obj, d, r, ri, td, tr }
const stockNumbers = new Map();    // key -> { host, key, val }
const stockBools = new Map();      // key -> { host, key, val }
const stockCA = new Map();         // key -> { obj, mass, stiffness, damping }
const extraOpenSprings = [];       // auto-discovered iOS 27 ZoomUp springs
const extraCloseSprings = [];      // auto-discovered iOS 27 ZoomDown / Widget springs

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

function setBoolProp(host, key, val) {
  const setter = "set" + cap(key) + ":";
  if (!host || !host.respondsToSelector_(setter)) return false;
  try { host.call(setter, !!val); return true; } catch (e) { return false; }
}

function installResetGuard() {
  if (resetHookInstalled || typeof hook !== "function") return;
  if (!cls("SBFluidSwitcherAnimationSettings")) return;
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

    // Auto-discover any brand-new iOS 27 ZoomUp / ZoomDown / Genie / Widget springs via archiveDictionary
    extraOpenSprings.length = 0;
    extraCloseSprings.length = 0;
    const allKnown = new Set([
      ...OPEN_CENTER_SPRINGS, ...OPEN_EDGE_SPRINGS,
      ...CLOSE_TOP_LAY, ...CLOSE_TOP_POS, ...CLOSE_TOP_SCL,
      ...CLOSE_BOT_LAY, ...CLOSE_BOT_POS, ...CLOSE_BOT_SCL,
      ...WIDGET_SMALL_LAY, ...WIDGET_SMALL_POS, ...WIDGET_SMALL_SCL,
      ...WIDGET_MED_LAY, ...WIDGET_MED_POS, ...WIDGET_MED_SCL,
      ...WIDGET_LARGE_LAY, ...WIDGET_LARGE_POS, ...WIDGET_LARGE_SCL,
      ...INTERRUPT_EXTRA_SPRINGS, ...SWITCHER_SPRINGS, ...DEPTH_SPRINGS
    ]);
    try {
      if (switcherSettings.respondsToSelector_("archiveDictionary")) {
        const arch = switcherSettings.archiveDictionary();
        if (arch && typeof arch === "object") {
          for (const k of Object.keys(arch)) {
            if (allKnown.has(k)) continue;
            const low = k.toLowerCase();
            if (!low.includes("settings")) continue;
            const isOpen = low.includes("zoomup") || low.includes("applaunch") || (low.includes("genie") && low.includes("up"));
            const isClose = low.includes("zoomdown") || (low.includes("genie") && low.includes("down")) || (low.includes("widget") && low.includes("zoom"));
            if (!isOpen && !isClose) continue;
            const cand = getProp(switcherSettings, k);
            if (cand && cand.respondsToSelector_("response") && cand.respondsToSelector_("setResponse:")) {
              if (isOpen) extraOpenSprings.push(k);
              else extraCloseSprings.push(k);
              allKnown.add(k);
            }
          }
        }
      }
    } catch (e) {}

    for (const key of allKnown) {
      const liveSp = getProp(switcherSettings, key);
      if (!liveSp || !liveSp.respondsToSelector_("setResponse:")) continue;
      const origSp = getProp(stockSrc, key) || liveSp;
      const rec = readSpringProps(origSp);
      rec.obj = liveSp;
      stockSprings.set(key, rec);
    }

    for (const key of [...DEPTH_NUMBERS, ...INTERRUPT_NUMBERS, ...EXTRA_CLASSIC_NUMBERS]) {
      const setter = "set" + cap(key) + ":";
      if (!switcherSettings.respondsToSelector_(key) || !switcherSettings.respondsToSelector_(setter)) continue;
      const raw = getProp(stockSrc, key);
      const val = Number(raw);
      if (Number.isFinite(val)) {
        stockNumbers.set(key, { host: switcherSettings, key, val });
      }
    }

    for (const key of BOOL_KEYS) {
      const setter = "set" + cap(key) + ":";
      if (!switcherSettings.respondsToSelector_(key) || !switcherSettings.respondsToSelector_(setter)) continue;
      stockBools.set(key, { host: switcherSettings, key, val: !!getProp(stockSrc, key) });
    }
  });

  // 2. SBHHomeScreenDomain -> iconAnimationSettings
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
    const extraInfo = [];
    if (extraOpenSprings.length) extraInfo.push("开+" + extraOpenSprings.join(","));
    if (extraCloseSprings.length) extraInfo.push("关+" + extraCloseSprings.join(","));
    log("经典 iOS 18 动画 v1.2.0 就绪: 捕获 " + stockSprings.size + " 组弹簧 / " + stockNumbers.size + " 项参数" +
        (extraInfo.length ? " (" + extraInfo.join(" ") + ")" : ""));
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
  for (const item of stockBools.values()) {
    setBoolProp(item.host, item.key, item.val);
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

function applySpringGroup(keys, spec, spd, lo, hi, allowImpulse) {
  for (const key of keys) {
    const rec = stockSprings.get(key);
    if (!rec) continue;
    writeSpring(rec.obj, {
      d: spec.d,
      r: clamp(spec.r * spd, lo, hi),
      ri: allowImpulse ? spec.ri : (rec.ri !== null ? rec.ri : 0)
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

  restoreAllStock();

  const presetName = strPref("preset", "iOS 16-18 经典优雅");
  const P = PRESETS[presetName] || PRESETS["iOS 16-18 经典优雅"];
  // Backwards-compatible fallback to old speedScale if user hasn't touched openSpeed/closeSpeed yet
  const legacySpd = numPref("speedScale", 1.0);
  const openSpd = clamp(pref("openSpeed") !== null && pref("openSpeed") !== undefined ? numPref("openSpeed", 1.0) : legacySpd, 0.65, 1.50);
  const closeSpd = clamp(pref("closeSpeed") !== null && pref("closeSpeed") !== undefined ? numPref("closeSpeed", 1.0) : legacySpd, 0.65, 1.50);
  const interruptOn = boolPref("smoothInterrupt", true);
  const wpOn = boolPref("wallpaperZoom", true);
  const wpScale = clamp(numPref("wallpaperScale", 1.20), 1.00, 1.34);
  const fullOn = boolPref("fullRestore", true);

  // 1. App Open (Zoom Up) springs -> brisk yet unmistakably graceful iOS 16-18 glide!
  applySpringGroup([...OPEN_CENTER_SPRINGS, ...extraOpenSprings], P.openCenter, openSpd, 0.24, 0.90, interruptOn);
  applySpringGroup(OPEN_EDGE_SPRINGS, P.openEdge, openSpd, 0.22, 0.85, interruptOn);

  // 2. App & Widget Close (Zoom Down) springs -> silky, unhurried return arcs (NEVER jarring slap-shut!)
  applySpringGroup(CLOSE_TOP_LAY, P.topLay, closeSpd, 0.26, 0.88, interruptOn);
  applySpringGroup(CLOSE_TOP_POS, P.topPos, closeSpd, 0.30, 0.95, interruptOn);
  applySpringGroup(CLOSE_TOP_SCL, P.topScl, closeSpd, 0.32, 0.98, interruptOn);

  applySpringGroup(CLOSE_BOT_LAY, P.botLay, closeSpd, 0.25, 0.85, interruptOn);
  applySpringGroup(CLOSE_BOT_POS, P.botPos, closeSpd, 0.30, 0.98, interruptOn);
  applySpringGroup(CLOSE_BOT_SCL, P.botScl, closeSpd, 0.32, 0.98, interruptOn);

  // Individual Small / Medium / Large Widget zoom-down springs + retargetImpulse for silky widget interrupts!
  applySpringGroup(WIDGET_SMALL_LAY, P.wSmallLay, closeSpd, 0.26, 0.88, interruptOn);
  applySpringGroup(WIDGET_MED_LAY,   P.wMedLay,   closeSpd, 0.24, 0.85, interruptOn);
  applySpringGroup(WIDGET_LARGE_LAY, P.wLargeLay, closeSpd, 0.26, 0.88, interruptOn);
  applySpringGroup([...WIDGET_SMALL_POS, ...WIDGET_MED_POS, ...WIDGET_LARGE_POS], P.wPos, closeSpd, 0.28, 0.95, interruptOn);
  applySpringGroup([...WIDGET_SMALL_SCL, ...WIDGET_MED_SCL, ...WIDGET_LARGE_SCL], P.wScl, closeSpd, 0.32, 0.98, interruptOn);

  // Any auto-discovered iOS 27 genie/widget close springs
  for (const key of extraCloseSprings) {
    const low = key.toLowerCase();
    const spec = low.includes("scale") ? P.wScl : low.includes("position") ? P.wPos : P.topLay;
    applySpringGroup([key], spec, closeSpd, 0.26, 0.96, interruptOn);
  }

  // Soften fast-swipe velocity multiplier so flicking up fast never turns closing into a jarring snap!
  if (switcherSettings) {
    setNumProp(switcherSettings, "zoomDownVelocityYLayoutResponseMultiplier", P.velYMult);
    setNumProp(switcherSettings, "zoomDownVelocityXPositionResponseMultiplier", 1.20);
  }

  // 3. Interruptible Animation & Widget Interrupt Optimization!
  if (interruptOn && switcherSettings) {
    // Eliminate 0.25s tap-lock delay during morph so interrupting any app/widget close responds IMMEDIATELY!
    setNumProp(switcherSettings, "disableTapDuringMorphFromInAppViewTransitionDelay", 0.0);
    setNumProp(switcherSettings, "disallowAcceleratedHomeButtonPressTransitionPercentage", 0.0);

    // Enable fluid icon zoom on medium & large widgets + refine widget scale overshoot for clean mid-air interrupts!
    setBoolProp(switcherSettings, "allowIconZoomFromMediumWidgets", true);
    setBoolProp(switcherSettings, "allowIconZoomFromLargeWidgets", true);
    setNumProp(switcherSettings, "zoomDownWidgetScaleOvershootMinimumMultiplier", 0.90);
    setNumProp(switcherSettings, "zoomDownWidgetScaleOvershootMaximumMultiplier", 0.84);
    setNumProp(switcherSettings, "zoomDownWidgetScaleOvershootDuration", 0.08);

    // Fluid retargetImpulse on arc swipe & corner-radius transition during rapid back-to-back interrupts
    const arcSp = stockSprings.get("arcSwipeSettings");
    if (arcSp) writeSpring(arcSp.obj, { d: 0.86, r: clamp(0.49 * openSpd, 0.28, 0.85), ri: 0.020 });
    const corSp = stockSprings.get("appToSwitcherCornerRadiusSettings");
    if (corSp) writeSpring(corSp.obj, { d: 0.95, r: clamp(0.46 * closeSpd, 0.26, 0.85), ri: 0.020 });
  }

  // 4. Classic Wallpaper Zoom & Home Screen Pullback Depth!
  if (wpOn && switcherSettings) {
    const swWp = wpScale > 1.0 ? (1.0 + (wpScale - 1.0) * 0.5) : 1.0;
    const avgSpd = (openSpd + closeSpd) * 0.5;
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
    if (wpSp) writeSpring(wpSp.obj, { d: P.wpDamp, r: clamp(P.wpResp * avgSpd, 0.42, 1.25), ri: interruptOn ? 0.028 : 0.020 });
    const hsSp = stockSprings.get("homeScreenScaleSettings");
    if (hsSp) writeSpring(hsSp.obj, { d: P.hsDamp, r: clamp(P.hsResp * avgSpd, 0.40, 1.15), ri: interruptOn ? 0.018 : 0.0 });
    const opSp = stockSprings.get("homeScreenOpacitySettings");
    if (opSp) writeSpring(opSp.obj, { d: 1.0, r: clamp(P.opResp * avgSpd, 0.22, 0.68) });

    if (homeIconSettings && stockNumbers.has("home.maxAppLaunchWallpaperScale")) {
      setNumProp(homeIconSettings, "maxAppLaunchWallpaperScale", Math.max(1.10, wpScale * 0.95));
    }
  }

  // 5. Switcher Cards, Bottom-Bar Swipe & Folder/Unlock Polish
  if (fullOn) {
    const avgSpd = (openSpd + closeSpd) * 0.5;
    if (switcherSettings) {
      setNumProp(switcherSettings, "dosidoScale", 0.80);
      setNumProp(switcherSettings, "dosidoScaleUpDelay", 0.137);
      setNumProp(switcherSettings, "homeScreenCenterZoomInitialScale", 0.86);
    }

    const switcherTargets = {
      layoutSettings: { d: P.switcherD || 0.845, r: 0.515 * P.switcherR * avgSpd, ri: interruptOn ? 0.014 : 0.0, td: 0.577, tr: 0.145 },
      toggleAppSwitcherSettings: { d: P.switcherD || 1.0, r: 0.41 * P.switcherR * avgSpd },
      dosidoSettings: { d: P.switcherD || 1.0, r: 0.43 * P.switcherR * avgSpd, ri: interruptOn ? 0.016 : 0.0 },
      dosidoScaleDownSettings: { d: P.switcherD || 1.0, r: 0.325 * P.switcherR * avgSpd },
      dosidoScaleUpSettings: { d: P.switcherD || 1.0, r: 0.48 * P.switcherR * avgSpd },
      crossblurDosidoSettings: { d: P.switcherD || 1.0, r: 0.43 * P.switcherR * avgSpd },
      slideUpSettings: { d: P.switcherD || 1.0, r: 0.41 * P.switcherR * avgSpd },
      appSelectionSquishSettings: { d: 0.975, r: 0.35 * P.switcherR * openSpd },
      coverSheetFlyInScaleSettings: { d: P.switcherD || 1.0, r: 0.45 * P.switcherR * avgSpd },
      backdropBlurSettings: { d: 1.0, r: 0.44 * P.switcherR * avgSpd }
    };
    for (const [key, tgt] of Object.entries(switcherTargets)) {
      const rec = stockSprings.get(key);
      if (!rec) continue;
      writeSpring(rec.obj, {
        d: tgt.d,
        r: clamp(tgt.r, 0.22, 0.95),
        ri: tgt.ri,
        td: tgt.td,
        tr: tgt.tr
      });
    }

    const invSq = 1 / (avgSpd * avgSpd);
    const invLin = 1 / avgSpd;
    for (const subKey of ["folderOpenSettings", "folderCloseSettings"]) {
      const ca = stockCA.get(subKey);
      if (!ca) continue;
      safe("applyFolderCA", () => {
        if (ca.obj.respondsToSelector_("setMass:")) ca.obj.setMass_(1.0);
        ca.obj.setStiffness_(clamp(P.folderStiff * invSq, 120, 650));
        ca.obj.setDamping_(clamp(P.folderDamp * invLin, 18, 70));
      });
    }
    const unlockCA = stockCA.get("unlockSettings");
    if (unlockCA && Number.isFinite(unlockCA.stiffness) && unlockCA.stiffness > 0) {
      safe("applyUnlockCA", () => {
        const factor = P.switcherR * avgSpd;
        unlockCA.obj.setStiffness_(clamp(unlockCA.stiffness / (factor * factor), 80, 1200));
        unlockCA.obj.setDamping_(clamp(unlockCA.damping / factor, 14, 120));
      });
    }
  }

  log("已应用「" + presetName + "」(开 " + openSpd.toFixed(2) + "x / 关 " + closeSpd.toFixed(2) + "x, 打断优化=" + (interruptOn ? "开" : "关") + ", 壁纸=" + (wpOn ? wpScale.toFixed(2) + "x" : "原厂") + ")");
}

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
