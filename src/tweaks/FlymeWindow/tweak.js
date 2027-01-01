// FlymeWindow (魅族自由小窗) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Features:
//  1. Flyme-style bottom-right (or bottom-left) diagonal swipe-in gesture in ANY app without blocking taps.
//  2. Compact translucent floating launcher panel with pinned + running + installed apps (real icons).
//  3. Quick action bar: Current App to Window, Auto Top/Bottom Split View, Collapse All to Bubbles / Close All.
//  4. Android/Flyme styling for MilkyWay windows: large rounded corners, top pill handle, smart centering below Dynamic Island.
//  5. Drag to left/right screen edge (or tap minimize) to dock as a compact draggable floating icon bubble.
//  6. Tap maximize to jump straight into true fullscreen app and clean up the floating window.

const TAG = 0x4657494E;
let active = true;
const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const app = () => cls("UIApplication").sharedApplication();
const color = name => cls("UIColor")[name]();
const rgba = (r, g, b, a) => cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, a);
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined || String(v) === "" ? d : String(v); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) && n > 0 ? n : d; };

if (typeof newClass !== "function") {
  log("需要在 jinsb Log 页右上角齿轮开启 Stay without jinsb 才能运行完整手势与面板");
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

function orientation() {
  let o = 1;
  try { o = Number(app().activeInterfaceOrientation()); } catch (e) {}
  return o >= 1 && o <= 4 ? o : 1;
}

function screenSize() {
  const s = sceneNow();
  const b = s ? s.screen().bounds() : cls("UIScreen").mainScreen().bounds();
  const o = orientation();
  const w = Number(b[2]) || 393, h = Number(b[3]) || 852;
  const land = o >= 3;
  return land ? [Math.max(w, h), Math.min(w, h)] : [Math.min(w, h), Math.max(w, h)];
}

function uprightSize() {
  const s = sceneNow();
  const b = s ? s.screen().bounds() : cls("UIScreen").mainScreen().bounds();
  const w = Number(b[2]) || 393, h = Number(b[3]) || 852;
  return [Math.min(w, h), Math.max(w, h)];
}

function screenScale() {
  try { return Number(cls("UIScreen").mainScreen().scale()) || 3; } catch (e) { return 3; }
}

// Convert an interface-oriented rect into fixed upright window coordinates (same math as jinsb ClipLog)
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

// Convert a fixed upright screen point into current interface coordinates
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
  // iPhone 14 Pro / Dynamic Island portrait defaults: top 60, bottom 34
  if (o >= 3) return { top: 18, bottom: 24, left: 54, right: 54 };
  const [, H] = screenSize();
  return H >= 812 ? { top: 60, bottom: 34, left: 8, right: 8 } : { top: 24, bottom: 12, left: 8, right: 8 };
}

function animate(seconds, fn) {
  const V = cls("UIView");
  V.beginAnimations_context_(null, null);
  V.setAnimationDuration_(seconds);
  V.setAnimationCurve_(0);
  try { fn(); } finally { V.commitAnimations(); }
}

function haptic(style) {
  safe("haptic", () => {
    const gen = cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(style === undefined ? 1 : style);
    gen.prepare();
    gen.impactOccurred();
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
iconCache.setCountLimit_(120);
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
    if (!ctrl) return;
    const list = ctrl.respondsToSelector_("runningApplications") ? ctrl.runningApplications() : null;
    if (list) {
      for (const a of list) {
        const bid = a && a.bundleIdentifier ? String(a.bundleIdentifier()) : "";
        if (bid) running.add(bid);
      }
    }
  });
  return running;
}

function frontmostBundleID() {
  return safe("frontmost", () => {
    const a = app()._accessibilityFrontMostApplication();
    return a ? String(a.bundleIdentifier()) : null;
  });
}

