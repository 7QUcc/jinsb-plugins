// FlymeWindow v1.2.2 (魅族自由小窗 - 零空转低功耗版) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Highlights:
//  1. Authentic Flyme 1/4-circle frosted Fan Dock (press-slide-release OR short-swipe-tap) + 4-column App Grid.
//  2. Complete modern visual makeover of MilkyWay windows:
//       - 22pt continuous corners + frosted glass top bar (auto Dark/Light) + centered pill drag handle.
//       - Hides confusing legacy 3 bare dots & awkward top-right resize dot.
//       - Top-right 3 crystal-clear SF Symbol buttons: Dock-to-Bubble, Fullscreen, Close.
//       - Top-left subtle mini app icon for instant identity.
//  3. Natural Android/Flyme corner resize handles at bottom-left & bottom-right corners:
//       - Drag inward/outward for smooth aspect-locked resizing.
//       - Pull past 88% screen width -> haptic + blue glow border -> release for seamless true fullscreen!
//  4. Full 120Hz CoreAnimation spring physics (CASpringAnimation) for open, close, bubble dock/restore,
//     out-of-bounds bounce-back, fan dock fan-out, icon hover bounce, and grid drawer slide.

const TAG = 0x4657494E;
const DRESS_TAG = 884210;
const BL_RESIZE_TAG = 884211;
const BR_RESIZE_TAG = 884212;
const FULLSCREEN_THRESHOLD = 0.86;

let active = true;
const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const app = () => cls("UIApplication").sharedApplication();
const color = name => cls("UIColor")[name]();
const rgba = (r, g, b, a) => cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, a);
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined || String(v) === "" ? d : String(v); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) && n > 0 ? n : d; };

if (typeof newClass !== "function") {
  log("需要在 jinsb Log 页右上角齿轮开启 Stay without jinsb 才能运行完整手势与美化");
}

// ---------------- Display & Geometry ----------------
function sceneNow() {
  try {
    const sm = app().windowSceneManager();
    if (sm) {
      const s = sm.activeDisplayWindowScene();
      if (s) return s;
    }
  } catch (e) {}
  try {
    const all = (app().connectedScenes().allObjects() || []).filter(s => s.isKindOfClass_(cls("UIWindowScene")));
    return all.find(s => Number(s.activationState()) === 0) || all[0] || null;
  } catch (e) { return null; }
}

let lastTrackedOrient = 1;

function toList(col) {
  if (!col) return [];
  if (Array.isArray(col)) return col;
  try {
    if (col.respondsToSelector_ && col.respondsToSelector_("allObjects")) {
      return col.allObjects() || [];
    }
  } catch (e) {}
  return [];
}

function frontmostSceneOrientation() {
  return safe("sceneOrient", () => {
    const front = app()._accessibilityFrontMostApplication();
    if (!front) return 0; // Home Screen -> portrait on bar iPhones
    const bid = String(front.bundleIdentifier() || "");
    if (!bid) return 0;

    // 1. Direct SpringBoard helper if present
    try {
      if (app().respondsToSelector_("_frontMostAppOrientation")) {
        const fo = Number(app()._frontMostAppOrientation());
        if (fo >= 1 && fo <= 4) return fo;
      }
    } catch (e) {}

    // 2. Inspect live FBScene (allScenes returns NSSet on SBSceneManager -> must call allObjects!)
    let mgr = null;
    const wsCls = cls("SBMainWorkspace");
    if (wsCls && wsCls.respondsToSelector_("sharedInstance")) {
      const ws = wsCls.sharedInstance();
      if (ws && ws.respondsToSelector_("sceneManager")) mgr = ws.sceneManager();
    }
    if (!mgr) {
      const fbCls = cls("FBSceneManager");
      if (fbCls && fbCls.respondsToSelector_("sharedInstance")) mgr = fbCls.sharedInstance();
    }
    if (mgr && mgr.respondsToSelector_("allScenes")) {
      for (const sc of toList(mgr.allScenes())) {
        const sid = sc && sc.respondsToSelector_("identifier") ? String(sc.identifier() || "") : "";
        if (!sid || !sid.includes(bid)) continue;
        if (sc.respondsToSelector_("clientSettings")) {
          const cs = sc.clientSettings();
          if (cs && cs.respondsToSelector_("interfaceOrientation")) {
            const co = Number(cs.interfaceOrientation());
            if (co >= 1 && co <= 4) return co;
          }
        }
        if (sc.respondsToSelector_("settings")) {
          const st = sc.settings();
          if (st && st.respondsToSelector_("interfaceOrientation")) {
            const so = Number(st.interfaceOrientation());
            if (so >= 1 && so <= 4) return so;
          }
        }
      }
    }
    return 0;
  }) || 0;
}

function orientation() {
  // 1. Live frontmost app FBScene orientation (accurate in landscape games even with Portrait Lock ON!)
  const scO = frontmostSceneOrientation();
  if (scO >= 1 && scO <= 4) return scO;

  // 2. SpringBoard activeInterfaceOrientation
  try {
    const ao = Number(app().activeInterfaceOrientation());
    if (ao >= 2 && ao <= 4) return ao;
  } catch (e) {}

  // 3. Fallback to UIDevice orientation when an app is open
  try {
    const front = app()._accessibilityFrontMostApplication();
    if (front) {
      const dev = cls("UIDevice").currentDevice();
      if (dev) {
        if (!dev.isGeneratingDeviceOrientationNotifications()) dev.beginGeneratingDeviceOrientationNotifications();
        const d = Number(dev.orientation());
        if (d === 3 || d === 4) return d;
      }
    }
  } catch (e) {}

  return 1;
}

let cachedUpright = null;
function uprightSize() {
  if (cachedUpright) return cachedUpright;
  const s = sceneNow();
  const b = s ? s.screen().bounds() : cls("UIScreen").mainScreen().bounds();
  const w = Number(b[2]) || 393, h = Number(b[3]) || 852;
  cachedUpright = [Math.min(w, h), Math.max(w, h)];
  return cachedUpright;
}

function isScreenLocked() {
  return safe("lockState", () => {
    const mgr = cls("SBLockScreenManager").sharedInstance();
    if (!mgr) return false;
    if (mgr.respondsToSelector_("isUILocked")) return !!mgr.isUILocked();
    if (mgr.respondsToSelector_("isLockScreenVisible")) return !!mgr.isLockScreenVisible();
    return false;
  }) === true;
}

function screenSize() {
  const [W, H] = uprightSize();
  return orientation() >= 3 ? [H, W] : [W, H];
}

function screenScale() {
  try { return Number(cls("UIScreen").mainScreen().scale()) || 3; } catch (e) { return 3; }
}

function toFixedRect(rect, o) {
  const [W, H] = uprightSize();
  const side = o >= 3;
  const s = side ? [H, W] : [W, H];
  const [x, y, w, h] = rect;
  const dx = x + w / 2 - s[0] / 2, dy = y + h / 2 - s[1] / 2;
  const [cx, cy] = o === 2 ? [-dx, -dy] : o === 3 ? [-dy, dx] : o === 4 ? [dy, -dx] : [dx, dy];
  const [a, b] = side ? [h, w] : [w, h];
  return [W / 2 + cx - a / 2, H / 2 + cy - b / 2, a, b];
}

function fixedPointToInterface(pt, o) {
  const [W, H] = uprightSize();
  const fx = Number(pt[0]), fy = Number(pt[1]);
  if (o === 2) return [W - fx, H - fy];
  if (o === 3) return [fy, W - fx];
  if (o === 4) return [H - fy, fx];
  return [fx, fy];
}

function fixedVecToInterface(vec, o) {
  const vx = Number(vec[0]), vy = Number(vec[1]);
  if (o === 2) return [-vx, -vy];
  if (o === 3) return [vy, -vx];
  if (o === 4) return [-vy, vx];
  return [vx, vy];
}

function safeInsets(o) {
  if (o >= 3) return { top: 18, bottom: 24, left: 54, right: 54 };
  const [, H] = screenSize();
  return H >= 812 ? { top: 60, bottom: 34, left: 8, right: 8 } : { top: 24, bottom: 12, left: 8, right: 8 };
}

function orientContainer(view, W, H, o) {
  const side = o >= 3;
  const angle = [0, 0, Math.PI, Math.PI / 2, -Math.PI / 2][o];
  const c = Math.cos(angle), s = Math.sin(angle);
  view.setTransform_([1, 0, 0, 1, 0, 0]);
  view.setBounds_([0, 0, W, H]);
  view.setCenter_(side ? [H / 2, W / 2] : [W / 2, H / 2]);
  view.setTransform_([c, s, -s, c, 0, 0]);
}

function haptic(style) {
  safe("haptic", () => {
    const gen = cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(style === undefined ? 1 : style);
    gen.prepare();
    gen.impactOccurred();
  });
}

// ---------------- 120Hz CoreAnimation Spring & Timing Engine ----------------
function springAnim(keyPath, fromVal, toVal, damping, stiffness, mass) {
  const a = cls("CASpringAnimation").animationWithKeyPath_(keyPath);
  if (fromVal !== null && fromVal !== undefined) a.setFromValue_(fromVal);
  if (toVal !== null && toVal !== undefined) a.setToValue_(toVal);
  a.setDamping_(damping || 20);
  a.setStiffness_(stiffness || 300);
  a.setMass_(mass || 0.9);
  a.setInitialVelocity_(2.0);
  const dur = Number(a.settlingDuration());
  a.setDuration_(dur > 0.08 && dur < 1.5 ? dur : 0.42);
  return a;
}

function basicAnim(keyPath, fromVal, toVal, duration) {
  const a = cls("CABasicAnimation").animationWithKeyPath_(keyPath);
  if (fromVal !== null && fromVal !== undefined) a.setFromValue_(fromVal);
  if (toVal !== null && toVal !== undefined) a.setToValue_(toVal);
  a.setDuration_(duration || 0.22);
  const tf = cls("CAMediaTimingFunction").functionWithName_("easeInEaseOut");
  if (tf) a.setTimingFunction_(tf);
  return a;
}

function springScale(view, fromS, toS, damping, stiffness) {
  safe("springScale", () => {
    const l = view.layer();
    if (!l) return;
    l.addAnimation_forKey_(springAnim("transform.scale", fromS, toS, damping || 18, stiffness || 320, 0.85), "fw_scale");
  });
}

