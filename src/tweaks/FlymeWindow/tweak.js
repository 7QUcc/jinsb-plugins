// FlymeWindow v1.1.0 (魅族自由小窗) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Authentic Meizu Flyme Fan Dock + 4-column App Icon Grid + MilkyWay Window Enhancer
//
// How App Selection works (Flyme-authentic):
//  1. Diagonal swipe inward from bottom-right (or bottom-left) corner opens a 1/4-circle frosted Fan Dock:
//       Outer arc (4 favorite apps) + Inner arc (5th favorite app + "More" button).
//  2. Keep finger down and slide onto any icon -> icon enlarges with highlight ring, haptic tick, and floating name pill.
//     Release on the icon -> launches that app in a floating window immediately!
//  3. Slide back into the corner and release -> cancels cleanly.
//  4. Short swipe and release in neutral area (or tap edge hint) -> Fan Dock stays open for direct tapping; tap backdrop to close.
//  5. Pick "More" -> opens a sleek 4-column icon grid of all installed apps (with Split View & Close All pills on top).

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
  log("需要在 jinsb Log 页右上角齿轮开启 Stay without jinsb 才能运行扇形手势与面板");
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

function uprightSize() {
  const s = sceneNow();
  const b = s ? s.screen().bounds() : cls("UIScreen").mainScreen().bounds();
  const w = Number(b[2]) || 393, h = Number(b[3]) || 852;
  return [Math.min(w, h), Math.max(w, h)];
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

function orientContainer(view, W, H, o) {
  const side = o >= 3;
  const angle = [0, 0, Math.PI, Math.PI / 2, -Math.PI / 2][o];
  const c = Math.cos(angle), s = Math.sin(angle);
  view.setTransform_([1, 0, 0, 1, 0, 0]);
  view.setBounds_([0, 0, W, H]);
  view.setCenter_(side ? [H / 2, W / 2] : [W / 2, H / 2]);
  view.setTransform_([c, s, -s, c, 0, 0]);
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
    for (const a of ctrl.runningApplications() || []) {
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

  after(0.8, () => { if (active) { ensureMWHooks(); for (const w of getMWWindows()) styleMWWindow(w); } });
  after(1.8, () => { if (active) { ensureMWHooks(); for (const w of getMWWindows()) styleMWWindow(w); } });
}

// ---------------- Auto Top/Bottom Split View ----------------
function arrangeSplitView() {
  const wins = getMWWindows();
  if (!wins.length) {
    log("当前没有打开的小窗");
    return;
  }
  for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);

  const o = orientation();
  const [W, H] = screenSize();
  const ins = safeInsets(o);
  const gap = 8;
  const usableX = ins.left, usableY = ins.top;
  const usableW = W - ins.left - ins.right;
  const usableH = H - ins.top - ins.bottom;

  haptic(1);
  animate(0.26, () => {
    if (o >= 3 && wins.length >= 2) {
      const halfW = Math.floor((usableW - gap) / 2);
      wins[0].setFrame_([usableX, usableY, halfW, usableH]);
      wins[1].setFrame_([usableX + halfW + gap, usableY, usableW - halfW - gap, usableH]);
      wins[0].layoutSubviews();
      wins[1].layoutSubviews();
    } else if (wins.length === 1) {
      const topH = Math.floor(usableH * 0.47);
      wins[0].setFrame_([usableX, usableY, usableW, topH]);
      wins[0].layoutSubviews();
    } else {
      const halfH = Math.floor((usableH - gap) / 2);
      const a = wins[wins.length - 2], b = wins[wins.length - 1];
      a.setFrame_([usableX, usableY, usableW, halfH]);
      b.setFrame_([usableX, usableY + halfH + gap, usableW, usableH - halfH - gap]);
      a.layoutSubviews();
      b.layoutSubviews();
    }
  });
}

// ---------------- Android / Flyme Window Styling & Edge Bubbles ----------------
const bubbles = new Map();
let BubbleHandler = null, bubbleTargetObj = null;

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
      const PILL_TAG = 918273;
      if (!bar.viewWithTag_(PILL_TAG)) {
        const bf = bar.bounds();
        const bw = Number(bf[2]) || 240, bh = Number(bf[3]) || 24;
        const pill = cls("UIView").alloc().initWithFrame_([Math.round(bw / 2 - 20), Math.round(bh / 2 - 2), 40, 4]);
        pill.setTag_(PILL_TAG);
        pill.setBackgroundColor_(rgba(1, 1, 1, 0.55));
        pill.layer().setCornerRadius_(2);
        pill.setAutoresizingMask_(1 | 4);
        pill.setUserInteractionEnabled_(false);
        bar.addSubview_(pill);
      }
      const lbl = w.titleLabel();
      if (lbl) lbl.setAlpha_(0.0);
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
        animate(0.22, () => info.win.setFrame_(toFixedRect([snapX, clampY, size, size], o)));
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
      iv.setContentMode_(1);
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

    box.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleTap:"));
    box.addGestureRecognizer_(cls("UILongPressGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubbleLong:"));
    box.addGestureRecognizer_(cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(bubbleTargetObj, "fw_bubblePan:"));

    bWin.addSubview_(box);
    bWin.setHidden_(false);
    mw.setHidden_(true);
    bubbles.set(bid, { win: bWin, view: box, mw, savedFrame, side });
    haptic(0);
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
      animate(0.22, () => { mw.setFrame_([x, y, w, h]); mw.layoutSubviews(); });
    }
    if (mw.superview()) mw.superview().bringSubviewToFront_(mw);
  });
}