function refreshAppList() {
  const running = getRunningBundleIDs();
  const pinnedRaw = strPref("pinnedApps", "微信,QQ,抖音,哔哩哔哩,小红书,Safari")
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
      list.push({
        bid,
        name,
        running: running.has(bid),
        pinIndex,
        isUser
      });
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
function hasMilkyWay() {
  return !!(cls("MWPassthroughWindow") || cls("MWWindowView"));
}

function getMWWindows() {
  const out = [];
  safe("getMWWindows", () => {
    const PW = cls("MWPassthroughWindow");
    const WV = cls("MWWindowView");
    if (!PW || !WV) return;
    const holder = PW.contentHolder();
    if (!holder) return;
    const subs = holder.subviews() || [];
    for (const v of subs) {
      if (v && v.isKindOfClass_(WV)) out.push(v);
    }
  });
  return out;
}

function findMWWindow(bid) {
  for (const w of getMWWindows()) {
    try {
      if (String(w.bundleIdentifier()) === bid) return w;
    } catch (e) {}
  }
  return null;
}

function openAppInWindow(bid) {
  if (!bid) return;
  log("准备小窗打开: " + bid);

  // If already docked as a bubble, restore it immediately
  if (bubbles.has(bid)) {
    restoreBubble(bid);
    return;
  }
  const existing = findMWWindow(bid);
  if (existing) {
    safe("bringToFront", () => {
      existing.setHidden_(false);
      if (existing.superview()) existing.superview().bringSubviewToFront_(existing);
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

    // 1. iOS 17-27 primary path: instance method hooked by MilkyWay
    const provider = cls("SBHIconViewApplicationShortcutsContextMenuProvider");
    if (provider) {
      if (provider.instancesRespondToSelector_("shouldActivateApplicationShortcutItem:atIndex:forIconView:")) {
        let inst = null;
        try { inst = provider.alloc().init(); } catch (e) { inst = null; }
        if (!inst) {
          try { inst = provider.alloc(); } catch (e) { inst = null; }
        }
        if (inst) {
          inst.shouldActivateApplicationShortcutItem_atIndex_forIconView_(item, 0, null);
          triggered = true;
          log("已通过 iOS 27 ContextMenuProvider 唤起小窗: " + bid);
          return;
        }
      }
      if (provider.respondsToSelector_("activateShortcut:withBundleIdentifier:forIconView:")) {
        provider.activateShortcut_withBundleIdentifier_forIconView_(item, bid, null);
        triggered = true;
        log("已通过 ContextMenuProvider 类方法唤起小窗: " + bid);
        return;
      }
    }

    // 2. Fallback path: SBIconView class method
    const iconView = cls("SBIconView");
    if (iconView && iconView.respondsToSelector_("activateShortcut:withBundleIdentifier:forIconView:")) {
      iconView.activateShortcut_withBundleIdentifier_forIconView_(item, bid, null);
      triggered = true;
      log("已通过 SBIconView 唤起小窗: " + bid);
    }
  });

  if (!triggered) {
    log("未能触发 MilkyWay 入口，请确认已在 jinsb 开启 MilkyWay 并点击过 Inject");
    return;
  }

  // MWWindowView is lazily created in SpringBoard on the very first window open:
  // attach styling / bubble hooks right after the first window appears.
  after(0.8, () => { if (active) { ensureMWHooks(); for (const w of getMWWindows()) styleMWWindow(w); } });
  after(1.8, () => { if (active) { ensureMWHooks(); for (const w of getMWWindows()) styleMWWindow(w); } });
}

function goHome() {
  safe("goHome", () => {
    const sm = cls("SBMainSwitcherViewController").sharedInstance();
    const layoutCls = cls("SBAppLayout");
    if (sm && layoutCls && sm.respondsToSelector_("_dismissSwitcherNoninteractivelyToAppLayout:dismissFloatingSwitcher:animated:")) {
      sm._dismissSwitcherNoninteractivelyToAppLayout_dismissFloatingSwitcher_animated_(layoutCls.homeScreenAppLayout(), true, true);
      return;
    }
    const uiApp = app();
    if (uiApp && uiApp.respondsToSelector_("_returnToHomeScreen")) {
      uiApp._returnToHomeScreen();
      return;
    }
    const uiCtrl = cls("SBUIController");
    if (uiCtrl && uiCtrl.respondsToSelector_("sharedInstance")) {
      const inst = uiCtrl.sharedInstance();
      if (inst && inst.respondsToSelector_("clickedMenuButton")) inst.clickedMenuButton();
    }
  });
}

function windowCurrentApp() {
  const bid = frontmostBundleID();
  if (!bid) {
    log("当前已经在桌面，没有可缩成小窗的前台应用");
    openPanel();
    return;
  }
  haptic(1);
  openAppInWindow(bid);
  after(0.25, goHome);
}

// ---------------- Auto Top/Bottom Split View ----------------
function arrangeSplitView() {
  const wins = getMWWindows();
  if (!wins.length) {
    log("当前没有打开的小窗，请先点选 1 或 2 个应用");
    return;
  }
  // Restore any docked bubbles first
  for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);

  const o = orientation();
  const [W, H] = screenSize();
  const ins = safeInsets(o);
  const gap = 8;
  const usableX = ins.left;
  const usableY = ins.top;
  const usableW = W - ins.left - ins.right;
  const usableH = H - ins.top - ins.bottom;

  haptic(1);
  animate(0.26, () => {
    if (o >= 3 && wins.length >= 2) {
      // Landscape: left / right split
      const halfW = Math.floor((usableW - gap) / 2);
      wins[0].setFrame_([usableX, usableY, halfW, usableH]);
      wins[1].setFrame_([usableX + halfW + gap, usableY, usableW - halfW - gap, usableH]);
      wins[0].layoutSubviews();
      wins[1].layoutSubviews();
    } else if (wins.length === 1) {
      // Portrait 1 window: top 47% split so user can use current fullscreen app below
      const topH = Math.floor(usableH * 0.47);
      wins[0].setFrame_([usableX, usableY, usableW, topH]);
      wins[0].layoutSubviews();
    } else {
      // Portrait 2+ windows: top 50% + bottom 50%
      const halfH = Math.floor((usableH - gap) / 2);
      const a = wins[wins.length - 2], b = wins[wins.length - 1];
      a.setFrame_([usableX, usableY, usableW, halfH]);
      b.setFrame_([usableX, usableY + halfH + gap, usableW, usableH - halfH - gap]);
      a.layoutSubviews();
      b.layoutSubviews();
    }
  });
  log("已自动排布分屏布局 (" + wins.length + " 个窗口)");
}

// ---------------- Android / Flyme Window Styling & Edge Bubbles ----------------
const styledWindows = new WeakSet();
const bubbles = new Map(); // bid -> { win, view, mw, savedFrame, side, yRatio }
let BubbleHandler = null;

function defaultSizeRatio() {
  const s = strPref("windowSize", "中 (68%)");
  if (s.includes("小")) return 0.58;
  if (s.includes("大")) return 0.80;
  return 0.68;
}

function styleMWWindow(w) {
  if (!w || !boolPref("flymeStyle", true)) return;
  safe("styleMW", () => {
    const layer = w.layer();
    if (layer) {
      layer.setCornerRadius_(18);
      layer.setBorderWidth_(0.8);
      layer.setBorderColor_(rgba(1, 1, 1, 0.25).CGColor());
    }
    const bar = w.titleBar();
    if (bar) {
      bar.setBackgroundColor_(rgba(0.11, 0.11, 0.13, 0.88));
      // Add a sleek Flyme/HyperOS top pill drag handle once
      const PILL_TAG = 918273;
      if (!bar.viewWithTag_(PILL_TAG)) {
        const bf = bar.bounds();
        const bw = Number(bf[2]) || 240, bh = Number(bf[3]) || 24;
        const pill = cls("UIView").alloc().initWithFrame_([Math.round(bw / 2 - 20), Math.round(bh / 2 - 2), 40, 4]);
        pill.setTag_(PILL_TAG);
        pill.setBackgroundColor_(rgba(1, 1, 1, 0.55));
        pill.layer().setCornerRadius_(2);
        pill.setAutoresizingMask_(1 | 4); // flexible left & right margin -> stays centered
        pill.setUserInteractionEnabled_(false);
        bar.addSubview_(pill);
      }
      const lbl = w.titleLabel();
      if (lbl) lbl.setAlpha_(0.0); // hide cluttered text, keep clean pill
    }
  });
}

function positionNewWindow(w) {
  if (!w || !boolPref("flymeStyle", true)) return;
  safe("positionMW", () => {
    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    const ratio = defaultSizeRatio();
    const cur = w.frame();
    const cw = Number(cur[2]) || 200, ch = Number(cur[3]) || 360;
    const aspect = cw > 10 && ch > 10 ? ch / cw : (H / W);
    let targetW = Math.round(W * ratio);
    let targetH = Math.round(targetW * aspect);
    const maxH = H - ins.top - ins.bottom - 24;
    if (targetH > maxH) {
      targetH = maxH;
      targetW = Math.round(targetH / aspect);
    }
    const existingCount = Math.max(0, getMWWindows().length - 1);
    const offset = (existingCount % 3) * 18;
    const x = Math.max(ins.left, Math.min(W - targetW - ins.right, Math.round((W - targetW) / 2) + offset));
    const y = Math.min(H - targetH - ins.bottom, ins.top + 14 + offset);
    animate(0.22, () => {
      w.setFrame_([x, y, targetW, targetH]);
      w.layoutSubviews();
    });
  });
}

function ensureBubbleHandler() {
  if (BubbleHandler || typeof newClass !== "function") return;
  BubbleHandler = newClass("FWBubbleHandler", "NSObject", {
    "fw_bubbleTap:": ["v24@0:8@16", (self, orig, g) => {
      const v = g.view();
      if (!v) return;
      for (const [bid, info] of bubbles.entries()) {
        if (info.view && info.view.isEqual_(v)) {
          haptic(0);
          restoreBubble(bid);
          return;
        }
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
      let targetBid = null, info = null;
      for (const [bid, b] of bubbles.entries()) {
        if (b.view && b.view.isEqual_(v)) { targetBid = bid; info = b; break; }
      }
      if (!info) return;
      const st = Number(g.state());
      const [W, H] = screenSize();
      const o = orientation();
      const ins = safeInsets(o);
      const trans = g.translationInView_(info.win);
      const curF = info.win.frame();
      const [ix, iy] = fixedPointToInterface([curF[0], curF[1]], o);
      const [dx, dy] = fixedVecToInterface(trans, o);
      const newX = ix + dx;
      const newY = iy + dy;
      g.setTranslation_inView_([0, 0], info.win);
      const size = 54;
      if (st === 2) {
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        const clampX = Math.max(0, Math.min(W - size, newX));
        info.win.setFrame_(toFixedRect([clampX, clampY, size, size], o));
      } else if (st === 3 || st === 4) {
        const midX = newX + size / 2;
        info.side = midX < W / 2 ? 0 : 1;
        const snapX = info.side === 0 ? 4 : W - size - 4;
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        info.yRatio = clampY / H;
        animate(0.22, () => info.win.setFrame_(toFixedRect([snapX, clampY, size, size], o)));
      }
    }]
  });
}

let bubbleTargetObj = null;
function dockToBubble(mw, preferredSide) {
  if (!mw || typeof newClass !== "function") return;
  const bid = safe("mwBid", () => String(mw.bundleIdentifier() || ""));
  if (!bid) return;
  if (bubbles.has(bid)) return;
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

    const bWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
    bWin.setWindowLevel_(1095);
    bWin.setTag_(TAG + 2);
    bWin.setBackgroundColor_(color("clearColor"));
    bWin.setFrame_(toFixedRect([x, y, size, size], o));

    const box = cls("UIView").alloc().initWithFrame_([0, 0, size, size]);
    box.setAutoresizingMask_(18);
    box.setClipsToBounds_(true);
    box.layer().setCornerRadius_(16);
    box.layer().setBorderWidth_(1.2);
    box.layer().setBorderColor_(rgba(1, 1, 1, 0.35).CGColor());

    const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
    blur.setFrame_([0, 0, size, size]);
    blur.setAutoresizingMask_(18);
    box.addSubview_(blur);

    const img = getAppIcon(bid);
    if (img) {
      const iv = cls("UIImageView").alloc().initWithFrame_([7, 7, size - 14, size - 14]);
      iv.setImage_(img);
      iv.setContentMode_(2);
      iv.setClipsToBounds_(true);
      iv.layer().setCornerRadius_(10);
      box.addSubview_(iv);
    } else {
      const lb = cls("UILabel").alloc().initWithFrame_([4, 4, size - 8, size - 8]);
      lb.setText_(bid.split(".").pop().slice(0, 3));
      lb.setTextAlignment_(1);
      lb.setFont_(cls("UIFont").boldSystemFontOfSize_(13));
      lb.setTextColor_(color("labelColor"));
      box.addSubview_(lb);
    }

    const tap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleTap:");
    box.addGestureRecognizer_(tap);
    const lp = cls("UILongPressGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleLong:");
    box.addGestureRecognizer_(lp);
    const pan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubblePan:");
    box.addGestureRecognizer_(pan);

    bWin.addSubview_(box);
    bWin.setHidden_(false);

    mw.setHidden_(true);
    bubbles.set(bid, { win: bWin, view: box, mw, savedFrame, side, yRatio: y / H });
    haptic(0);
    log("小窗已贴边变气泡: " + bid);
  });
}