function fadeLayer(view, fromA, toA, duration) {
  safe("fadeLayer", () => {
    view.setAlpha_(toA);
    const l = view.layer();
    if (l) l.addAnimation_forKey_(basicAnim("opacity", fromA, toA, duration || 0.2), "fw_fade");
  });
}

function springMoveCenter(view, fromPt, toPt, damping, stiffness) {
  safe("springMove", () => {
    view.setCenter_(toPt);
    const l = view.layer();
    const NV = cls("NSValue");
    if (!l || !NV) return;
    const vFrom = NV.valueWithCGPoint_(fromPt);
    const vTo = NV.valueWithCGPoint_(toPt);
    l.addAnimation_forKey_(springAnim("position", vFrom, vTo, damping || 21, stiffness || 300, 0.9), "fw_pos");
  });
}

function springMoveFrame(view, targetFrame, damping, stiffness) {
  safe("springFrame", () => {
    const oldF = view.frame();
    const oldCx = Number(oldF[0]) + Number(oldF[2]) / 2;
    const oldCy = Number(oldF[1]) + Number(oldF[3]) / 2;
    const oldW = Math.max(1, Number(oldF[2]));
    const newCx = Number(targetFrame[0]) + Number(targetFrame[2]) / 2;
    const newCy = Number(targetFrame[1]) + Number(targetFrame[3]) / 2;
    const newW = Math.max(1, Number(targetFrame[2]));
    view.setFrame_(targetFrame);
    if (view.respondsToSelector_("layoutSubviews")) view.layoutSubviews();
    const l = view.layer();
    const NV = cls("NSValue");
    if (l && NV) {
      l.addAnimation_forKey_(springAnim("position", NV.valueWithCGPoint_([oldCx, oldCy]), NV.valueWithCGPoint_([newCx, newCy]), damping || 22, stiffness || 290, 0.9), "fw_pos");
      const ratio = oldW / newW;
      if (Math.abs(ratio - 1) > 0.03 && ratio > 0.2 && ratio < 4) {
        l.addAnimation_forKey_(springAnim("transform.scale", ratio, 1.0, damping || 22, stiffness || 290, 0.9), "fw_scale");
      }
    }
  });
}

function makeSymbolImage(names, pointSize, weight) {
  return safe("sfSymbol", () => {
    const UIImage = cls("UIImage");
    const Cfg = cls("UIImageSymbolConfiguration");
    const cfg = Cfg ? Cfg.configurationWithPointSize_weight_(pointSize || 11.5, weight || 6) : null;
    for (const n of names) {
      let img = cfg && UIImage.respondsToSelector_("systemImageNamed:withConfiguration:")
        ? UIImage.systemImageNamed_withConfiguration_(n, cfg)
        : UIImage.systemImageNamed_(n);
      if (img) return img;
    }
    return null;
  });
}

// ---------------- App Discovery & Icons ----------------
const COMMON_SYSTEM_APPS = [
  "com.apple.mobilesafari",
  "com.apple.Preferences",
  "com.apple.mobilenotes",
  "com.apple.calculator",
  "com.apple.mobileslideshow",
  "com.apple.MobileSMS",
  "com.apple.mobilecal",
  "com.apple.weather",
  "com.apple.Music",
  "com.apple.DocumentsApp",
  "com.apple.mobilemail"
];

const iconCache = cls("NSCache").alloc().init();
iconCache.setCountLimit_(140);
let appEntries = [];

function getAppIcon(bid) {
  if (!bid) return null;
  const cached = iconCache.objectForKey_(bid);
  if (cached) return cached;
  const img = safe("icon", () => {
    const UIImage = cls("UIImage");
    if (UIImage && UIImage.respondsToSelector_("_applicationIconImageForBundleIdentifier:format:scale:")) {
      return UIImage._applicationIconImageForBundleIdentifier_format_scale_(bid, 2, screenScale());
    }
    return null;
  });
  if (img) iconCache.setObject_forKey_(img, bid);
  return img;
}

function getRunningBundleIDs() {
  const running = new Set();
  safe("runningApps", () => {
    const ctrl = cls("SBApplicationController").sharedInstance();
    if (!ctrl || !ctrl.respondsToSelector_("runningApplications")) return;
    for (const a of toList(ctrl.runningApplications())) {
      const bid = a && a.bundleIdentifier ? String(a.bundleIdentifier()) : "";
      if (bid) running.add(bid);
    }
  });
  return running;
}

function refreshAppList() {
  const running = getRunningBundleIDs();
  const pinnedRaw = strPref("pinnedApps", "微信,QQ,抖音,哔哩哔哩,小红书")
    .split(/[,，\n]+/)
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  const list = [];
  const seen = new Set();
  safe("listApps", () => {
    const ws = cls("LSApplicationWorkspace").defaultWorkspace();
    const all = ws ? ws.allInstalledApplications() : [];
    for (const p of all || []) {
      const bid = String(p.applicationIdentifier() || "");
      if (!bid || seen.has(bid)) continue;
      const kind = String(p.applicationType() || "");
      const isUser = kind === "User";
      const isCommonSys = COMMON_SYSTEM_APPS.includes(bid);
      if (!isUser && !isCommonSys) continue;
      if (bid.toLowerCase().includes("jinsb")) continue;
      seen.add(bid);
      const name = String(p.localizedName() || bid);
      const lowerName = name.toLowerCase(), lowerBid = bid.toLowerCase();
      let pinIndex = -1;
      for (let i = 0; i < pinnedRaw.length; i++) {
        if (lowerName.includes(pinnedRaw[i]) || lowerBid.includes(pinnedRaw[i])) {
          pinIndex = i;
          break;
        }
      }
      list.push({ bid, name, running: running.has(bid), pinIndex, isUser });
    }
  });

  list.sort((a, b) => {
    if (a.pinIndex >= 0 && b.pinIndex >= 0) return a.pinIndex - b.pinIndex;
    if (a.pinIndex >= 0) return -1;
    if (b.pinIndex >= 0) return 1;
    if (a.running !== b.running) return a.running ? -1 : 1;
    if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  appEntries = list;
  return list;
}

// ---------------- MilkyWay Window Control ----------------
function getMWWindows() {
  const out = [];
  safe("getMWWindows", () => {
    const PW = cls("MWPassthroughWindow");
    const WV = cls("MWWindowView");
    if (!PW || !WV) return;
    const holder = PW.contentHolder();
    if (!holder) return;
    for (const v of holder.subviews() || []) {
      if (v && v.isKindOfClass_(WV)) out.push(v);
    }
  });
  return out;
}

function findMWWindow(bid) {
  for (const w of getMWWindows()) {
    try { if (String(w.bundleIdentifier()) === bid) return w; } catch (e) {}
  }
  return null;
}

function openAppInWindow(bid) {
  if (!bid) return;
  log("小窗打开: " + bid);

  if (bubbles.has(bid)) {
    restoreBubble(bid);
    return;
  }
  const existing = findMWWindow(bid);
  if (existing) {
    safe("bringToFront", () => {
      existing.setHidden_(false);
      if (existing.superview()) existing.superview().bringSubviewToFront_(existing);
      springScale(existing, 0.94, 1.0, 16, 360);
    });
    return;
  }

  let triggered = false;
  safe("openInWindow", () => {
    const ItemCls = cls("SBSApplicationShortcutItem");
    if (!ItemCls) { log("缺少 SBSApplicationShortcutItem"); return; }
    const item = ItemCls.alloc().init();
    item.setType_("com.milkyway.reborn.openwindow");
    item.setBundleIdentifierToLaunch_(bid);
    item.setLocalizedTitle_("Open in Window");

    const provider = cls("SBHIconViewApplicationShortcutsContextMenuProvider");
    if (provider) {
      if (provider.instancesRespondToSelector_("shouldActivateApplicationShortcutItem:atIndex:forIconView:")) {
        let inst = null;
        try { inst = provider.alloc().init(); } catch (e) { inst = null; }
        if (!inst) { try { inst = provider.alloc(); } catch (e) { inst = null; } }
        if (inst) {
          inst.shouldActivateApplicationShortcutItem_atIndex_forIconView_(item, 0, null);
          triggered = true;
          return;
        }
      }
      if (provider.respondsToSelector_("activateShortcut:withBundleIdentifier:forIconView:")) {
        provider.activateShortcut_withBundleIdentifier_forIconView_(item, bid, null);
        triggered = true;
        return;
      }
    }

    const iconView = cls("SBIconView");
    if (iconView && iconView.respondsToSelector_("activateShortcut:withBundleIdentifier:forIconView:")) {
      iconView.activateShortcut_withBundleIdentifier_forIconView_(item, bid, null);
      triggered = true;
    }
  });

  if (!triggered) {
    log("未能触发 MilkyWay 入口，请确认已在 jinsb 开启 MilkyWay 并点击过 Inject");
    return;
  }

  // Catch lazily-created MWWindowView on very first open and apply full Flyme makeover + spring entrance
  for (const delay of [0.35, 0.75, 1.35, 2.1]) {
    after(delay, () => {
      if (!active) return;
      ensureMWHooks();
      for (const w of getMWWindows()) {
        if (!isDressed(w)) {
          dressMWWindow(w, true);
        }
      }
    });
  }
}

// ---------------- Auto Top/Bottom Split View (with Spring Animation) ----------------
function arrangeSplitView() {
  const wins = getMWWindows();
  if (!wins.length) { log("当前没有打开的小窗"); return; }
  for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);

  const o = orientation();
  const [W, H] = screenSize();
  const ins = safeInsets(o);
  const gap = 10;
  const usableX = ins.left, usableY = ins.top;
  const usableW = W - ins.left - ins.right;
  const usableH = H - ins.top - ins.bottom;

  haptic(1);
  if (o >= 3 && wins.length >= 2) {
    const halfW = Math.floor((usableW - gap) / 2);
    springMoveFrame(wins[0], [usableX, usableY, halfW, usableH], 22, 300);
    springMoveFrame(wins[1], [usableX + halfW + gap, usableY, usableW - halfW - gap, usableH], 22, 300);
  } else if (wins.length === 1) {
    const topH = Math.floor(usableH * 0.47);
    springMoveFrame(wins[0], [usableX, usableY, usableW, topH], 22, 300);
  } else {
    const halfH = Math.floor((usableH - gap) / 2);
    const a = wins[wins.length - 2], b = wins[wins.length - 1];
    springMoveFrame(a, [usableX, usableY, usableW, halfH], 22, 300);
    springMoveFrame(b, [usableX, usableY + halfH + gap, usableW, usableH - halfH - gap], 22, 300);
  }
}

// ============================================================
// Modern Flyme Window Makeover + Top-Right 3 SF Buttons +
// Bottom-Left & Bottom-Right Aspect Resize + 120Hz Animations
// ============================================================
const bubbles = new Map();
const closingSet = new Set();
let WinCtrlCls = null, winCtrl = null;
let resizeState = null; // { mw, corner, startX, startY, startF, titleH, aspect, hitFull }

function defaultSizeRatio() {
  const s = strPref("windowSize", "中 (68%)");
  if (s.includes("小")) return 0.58;
  if (s.includes("大")) return 0.80;
  return 0.68;
}

function isDressed(w) {
  return safe("isDressed", () => !!(w && w.viewWithTag_(DRESS_TAG))) === true;
}

function ownerMWWindow(view) {
  return safe("ownerMW", () => {
    const WV = cls("MWWindowView");
    if (!WV) return null;
    let cur = view;
    for (let i = 0; i < 8 && cur; i++) {
      if (cur.isKindOfClass_(WV)) return cur;
      cur = cur.superview();
    }
    return null;
  });
}

function animateCloseWindow(w) {
  if (!w) return;
  const bid = safe("cBid", () => String(w.bundleIdentifier() || "")) || "win";
  if (closingSet.has(bid)) return;
  closingSet.add(bid);
  haptic(0);
  removeBubble(bid);

  safe("animClose", () => {
    const l = w.layer();
    if (l) {
      l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.72, 0.18), "fw_close_s");
      l.addAnimation_forKey_(basicAnim("opacity", 1.0, 0.0, 0.17), "fw_close_o");
    }
    w.setAlpha_(0);
  });

  after(0.18, () => {
    closingSet.delete(bid);
    safe("doClose", () => w.closeButtonAction_(null));
  });
}