function closeAllWindows() {
  for (const bid of [...bubbles.keys()]) removeBubble(bid);
  for (const w of getMWWindows()) safe("closeAll", () => w.closeButtonAction_(null));
  haptic(1);
}

// ---------------- Hook MilkyWay Windows (lazy retry) ----------------
let mwHooksInstalled = false;
function ensureMWHooks() {
  if (mwHooksInstalled) return true;
  if (!cls("MWWindowView")) return false;

  const okInit = hook("MWWindowView", "initWithContentView:identifier:scene:", (self, orig, cv, bid, sc) => {
    const res = orig();
    if (active && res) {
      after(0.12, () => { if (active) { styleMWWindow(res); positionNewWindow(res); } });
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
      const x = Number(f[0]), w = Number(f[2]), cx = x + w / 2;
      if (cx < 62 || x < -w * 0.32) dockToBubble(self, 0);
      else if (cx > W - 62 || x + w > W + w * 0.32) dockToBubble(self, 1);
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
    for (const w of getMWWindows()) styleMWWindow(w);
  }
  return mwHooksInstalled;
}

// ============================================================
// Authentic Flyme Fan Dock (双圈扇形小窗菜单)
// ============================================================
// Layout around corner anchor (cx, cy):
//   Outer arc (radius 186): 4 favorite apps at angles -102, -124, -146, -168 deg (right corner)
//   Inner arc (radius 112): 5th favorite app at -118 deg, "More" button at -152 deg
//   Mirrored cleanly when triggered from bottom-left corner.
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
let fanOpen = false, fanSide = 1; // 1 = right, 0 = left
let fanAnchor = [390, 846], fanItems = [], fanSelected = -1;

function fanSlotCenter(slotIdx, anchor, side) {
  const spec = FAN_SLOTS_RIGHT[slotIdx];
  const deg = side === 1 ? spec.deg : (-180 - spec.deg);
  const rad = deg * Math.PI / 180;
  return [
    Math.round(anchor[0] + spec.r * Math.cos(rad)),
    Math.round(anchor[1] + spec.r * Math.sin(rad))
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

  // Quarter-circle frosted glass fan disc (a large circle centered at the screen corner)
  const d = FAN_BG_RADIUS * 2;
  fanDisc = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  fanDisc.setFrame_([0, 0, d, d]);
  fanDisc.setClipsToBounds_(true);
  fanDisc.layer().setCornerRadius_(FAN_BG_RADIUS);
  fanDisc.layer().setBorderWidth_(1.0);
  fanDisc.layer().setBorderColor_(rgba(1, 1, 1, 0.30).CGColor());
  fanDisc.setUserInteractionEnabled_(false);
  fanRoot.addSubview_(fanDisc);

  // Floating name pill above the fan arc
  fanPill = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  fanPill.setFrame_([0, 0, 140, 32]);
  fanPill.setClipsToBounds_(true);
  fanPill.layer().setCornerRadius_(16);
  fanPill.layer().setBorderWidth_(0.8);
  fanPill.layer().setBorderColor_(rgba(1, 1, 1, 0.28).CGColor());
  fanPill.setUserInteractionEnabled_(false);
  fanPillLbl = cls("UILabel").alloc().initWithFrame_([12, 0, 116, 32]);
  fanPillLbl.setTextAlignment_(1);
  fanPillLbl.setFont_(cls("UIFont").boldSystemFontOfSize_(14));
  fanPillLbl.setTextColor_(color("labelColor"));
  fanPill.contentView().addSubview_(fanPillLbl);
  fanRoot.addSubview_(fanPill);
}

function clearFanItemViews() {
  for (const it of fanItems) {
    safe("rmFan", () => { if (it.btn) it.btn.removeFromSuperview(); });
  }
  fanItems = [];
  fanSelected = -1;
}

function buildFanItemButton(slotIdx, entry, isMore, startCenter) {
  const s = FAN_ICON_SIZE;
  const b = cls("UIButton").buttonWithType_(0);
  b.setTag_(2000 + slotIdx);
  b.setBounds_([0, 0, s, s]);
  b.setCenter_(startCenter);
  b.setClipsToBounds_(true);
  b.layer().setCornerRadius_(s / 2);
  b.layer().setBorderWidth_(1.5);
  b.layer().setBorderColor_(rgba(1, 1, 1, 0.40).CGColor());
  b.addTarget_action_forControlEvents_(fanHandler, "fw_fanSlotTap:", 64);

  if (isMore) {
    b.setBackgroundColor_(rgba(0.16, 0.48, 0.98, 0.90));
    const lbl = cls("UILabel").alloc().initWithFrame_([0, 0, s, s]);
    lbl.setText_("更多");
    lbl.setTextAlignment_(1);
    lbl.setFont_(cls("UIFont").boldSystemFontOfSize_(14));
    lbl.setTextColor_(color("whiteColor"));
    lbl.setUserInteractionEnabled_(false);
    b.addSubview_(lbl);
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

  animate(0.14, () => {
    if (prev >= 0 && fanItems[prev]) {
      const b = fanItems[prev].btn;
      b.setTransform_([1, 0, 0, 1, 0, 0]);
      b.layer().setBorderWidth_(1.5);
      b.layer().setBorderColor_(rgba(1, 1, 1, 0.40).CGColor());
    }
    if (idx >= 0 && fanItems[idx]) {
      const it = fanItems[idx];
      const b = it.btn;
      b.setTransform_([1.26, 0, 0, 1.26, 0, 0]);
      b.layer().setBorderWidth_(2.6);
      b.layer().setBorderColor_(rgba(0.24, 0.62, 1.0, 0.98).CGColor());
      fanRoot.bringSubviewToFront_(b);
      updateFanPill(it.isMore ? "更多应用" : it.entry.name, true);
    } else {
      updateFanPill("滑向图标松手即开", true);
    }
  });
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

    // Position frosted quarter-circle disc at corner
    fanDisc.setTransform_([0.2, 0, 0, 0.2, 0, 0]);
    fanDisc.setCenter_(fanAnchor);
    fanDisc.setAlpha_(0);

    // Position floating name pill cleanly above the fan arc
    const pillW = 148, pillH = 32;
    const pillX = fanSide === 1 ? Math.max(16, W - 210) : Math.min(W - pillW - 16, 62);
    const pillY = Math.max(safeInsets(o).top + 12, H - FAN_BG_RADIUS - 48);
    fanPill.setFrame_([pillX, pillY, pillW, pillH]);
    fanPillLbl.setFrame_([10, 0, pillW - 20, pillH]);
    updateFanPill("滑向图标松手即开", true);

    // Populate 5 favorite apps + 1 "More" button
    const top5 = appEntries.slice(0, 5);
    for (let i = 0; i < 6; i++) {
      const isMore = i === 5 || !top5[i];
      const entry = isMore ? null : top5[i];
      if (isMore && i < 5) continue;
      const targetCenter = fanSlotCenter(i, fanAnchor, fanSide);
      const btn = buildFanItemButton(i, entry, isMore, fanAnchor);
      btn.setAlpha_(0);
      btn.setTransform_([0.4, 0, 0, 0.4, 0, 0]);
      fanItems.push({ idx: i, isMore, entry, center: targetCenter, btn });
    }

    fanRoot.setAlpha_(0);
    fanWin.setHidden_(false);
    fanOpen = true;

    animate(0.22, () => {
      fanRoot.setAlpha_(1);
      fanDisc.setAlpha_(1);
      fanDisc.setTransform_([1, 0, 0, 1, 0, 0]);
      for (const it of fanItems) {
        it.btn.setCenter_(it.center);
        it.btn.setAlpha_(1);
        it.btn.setTransform_([1, 0, 0, 1, 0, 0]);
      }
    });
  });
}

function closeFan() {
  if (!fanOpen) return;
  fanOpen = false;
  fanSelected = -1;
  safe("closeFan", () => {
    animate(0.16, () => {
      fanRoot.setAlpha_(0);
      fanDisc.setTransform_([0.3, 0, 0, 0.3, 0, 0]);
      for (const it of fanItems) {
        it.btn.setCenter_(fanAnchor);
        it.btn.setAlpha_(0);
        it.btn.setTransform_([0.4, 0, 0, 0.4, 0, 0]);
      }
    });
    after(0.18, () => {
      if (!fanOpen && fanWin) fanWin.setHidden_(true);
    });
  });
}

function activateFanSlot(idx) {
  const it = fanItems.find(x => x.idx === idx);
  if (!it) { closeFan(); return; }
  haptic(1);
  closeFan();
  if (it.isMore) {
    after(0.14, openGrid);
  } else if (it.entry) {
    after(0.12, () => openAppInWindow(it.entry.bid));
  }
}

function hitTestFan(ix, iy) {
  // 1. Direct magnetic circle hit (works for both inner and outer arcs)
  let best = -1, bestDist = 48;
  for (let i = 0; i < fanItems.length; i++) {
    const [cx, cy] = fanItems[i].center;
    const d = Math.hypot(ix - cx, iy - cy);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  if (best >= 0) return best;

  // 2. Flyme radial-ray capture: if thumb sweeps slightly past the outer arc along an icon's angle, still lock onto it!
  const distFromAnchor = Math.hypot(ix - fanAnchor[0], iy - fanAnchor[1]);
  if (distFromAnchor >= 148 && distFromAnchor <= 285) {
    const deg = Math.atan2(iy - fanAnchor[1], ix - fanAnchor[0]) * 180 / Math.PI;
    let bestAngDiff = 14;
    for (let i = 0; i < fanItems.length; i++) {
      const slotIdx = fanItems[i].idx;
      if (slotIdx >= 4) continue; // outer arc slots 0..3
      const specDeg = fanSide === 1 ? FAN_SLOTS_RIGHT[slotIdx].deg : (-180 - FAN_SLOTS_RIGHT[slotIdx].deg);
      let diff = Math.abs(deg - specDeg);
      if (diff > 180) diff = 360 - diff;
      if (diff < bestAngDiff) {
        bestAngDiff = diff;
        best = i;
      }
    }
  }
  return best;
}

// ============================================================
// 4-Column App Icon Grid ("更多应用" 清爽宫格抽屉)
// ============================================================
let GridHandlerCls = null, gridHandler = null;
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
      if (item) {
        haptic(1);
        after(0.12, () => openAppInWindow(item.bid));
      }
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
  gridWin.layer().setBorderWidth_(0.8);
  gridWin.layer().setBorderColor_(rgba(1, 1, 1, 0.28).CGColor());
  gridWin.addSubview_(gridCard);
  gridWin.setHidden_(true);

  const blur = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8));
  blur.setFrame_([0, 0, gridW, gridH]);
  blur.setAutoresizingMask_(18);
  gridCard.addSubview_(blur);

  // Header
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
    const cols = 4;
    const padX = 14, padTop = 8, iconS = 54, cellH = 86;
    const colW = Math.floor((gridW - padX * 2) / cols);
    const count = Math.min(appEntries.length, 160);

    for (let i = 0; i < count; i++) {
      const item = appEntries[i];
      const row = Math.floor(i / cols), col = i % cols;
      const cellX = padX + col * colW;
      const cellY = padTop + row * cellH;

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

      // Small green dot indicator for running apps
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
  gridW = Math.min(358, W - 22);
  gridH = Math.min(480, H - ins.top - ins.bottom - 36);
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
    gridBgWin.setAlpha_(0);
    gridBgWin.setHidden_(false);

    gridWin.setFrame_(gridRect(false, gridOrient));
    orientContainer(gridCard, gridW, gridH, gridOrient);
    populateGridIcons();
    gridWin.setHidden_(false);
    gridOpen = true;

    animate(0.24, () => {
      gridBgWin.setAlpha_(1);
      gridWin.setFrame_(gridRect(true, gridOrient));
    });
  });
}