function removeBubble(bid) {
  const info = bubbles.get(bid);
  if (!info) return;
  safe("removeBubble", () => {
    if (info.win) info.win.setHidden_(true);
  });
  bubbles.delete(bid);
}

function restoreBubble(bid, silent) {
  const info = bubbles.get(bid);
  if (!info) return;
  safe("restoreBubble", () => {
    const mw = info.mw;
    if (info.win) info.win.setHidden_(true);
    bubbles.delete(bid);
    if (!mw) return;
    mw.setHidden_(false);
    const o = orientation();
    const [W, H] = screenSize();
    const ins = safeInsets(o);
    let [x, y, w, h] = info.savedFrame || [40, ins.top + 20, Math.round(W * 0.68), Math.round(H * 0.52)];
    x = Math.max(ins.left, Math.min(W - w - ins.right, x));
    y = Math.max(ins.top + 6, Math.min(H - h - ins.bottom, y));
    if (silent) {
      mw.setFrame_([x, y, w, h]);
      mw.layoutSubviews();
    } else {
      animate(0.22, () => {
        mw.setFrame_([x, y, w, h]);
        mw.layoutSubviews();
      });
    }
    if (mw.superview()) mw.superview().bringSubviewToFront_(mw);
  });
}

function toggleAllBubbles() {
  const wins = getMWWindows();
  const visible = wins.filter(w => { try { return !w.isHidden(); } catch (e) { return false; } });
  if (visible.length > 0) {
    for (const w of visible) dockToBubble(w);
  } else if (bubbles.size > 0) {
    for (const bid of [...bubbles.keys()]) restoreBubble(bid);
  }
}