function animateExpandToFullscreen(w) {
  if (!w) return;
  const bid = safe("fBid", () => String(w.bundleIdentifier() || ""));
  if (!bid) return;
  if (closingSet.has(bid)) return;
  closingSet.add(bid);
  haptic(1);
  removeBubble(bid);

  safe("animFull", () => {
    const [W, H] = screenSize();
    springMoveFrame(w, [0, 0, W, H], 24, 340);
    fadeLayer(w, 1.0, 0.0, 0.22);
    app().launchApplicationWithIdentifier_suspended_(bid, false);
  });

  after(0.24, () => {
    closingSet.delete(bid);
    safe("closeAfterFull", () => w.closeButtonAction_(null));
  });
}

function makeTopIconButton(frame, symNames, tintCol, bgCol, target, action) {
  const b = cls("UIButton").buttonWithType_(0);
  b.setFrame_(frame);
  b.setAutoresizingMask_(1); // flexible left margin -> anchored to top-right
  b.setBackgroundColor_(bgCol);
  b.setClipsToBounds_(true);
  b.layer().setCornerRadius_(Math.min(frame[2], frame[3]) / 2);

  const img = makeSymbolImage(symNames, 10.5, 6);
  if (img) {
    b.setImage_forState_(img, 0);
    b.setTintColor_(tintCol);
  } else {
    // Crisp unicode fallback if an SF symbol name isn't present
    const fb = symNames[0].includes("xmark") ? "×" : symNames[0].includes("arrow.up") ? "⤢" : "−";
    b.setTitle_forState_(fb, 0);
    b.setTitleColor_forState_(tintCol, 0);
    b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(12));
  }
  b.addTarget_action_forControlEvents_(target, action, 64);
  return b;
}

function makeCornerHandle(wFrame, isRight, target) {
  const W = Number(wFrame[2]) || 240, H = Number(wFrame[3]) || 420;
  const hs = 36; // generous invisible 36x36 touch zone
  const x = isRight ? (W - hs) : 0;
  const y = H - hs;
  const h = cls("UIView").alloc().initWithFrame_([x, y, hs, hs]);
  h.setTag_(isRight ? BR_RESIZE_TAG : BL_RESIZE_TAG);
  h.setBackgroundColor_(color("clearColor"));
  h.setAutoresizingMask_(isRight ? (1 | 8) : (4 | 8)); // lock to bottom-right or bottom-left

  // Sleek curved corner indicator arc (two soft rounded bars forming a subtle L arc)
  const barCol = rgba(1, 1, 1, 0.52);
  const borderCol = rgba(0, 0, 0, 0.22).CGColor();
  const hBar = cls("UIView").alloc().initWithFrame_(isRight ? [hs - 19, hs - 6.5, 14, 3.5] : [5, hs - 6.5, 14, 3.5]);
  hBar.setTag_(901);
  hBar.setBackgroundColor_(barCol);
  hBar.layer().setCornerRadius_(1.75);
  hBar.layer().setBorderWidth_(0.4);
  hBar.layer().setBorderColor_(borderCol);
  hBar.setUserInteractionEnabled_(false);
  h.addSubview_(hBar);

  const vBar = cls("UIView").alloc().initWithFrame_(isRight ? [hs - 6.5, hs - 19, 3.5, 14] : [3, hs - 19, 3.5, 14]);
  vBar.setTag_(902);
  vBar.setBackgroundColor_(barCol);
  vBar.layer().setCornerRadius_(1.75);
  vBar.layer().setBorderWidth_(0.4);
  vBar.layer().setBorderColor_(borderCol);
  vBar.setUserInteractionEnabled_(false);
  h.addSubview_(vBar);

  const pan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(target, isRight ? "fw_resizeBR:" : "fw_resizeBL:");
  pan.setMaximumNumberOfTouches_(1);
  h.addGestureRecognizer_(pan);
  return h;
}

function setCornerGlow(mw, glowing) {
  safe("glow", () => {
    const l = mw.layer();
    if (!l) return;
    if (glowing) {
      l.setBorderWidth_(2.4);
      l.setBorderColor_(rgba(0.22, 0.60, 1.0, 0.98).CGColor());
    } else {
      l.setBorderWidth_(1.0);
      l.setBorderColor_(rgba(1, 1, 1, 0.30).CGColor());
    }
  });
}

function handleCornerResize(g, isRight) {
  const handle = g.view();
  const mw = ownerMWWindow(handle);
  if (!mw) return;
  const st = Number(g.state());
  const parent = mw.superview();
  if (!parent) return;

  const [W, H] = screenSize();
  const o = orientation();
  const ins = safeInsets(o);

  if (st === 1) {
    const f = mw.frame();
    const bar = mw.titleBar();
    const titleH = bar ? Number(bar.bounds()[3]) || 24 : 24;
    const pt = g.locationInView_(parent);
    const curW = Math.max(100, Number(f[2]));
    const curH = Math.max(140, Number(f[3]) - titleH);
    const screenAspect = H / W;
    // Keep clean aspect ratio (prefer screen aspect so app never looks squished)
    const aspect = (curH / curW > 0.45 && curH / curW < 2.6) ? (curH / curW) : screenAspect;
    resizeState = {
      mw, isRight,
      startPt: [Number(pt[0]), Number(pt[1])],
      startF: [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])],
      titleH, aspect, hitFull: false
    };
    parent.bringSubviewToFront_(mw);
    haptic(0);
    // Highlight dragged corner
    const b1 = handle.viewWithTag_(901), b2 = handle.viewWithTag_(902);
    if (b1) b1.setBackgroundColor_(color("systemBlueColor"));
    if (b2) b2.setBackgroundColor_(color("systemBlueColor"));
  } else if (st === 2 && resizeState && resizeState.mw.isEqual_(mw)) {
    const pt = g.locationInView_(parent);
    const dx = Number(pt[0]) - resizeState.startPt[0];
    const dy = Number(pt[1]) - resizeState.startPt[1];
    // 1:1 direct finger tracking: follow whichever axis (horizontal or vertical) moved further so the corner never lags behind your finger!
    const hDelta = isRight ? dx : -dx;
    const vDelta = dy / resizeState.aspect;
    const deltaW = Math.abs(hDelta) >= Math.abs(vDelta) ? hDelta : vDelta;

    const shortEdge = Math.min(W, H);
    const minW = Math.round(shortEdge * (o >= 3 ? 0.36 : 0.48));
    const maxW = Math.round(W * 0.94);
    const maxH = H - ins.top - ins.bottom + 8;

    let newW = Math.max(minW, Math.min(maxW, Math.round(resizeState.startF[2] + deltaW)));
    let newH = Math.round(resizeState.titleH + newW * resizeState.aspect);
    if (newH > maxH) {
      newH = maxH;
      newW = Math.max(minW, Math.round((newH - resizeState.titleH) / resizeState.aspect));
    }

    let newX = isRight ? resizeState.startF[0] : (resizeState.startF[0] + resizeState.startF[2] - newW);
    let newY = resizeState.startF[1];
    // Keep window comfortably inside horizontal screen bounds while expanding
    if (newX < 4) newX = 4;
    if (newX + newW > W - 4) newX = Math.max(4, W - newW - 4);
    if (newY + newH > H - 6) newY = Math.max(ins.top, H - newH - 6);

    mw.setFrame_([newX, newY, newW, newH]);
    mw.layoutSubviews();

    const shouldFull = boolPref("dragToFullscreen", true) && (newW >= W * FULLSCREEN_THRESHOLD || newH >= maxH - 12);
    if (shouldFull !== resizeState.hitFull) {
      resizeState.hitFull = shouldFull;
      setCornerGlow(mw, shouldFull);
      if (shouldFull) haptic(1);
    }
  } else if ((st === 3 || st === 4) && resizeState && resizeState.mw.isEqual_(mw)) {
    const b1 = handle.viewWithTag_(901), b2 = handle.viewWithTag_(902);
    if (b1) b1.setBackgroundColor_(rgba(1, 1, 1, 0.52));
    if (b2) b2.setBackgroundColor_(rgba(1, 1, 1, 0.52));
    const triggerFull = resizeState.hitFull && boolPref("dragToFullscreen", true);
    resizeState = null;
    setCornerGlow(mw, false);

    if (triggerFull) {
      animateExpandToFullscreen(mw);
    } else {
      // Gentle spring settle back into safe area if needed
      clampWindowIntoSafeArea(mw);
    }
  }
}