function closeGrid() {
  if (!gridOpen) return;
  gridOpen = false;
  safe("closeGrid", () => {
    animate(0.20, () => {
      if (gridBgWin) gridBgWin.setAlpha_(0);
      if (gridWin) gridWin.setFrame_(gridRect(false, gridOrient));
    });
    after(0.22, () => {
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
          const o = orientation();
          const [W, H] = screenSize();
          const fixedPt = v.convertPoint_toCoordinateSpace_(g.locationInView_(v), s.fixedCoordinateSpace());
          const [x, y] = fixedPointToInterface(fixedPt, o);

          const hotW = numPref("hotzone", 76);
          const hotH = Math.max(98, hotW + 26);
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
            const hit = hitTestFan(fx, fy);
            highlightFanSlot(hit);
          });
        } else if ((st === 3 || st === 4) && fanOpen) {
          safe("fanEnd", () => {
            const [fx, fy] = fingerInInterface(g);
            const hit = hitTestFan(fx, fy);
            if (hit >= 0) {
              // Released right on an icon -> launch immediately (Flyme one-stroke!)
              activateFanSlot(fanItems[hit].idx);
            } else {
              const distFromCorner = Math.hypot(fx - fanAnchor[0], fy - fanAnchor[1]);
              if (distFromCorner < 62) {
                // Slid back into the corner -> cancel
                closeFan();
              } else {
                // Short swipe released in open space -> keep fan pinned for direct tap (Mode A!)
                highlightFanSlot(-1);
                updateFanPill("轻点图标打开小窗", true);
              }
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
      log("魅族扇形斜划手势已启用 (v1.1.0)");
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
    const hw = 14, hh = 52;
    const x = isLeft ? 0 : W - hw;
    const y = Math.round(H - 125);
    if (!hintWin) {
      hintWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
      hintWin.setWindowLevel_(1099);
      hintWin.setTag_(TAG + 3);
      hintWin.setBackgroundColor_(color("clearColor"));

      const bar = cls("UIView").alloc().initWithFrame_([isLeft ? 3 : hw - 6.5, 9, 3.5, hh - 18]);
      bar.setTag_(7788);
      bar.setBackgroundColor_(rgba(1, 1, 1, 0.42));
      bar.layer().setCornerRadius_(1.75);
      bar.layer().setBorderWidth_(0.5);
      bar.layer().setBorderColor_(rgba(0, 0, 0, 0.2).CGColor());
      hintWin.addSubview_(bar);

      hintWin.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintTap:"));
    }
    const pill = hintWin.viewWithTag_(7788);
    if (pill) pill.setFrame_([isLeft ? 3 : hw - 6.5, 9, 3.5, hh - 18]);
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

after(1.5, () => { if (active) applyAll(); });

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
    closeFan();
    closeGrid();
    for (const g of sysGestures) safe("disG", () => g.setEnabled_(false));
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);
  } else {
    applyAll();
  }
});