function closeAllWindows() {
  for (const bid of [...bubbles.keys()]) removeBubble(bid);
  for (const w of getMWWindows()) {
    safe("closeAll", () => w.closeButtonAction_(null));
  }
  haptic(1);
}

// ---------------- Hook MilkyWay Windows (with lazy retry) ----------------
let mwHooksInstalled = false;
function ensureMWHooks() {
  if (mwHooksInstalled) return true;
  if (!cls("MWWindowView")) return false;

  const okInit = hook("MWWindowView", "initWithContentView:identifier:scene:", (self, orig, cv, bid, sc) => {
    const res = orig();
    if (active && res) {
      after(0.12, () => {
        if (!active) return;
        styleMWWindow(res);
        positionNewWindow(res);
      });
    }
    return res;
  });

  hook("MWWindowView", "titleBarPanAction:", (self, orig, g) => {
    orig();
    if (!active || !boolPref("edgeBubble", true)) return;
    const st = Number(g.state());
    if (st !== 3 && st !== 4) return;
    safe("panEndDock", () => {
      const [W] = screenSize();
      const f = self.frame();
      const x = Number(f[0]), w = Number(f[2]);
      const cx = x + w / 2;
      if (cx < 62 || x < -w * 0.32) {
        dockToBubble(self, 0);
      } else if (cx > W - 62 || x + w > W + w * 0.32) {
        dockToBubble(self, 1);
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
      const bid = safe("maxBid", () => String(self.bundleIdentifier() || ""));
      if (bid) {
        haptic(1);
        removeBubble(bid);
        safe("launchFull", () => app().launchApplicationWithIdentifier_suspended_(bid, false));
        after(0.18, () => safe("closeAfterMax", () => self.closeButtonAction_(null)));
        return;
      }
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
    log("已接管 MilkyWay 小窗样式与贴边气泡");
    // Style any already-open windows
    for (const w of getMWWindows()) styleMWWindow(w);
  }
  return mwHooksInstalled;
}

// ---------------- Flyme Launcher Panel UI ----------------
let PanelCls = null, panelWin = null, backdropWin = null, panelCard = null, tableView = null, statusLbl = null;
let panelOpen = false, panelW = 336, panelH = 440, panelOrient = 1;

function makeActionButton(frame, title, bgColor, target, action) {
  const b = cls("UIButton").buttonWithType_(1);
  b.setFrame_(frame);
  b.setTitle_forState_(title, 0);
  b.setTitleColor_forState_(color("whiteColor"), 0);
  b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(13));
  b.setBackgroundColor_(bgColor);
  b.layer().setCornerRadius_(12);
  b.addTarget_action_forControlEvents_(target, action, 64);
  return b;
}

function buildPanel(scene) {
  if (panelWin || typeof newClass !== "function") return;
  PanelCls = newClass("FWPanelControllerView", "UIView", {
    "fw_close:": ["v24@0:8@16", () => closePanel()],
    "fw_curWin:": ["v24@0:8@16", () => { closePanel(); after(0.1, windowCurrentApp); }],
    "fw_split:": ["v24@0:8@16", () => { closePanel(); after(0.1, arrangeSplitView); }],
    "fw_bubbles:": ["v24@0:8@16", () => { closePanel(); after(0.1, toggleAllBubbles); }],
    "fw_closeAll:": ["v24@0:8@16", () => { closePanel(); after(0.1, closeAllWindows); }],
    "numberOfSectionsInTableView:": ["q24@0:8@16", () => 1],
    "tableView:numberOfRowsInSection:": ["q32@0:8@16q24", () => appEntries.length],
    "tableView:cellForRowAtIndexPath:": ["@32@0:8@16@24", (self, orig, tv, ip) => {
      let cell = tv.dequeueReusableCellWithIdentifier_("fwcell");
      if (!cell) {
        cell = cls("UITableViewCell").alloc().initWithStyle_reuseIdentifier_(3, "fwcell");
        cell.setBackgroundColor_(color("clearColor"));
        cell.textLabel().setFont_(cls("UIFont").systemFontOfSize_weight_(15, 0.23));
        cell.detailTextLabel().setFont_(cls("UIFont").systemFontOfSize_(11));
        cell.detailTextLabel().setTextColor_(color("secondaryLabelColor"));
        const iv = cell.imageView();
        iv.setContentMode_(1);
        iv.setClipsToBounds_(true);
        iv.layer().setCornerRadius_(10);
      }
      const item = appEntries[Number(ip.row())];
      if (item) {
        cell.textLabel().setText_(item.name);
        const tags = [];
        if (item.pinIndex >= 0) tags.push("置顶");
        if (item.running) tags.push("运行中");
        if (bubbles.has(item.bid)) tags.push("已贴边");
        cell.detailTextLabel().setText_(tags.length ? tags.join(" · ") : item.bid);
        const img = getAppIcon(item.bid);
        cell.imageView().setImage_(img || null);
      }
      return cell;
    }],
    "tableView:didSelectRowAtIndexPath:": ["v32@0:8@16@24", (self, orig, tv, ip) => {
      tv.deselectRowAtIndexPath_animated_(ip, true);
      const item = appEntries[Number(ip.row())];
      closePanel();
      if (item) {
        haptic(1);
        after(0.12, () => openAppInWindow(item.bid));
      }
    }]
  });

  // Fullscreen dim/tap-outside backdrop
  const [W, H] = screenSize();
  backdropWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  backdropWin.setWindowLevel_(1100);
  backdropWin.setTag_(TAG + 1);
  backdropWin.setBackgroundColor_(rgba(0, 0, 0, 0.24));
  backdropWin.setFrame_(toFixedRect([0, 0, W, H], orientation()));
  backdropWin.setHidden_(true);

  panelCard = PanelCls.alloc().initWithFrame_([0, 0, panelW, panelH]);
  const bgTap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(panelCard, "fw_close:");
  backdropWin.addGestureRecognizer_(bgTap);

  // Floating rounded glass launcher card
  panelWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  panelWin.setWindowLevel_(1102);
  panelWin.setTag_(TAG);
  panelWin.setBackgroundColor_(color("clearColor"));
  panelWin.setClipsToBounds_(true);
  panelWin.layer().setCornerRadius_(26);
  panelWin.layer().setBorderWidth_(0.8);
  panelWin.layer().setBorderColor_(rgba(1, 1, 1, 0.28).CGColor());
  panelWin.addSubview_(panelCard);
  panelWin.setHidden_(true);

  const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  blur.setFrame_([0, 0, panelW, panelH]);
  blur.setAutoresizingMask_(18);
  panelCard.addSubview_(blur);

  // Header
  const header = cls("UIView").alloc().initWithFrame_([0, 0, panelW, 50]);
  header.setAutoresizingMask_(2);
  panelCard.addSubview_(header);

  const grip = cls("UIView").alloc().initWithFrame_([Math.round(panelW / 2 - 20), 8, 40, 4.5]);
  grip.setBackgroundColor_(color("tertiaryLabelColor"));
  grip.layer().setCornerRadius_(2.25);
  grip.setAutoresizingMask_(5);
  header.addSubview_(grip);

  const title = cls("UILabel").alloc().initWithFrame_([18, 17, 150, 26]);
  title.setText_("魅族自由小窗");
  title.setFont_(cls("UIFont").boldSystemFontOfSize_(18));
  header.addSubview_(title);

  statusLbl = cls("UILabel").alloc().initWithFrame_([145, 21, 145, 18]);
  statusLbl.setFont_(cls("UIFont").systemFontOfSize_(11));
  statusLbl.setTextColor_(color("secondaryLabelColor"));
  statusLbl.setTextAlignment_(2);
  header.addSubview_(statusLbl);

  const closeBtn = cls("UIButton").buttonWithType_(7);
  closeBtn.setFrame_([panelW - 42, 14, 28, 28]);
  closeBtn.setAutoresizingMask_(1);
  closeBtn.addTarget_action_forControlEvents_(panelCard, "fw_close:", 64);
  header.addSubview_(closeBtn);

  const swipeDown = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(panelCard, "fw_close:");
  swipeDown.setDirection_(8);
  header.addGestureRecognizer_(swipeDown);

  // Quick Action Bar (4 compact pills)
  const pad = 12, gap = 7, yAct = 52, hAct = 34;
  const bw = Math.floor((panelW - pad * 2 - gap * 3) / 4);
  panelCard.addSubview_(makeActionButton([pad, yAct, bw, hAct], "当前小窗", color("systemBlueColor"), panelCard, "fw_curWin:"));
  panelCard.addSubview_(makeActionButton([pad + (bw + gap), yAct, bw, hAct], "上下分屏", color("systemTealColor"), panelCard, "fw_split:"));
  panelCard.addSubview_(makeActionButton([pad + (bw + gap) * 2, yAct, bw, hAct], "贴边/还原", color("systemOrangeColor"), panelCard, "fw_bubbles:"));
  panelCard.addSubview_(makeActionButton([pad + (bw + gap) * 3, yAct, bw, hAct], "全关", color("systemRedColor"), panelCard, "fw_closeAll:"));

  // App list table
  tableView = cls("UITableView").alloc().initWithFrame_style_([0, 96, panelW, panelH - 96], 0);
  tableView.setAutoresizingMask_(18);
  tableView.setBackgroundColor_(color("clearColor"));
  tableView.setRowHeight_(64);
  tableView.setSeparatorInset_([0, 68, 0, 14]);
  tableView.setDataSource_(panelCard);
  tableView.setDelegate_(panelCard);
  panelCard.addSubview_(tableView);
}

function layoutPanelCard(o) {
  const side = o >= 3;
  const angle = [0, 0, Math.PI, Math.PI / 2, -Math.PI / 2][o];
  const c = Math.cos(angle), s = Math.sin(angle);
  panelCard.setTransform_([1, 0, 0, 1, 0, 0]);
  panelCard.setBounds_([0, 0, panelW, panelH]);
  panelCard.setCenter_(side ? [panelH / 2, panelW / 2] : [panelW / 2, panelH / 2]);
  panelCard.setTransform_([c, s, -s, c, 0, 0]);
}

function panelRect(shown, o) {
  const [W, H] = screenSize();
  const ins = safeInsets(o);
  const w = Math.min(346, W - 24);
  const h = Math.min(460, H - ins.top - ins.bottom - 40);
  panelW = w;
  panelH = h;
  const x = Math.round((W - w) / 2);
  const y = shown ? (H - ins.bottom - h - 10) : (H + 20);
  return toFixedRect([x, y, w, h], o);
}

function openPanel() {
  if (!active || typeof newClass !== "function") return;
  if (panelOpen) { closePanel(); return; }
  ensureMWHooks();
  const scene = sceneNow();
  if (!scene) return;
  buildPanel(scene);
  if (!panelWin) return;

  refreshAppList();
  panelOrient = orientation();
  const [W, H] = screenSize();

  safe("showPanel", () => {
    if (!scene.isEqual_(panelWin.windowScene())) {
      panelWin.setWindowScene_(scene);
      backdropWin.setWindowScene_(scene);
    }
    const mwReady = hasMilkyWay();
    statusLbl.setText_(mwReady ? ("已就绪 · " + getMWWindows().length + " 小窗") : "请先开启 MilkyWay");
    backdropWin.setFrame_(toFixedRect([0, 0, W, H], panelOrient));
    backdropWin.setAlpha_(0);
    backdropWin.setHidden_(false);

    panelWin.setFrame_(panelRect(false, panelOrient));
    layoutPanelCard(panelOrient);
    tableView.reloadData();
    panelWin.setHidden_(false);
    panelOpen = true;

    animate(0.26, () => {
      backdropWin.setAlpha_(1);
      panelWin.setFrame_(panelRect(true, panelOrient));
    });
  });
}

function closePanel() {
  if (!panelOpen) return;
  panelOpen = false;
  safe("closePanel", () => {
    animate(0.22, () => {
      if (backdropWin) backdropWin.setAlpha_(0);
      if (panelWin) panelWin.setFrame_(panelRect(false, panelOrient));
    });
    after(0.24, () => {
      if (!panelOpen) {
        if (backdropWin) backdropWin.setHidden_(true);
        if (panelWin) panelWin.setHidden_(true);
      }
    });
  });
}

// ---------------- Flyme Bottom-Corner Diagonal Swipe Gesture + Optional Edge Hint ----------------
let GestureCls = null, gestureDelegate = null, sysGestures = [], hintWin = null, lastTriggerAt = 0;

function triggerFlymeGesture() {
  const now = Date.now();
  if (now - lastTriggerAt < 450) return;
  lastTriggerAt = now;
  haptic(1);
  if (strPref("triggerAction", "弹出应用面板") === "当前应用变小窗") {
    windowCurrentApp();
  } else {
    openPanel();
  }
}

function setupCornerGesture() {
  if (typeof newClass !== "function") return;
  if (!GestureCls) {
    GestureCls = newClass("FWCornerGestureDelegate", "NSObject", {
      "gestureRecognizerShouldBegin:": ["B24@0:8@16", (self, orig, g) => {
        if (!active || panelOpen) return false;
        return safe("shouldBegin", () => {
          const s = cls("UIScreen").mainScreen();
          const v = g.view();
          if (!v || !s) return false;
          const o = orientation();
          const [W, H] = screenSize();
          const fixedPt = v.convertPoint_toCoordinateSpace_(g.locationInView_(v), s.fixedCoordinateSpace());
          const [x, y] = fixedPointToInterface(fixedPt, o);

          const hotW = numPref("hotzone", 72);
          const hotH = Math.max(96, hotW + 28);
          const corner = strPref("corner", "右下角");
          const allowRight = corner === "右下角" || corner === "左右下角";
          const allowLeft = corner === "左下角" || corner === "左右下角";

          const inRight = allowRight && x >= W - hotW && y >= H - hotH;
          const inLeft = allowLeft && x <= hotW && y >= H - hotH;
          if (!inRight && !inLeft) return false;

          const vel = fixedVecToInterface(g.velocityInView_(v), o);
          const [vx, vy] = vel;
          const ax = Math.abs(vx), ay = Math.abs(vy);
          // Require clear diagonal inward-upward motion; reject pure vertical scroll or horizontal switcher swipe
          if (vy >= -65) return false;
          if (ax < ay * 0.25 || ay < ax * 0.25) return false;
          if (inRight && vx < -65) return true;
          if (inLeft && vx > 65) return true;
          return false;
        }) === true;
      }],
      "fw_cornerPan:": ["v24@0:8@16", (self, orig, g) => {
        if (Number(g.state()) === 1) triggerFlymeGesture();
      }],
      "fw_hintTap:": ["v24@0:8@16", () => {
        if (active) { haptic(0); openPanel(); }
      }],
      "fw_hintSwipe:": ["v24@0:8@16", () => {
        if (active) triggerFlymeGesture();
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
      log("魅族右下角斜划手势已启用");
    });
  }
  for (const g of sysGestures) safe("enG", () => g.setEnabled_(active));
}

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
    const [W, H] = screenSize();
    const isLeft = strPref("corner", "右下角") === "左下角";
    const hw = 14, hh = 56;
    const x = isLeft ? 0 : W - hw;
    const y = Math.round(H - 135);
    if (!hintWin) {
      hintWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
      hintWin.setWindowLevel_(1099);
      hintWin.setTag_(TAG + 3);
      hintWin.setBackgroundColor_(color("clearColor"));

      const bar = cls("UIView").alloc().initWithFrame_([isLeft ? 3 : hw - 6.5, 10, 3.5, hh - 20]);
      bar.setTag_(7788);
      bar.setBackgroundColor_(rgba(1, 1, 1, 0.42));
      bar.layer().setCornerRadius_(1.75);
      bar.layer().setBorderWidth_(0.5);
      bar.layer().setBorderColor_(rgba(0, 0, 0, 0.2).CGColor());
      hintWin.addSubview_(bar);

      const tap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintTap:");
      hintWin.addGestureRecognizer_(tap);
      const swL = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintSwipe:");
      swL.setDirection_(2); // left
      hintWin.addGestureRecognizer_(swL);
      const swR = cls("UISwipeGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintSwipe:");
      swR.setDirection_(1); // right
      hintWin.addGestureRecognizer_(swR);
    }
    const pill = hintWin.viewWithTag_(7788);
    if (pill) pill.setFrame_([isLeft ? 3 : hw - 6.5, 10, 3.5, hh - 20]);
    hintWin.setFrame_(toFixedRect([x, y, hw, hh], o));
    hintWin.setHidden_(false);
  });
}

// ---------------- Lifecycle ----------------
function applyAll() {
  setupCornerGesture();
  updateEdgeHint();
  ensureMWHooks();
}

after(1.5, () => {
  if (!active) return;
  applyAll();
});

// Retry attaching MilkyWay hooks a few times in case MilkyWay starts after FlymeWindow
let mwRetries = 0;
const stopMWRetry = every(4, () => {
  if (!active) return;
  if (ensureMWHooks() || ++mwRetries > 15) stopMWRetry();
});

onPrefs(() => {
  if (!active) return;
  updateEdgeHint();
  for (const w of getMWWindows()) styleMWWindow(w);
});

onSwitch(on => {
  active = !!on;
  if (!active) {
    closePanel();
    for (const g of sysGestures) safe("disG", () => g.setEnabled_(false));
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);
  } else {
    applyAll();
  }
});