function clampWindowIntoSafeArea(mw) {
  safe("clampSafe", () => {
    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    const f = mw.frame();
    let x = Number(f[0]), y = Number(f[1]), w = Number(f[2]), h = Number(f[3]);
    let nx = x, ny = y;
    const minVisible = 64;
    if (nx < -w + minVisible) nx = 8;
    if (nx > W - minVisible) nx = W - w - 8;
    if (ny < ins.top) ny = ins.top + 4; // never stuck behind Dynamic Island!
    if (ny > H - ins.bottom - 44) ny = Math.max(ins.top + 4, H - ins.bottom - 68);
    if (Math.abs(nx - x) > 1 || Math.abs(ny - y) > 1) {
      springMoveCenter(mw, [x + w / 2, y + h / 2], [nx + w / 2, ny + h / 2], 20, 310);
    }
  });
}

function ensureWinCtrl() {
  if (winCtrl || typeof newClass !== "function") return;
  WinCtrlCls = newClass("FWWindowChromeController", "NSObject", {
    "fw_btnBubble:": ["v24@0:8@16", (self, orig, btn) => {
      const mw = ownerMWWindow(btn);
      if (!mw) return;
      haptic(0);
      if (boolPref("edgeBubble", true)) dockToBubble(mw);
      else safe("origMin", () => mw.minButtonAction_(null));
    }],
    "fw_btnFull:": ["v24@0:8@16", (self, orig, btn) => {
      const mw = ownerMWWindow(btn);
      if (!mw) return;
      if (boolPref("trueFullscreen", true)) animateExpandToFullscreen(mw);
      else {
        const [W, H] = screenSize();
        springMoveFrame(mw, [0, 0, W, H], 22, 300);
      }
    }],
    "fw_btnClose:": ["v24@0:8@16", (self, orig, btn) => {
      const mw = ownerMWWindow(btn);
      if (mw) animateCloseWindow(mw);
    }],
    "fw_resizeBL:": ["v24@0:8@16", (self, orig, g) => handleCornerResize(g, false)],
    "fw_resizeBR:": ["v24@0:8@16", (self, orig, g) => handleCornerResize(g, true)]
  });
  winCtrl = WinCtrlCls.alloc().init();
}

function dressMWWindow(w, animateEntrance) {
  if (!w || !boolPref("flymeStyle", true)) return;
  ensureWinCtrl();
  if (!winCtrl) return;

  safe("dressMW", () => {
    const already = isDressed(w);

    // 1. Position new window FIRST so bar.bounds() and w.bounds() match exact final geometry before adding autoresizing subviews!
    if (animateEntrance && !already) {
      positionAndPopWindow(w);
    }

    // 2. Modern continuous rounded corners & crisp glass border
    const layer = w.layer();
    if (layer) {
      layer.setCornerRadius_(22);
      if (layer.respondsToSelector_("setCornerCurve:")) layer.setCornerCurve_("continuous");
      layer.setBorderWidth_(1.0);
      layer.setBorderColor_(rgba(1, 1, 1, 0.30).CGColor());
    }

    // 3. Replace legacy ugly title bar & 4 cryptic dots with sleek frosted bar + top-right 3 SF buttons
    const bar = w.titleBar();
    if (bar && !already) {
      bar.setBackgroundColor_(color("clearColor"));
      bar.setClipsToBounds_(true);

      // Hide all 4 confusing legacy dots + legacy title text
      for (const prop of ["closeButton", "minButton", "maxButton", "sizeChanger", "titleLabel"]) {
        try {
          const old = w[prop]();
          if (old) {
            old.setHidden_(true);
            old.setAlpha_(0);
            old.setUserInteractionEnabled_(false);
          }
        } catch (e) {}
      }

      const bf = bar.bounds();
      const bw = Number(bf[2]) || Number(w.bounds()[2]) || 260;
      const bh = Number(bf[3]) || 24;

      const chrome = cls("UIView").alloc().initWithFrame_([0, 0, bw, bh]);
      chrome.setTag_(DRESS_TAG);
      chrome.setAutoresizingMask_(18);
      chrome.setBackgroundColor_(color("clearColor"));

      // System frosted glass bar background (auto Light/Dark)
      const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(10));
      blur.setFrame_([0, 0, bw, bh]);
      blur.setAutoresizingMask_(18);
      blur.setUserInteractionEnabled_(false);
      chrome.addSubview_(blur);

      // Subtle hairline divider under top bar
      const sep = cls("UIView").alloc().initWithFrame_([0, bh - 0.5, bw, 0.5]);
      sep.setAutoresizingMask_(2 | 8);
      sep.setBackgroundColor_(rgba(0.5, 0.5, 0.55, 0.25));
      sep.setUserInteractionEnabled_(false);
      chrome.addSubview_(sep);

      // Top-left subtle mini app icon
      const bid = safe("wBid", () => String(w.bundleIdentifier() || ""));
      const appImg = getAppIcon(bid);
      if (appImg) {
        const iconS = Math.max(14, Math.min(18, bh - 6));
        const iv = cls("UIImageView").alloc().initWithFrame_([12, Math.round((bh - iconS) / 2), iconS, iconS]);
        iv.setImage_(appImg);
        iv.setContentMode_(1);
        iv.setClipsToBounds_(true);
        iv.layer().setCornerRadius_(4.5);
        iv.setAutoresizingMask_(4);
        iv.setUserInteractionEnabled_(false);
        chrome.addSubview_(iv);
      }

      // Centered Flyme pill drag handle
      const pillW = 28, pillH = 4;
      const pill = cls("UIView").alloc().initWithFrame_([Math.round((bw - pillW) / 2), Math.round((bh - pillH) / 2), pillW, pillH]);
      pill.setBackgroundColor_(color("tertiaryLabelColor"));
      pill.layer().setCornerRadius_(2);
      pill.setAutoresizingMask_(1 | 4);
      pill.setUserInteractionEnabled_(false);
      chrome.addSubview_(pill);

      // Top-right 3 crystal-clear SF Symbol buttons: [Bubble] [Fullscreen] [Close]
      const btnS = Math.max(18, Math.min(20, bh - 4));
      const btnY = Math.round((bh - btnS) / 2);
      const gap = 6;
      const rightPad = 9;
      const xClose = bw - rightPad - btnS;
      const xFull = xClose - gap - btnS;
      const xBubble = xFull - gap - btnS;

      const softBg = rgba(0.5, 0.5, 0.55, 0.20);
      const redBg = rgba(1.0, 0.27, 0.23, 0.20);

      chrome.addSubview_(makeTopIconButton(
        [xBubble, btnY, btnS, btnS],
        ["pip.enter", "minus", "arrow.down.right.and.arrow.up.left"],
        color("labelColor"), softBg, winCtrl, "fw_btnBubble:"
      ));
      chrome.addSubview_(makeTopIconButton(
        [xFull, btnY, btnS, btnS],
        ["arrow.up.left.and.arrow.down.right", "plus"],
        color("labelColor"), softBg, winCtrl, "fw_btnFull:"
      ));
      chrome.addSubview_(makeTopIconButton(
        [xClose, btnY, btnS, btnS],
        ["xmark"],
        color("systemRedColor"), redBg, winCtrl, "fw_btnClose:"
      ));

      bar.addSubview_(chrome);
    }

    // 4. Add bottom-left & bottom-right natural aspect-locked resize handles using exact w.bounds()
    if (!w.viewWithTag_(BR_RESIZE_TAG)) {
      const wb = w.bounds();
      w.addSubview_(makeCornerHandle(wb, false, winCtrl));
      w.addSubview_(makeCornerHandle(wb, true, winCtrl));
    }
  });
}

function positionAndPopWindow(w) {
  safe("posPop", () => {
    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    const ratio = defaultSizeRatio();
    const shortEdge = Math.min(W, H);
    const cur = w.frame();
    const cw = Number(cur[2]) || 200, ch = Number(cur[3]) || 360;
    const aspect = (cw > 10 && ch > 10) ? (ch / cw) : (Math.max(W, H) / shortEdge);
    let targetW = Math.round((o >= 3 ? shortEdge : W) * ratio);
    let targetH = Math.round(targetW * aspect);
    const maxH = H - ins.top - ins.bottom - (o >= 3 ? 16 : 24);
    if (targetH > maxH) {
      targetH = maxH;
      targetW = Math.max(145, Math.round(targetH / aspect));
    }
    const existingCount = Math.max(0, getMWWindows().length - 1);
    const offset = (existingCount % 3) * 18;
    const x = Math.max(ins.left, Math.min(W - targetW - ins.right, Math.round((W - targetW) / 2) + offset));
    const y = Math.min(H - targetH - ins.bottom, ins.top + 14 + offset);

    w.setFrame_([x, y, targetW, targetH]);
    w.layoutSubviews();

    // 120Hz elastic spring pop-in!
    fadeLayer(w, 0.0, 1.0, 0.22);
    springScale(w, 0.66, 1.0, 17, 310);
  });
}

// ---------------- Edge Floating Mini Bubbles (with Spring Animations) ----------------
let BubbleHandler = null, bubbleTargetObj = null;

function ensureBubbleHandler() {
  if (BubbleHandler || typeof newClass !== "function") return;
  BubbleHandler = newClass("FWBubbleHandler", "NSObject", {
    "fw_bubbleTap:": ["v24@0:8@16", (self, orig, g) => {
      const v = g.view();
      if (!v) return;
      for (const [bid, info] of bubbles.entries()) {
        if (info.view && info.view.isEqual_(v)) { haptic(0); restoreBubble(bid); return; }
      }
    }],
    "fw_bubbleLong:": ["v24@0:8@16", (self, orig, g) => {
      if (Number(g.state()) !== 1) return;
      const v = g.view();
      if (!v) return;
      for (const [bid, info] of bubbles.entries()) {
        if (info.view && info.view.isEqual_(v)) {
          haptic(2);
          const mw = info.mw;
          removeBubble(bid);
          safe("closeFromBubble", () => { if (mw) mw.closeButtonAction_(null); });
          return;
        }
      }
    }],
    "fw_bubblePan:": ["v24@0:8@16", (self, orig, g) => {
      const v = g.view();
      if (!v) return;
      let info = null;
      for (const b of bubbles.values()) {
        if (b.view && b.view.isEqual_(v)) { info = b; break; }
      }
      if (!info) return;
      const st = Number(g.state());
      const o = orientation();
      const [W, H] = screenSize();
      const ins = safeInsets(o);
      const trans = g.translationInView_(info.win);
      const curF = info.win.frame();
      const [ix, iy] = fixedPointToInterface([curF[0], curF[1]], o);
      const [dx, dy] = fixedVecToInterface(trans, o);
      const newX = ix + dx, newY = iy + dy;
      g.setTranslation_inView_([0, 0], info.win);
      const size = 54;
      if (st === 2) {
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        const clampX = Math.max(0, Math.min(W - size, newX));
        info.win.setFrame_(toFixedRect([clampX, clampY, size, size], o));
      } else if (st === 3 || st === 4) {
        info.side = (newX + size / 2) < W / 2 ? 0 : 1;
        const snapX = info.side === 0 ? 4 : W - size - 4;
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        const targetFixed = toFixedRect([snapX, clampY, size, size], o);
        springMoveFrame(info.win, targetFixed, 20, 320);
      }
    }]
  });
}

function dockToBubble(mw, preferredSide) {
  if (!mw || typeof newClass !== "function") return;
  const bid = safe("mwBid", () => String(mw.bundleIdentifier() || ""));
  if (!bid || bubbles.has(bid)) return;
  ensureBubbleHandler();
  if (!bubbleTargetObj && BubbleHandler) bubbleTargetObj = BubbleHandler.alloc().init();

  safe("dockToBubble", () => {
    const scene = sceneNow();
    if (!scene) return;
    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    const savedFrame = mw.frame();
    const cx = Number(savedFrame[0]) + Number(savedFrame[2]) / 2;
    const side = preferredSide !== undefined ? preferredSide : (cx < W / 2 ? 0 : 1);
    const size = 54;
    const idx = bubbles.size;
    const y = Math.max(ins.top + 18, Math.min(H - ins.bottom - size - 18, Math.round(Number(savedFrame[1]) || (ins.top + 80)) + idx * 62));
    const x = side === 0 ? 4 : W - size - 4;

    // Animate window shrinking smoothly toward the edge bubble
    const l = mw.layer();
    const NV = cls("NSValue");
    if (l && NV) {
      l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.28, 0.20), "fw_dock_s");
      l.addAnimation_forKey_(basicAnim("position", NV.valueWithCGPoint_([cx, Number(savedFrame[1]) + Number(savedFrame[3]) / 2]), NV.valueWithCGPoint_([x + size / 2, y + size / 2]), 0.20), "fw_dock_p");
      l.addAnimation_forKey_(basicAnim("opacity", 1.0, 0.0, 0.18), "fw_dock_o");
    }

    const bWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
    bWin.setWindowLevel_(1095);
    bWin.setTag_(TAG + 2);
    bWin.setBackgroundColor_(color("clearColor"));
    bWin.setFrame_(toFixedRect([x, y, size, size], o));

    const box = cls("UIView").alloc().initWithFrame_([0, 0, size, size]);
    box.setAutoresizingMask_(18);
    box.setClipsToBounds_(true);
    box.layer().setCornerRadius_(17);
    if (box.layer().respondsToSelector_("setCornerCurve:")) box.layer().setCornerCurve_("continuous");
    box.layer().setBorderWidth_(1.2);
    box.layer().setBorderColor_(rgba(1, 1, 1, 0.36).CGColor());

    const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
    blur.setFrame_([0, 0, size, size]);
    blur.setAutoresizingMask_(18);
    box.addSubview_(blur);

    const img = getAppIcon(bid);
    if (img) {
      const iv = cls("UIImageView").alloc().initWithFrame_([6, 6, size - 12, size - 12]);
      iv.setImage_(img);
      iv.setContentMode_(1);
      iv.setClipsToBounds_(true);
      iv.layer().setCornerRadius_(11);
      box.addSubview_(iv);
    } else {
      const lb = cls("UILabel").alloc().initWithFrame_([4, 4, size - 8, size - 8]);
      lb.setText_(bid.split(".").pop().slice(0, 3));
      lb.setTextAlignment_(1);
      lb.setFont_(cls("UIFont").boldSystemFontOfSize_(13));
      lb.setTextColor_(color("labelColor"));
      box.addSubview_(lb);
    }

    box.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleTap:"));
    box.addGestureRecognizer_(cls("UILongPressGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleLong:"));
    box.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubblePan:"));

    bWin.addSubview_(box);
    bubbles.set(bid, { win: bWin, view: box, mw, savedFrame, side, pos: [x + size / 2, y + size / 2] });
    haptic(0);

    after(0.16, () => {
      if (!bubbles.has(bid)) return;
      safe("showBubble", () => {
        mw.setHidden_(true);
        bWin.setHidden_(false);
        fadeLayer(box, 0.0, 1.0, 0.18);
        springScale(box, 0.35, 1.0, 15, 360);
      });
    });
  });
}

function removeBubble(bid) {
  const info = bubbles.get(bid);
  if (!info) return;
  safe("removeBubble", () => { if (info.win) info.win.setHidden_(true); });
  bubbles.delete(bid);
}

function restoreBubble(bid, silent) {
  const info = bubbles.get(bid);
  if (!info) return;
  safe("restoreBubble", () => {
    const mw = info.mw;
    const fromPos = info.pos;
    if (info.win) info.win.setHidden_(true);
    bubbles.delete(bid);
    if (!mw) return;

    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    let [x, y, w, h] = info.savedFrame || [40, ins.top + 20, Math.round(W * 0.68), Math.round(H * 0.52)];
    x = Math.max(ins.left, Math.min(W - w - ins.right, x));
    y = Math.max(ins.top + 6, Math.min(H - h - ins.bottom, y));

    mw.setAlpha_(1);
    mw.setHidden_(false);
    mw.setFrame_([x, y, w, h]);
    mw.layoutSubviews();
    if (mw.superview()) mw.superview().bringSubviewToFront_(mw);

    if (!silent) {
      fadeLayer(mw, 0.0, 1.0, 0.20);
      springScale(mw, 0.35, 1.0, 18, 310);
      if (fromPos) springMoveCenter(mw, fromPos, [x + w / 2, y + h / 2], 19, 300);
    }
  });
}

function closeAllWindows(silent) {
  for (const bid of [...bubbles.keys()]) removeBubble(bid);
  for (const w of getMWWindows()) {
    if (silent) safe("silentClose", () => w.closeButtonAction_(null));
    else animateCloseWindow(w);
  }
  if (!silent) haptic(1);
}

// ---------------- Hook MilkyWay Windows (lazy retry) ----------------
let mwHooksInstalled = false;
function ensureMWHooks() {
  if (mwHooksInstalled) return true;
  if (!cls("MWWindowView")) return false;

  const okInit = hook("MWWindowView", "initWithContentView:identifier:scene:", (self, orig, cv, bid, sc) => {
    const res = orig();
    if (active && res) {
      after(0.10, () => { if (active) dressMWWindow(res, true); });
    }
    return res;
  });

  hook("MWWindowView", "titleBarPanAction:", (self, orig, g) => {
    orig();
    if (!active) return;
    const st = Number(g.state());
    if (st !== 3 && st !== 4) return;
    safe("panEnd", () => {
      const [W] = screenSize();
      const f = self.frame();
      const x = Number(f[0]), w = Number(f[2]), cx = x + w / 2;
      if (boolPref("edgeBubble", true) && (cx < 62 || x < -w * 0.32)) {
        dockToBubble(self, 0);
      } else if (boolPref("edgeBubble", true) && (cx > W - 62 || x + w > W + w * 0.32)) {
        dockToBubble(self, 1);
      } else {
        clampWindowIntoSafeArea(self);
      }
    });
  });

  hook("MWWindowView", "minButtonAction:", (self, orig, sender) => {
    if (active && boolPref("edgeBubble", true) && typeof newClass === "function") {
      dockToBubble(self);
      return;
    }
    orig();
  });

  hook("MWWindowView", "maxButtonAction:", (self, orig, sender) => {
    if (active && boolPref("trueFullscreen", true)) {
      animateExpandToFullscreen(self);
      return;
    }
    orig();
  });

  hook("MWWindowView", "closeButtonAction:", (self, orig, sender) => {
    const bid = safe("closeBid", () => String(self.bundleIdentifier() || ""));
    if (bid) removeBubble(bid);
    orig();
  });

  mwHooksInstalled = !!okInit;
  if (mwHooksInstalled) {
    for (const w of getMWWindows()) dressMWWindow(w, false);
  }
  return mwHooksInstalled;
}

// ============================================================
// Authentic Flyme Fan Dock (双圈扇形小窗菜单 + 120Hz 弹簧动效)
// ============================================================
const FAN_SLOTS_RIGHT = [
  { r: 186, deg: -102 },
  { r: 186, deg: -124 },
  { r: 186, deg: -146 },
  { r: 186, deg: -168 },
  { r: 112, deg: -118 },
  { r: 112, deg: -152 } // slot 5 = "More"
];
const FAN_ICON_SIZE = 54;
const FAN_BG_RADIUS = 232;

let FanHandlerCls = null, fanHandler = null;
let fanWin = null, fanRoot = null, fanDisc = null, fanPill = null, fanPillLbl = null;
let fanOpen = false, fanSide = 1;
let fanAnchor = [390, 846], fanItems = [], fanSelected = -1;

function fanScale(o) {
  return o >= 3 ? 0.86 : 1.0;
}

function fanSlotCenter(slotIdx, anchor, side, o) {
  const spec = FAN_SLOTS_RIGHT[slotIdx];
  const r = Math.round(spec.r * fanScale(o));
  const deg = side === 1 ? spec.deg : (-180 - spec.deg);
  const rad = deg * Math.PI / 180;
  return [
    Math.round(anchor[0] + r * Math.cos(rad)),
    Math.round(anchor[1] + r * Math.sin(rad))
  ];
}

function ensureFanUI(scene) {
  if (fanWin || typeof newClass !== "function") return;
  FanHandlerCls = newClass("FWFanDockHandler", "NSObject", {
    "fw_fanBgTap:": ["v24@0:8@16", () => closeFan()],
    "fw_fanSlotTap:": ["v24@0:8@16", (self, orig, btn) => {
      const idx = Number(btn.tag()) - 2000;
      activateFanSlot(idx);
    }]
  });
  fanHandler = FanHandlerCls.alloc().init();

  const [W, H] = screenSize();
  fanWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  fanWin.setWindowLevel_(1103);
  fanWin.setTag_(TAG + 10);
  fanWin.setBackgroundColor_(color("clearColor"));
  fanWin.setFrame_(toFixedRect([0, 0, W, H], orientation()));
  fanWin.setHidden_(true);

  fanRoot = cls("UIView").alloc().initWithFrame_([0, 0, W, H]);
  fanRoot.setBackgroundColor_(rgba(0, 0, 0, 0.22));
  fanRoot.setClipsToBounds_(true);
  fanRoot.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(fanHandler, "fw_fanBgTap:"));
  fanWin.addSubview_(fanRoot);

  const d = FAN_BG_RADIUS * 2;
  fanDisc = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  fanDisc.setFrame_([0, 0, d, d]);
  fanDisc.setClipsToBounds_(true);
  fanDisc.layer().setCornerRadius_(FAN_BG_RADIUS);
  fanDisc.layer().setBorderWidth_(1.0);
  fanDisc.layer().setBorderColor_(rgba(1, 1, 1, 0.30).CGColor());
  fanDisc.setUserInteractionEnabled_(false);
  fanRoot.addSubview_(fanDisc);

  fanPill = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  fanPill.setFrame_([0, 0, 148, 32]);
  fanPill.setClipsToBounds_(true);
  fanPill.layer().setCornerRadius_(16);
  fanPill.layer().setBorderWidth_(0.8);
  fanPill.layer().setBorderColor_(rgba(1, 1, 1, 0.28).CGColor());
  fanPill.setUserInteractionEnabled_(false);
  fanPillLbl = cls("UILabel").alloc().initWithFrame_([10, 0, 128, 32]);
  fanPillLbl.setTextAlignment_(1);
  fanPillLbl.setFont_(cls("UIFont").boldSystemFontOfSize_(14));
  fanPillLbl.setTextColor_(color("labelColor"));
  fanPill.contentView().addSubview_(fanPillLbl);
  fanRoot.addSubview_(fanPill);
}

function clearFanItemViews() {
  for (const it of fanItems) safe("rmFan", () => { if (it.btn) it.btn.removeFromSuperview(); });
  fanItems = [];
  fanSelected = -1;
}

function buildFanItemButton(slotIdx, entry, isMore, targetCenter) {
  const s = FAN_ICON_SIZE;
  const b = cls("UIButton").buttonWithType_(0);
  b.setTag_(2000 + slotIdx);
  b.setBounds_([0, 0, s, s]);
  b.setCenter_(targetCenter);
  b.setClipsToBounds_(true);
  b.layer().setCornerRadius_(s / 2);
  b.layer().setBorderWidth_(1.5);
  b.layer().setBorderColor_(rgba(1, 1, 1, 0.40).CGColor());
  b.addTarget_action_forControlEvents_(fanHandler, "fw_fanSlotTap:", 64);

  if (isMore) {
    b.setBackgroundColor_(rgba(0.16, 0.48, 0.98, 0.92));
    const sym = makeSymbolImage(["square.grid.2x2.fill", "ellipsis"], 20, 6);
    if (sym) {
      b.setImage_forState_(sym, 0);
      b.setTintColor_(color("whiteColor"));
    } else {
      const lbl = cls("UILabel").alloc().initWithFrame_([0, 0, s, s]);
      lbl.setText_("更多");
      lbl.setTextAlignment_(1);
      lbl.setFont_(cls("UIFont").boldSystemFontOfSize_(14));
      lbl.setTextColor_(color("whiteColor"));
      lbl.setUserInteractionEnabled_(false);
      b.addSubview_(lbl);
    }
  } else {
    b.setBackgroundColor_(rgba(1, 1, 1, 0.25));
    const img = entry ? getAppIcon(entry.bid) : null;
    if (img) {
      const iv = cls("UIImageView").alloc().initWithFrame_([0, 0, s, s]);
      iv.setImage_(img);
      iv.setContentMode_(2);
      iv.setUserInteractionEnabled_(false);
      b.addSubview_(iv);
    } else {
      const lbl = cls("UILabel").alloc().initWithFrame_([4, 4, s - 8, s - 8]);
      lbl.setText_(entry ? entry.name.slice(0, 2) : "App");
      lbl.setTextAlignment_(1);
      lbl.setFont_(cls("UIFont").boldSystemFontOfSize_(13));
      lbl.setTextColor_(color("labelColor"));
      lbl.setUserInteractionEnabled_(false);
      b.addSubview_(lbl);
    }
  }
  fanRoot.addSubview_(b);
  return b;
}

function updateFanPill(text, show) {
  if (!fanPill || !fanPillLbl) return;
  fanPillLbl.setText_(text || "");
  fanPill.setAlpha_(show ? 1 : 0);
}

function highlightFanSlot(idx) {
  if (idx === fanSelected) return;
  const prev = fanSelected;
  fanSelected = idx;
  if (idx >= 0) haptic(0);

  if (prev >= 0 && fanItems[prev]) {
    const b = fanItems[prev].btn;
    b.setTransform_([1, 0, 0, 1, 0, 0]);
    b.layer().setBorderWidth_(1.5);
    b.layer().setBorderColor_(rgba(1, 1, 1, 0.40).CGColor());
    springScale(b, 1.26, 1.0, 18, 360);
  }
  if (idx >= 0 && fanItems[idx]) {
    const it = fanItems[idx];
    const b = it.btn;
    b.setTransform_([1.26, 0, 0, 1.26, 0, 0]);
    b.layer().setBorderWidth_(2.6);
    b.layer().setBorderColor_(rgba(0.24, 0.62, 1.0, 0.98).CGColor());
    fanRoot.bringSubviewToFront_(b);
    springScale(b, 1.0, 1.26, 15, 380);
    updateFanPill(it.isMore ? "更多应用" : it.entry.name, true);
  } else {
    updateFanPill("滑向图标松手即开", true);
  }
}

function openFan(side) {
  if (!active || typeof newClass !== "function") return;
  closeGrid();
  ensureMWHooks();
  const scene = sceneNow();
  if (!scene) return;
  ensureFanUI(scene);
  if (!fanWin) return;

  refreshAppList();
  const o = orientation();
  const [W, H] = screenSize();
  fanSide = side === 0 ? 0 : 1;
  fanAnchor = fanSide === 1 ? [W - 3, H - 6] : [3, H - 6];

  safe("openFan", () => {
    if (!scene.isEqual_(fanWin.windowScene())) fanWin.setWindowScene_(scene);
    fanWin.setFrame_(toFixedRect([0, 0, W, H], o));
    orientContainer(fanRoot, W, H, o);

    clearFanItemViews();

    const fScale = fanScale(o);
    const bgRad = Math.round(FAN_BG_RADIUS * fScale);
    fanDisc.setBounds_([0, 0, bgRad * 2, bgRad * 2]);
    fanDisc.layer().setCornerRadius_(bgRad);
    fanDisc.setCenter_(fanAnchor);
    fanDisc.setAlpha_(1);

    const pillW = 148, pillH = 32;
    const pillX = fanSide === 1 ? Math.max(16, W - Math.round(210 * fScale)) : Math.min(W - pillW - 16, Math.round(62 * fScale));
    const pillY = Math.max(safeInsets(o).top + 10, H - bgRad - 44);
    fanPill.setFrame_([pillX, pillY, pillW, pillH]);
    fanPillLbl.setFrame_([10, 0, pillW - 20, pillH]);
    updateFanPill("滑向图标松手即开", true);

    const top5 = appEntries.slice(0, 5);
    for (let i = 0; i < 6; i++) {
      const isMore = i === 5 || !top5[i];
      const entry = isMore ? null : top5[i];
      if (isMore && i < 5) continue;
      const targetCenter = fanSlotCenter(i, fanAnchor, fanSide, o);
      const btn = buildFanItemButton(i, entry, isMore, targetCenter);
      fanItems.push({ idx: i, isMore, entry, center: targetCenter, btn });
    }

    fanWin.setHidden_(false);
    fanOpen = true;

    // 120Hz spring fan-out animations!
    fadeLayer(fanRoot, 0.0, 1.0, 0.18);
    springScale(fanDisc, 0.25, 1.0, 19, 320);
    springScale(fanPill, 0.80, 1.0, 18, 340);
    for (const it of fanItems) {
      springMoveCenter(it.btn, fanAnchor, it.center, 16, 310);
      springScale(it.btn, 0.35, 1.0, 16, 330);
    }
  });
}

function closeFan() {
  if (!fanOpen) return;
  fanOpen = false;
  fanSelected = -1;
  safe("closeFan", () => {
    fadeLayer(fanRoot, 1.0, 0.0, 0.16);
    const l = fanDisc.layer();
    if (l) l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.35, 0.16), "fw_cdisc");
    const NV = cls("NSValue");
    for (const it of fanItems) {
      const bl = it.btn.layer();
      if (bl && NV) {
        bl.addAnimation_forKey_(basicAnim("position", NV.valueWithCGPoint_(it.center), NV.valueWithCGPoint_(fanAnchor), 0.15), "fw_cp");
        bl.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.35, 0.15), "fw_cs");
      }
    }
    after(0.17, () => { if (!fanOpen && fanWin) fanWin.setHidden_(true); });
  });
}

function activateFanSlot(idx) {
  const it = fanItems.find(x => x.idx === idx);
  if (!it) { closeFan(); return; }
  haptic(1);
  closeFan();
  if (it.isMore) after(0.14, openGrid);
  else if (it.entry) after(0.12, () => openAppInWindow(it.entry.bid));
}

function hitTestFan(ix, iy) {
  let best = -1, bestDist = 48;
  for (let i = 0; i < fanItems.length; i++) {
    const [cx, cy] = fanItems[i].center;
    const d = Math.hypot(ix - cx, iy - cy);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  if (best >= 0) return best;

  const fScale = fanScale(orientation());
  const distFromAnchor = Math.hypot(ix - fanAnchor[0], iy - fanAnchor[1]);
  if (distFromAnchor >= Math.round(145 * fScale) && distFromAnchor <= Math.round(285 * fScale)) {
    const deg = Math.atan2(iy - fanAnchor[1], ix - fanAnchor[0]) * 180 / Math.PI;
    let bestAngDiff = 14;
    for (let i = 0; i < fanItems.length; i++) {
      const slotIdx = fanItems[i].idx;
      if (slotIdx >= 4) continue;
      const specDeg = fanSide === 1 ? FAN_SLOTS_RIGHT[slotIdx].deg : (-180 - FAN_SLOTS_RIGHT[slotIdx].deg);
      let diff = Math.abs(deg - specDeg);
      if (diff > 180) diff = 360 - diff;
      if (diff < bestAngDiff) { bestAngDiff = diff; best = i; }
    }
  }
  return best;
}

// ============================================================
// 4-Column App Icon Grid ("更多应用" 清爽宫格抽屉 + 弹簧动效)
// ============================================================
let GridHandlerCls = null;
let gridBgWin = null, gridWin = null, gridCard = null, gridScroll = null, gridContent = null;
let gridOpen = false, gridW = 354, gridH = 470, gridOrient = 1;

function makePillBtn(frame, title, bg, target, action) {
  const b = cls("UIButton").buttonWithType_(1);
  b.setFrame_(frame);
  b.setTitle_forState_(title, 0);
  b.setTitleColor_forState_(color("whiteColor"), 0);
  b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(12));
  b.setBackgroundColor_(bg);
  b.layer().setCornerRadius_(13);
  b.addTarget_action_forControlEvents_(target, action, 64);
  return b;
}

function ensureGridUI(scene) {
  if (gridWin || typeof newClass !== "function") return;
  GridHandlerCls = newClass("FWGridLauncherHandler", "UIView", {
    "fw_gridClose:": ["v24@0:8@16", () => closeGrid()],
    "fw_gridSplit:": ["v24@0:8@16", () => { closeGrid(); after(0.1, arrangeSplitView); }],
    "fw_gridCloseAll:": ["v24@0:8@16", () => { closeGrid(); after(0.1, closeAllWindows); }],
    "fw_gridPick:": ["v24@0:8@16", (self, orig, btn) => {
      const idx = Number(btn.tag()) - 5000;
      const item = appEntries[idx];
      closeGrid();
      if (item) { haptic(1); after(0.12, () => openAppInWindow(item.bid)); }
    }]
  });

  const [W, H] = screenSize();
  gridBgWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  gridBgWin.setWindowLevel_(1100);
  gridBgWin.setTag_(TAG + 20);
  gridBgWin.setBackgroundColor_(rgba(0, 0, 0, 0.28));
  gridBgWin.setFrame_(toFixedRect([0, 0, W, H], orientation()));
  gridBgWin.setHidden_(true);

  gridCard = GridHandlerCls.alloc().initWithFrame_([0, 0, gridW, gridH]);
  gridBgWin.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gridCard, "fw_gridClose:"));

  gridWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  gridWin.setWindowLevel_(1102);
  gridWin.setTag_(TAG + 21);
  gridWin.setBackgroundColor_(color("clearColor"));
  gridWin.setClipsToBounds_(true);
  gridWin.layer().setCornerRadius_(28);
  if (gridWin.layer().respondsToSelector_("setCornerCurve:")) gridWin.layer().setCornerCurve_("continuous");
  gridWin.layer().setBorderWidth_(0.8);
  gridWin.layer().setBorderColor_(rgba(1, 1, 1, 0.28).CGColor());
  gridWin.addSubview_(gridCard);
  gridWin.setHidden_(true);

  const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  blur.setFrame_([0, 0, gridW, gridH]);
  blur.setAutoresizingMask_(18);
  gridCard.addSubview_(blur);

  const header = cls("UIView").alloc().initWithFrame_([0, 0, gridW, 56]);
  header.setAutoresizingMask_(2);
  gridCard.addSubview_(header);

  const grip = cls("UIView").alloc().initWithFrame_([Math.round(gridW / 2 - 18), 8, 36, 4]);
  grip.setBackgroundColor_(color("tertiaryLabelColor"));
  grip.layer().setCornerRadius_(2);
  grip.setAutoresizingMask_(5);
  header.addSubview_(grip);

  const title = cls("UILabel").alloc().initWithFrame_([18, 20, 110, 26]);
  title.setText_("全部应用");
  title.setFont_(cls("UIFont").boldSystemFontOfSize_(18));
  header.addSubview_(title);

  const splitBtn = makePillBtn([gridW - 182, 20, 70, 26], "上下分屏", color("systemTealColor"), gridCard, "fw_gridSplit:");
  splitBtn.setAutoresizingMask_(1);
  header.addSubview_(splitBtn);

  const clearBtn = makePillBtn([gridW - 104, 20, 52, 26], "全关", color("systemRedColor"), gridCard, "fw_gridCloseAll:");
  clearBtn.setAutoresizingMask_(1);
  header.addSubview_(clearBtn);

  const xBtn = cls("UIButton").buttonWithType_(7);
  xBtn.setFrame_([gridW - 44, 19, 28, 28]);
  xBtn.setAutoresizingMask_(1);
  xBtn.addTarget_action_forControlEvents_(gridCard, "fw_gridClose:", 64);
  header.addSubview_(xBtn);

  const down = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(gridCard, "fw_gridClose:");
  down.setDirection_(8);
  header.addGestureRecognizer_(down);

  gridScroll = cls("UIScrollView").alloc().initWithFrame_([0, 58, gridW, gridH - 58]);
  gridScroll.setAutoresizingMask_(18);
  gridScroll.setShowsVerticalScrollIndicator_(false);
  gridScroll.setAlwaysBounceVertical_(true);
  gridCard.addSubview_(gridScroll);

  gridContent = cls("UIView").alloc().initWithFrame_([0, 0, gridW, 100]);
  gridScroll.addSubview_(gridContent);
}

function populateGridIcons() {
  if (!gridContent || !gridScroll) return;
  safe("populateGrid", () => {
    for (const s of gridContent.subviews() || []) s.removeFromSuperview();
    const cols = gridOrient >= 3 ? 6 : 4, padX = 14, padTop = 8, iconS = 54, cellH = 86;
    const colW = Math.floor((gridW - padX * 2) / cols);
    const count = Math.min(appEntries.length, 160);

    for (let i = 0; i < count; i++) {
      const item = appEntries[i];
      const row = Math.floor(i / cols), col = i % cols;
      const cellX = padX + col * colW, cellY = padTop + row * cellH;

      const btn = cls("UIButton").buttonWithType_(0);
      btn.setTag_(5000 + i);
      btn.setFrame_([cellX, cellY, colW, cellH]);
      btn.addTarget_action_forControlEvents_(gridCard, "fw_gridPick:", 64);

      const ix = Math.round((colW - iconS) / 2);
      const img = getAppIcon(item.bid);
      if (img) {
        const iv = cls("UIImageView").alloc().initWithFrame_([ix, 4, iconS, iconS]);
        iv.setImage_(img);
        iv.setContentMode_(1);
        iv.setClipsToBounds_(true);
        iv.layer().setCornerRadius_(13);
        iv.setUserInteractionEnabled_(false);
        btn.addSubview_(iv);
      } else {
        const ph = cls("UILabel").alloc().initWithFrame_([ix, 4, iconS, iconS]);
        ph.setText_(item.name.slice(0, 2));
        ph.setTextAlignment_(1);
        ph.setBackgroundColor_(rgba(0.5, 0.5, 0.55, 0.25));
        ph.setClipsToBounds_(true);
        ph.layer().setCornerRadius_(13);
        ph.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
        ph.setUserInteractionEnabled_(false);
        btn.addSubview_(ph);
      }

      if (item.running) {
        const dot = cls("UIView").alloc().initWithFrame_([ix + iconS - 9, 2, 10, 10]);
        dot.setBackgroundColor_(color("systemGreenColor"));
        dot.layer().setCornerRadius_(5);
        dot.layer().setBorderWidth_(1.5);
        dot.layer().setBorderColor_(color("whiteColor").CGColor());
        dot.setUserInteractionEnabled_(false);
        btn.addSubview_(dot);
      }

      const nameLbl = cls("UILabel").alloc().initWithFrame_([2, 62, colW - 4, 18]);
      nameLbl.setText_(item.name);
      nameLbl.setTextAlignment_(1);
      nameLbl.setFont_(cls("UIFont").systemFontOfSize_(11));
      nameLbl.setTextColor_(color("labelColor"));
      nameLbl.setUserInteractionEnabled_(false);
      btn.addSubview_(nameLbl);

      gridContent.addSubview_(btn);
    }

    const totalRows = Math.ceil(count / cols);
    const totalH = Math.max(gridH - 58, padTop + totalRows * cellH + 18);
    gridContent.setFrame_([0, 0, gridW, totalH]);
    gridScroll.setContentSize_([gridW, totalH]);
    gridScroll.setContentOffset_animated_([0, 0], false);
  });
}

function gridRect(shown, o) {
  const [W, H] = screenSize();
  const ins = safeInsets(o);
  if (o >= 3) {
    gridW = Math.min(540, W - ins.left - ins.right - 20);
    gridH = Math.min(320, H - ins.top - ins.bottom - 16);
  } else {
    gridW = Math.min(358, W - 22);
    gridH = Math.min(480, H - ins.top - ins.bottom - 36);
  }
  const x = Math.round((W - gridW) / 2);
  const y = shown ? (H - ins.bottom - gridH - 10) : (H + 20);
  return toFixedRect([x, y, gridW, gridH], o);
}

function openGrid() {
  if (!active || typeof newClass !== "function") return;
  if (gridOpen) { closeGrid(); return; }
  const scene = sceneNow();
  if (!scene) return;
  ensureGridUI(scene);
  if (!gridWin) return;

  refreshAppList();
  gridOrient = orientation();
  const [W, H] = screenSize();

  safe("openGrid", () => {
    if (!scene.isEqual_(gridWin.windowScene())) {
      gridWin.setWindowScene_(scene);
      gridBgWin.setWindowScene_(scene);
    }
    gridBgWin.setFrame_(toFixedRect([0, 0, W, H], gridOrient));
    gridBgWin.setHidden_(false);
    fadeLayer(gridBgWin, 0.0, 1.0, 0.20);

    const hiddenF = gridRect(false, gridOrient);
    const shownF = gridRect(true, gridOrient);
    gridWin.setFrame_(shownF);
    orientContainer(gridCard, gridW, gridH, gridOrient);
    populateGridIcons();
    gridWin.setHidden_(false);
    gridOpen = true;

    fadeLayer(gridWin, 0.0, 1.0, 0.20);
    springMoveCenter(
      gridWin,
      [hiddenF[0] + hiddenF[2] / 2, hiddenF[1] + hiddenF[3] / 2],
      [shownF[0] + shownF[2] / 2, shownF[1] + shownF[3] / 2],
      20, 310
    );
  });
}

function closeGrid() {
  if (!gridOpen) return;
  gridOpen = false;
  safe("closeGrid", () => {
    fadeLayer(gridBgWin, 1.0, 0.0, 0.18);
    fadeLayer(gridWin, 1.0, 0.0, 0.18);
    const l = gridWin.layer();
    if (l) l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.90, 0.18), "fw_gclose");
    after(0.20, () => {
      if (!gridOpen) {
        if (gridBgWin) gridBgWin.setHidden_(true);
        if (gridWin) gridWin.setHidden_(true);
      }
    });
  });
}

// ============================================================
// Flyme Corner Diagonal Swipe Gesture (Press-Slide-Release + Tap)
// ============================================================
let GestureCls = null, gestureDelegate = null, sysGestures = [], hintWin = null;
let dragSide = 1;

function fingerInInterface(g) {
  const s = cls("UIScreen").mainScreen();
  const v = g.view();
  const o = orientation();
  const fixedPt = v.convertPoint_toCoordinateSpace_(g.locationInView_(v), s.fixedCoordinateSpace());
  return fixedPointToInterface(fixedPt, o);
}

function setupCornerGesture() {
  if (typeof newClass !== "function") return;
  if (!GestureCls) {
    GestureCls = newClass("FWCornerGestureDelegate", "NSObject", {
      "gestureRecognizerShouldBegin:": ["B24@0:8@16", (self, orig, g) => {
        if (!active || fanOpen || gridOpen) return false;
        return safe("shouldBegin", () => {
          const s = cls("UIScreen").mainScreen();
          const v = g.view();
          if (!v || !s) return false;

          // Ultra-fast O(1) corner pre-check in upright coordinates!
          // 98% of normal screen touches (gaming controls, scrolling, typing) exit here in microseconds
          // WITHOUT touching FBScene / orientation() at all -> zero lag & zero battery overhead!
          const hotW = numPref("hotzone", 76);
          const hotH = Math.max(98, hotW + 26);
          const maxEdge = Math.max(hotW, hotH);
          const [UW, UH] = uprightSize();
          const fixedPt = v.convertPoint_toCoordinateSpace_(g.locationInView_(v), s.fixedCoordinateSpace());
          const fx = Number(fixedPt[0]), fy = Number(fixedPt[1]);
          const nearLR = fx <= maxEdge || fx >= UW - maxEdge;
          const nearTB = fy <= maxEdge || fy >= UH - maxEdge;
          if (!nearLR || !nearTB) return false;

          // Finger really started in one of the 4 physical corners -> check live orientation now
          const o = orientation();
          const [W, H] = o >= 3 ? [UH, UW] : [UW, UH];
          const [x, y] = fixedPointToInterface(fixedPt, o);

          const corner = strPref("corner", "右下角");
          const allowRight = corner === "右下角" || corner === "左右下角";
          const allowLeft = corner === "左下角" || corner === "左右下角";

          const inRight = allowRight && x >= W - hotW && y >= H - hotH;
          const inLeft = allowLeft && x <= hotW && y >= H - hotH;
          if (!inRight && !inLeft) return false;

          const [vx, vy] = fixedVecToInterface(g.velocityInView_(v), o);
          const ax = Math.abs(vx), ay = Math.abs(vy);
          if (vy >= -60) return false;
          if (ax < ay * 0.25 || ay < ax * 0.25) return false;
          if (inRight && vx < -60) { dragSide = 1; return true; }
          if (inLeft && vx > 60) { dragSide = 0; return true; }
          return false;
        }) === true;
      }],
      "fw_cornerPan:": ["v24@0:8@16", (self, orig, g) => {
        const st = Number(g.state());
        if (st === 1) {
          haptic(1);
          openFan(dragSide);
        } else if (st === 2 && fanOpen) {
          safe("fanMove", () => {
            const [fx, fy] = fingerInInterface(g);
            highlightFanSlot(hitTestFan(fx, fy));
          });
        } else if ((st === 3 || st === 4) && fanOpen) {
          safe("fanEnd", () => {
            const [fx, fy] = fingerInInterface(g);
            const hit = hitTestFan(fx, fy);
            if (hit >= 0) {
              activateFanSlot(fanItems[hit].idx);
            } else {
              const distFromCorner = Math.hypot(fx - fanAnchor[0], fy - fanAnchor[1]);
              if (distFromCorner < 62) closeFan();
              else { highlightFanSlot(-1); updateFanPill("轻点图标打开小窗", true); }
            }
          });
        }
      }],
      "fw_hintTap:": ["v24@0:8@16", () => {
        if (!active) return;
        haptic(0);
        const side = strPref("corner", "右下角") === "左下角" ? 0 : 1;
        openFan(side);
        updateFanPill("轻点图标打开小窗", true);
      }],
      "fw_orientChanged:": ["v24@0:8@16", () => {
        if (!active || !boolPref("showHint", true)) return;
        // Delay slightly so foreground game scene finishes updating its interfaceOrientation
        after(0.45, () => {
          if (!active || isScreenLocked()) return;
          const o = orientation();
          if (o !== lastTrackedOrient) {
            lastTrackedOrient = o;
            if (fanOpen) closeFan();
            if (gridOpen) closeGrid();
            updateEdgeHint();
          }
        });
      }]
    });
    gestureDelegate = GestureCls.alloc().init();
  }

  if (!sysGestures.length) {
    safe("installSysGesture", () => {
      const mgr = cls("_UISystemGestureManager").sharedInstance();
      const screens = cls("UIScreen").screens() || [cls("UIScreen").mainScreen()];
      for (const s of screens) {
        const pan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_cornerPan:");
        pan.setMaximumNumberOfTouches_(1);
        pan.setDelegate_(gestureDelegate);
        pan.setDelaysTouchesEnded_(false);
        mgr.addGestureRecognizer_toDisplayWithIdentity_(pan, s.displayIdentity());
        sysGestures.push(pan);
      }
      // Pure event-driven orientation observer for edge hint (ZERO periodic polling!)
      safe("orientObs", () => {
        if (boolPref("showHint", true)) {
          const dev = cls("UIDevice").currentDevice();
          if (dev && !dev.isGeneratingDeviceOrientationNotifications()) dev.beginGeneratingDeviceOrientationNotifications();
        }
        const nc = cls("NSNotificationCenter").defaultCenter();
        if (nc) nc.addObserver_selector_name_object_(gestureDelegate, "fw_orientChanged:", "UIDeviceOrientationDidChangeNotification", null);
      });
      log("魅族自由小窗 v1.2.2 已就绪（零空转低功耗）");
    });
  }
  for (const g of sysGestures) safe("enG", () => g.setEnabled_(active));
}

let hintContent = null;

function updateEdgeHint() {
  if (typeof newClass !== "function") return;
  const show = active && boolPref("showHint", true);
  if (!show) {
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    return;
  }
  const scene = sceneNow();
  if (!scene || !gestureDelegate) return;

  safe("placeHint", () => {
    const o = orientation();
    lastTrackedOrient = o;
    const [W, H] = screenSize();
    const isLeft = strPref("corner", "右下角") === "左下角";
    const hw = 14, hh = o >= 3 ? 44 : 52;
    const x = isLeft ? 0 : W - hw;
    const y = o >= 3 ? Math.round(H - 84) : Math.round(H - 125);
    if (!hintWin) {
      hintWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
      hintWin.setWindowLevel_(1099);
      hintWin.setTag_(TAG + 3);
      hintWin.setBackgroundColor_(color("clearColor"));

      hintContent = cls("UIView").alloc().initWithFrame_([0, 0, hw, hh]);
      hintContent.setBackgroundColor_(color("clearColor"));
      hintWin.addSubview_(hintContent);

      const bar = cls("UIView").alloc().initWithFrame_([isLeft ? 3 : hw - 6.5, 9, 3.5, hh - 18]);
      bar.setTag_(7788);
      bar.setBackgroundColor_(rgba(1, 1, 1, 0.42));
      bar.layer().setCornerRadius_(1.75);
      bar.layer().setBorderWidth_(0.5);
      bar.layer().setBorderColor_(rgba(0, 0, 0, 0.2).CGColor());
      hintContent.addSubview_(bar);

      hintWin.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintTap:"));
    }
    hintWin.setFrame_(toFixedRect([x, y, hw, hh], o));
    orientContainer(hintContent, hw, hh, o);
    const pill = hintContent.viewWithTag_(7788);
    if (pill) pill.setFrame_([isLeft ? 3 : hw - 6.5, 9, 3.5, hh - 18]);
    hintWin.setHidden_(false);
  });
}

// Event-driven screen lock handler:
//  - Hides overlays while locked;
//  - Auto-closes forgotten idle floating windows/bubbles after configured delay so they never drain battery overnight!
let lockSeq = 0;
function handleLockState() {
  if (!active) return;
  const locked = isScreenLocked();
  const mySeq = ++lockSeq;
  if (locked) {
    closeFan();
    closeGrid();
    if (hintWin) safe("hideHintLock", () => hintWin.setHidden_(true));
    if (boolPref("lockAutoClose", true)) {
      const hasAny = getMWWindows().length > 0 || bubbles.size > 0;
      if (hasAny) {
        const mins = Math.max(1, numPref("lockCloseMinutes", 3));
        after(mins * 60, () => {
          if (!active || mySeq !== lockSeq || !isScreenLocked()) return;
          if (getMWWindows().length > 0 || bubbles.size > 0) {
            closeAllWindows(true);
            log("锁屏已超过 " + mins + " 分钟，已自动清理闲置小窗省电");
          }
        });
      }
    }
  } else {
    // Unlocked: refresh hint bar once if enabled
    after(0.4, () => {
      if (!active || isScreenLocked()) return;
      updateEdgeHint();
    });
  }
}

if (typeof onPost === "function") {
  onPost("com.apple.springboard.lockstate", () => {
    after(0.25, handleLockState);
  });
}

// ---------------- Lifecycle (ZERO periodic polling timers!) ----------------
function applyAll() {
  setupCornerGesture();
  if (!isScreenLocked()) updateEdgeHint();
  ensureMWHooks();
}

after(1.5, () => { if (active) applyAll(); });

onPrefs(() => {
  if (!active) return;
  if (!isScreenLocked()) updateEdgeHint();
  for (const w of getMWWindows()) dressMWWindow(w, false);
});

onSwitch(on => {
  active = !!on;
  lockSeq++;
  if (!active) {
    closeFan();
    closeGrid();
    for (const g of sysGestures) safe("disG", () => g.setEnabled_(false));
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);
  } else {
    applyAll();
  }
});
