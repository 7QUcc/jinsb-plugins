// FlymeWindow v1.4.3 (魅族自由小窗 - 关闭静音省电 & 横屏全适配版) - for jinsb on iOS 27 (iPhone 14 Pro optimized)
// Performance & Stability Overhaul:
//  1. Fixes MilkyWay's leaked foregroundBundleIDs bug on window close so closed video/music windows
//     (Douyin, Bilibili, etc.) truly enter background -> audio/video stop immediately & zero background battery drain!
//  2. Zero raw CGColorRef / CALayer.setBorderColor: calls (prevents JSC GC dangling-pointer SpringBoard crashes).
//  3. Syncs MilkyWay MWPassthroughWindow & edge bubbles directly to the foreground game's live orientation.
//  4. Full U-shape border resizing (L/R/B/BL/BR) at 120Hz GPU transform + SpringBoard-local 120Hz dragging.

const TAG = 0x4657494E;
const DRESS_TAG = 884210;
const BL_RESIZE_TAG = 884211;
const BR_RESIZE_TAG = 884212;
const L_RESIZE_TAG = 884213;
const R_RESIZE_TAG = 884214;
const B_RESIZE_TAG = 884215;
const GLOW_TOP_TAG = 884221;
const GLOW_BOT_TAG = 884222;
const GLOW_LEFT_TAG = 884223;
const GLOW_RIGHT_TAG = 884224;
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

let cachedUpright = null;
let lastTrackedOrient = 1;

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

function toList(col) {
  if (!col) return [];
  if (Array.isArray(col)) return col;
  try {
    if (col.respondsToSelector_ && col.respondsToSelector_("allObjects")) return col.allObjects() || [];
  } catch (e) {}
  return [];
}

let lastOrientSource = "";
let lastDeviceOrient = 1;
let devOrientStarted = false;

function ensureDeviceOrientOn() {
  if (devOrientStarted) return;
  devOrientStarted = true;
  safe("devOrientOn", () => {
    const dev = cls("UIDevice").currentDevice();
    if (dev && !dev.isGeneratingDeviceOrientationNotifications()) {
      dev.beginGeneratingDeviceOrientationNotifications();
    }
  });
}

function getForegroundSceneHandles() {
  const handles = [];
  safe("fgHandles", () => {
    const mgrs = [];
    const sc = sceneNow();
    if (sc && sc.respondsToSelector_("sceneManager")) {
      const m = sc.sceneManager();
      if (m) mgrs.push(m);
    }
    const coord = cls("SBSceneManagerCoordinator");
    if (coord && coord.respondsToSelector_("mainDisplaySceneManager")) {
      const m = coord.mainDisplaySceneManager();
      if (m) mgrs.push(m);
    }
    const wsCls = cls("SBMainWorkspace");
    if (wsCls && wsCls.respondsToSelector_("sharedInstance")) {
      const ws = wsCls.sharedInstance();
      if (ws && ws.respondsToSelector_("sceneManager")) {
        const m = ws.sceneManager();
        if (m) mgrs.push(m);
      }
    }
    for (const m of mgrs) {
      // 1. Public selector forms
      for (const sel of ["externalForegroundApplicationSceneHandles", "foregroundApplicationSceneHandles"]) {
        if (m.respondsToSelector_(sel)) {
          const list = toList(m[sel]());
          if (list.length) {
            for (const h of list) handles.push(h);
            return;
          }
        }
      }
      // 2. iOS 27 private ivar via KVC (verified in jinsb MilkyWay MWKeyboard.m line 63!)
      for (const key of ["_externalForegroundApplicationSceneHandles", "_externalApplicationSceneHandles"]) {
        try {
          const val = m.valueForKey_(key);
          const list = toList(val);
          if (list.length) {
            for (const h of list) handles.push(h);
            return;
          }
        } catch (e) {}
      }
    }
  });
  return handles;
}

function orientationFromSceneHandle(h) {
  if (!h) return 0;
  // Prefer the live FBScene's clientSettings (what the game is actually drawing!)
  try {
    const sc = h.respondsToSelector_("sceneIfExists") ? h.sceneIfExists() : (h.respondsToSelector_("scene") ? h.scene() : null);
    if (sc) {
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
  } catch (e) {}
  try {
    if (h.respondsToSelector_("currentInterfaceOrientation")) {
      const o = Number(h.currentInterfaceOrientation());
      if (o >= 1 && o <= 4) return o;
    }
  } catch (e) {}
  return 0;
}

function getMWWindowBundleIDs() {
  const bids = new Set();
  for (const w of getMWWindows()) {
    const b = safe("mwB", () => String(w.bundleIdentifier() || ""));
    if (b) bids.add(b);
  }
  return bids;
}

function sceneHandleBundleHint(h) {
  try {
    if (h.respondsToSelector_("application")) {
      const a = h.application();
      if (a && a.respondsToSelector_("bundleIdentifier")) {
        const b = String(a.bundleIdentifier() || "");
        if (b) return b;
      }
    }
    if (h.respondsToSelector_("sceneIdentifier")) return String(h.sceneIdentifier() || "");
    const sc = h.respondsToSelector_("sceneIfExists") ? h.sceneIfExists() : (h.respondsToSelector_("scene") ? h.scene() : null);
    if (sc && sc.respondsToSelector_("identifier")) return String(sc.identifier() || "");
  } catch (e) {}
  return "";
}

function orientation() {
  let detected = 0, src = "";
  const mwBids = getMWWindowBundleIDs();
  const isMWId = sid => {
    if (!mwBids.size || !sid) return false;
    for (const b of mwBids) if (sid === b || sid.includes(b)) return true;
    return false;
  };

  // 1. iOS 27 verified: foreground external application scene handles (works even with Portrait Lock ON!)
  // Exclude handles belonging to open MilkyWay small windows so a portrait WeChat window never hides a landscape game
  // and closing a landscape game back to portrait Home Screen always detects portrait!
  const fgHandles = getForegroundSceneHandles();
  const bgAppHandles = fgHandles.filter(h => !isMWId(sceneHandleBundleHint(h)));
  for (const h of bgAppHandles) {
    const ho = orientationFromSceneHandle(h);
    if (ho >= 3 && ho <= 4) { detected = ho; src = "fgScene"; break; }
    if (!detected && ho >= 1 && ho <= 4) { detected = ho; src = "fgScene"; }
  }

  // 2. Fallback: scan FBSceneManager active foreground scenes (excluding open MilkyWay windows)
  if (detected < 2) {
    safe("fbScan", () => {
      const fbCls = cls("FBSceneManager");
      const fb = fbCls && fbCls.respondsToSelector_("sharedInstance") ? fbCls.sharedInstance() : null;
      if (!fb || !fb.respondsToSelector_("allScenes")) return;
      for (const sc of toList(fb.allScenes())) {
        const st = sc && sc.respondsToSelector_("settings") ? sc.settings() : null;
        if (!st || !st.respondsToSelector_("isForeground") || !st.isForeground()) continue;
        const sid = sc.respondsToSelector_("identifier") ? String(sc.identifier() || "") : "";
        if (!sid || sid.includes("springboard") || sid.includes("SpringBoard") || isMWId(sid)) continue;
        const cs = sc.respondsToSelector_("clientSettings") ? sc.clientSettings() : null;
        const co = cs && cs.respondsToSelector_("interfaceOrientation") ? Number(cs.interfaceOrientation()) : 0;
        if (co >= 3 && co <= 4) { detected = co; src = "fbScene"; break; }
        const so = st.respondsToSelector_("interfaceOrientation") ? Number(st.interfaceOrientation()) : 0;
        if (so >= 3 && so <= 4) { detected = so; src = "fbScene"; break; }
      }
    });
  }

  // 3. SpringBoard active interface orientation
  if (detected < 2) {
    try {
      const ao = Number(app().activeInterfaceOrientation());
      if (ao >= 2 && ao <= 4) { detected = ao; src = "sbActive"; }
    } catch (e) {}
  }

  // 4. UIDevice physical orientation fallback (keep remembering last non-flat orientation)
  if (detected < 2) {
    try {
      ensureDeviceOrientOn();
      const dev = cls("UIDevice").currentDevice();
      if (dev) {
        const d = Number(dev.orientation());
        if (d >= 1 && d <= 4) lastDeviceOrient = d;
        const useD = (d === 3 || d === 4) ? d : ((d === 5 || d === 6) ? lastDeviceOrient : 1);
        if (useD === 3 || useD === 4) {
          let onHome = false;
          try {
            const front = app()._accessibilityFrontMostApplication();
            if (!front && bgAppHandles.length === 0) onHome = true;
          } catch (e) {}
          if (!onHome) { detected = useD; src = "uiDevice"; }
        }
      }
    } catch (e) {}
  }

  const finalO = (detected >= 1 && detected <= 4) ? detected : 1;
  if (finalO !== lastTrackedOrient || (src && src !== lastOrientSource && finalO >= 3)) {
    lastOrientSource = src;
    log("方向检测: " + finalO + (src ? " (" + src + ")" : " (portrait)"));
  }
  return finalO;
}

function screenSizeFor(o) {
  const [W, H] = uprightSize();
  return o >= 3 ? [H, W] : [W, H];
}

function screenSize() {
  return screenSizeFor(orientation());
}

let cachedScale = 0;
function screenScale() {
  if (cachedScale) return cachedScale;
  try { cachedScale = Number(cls("UIScreen").mainScreen().scale()) || 3; } catch (e) { cachedScale = 3; }
  return cachedScale;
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
  if (o >= 3) return { top: 10, bottom: 14, left: 54, right: 54 };
  const [, H] = uprightSize();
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

function adaptiveSurface(alpha) {
  return safe("surf", () => {
    const c = cls("UIColor").secondarySystemBackgroundColor();
    return c ? c.colorWithAlphaComponent_(alpha) : rgba(0.14, 0.14, 0.16, alpha);
  }) || rgba(0.14, 0.14, 0.16, alpha);
}

// Reusable haptic generators (avoid allocating UIImpactFeedbackGenerator on every swipe/tick)
const haptics = {};
function haptic(style) {
  const st = style === undefined ? 1 : style;
  safe("haptic", () => {
    if (!haptics[st]) haptics[st] = cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(st);
    haptics[st].impactOccurred();
  });
}

// ---------------- Lightweight 120Hz CoreAnimation Engine ----------------
function springAnim(keyPath, fromVal, toVal, damping, stiffness, mass) {
  const a = cls("CASpringAnimation").animationWithKeyPath_(keyPath);
  if (fromVal !== null && fromVal !== undefined) a.setFromValue_(fromVal);
  if (toVal !== null && toVal !== undefined) a.setToValue_(toVal);
  a.setDamping_(damping || 21);
  a.setStiffness_(stiffness || 320);
  a.setMass_(mass || 0.85);
  a.setInitialVelocity_(2.0);
  const dur = Number(a.settlingDuration());
  a.setDuration_(dur > 0.08 && dur < 1.2 ? dur : 0.36);
  return a;
}

function basicAnim(keyPath, fromVal, toVal, duration) {
  const a = cls("CABasicAnimation").animationWithKeyPath_(keyPath);
  if (fromVal !== null && fromVal !== undefined) a.setFromValue_(fromVal);
  if (toVal !== null && toVal !== undefined) a.setToValue_(toVal);
  a.setDuration_(duration || 0.18);
  const tf = cls("CAMediaTimingFunction").functionWithName_("easeInEaseOut");
  if (tf) a.setTimingFunction_(tf);
  return a;
}

function springScale(view, fromS, toS, damping, stiffness) {
  safe("springScale", () => {
    const l = view.layer();
    if (l) l.addAnimation_forKey_(springAnim("transform.scale", fromS, toS, damping || 19, stiffness || 340, 0.82), "fw_scale");
  });
}

function fadeLayer(view, fromA, toA, duration) {
  safe("fadeLayer", () => {
    view.setAlpha_(toA);
    const l = view.layer();
    if (l) l.addAnimation_forKey_(basicAnim("opacity", fromA, toA, duration || 0.18), "fw_fade");
  });
}

function springMoveCenter(view, fromPt, toPt, damping, stiffness) {
  safe("springMove", () => {
    view.setCenter_(toPt);
    const l = view.layer();
    const NV = cls("NSValue");
    if (!l || !NV) return;
    l.addAnimation_forKey_(springAnim("position", NV.valueWithCGPoint_(fromPt), NV.valueWithCGPoint_(toPt), damping || 22, stiffness || 320, 0.85), "fw_pos");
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
      l.addAnimation_forKey_(springAnim("position", NV.valueWithCGPoint_([oldCx, oldCy]), NV.valueWithCGPoint_([newCx, newCy]), damping || 22, stiffness || 310, 0.85), "fw_pos");
      const ratio = oldW / newW;
      if (Math.abs(ratio - 1) > 0.03 && ratio > 0.2 && ratio < 4) {
        l.addAnimation_forKey_(springAnim("transform.scale", ratio, 1.0, damping || 22, stiffness || 310, 0.85), "fw_scale");
      }
    }
  });
}

const symCache = {};
function makeSymbolImage(names, pointSize, weight) {
  const key = names[0] + "_" + pointSize;
  if (key in symCache) return symCache[key];
  const res = safe("sfSymbol", () => {
    const UIImage = cls("UIImage");
    const Cfg = cls("UIImageSymbolConfiguration");
    const cfg = Cfg ? Cfg.configurationWithPointSize_weight_(pointSize || 11, weight || 6) : null;
    for (const n of names) {
      let img = cfg && UIImage.respondsToSelector_("systemImageNamed:withConfiguration:")
        ? UIImage.systemImageNamed_withConfiguration_(n, cfg)
        : UIImage.systemImageNamed_(n);
      if (img) return img;
    }
    return null;
  });
  symCache[key] = res;
  return res;
}

// ---------------- Cached App Discovery & Icons (Zero Open Lag!) ----------------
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
let appListBuiltAt = 0;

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

// Canonical exact bundle IDs for common Chinese apps so "微信" NEVER grabs "微信输入法" and "QQ" NEVER grabs "QQ邮箱"!
const EXACT_APP_ALIASES = {
  "微信": ["com.tencent.xin"],
  "wechat": ["com.tencent.xin"],
  "qq": ["com.tencent.mqq"],
  "抖音": ["com.ss.iphone.ugc.Aweme"],
  "哔哩哔哩": ["tv.danmaku.bilianime"],
  "b站": ["tv.danmaku.bilianime"],
  "bilibili": ["tv.danmaku.bilianime"],
  "小红书": ["com.xingin.discover"],
  "支付宝": ["com.alipay.iphoneclient"],
  "淘宝": ["com.taobao.taobao4iphone"],
  "京东": ["com.360buy.jdmobile"],
  "美团": ["com.meituan.imeituan"],
  "高德地图": ["com.autonavi.amap"],
  "网易云音乐": ["com.netease.cloudmusic"],
  "微博": ["com.sina.weibo"],
  "知乎": ["com.zhihu.ios"],
  "safari": ["com.apple.mobilesafari"],
  "设置": ["com.apple.Preferences"],
  "备忘录": ["com.apple.mobilenotes"],
  "计算器": ["com.apple.calculator"],
  "相册": ["com.apple.mobileslideshow"],
  "照片": ["com.apple.mobileslideshow"]
};

let pinnedCount = 4;

function refreshAppList(force) {
  const now = Date.now();
  if (!force && appEntries.length > 0 && now - appListBuiltAt < 300000) {
    return appEntries;
  }

  const running = getRunningBundleIDs();
  const pinnedRaw = strPref("pinnedApps", "微信,QQ,抖音,哔哩哔哩")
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
      list.push({ bid, name, lowerName: name.trim().toLowerCase(), lowerBid: bid.toLowerCase(), running: running.has(bid), pinIndex: -1, isUser });
    }
  });

  // Strict 1-to-1 matching: each pinned keyword claims AT MOST ONE best matching app!
  // Priority: 1) Exact display name -> 2) Official canonical bundle ID -> 3) Exact bundle ID -> 4) Shortest prefix/substring match
  const claimed = new Set();
  let matchedPins = 0;
  for (let i = 0; i < pinnedRaw.length; i++) {
    const kw = pinnedRaw[i];
    const aliases = (EXACT_APP_ALIASES[kw] || []).map(x => x.toLowerCase());
    let best = null, bestScore = 99999;

    for (const item of list) {
      if (claimed.has(item.bid)) continue;
      let score = 99999;
      if (item.lowerName === kw) {
        score = 0; // Exact name match ("微信" === "微信", "qq" === "qq")
      } else if (aliases.includes(item.lowerBid)) {
        score = 1; // Official canonical bundle ID match
      } else if (item.lowerBid === kw) {
        score = 2; // User typed exact bundle ID
      } else if (item.lowerName.startsWith(kw)) {
        score = 100 + item.lowerName.length; // Prefix fallback: prefer shortest name
      } else if (item.lowerName.includes(kw)) {
        score = 500 + item.lowerName.length; // Substring fallback: prefer shortest name
      }
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best) {
      best.pinIndex = i;
      claimed.add(best.bid);
      matchedPins++;
    }
  }
  pinnedCount = matchedPins;

  list.sort((a, b) => {
    if (a.pinIndex >= 0 && b.pinIndex >= 0) return a.pinIndex - b.pinIndex;
    if (a.pinIndex >= 0) return -1;
    if (b.pinIndex >= 0) return 1;
    if (a.running !== b.running) return a.running ? -1 : 1;
    if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  appEntries = list;
  appListBuiltAt = now;
  for (let i = 0; i < Math.min(5, list.length); i++) getAppIcon(list[i].bid);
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

let lastMWHostOrient = 0;

// Rotate MilkyWay's MWPassthroughWindow directly to match the foreground game/app orientation on bar iPhones!
// Fixes sideways portrait small windows when playing landscape games with Portrait Lock ON or tilted/flat phone.
function syncMWHostOrientation(forceOrient, forceApply) {
  return safe("syncMWHost", () => {
    const PW = cls("MWPassthroughWindow");
    if (!PW) return false;
    if (PW.respondsToSelector_("followsSceneRotation") && PW.followsSceneRotation()) return false;
    const hostWin = PW.sharedInstance();
    if (!hostWin) return false;

    const o = forceOrient || orientation();
    if (!forceApply && o === lastMWHostOrient) return false;
    const changed = o !== lastMWHostOrient;
    lastMWHostOrient = o;

    const [UW, UH] = uprightSize();
    const [W, H] = screenSizeFor(o);
    const trig = { 1: [1, 0], 2: [-1, 0], 3: [0, 1], 4: [0, -1] }[o] || [1, 0];
    const [c, s] = trig;

    hostWin.setTransform_([1, 0, 0, 1, 0, 0]);
    hostWin.setBounds_([0, 0, W, H]);
    hostWin.setCenter_([UW / 2, UH / 2]);
    hostWin.setTransform_([c, s, -s, c, 0, 0]);

    if (changed) {
      log("小窗容器转向: " + o + " (" + W + "x" + H + ")");
      for (const w of getMWWindows()) {
        if (isDressed(w)) clampWindowIntoSafeArea(w, o, true);
      }
      syncAllBubblesOrientation(o);
    }
    return true;
  }) === true;
}

function openAppInWindow(bid, preferredOrient) {
  if (!bid) return;
  everWindowedBids.add(bid);
  expandingToFullSet.delete(bid);
  const openO = preferredOrient || orientation();
  log("小窗打开: " + bid + " (方向=" + openO + ")");

  syncMWHostOrientation(openO, true);

  if (bubbles.has(bid)) {
    restoreBubble(bid);
    return;
  }
  const existing = findMWWindow(bid);
  if (existing) {
    safe("bringToFront", () => {
      existing.setHidden_(false);
      clampWindowIntoSafeArea(existing, openO, true);
      if (existing.superview()) existing.superview().bringSubviewToFront_(existing);
      springScale(existing, 0.94, 1.0, 16, 360);
    });
    startHintSyncIfNeeded();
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

  for (const delay of [0.12, 0.35, 0.75, 1.35, 2.1]) {
    after(delay, () => {
      if (!active) return;
      ensureMWHooks();
      const curO = orientation();
      syncMWHostOrientation(curO, delay <= 0.35);
      for (const w of getMWWindows()) {
        if (!isDressed(w)) dressMWWindow(w, true, curO);
      }
      startHintSyncIfNeeded();
    });
  }
}

// ---------------- Auto Top/Bottom Split View ----------------
function arrangeSplitView() {
  const wins = getMWWindows();
  if (!wins.length) { log("当前没有打开的小窗"); return; }
  for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);

  const o = orientation();
  const [W, H] = screenSizeFor(o);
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
// High-FPS Native Window Makeover:
//  - Lightweight translucent chrome (0 GPU blur stalls)
//  - SpringBoard-local 120Hz top-bar dragging (0 cross-process pan RPC)
//  - Pure GPU-transform 120Hz corner resize preview (0 disk reads while dragging!)
// ============================================================
const bubbles = new Map();
const closingSet = new Set();
const everWindowedBids = new Set();
const expandingToFullSet = new Set();
let forceNextForegroundFalse = 0;
let WinCtrlCls = null, winCtrl = null;
let dragState = null;   // { mw, parent, startPt, startCenter, orient, W, H }
let resizeState = null; // { mw, parent, isRight, startPt, startF, titleH, aspect, orient, W, H, ins, lastF, hitFull }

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
      l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.72, 0.16), "fw_close_s");
      l.addAnimation_forKey_(basicAnim("opacity", 1.0, 0.0, 0.15), "fw_close_o");
    }
    w.setAlpha_(0);
  });

  after(0.17, () => {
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
  expandingToFullSet.add(bid);
  haptic(1);
  removeBubble(bid);

  safe("animFull", () => {
    const [W, H] = screenSize();
    w.setTransform_([1, 0, 0, 1, 0, 0]);
    springMoveFrame(w, [0, 0, W, H], 24, 340);
    fadeLayer(w, 1.0, 0.0, 0.20);
    app().launchApplicationWithIdentifier_suspended_(bid, false);
  });

  after(0.22, () => {
    closingSet.delete(bid);
    safe("closeAfterFull", () => w.closeButtonAction_(null));
  });
  after(1.5, () => { expandingToFullSet.delete(bid); });
}

function makeTopIconButton(frame, symNames, tintCol, bgCol, target, action) {
  const b = cls("UIButton").buttonWithType_(0);
  b.setFrame_(frame);
  b.setAutoresizingMask_(1);
  b.setBackgroundColor_(bgCol);
  b.setClipsToBounds_(true);
  b.layer().setCornerRadius_(Math.min(frame[2], frame[3]) / 2);

  const img = makeSymbolImage(symNames, 10.5, 6);
  if (img) {
    b.setImage_forState_(img, 0);
    b.setTintColor_(tintCol);
  } else {
    const fb = symNames[0].includes("xmark") ? "×" : symNames[0].includes("arrow.up") ? "⤢" : "−";
    b.setTitle_forState_(fb, 0);
    b.setTitleColor_forState_(tintCol, 0);
    b.titleLabel().setFont_(cls("UIFont").boldSystemFontOfSize_(12));
  }
  b.addTarget_action_forControlEvents_(target, action, 64);
  return b;
}

function makeContrastPill(frame, tag, mask) {
  const wrap = cls("UIView").alloc().initWithFrame_(frame);
  wrap.setBackgroundColor_(rgba(0, 0, 0, 0.24));
  wrap.layer().setCornerRadius_(Math.min(frame[2], frame[3]) / 2);
  if (mask) wrap.setAutoresizingMask_(mask);
  wrap.setUserInteractionEnabled_(false);

  const iw = Math.max(1.5, frame[2] - 1.5);
  const ih = Math.max(1.5, frame[3] - 1.5);
  const inner = cls("UIView").alloc().initWithFrame_([0.75, 0.75, iw, ih]);
  if (tag) inner.setTag_(tag);
  inner.setBackgroundColor_(rgba(1, 1, 1, 0.72));
  inner.layer().setCornerRadius_(Math.min(iw, ih) / 2);
  inner.setAutoresizingMask_(18);
  inner.setUserInteractionEnabled_(false);
  wrap.addSubview_(inner);
  return wrap;
}

function makeCornerHandle(wBounds, isRight, target) {
  const W = Number(wBounds[2]) || 240, H = Number(wBounds[3]) || 420;
  const hs = 38;
  const x = isRight ? (W - hs) : 0;
  const y = H - hs;
  const h = cls("UIView").alloc().initWithFrame_([x, y, hs, hs]);
  h.setTag_(isRight ? BR_RESIZE_TAG : BL_RESIZE_TAG);
  h.setBackgroundColor_(color("clearColor"));
  h.setAutoresizingMask_(isRight ? (1 | 8) : (4 | 8));

  h.addSubview_(makeContrastPill(isRight ? [hs - 20, hs - 7, 15, 4.5] : [5, hs - 7, 15, 4.5], 901, 0));
  h.addSubview_(makeContrastPill(isRight ? [hs - 7, hs - 20, 4.5, 15] : [2.5, hs - 20, 4.5, 15], 902, 0));

  const pan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(target, isRight ? "fw_resizeBR:" : "fw_resizeBL:");
  pan.setMaximumNumberOfTouches_(1);
  h.addGestureRecognizer_(pan);
  return h;
}

// Full U-shape edge resize strips: left edge, right edge, and bottom edge (all drag smoothly at 120Hz!)
function makeEdgeHandles(wBounds, titleH, target) {
  const W = Number(wBounds[2]) || 240, H = Number(wBounds[3]) || 420;
  const corner = 38;
  const sideW = 14;  // generous touch strip along outer left/right border without blocking inner app buttons
  const botH = 16;   // generous touch strip along entire bottom border
  const sideH = Math.max(40, H - titleH - corner);
  const midW = Math.max(40, W - corner * 2);

  // Left border strip (anchored to left edge, stretches vertically)
  const leftEdge = cls("UIView").alloc().initWithFrame_([0, titleH, sideW, sideH]);
  leftEdge.setTag_(L_RESIZE_TAG);
  leftEdge.setBackgroundColor_(color("clearColor"));
  leftEdge.setAutoresizingMask_(4 | 16); // FlexibleRightMargin | FlexibleHeight
  const lPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(target, "fw_resizeL:");
  lPan.setMaximumNumberOfTouches_(1);
  leftEdge.addGestureRecognizer_(lPan);

  // Right border strip (anchored to right edge, stretches vertically)
  const rightEdge = cls("UIView").alloc().initWithFrame_([W - sideW, titleH, sideW, sideH]);
  rightEdge.setTag_(R_RESIZE_TAG);
  rightEdge.setBackgroundColor_(color("clearColor"));
  rightEdge.setAutoresizingMask_(1 | 16); // FlexibleLeftMargin | FlexibleHeight
  const rPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(target, "fw_resizeR:");
  rPan.setMaximumNumberOfTouches_(1);
  rightEdge.addGestureRecognizer_(rPan);

  // Bottom border strip (anchored to bottom edge, stretches horizontally, with subtle centered Flyme bottom bar)
  const botEdge = cls("UIView").alloc().initWithFrame_([corner, H - botH, midW, botH]);
  botEdge.setTag_(B_RESIZE_TAG);
  botEdge.setBackgroundColor_(color("clearColor"));
  botEdge.setAutoresizingMask_(2 | 8); // FlexibleWidth | FlexibleTopMargin

  const pillW = Math.min(44, Math.max(24, Math.round(midW * 0.35)));
  botEdge.addSubview_(makeContrastPill([Math.round((midW - pillW) / 2), botH - 7, pillW, 4.5], 903, 1 | 4));

  const bPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(target, "fw_resizeB:");
  bPan.setMaximumNumberOfTouches_(1);
  botEdge.addGestureRecognizer_(bPan);

  return [leftEdge, rightEdge, botEdge];
}

// Pure UIView edge glow strips (100% ObjC UIColor, NEVER touches CALayer.setBorderColor:!)
function makeGlowBorders(wBounds) {
  const W = Number(wBounds[2]) || 240, H = Number(wBounds[3]) || 420;
  const t = 3;
  const specs = [
    [GLOW_TOP_TAG, [0, 0, W, t], 2 | 32],
    [GLOW_BOT_TAG, [0, H - t, W, t], 2 | 8],
    [GLOW_LEFT_TAG, [0, 0, t, H], 4 | 16],
    [GLOW_RIGHT_TAG, [W - t, 0, t, H], 1 | 16]
  ];
  return specs.map(([tag, frame, mask]) => {
    const v = cls("UIView").alloc().initWithFrame_(frame);
    v.setTag_(tag);
    v.setAutoresizingMask_(mask);
    v.setBackgroundColor_(rgba(0.32, 0.70, 1.0, 0.80));
    v.setAlpha_(0);
    v.setUserInteractionEnabled_(false);
    return v;
  });
}

function setBorderHighlight(mw, mode) {
  // mode: 0 = normal, 1 = actively resizing (soft blue glow), 2 = ready for fullscreen (bright blue glow)
  safe("glow", () => {
    const col = mode === 2 ? rgba(0.16, 0.56, 1.0, 1.0) : rgba(0.32, 0.70, 1.0, 0.80);
    const alpha = mode === 0 ? 0 : 1;
    for (const tid of [GLOW_TOP_TAG, GLOW_BOT_TAG, GLOW_LEFT_TAG, GLOW_RIGHT_TAG]) {
      const strip = mw.viewWithTag_(tid);
      if (!strip) continue;
      if (alpha > 0) {
        strip.setBackgroundColor_(col);
        mw.bringSubviewToFront_(strip);
      }
      strip.setAlpha_(alpha);
    }
  });
}

// 120Hz SpringBoard-local window dragging (bypasses cross-process MilkyWay pan!)
function handleLocalTopBarPan(g) {
  const mw = ownerMWWindow(g.view());
  if (!mw) return;
  const st = Number(g.state());
  const parent = mw.superview();
  if (!parent) return;

  if (st === 1) {
    const o = orientation();
    const [W, H] = screenSizeFor(o);
    const pt = g.locationInView_(parent);
    const c = mw.center();
    dragState = {
      mw, parent, orient: o, W, H,
      startPt: [Number(pt[0]), Number(pt[1])],
      startCenter: [Number(c[0]), Number(c[1])]
    };
    parent.bringSubviewToFront_(mw);
  } else if (st === 2 && dragState && dragState.mw.isEqual_(mw)) {
    const pt = g.locationInView_(dragState.parent);
    const nx = dragState.startCenter[0] + (Number(pt[0]) - dragState.startPt[0]);
    const ny = dragState.startCenter[1] + (Number(pt[1]) - dragState.startPt[1]);
    mw.setCenter_([nx, ny]); // Pure local CALayer move -> butter-smooth 120Hz!
  } else if ((st === 3 || st === 4) && dragState && dragState.mw.isEqual_(mw)) {
    const { W, orient } = dragState;
    dragState = null;
    safe("localPanEnd", () => {
      const f = mw.frame();
      const x = Number(f[0]), w = Number(f[2]), cx = x + w / 2;
      if (boolPref("edgeBubble", true) && (cx < 62 || x < -w * 0.32)) {
        dockToBubble(mw, 0);
      } else if (boolPref("edgeBubble", true) && (cx > W - 62 || x + w > W + w * 0.32)) {
        dockToBubble(mw, 1);
      } else {
        clampWindowIntoSafeArea(mw, orient);
      }
    });
  }
}

// 120Hz Pure GPU-Transform Full-Border Resize:
// edgeMode: "L" (left border), "R" (right border), "B" (bottom border), "BL" (bottom-left), "BR" (bottom-right)
function handleBorderResize(g, edgeMode) {
  const handle = g.view();
  const mw = ownerMWWindow(handle);
  if (!mw) return;
  const st = Number(g.state());
  const parent = mw.superview();
  if (!parent) return;

  if (st === 1) {
    const o = orientation();
    const [W, H] = screenSizeFor(o);
    const ins = safeInsets(o);
    const f = mw.frame();
    const bar = mw.titleBar();
    const titleH = bar ? Number(bar.bounds()[3]) || 24 : 24;
    const pt = g.locationInView_(parent);
    const curW = Math.max(100, Number(f[2]));
    const curH = Math.max(140, Number(f[3]) - titleH);
    const aspect = (curH / curW > 0.45 && curH / curW < 2.6) ? (curH / curW) : (Math.max(W, H) / Math.min(W, H));
    const sf = [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])];
    resizeState = {
      mw, parent, edgeMode, orient: o, W, H, ins,
      startPt: [Number(pt[0]), Number(pt[1])],
      startF: sf,
      lastF: sf.slice(),
      titleH, aspect, hitFull: false
    };
    parent.bringSubviewToFront_(mw);
    haptic(0);
    setBorderHighlight(mw, 1);
    for (const tid of [901, 902, 903]) {
      const ind = handle.viewWithTag_(tid);
      if (ind) ind.setBackgroundColor_(color("systemBlueColor"));
    }
  } else if (st === 2 && resizeState && resizeState.mw.isEqual_(mw)) {
    const rs = resizeState;
    const pt = g.locationInView_(rs.parent);
    const dx = Number(pt[0]) - rs.startPt[0];
    const dy = Number(pt[1]) - rs.startPt[1];

    let deltaW = 0;
    if (edgeMode === "R") {
      deltaW = dx;
    } else if (edgeMode === "L") {
      deltaW = -dx;
    } else if (edgeMode === "B") {
      deltaW = dy / rs.aspect;
    } else {
      // Corner drag ("BL" or "BR"): 1:1 follow whichever axis moved further
      const hDelta = edgeMode === "BR" ? dx : -dx;
      const vDelta = dy / rs.aspect;
      deltaW = Math.abs(hDelta) >= Math.abs(vDelta) ? hDelta : vDelta;
    }

    const shortEdge = Math.min(rs.W, rs.H);
    const minW = Math.round(shortEdge * (rs.orient >= 3 ? 0.36 : 0.48));
    const maxW = Math.round(rs.W * 0.94);
    const maxH = rs.H - rs.ins.top - rs.ins.bottom + 8;

    let newW = Math.max(minW, Math.min(maxW, Math.round(rs.startF[2] + deltaW)));
    let newH = Math.round(rs.titleH + newW * rs.aspect);
    if (newH > maxH) {
      newH = maxH;
      newW = Math.max(minW, Math.round((newH - rs.titleH) / rs.aspect));
    }

    let newX;
    if (edgeMode === "L" || edgeMode === "BL") {
      // Anchor right edge
      newX = rs.startF[0] + rs.startF[2] - newW;
    } else if (edgeMode === "B") {
      // Anchor top-center symmetrically
      newX = Math.round(rs.startF[0] + (rs.startF[2] - newW) / 2);
    } else {
      // Anchor left edge ("R" / "BR")
      newX = rs.startF[0];
    }
    let newY = rs.startF[1];
    if (newX < 4) newX = 4;
    if (newX + newW > rs.W - 4) newX = Math.max(4, rs.W - newW - 4);
    if (newY + newH > rs.H - 6) newY = Math.max(rs.ins.top, rs.H - newH - 6);

    rs.lastF = [newX, newY, newW, newH];

    // Pure GPU affine transform preview -> zero cross-process RPC, zero disk reads, 120Hz smooth!
    const sx = newW / Math.max(1, rs.startF[2]);
    const sy = newH / Math.max(1, rs.startF[3]);
    const oldCx = rs.startF[0] + rs.startF[2] / 2;
    const oldCy = rs.startF[1] + rs.startF[3] / 2;
    const newCx = newX + newW / 2;
    const newCy = newY + newH / 2;
    mw.setTransform_([sx, 0, 0, sy, newCx - oldCx, newCy - oldCy]);

    const shouldFull = boolPref("dragToFullscreen", true) && (newW >= rs.W * FULLSCREEN_THRESHOLD || newH >= maxH - 12);
    if (shouldFull !== rs.hitFull) {
      rs.hitFull = shouldFull;
      setBorderHighlight(mw, shouldFull ? 2 : 1);
      if (shouldFull) haptic(1);
    }
  } else if ((st === 3 || st === 4) && resizeState && resizeState.mw.isEqual_(mw)) {
    const rs = resizeState;
    resizeState = null;
    for (const tid of [901, 902, 903]) {
      const ind = handle.viewWithTag_(tid);
      if (ind) ind.setBackgroundColor_(rgba(1, 1, 1, 0.72));
    }
    setBorderHighlight(mw, 0);

    mw.setTransform_([1, 0, 0, 1, 0, 0]);
    mw.setFrame_(rs.lastF);
    mw.layoutSubviews();

    if (rs.hitFull && boolPref("dragToFullscreen", true)) {
      animateExpandToFullscreen(mw);
    } else {
      clampWindowIntoSafeArea(mw, rs.orient);
    }
  }
}

function clampWindowIntoSafeArea(mw, knownOrient, allowShrink) {
  safe("clampSafe", () => {
    const o = knownOrient || orientation();
    const [W, H] = screenSizeFor(o);
    const ins = safeInsets(o);
    const f = mw.frame();
    let x = Number(f[0]), y = Number(f[1]), w = Number(f[2]), h = Number(f[3]);
    const maxW = W - ins.left - ins.right;
    const maxH = H - ins.top - ins.bottom - 8;

    let nw = w, nh = h, resized = false;
    if (allowShrink && (nw > maxW || nh > maxH)) {
      const sc = Math.min(maxW / Math.max(1, nw), maxH / Math.max(1, nh));
      nw = Math.max(145, Math.round(nw * sc));
      nh = Math.max(160, Math.round(nh * sc));
      resized = true;
    }

    let nx = x, ny = y;
    const minVisible = 64;
    if (resized) {
      nx = Math.max(ins.left, Math.min(W - nw - ins.right, nx));
      ny = Math.max(ins.top + 4, Math.min(H - nh - ins.bottom, ny));
      mw.setFrame_([nx, ny, nw, nh]);
      if (mw.respondsToSelector_("layoutSubviews")) mw.layoutSubviews();
      return;
    }

    if (nx < -nw + minVisible) nx = Math.max(8, ins.left);
    if (nx > W - minVisible) nx = Math.max(ins.left, W - nw - Math.max(8, ins.right));
    if (ny < ins.top) ny = ins.top + 4;
    if (ny > H - ins.bottom - 44) ny = Math.max(ins.top + 4, H - ins.bottom - 68);
    if (Math.abs(nx - x) > 1 || Math.abs(ny - y) > 1) {
      springMoveCenter(mw, [x + nw / 2, y + nh / 2], [nx + nw / 2, ny + nh / 2], 20, 310);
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
    "fw_localPan:": ["v24@0:8@16", (self, orig, g) => handleLocalTopBarPan(g)],
    "fw_localTap:": ["v24@0:8@16", (self, orig, g) => {
      const mw = ownerMWWindow(g.view());
      if (mw && mw.superview()) mw.superview().bringSubviewToFront_(mw);
    }],
    "fw_resizeL:": ["v24@0:8@16", (self, orig, g) => handleBorderResize(g, "L")],
    "fw_resizeR:": ["v24@0:8@16", (self, orig, g) => handleBorderResize(g, "R")],
    "fw_resizeB:": ["v24@0:8@16", (self, orig, g) => handleBorderResize(g, "B")],
    "fw_resizeBL:": ["v24@0:8@16", (self, orig, g) => handleBorderResize(g, "BL")],
    "fw_resizeBR:": ["v24@0:8@16", (self, orig, g) => handleBorderResize(g, "BR")]
  });
  winCtrl = WinCtrlCls.alloc().init();
}

function dressMWWindow(w, animateEntrance, knownOrient) {
  if (!w || !boolPref("flymeStyle", true)) return;
  ensureWinCtrl();
  if (!winCtrl) return;

  safe("dressMW", () => {
    const already = isDressed(w);
    const wBid = safe("dBid", () => String(w.bundleIdentifier() || ""));
    if (wBid) everWindowedBids.add(wBid);
    const o = knownOrient || orientation();
    syncMWHostOrientation(o, !already);

    if (animateEntrance && !already) {
      positionAndPopWindow(w, o);
    }

    const layer = w.layer();
    if (layer) {
      layer.setCornerRadius_(22);
      if (layer.respondsToSelector_("setCornerCurve:")) layer.setCornerCurve_("continuous");
      layer.setBorderWidth_(0.8);
    }

    const bar = w.titleBar();
    if (bar && !already) {
      bar.setBackgroundColor_(color("clearColor"));
      bar.setClipsToBounds_(true);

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

      // Lightweight adaptive translucent bar (NO real-time UIVisualEffectView blur -> silky 120Hz!)
      const chrome = cls("UIView").alloc().initWithFrame_([0, 0, bw, bh]);
      chrome.setTag_(DRESS_TAG);
      chrome.setAutoresizingMask_(18);
      chrome.setBackgroundColor_(adaptiveSurface(0.92));

      // Attach SpringBoard-local pan & tap directly on chrome so dragging NEVER round-trips to jinsb!
      const localPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(winCtrl, "fw_localPan:");
      localPan.setMaximumNumberOfTouches_(1);
      chrome.addGestureRecognizer_(localPan);
      const localTap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(winCtrl, "fw_localTap:");
      chrome.addGestureRecognizer_(localTap);

      const sep = cls("UIView").alloc().initWithFrame_([0, bh - 0.5, bw, 0.5]);
      sep.setAutoresizingMask_(2 | 8);
      sep.setBackgroundColor_(rgba(0.5, 0.5, 0.55, 0.22));
      sep.setUserInteractionEnabled_(false);
      chrome.addSubview_(sep);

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

      const pillW = 28, pillH = 4;
      const pill = cls("UIView").alloc().initWithFrame_([Math.round((bw - pillW) / 2), Math.round((bh - pillH) / 2), pillW, pillH]);
      pill.setBackgroundColor_(color("tertiaryLabelColor"));
      pill.layer().setCornerRadius_(2);
      pill.setAutoresizingMask_(1 | 4);
      pill.setUserInteractionEnabled_(false);
      chrome.addSubview_(pill);

      const btnS = Math.max(18, Math.min(20, bh - 4));
      const btnY = Math.round((bh - btnS) / 2);
      const gap = 6, rightPad = 9;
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

    if (!w.viewWithTag_(BR_RESIZE_TAG)) {
      const wb = w.bounds();
      const bhNow = bar ? (Number(bar.bounds()[3]) || 24) : 24;
      for (const glowView of makeGlowBorders(wb)) {
        w.addSubview_(glowView);
      }
      for (const edgeView of makeEdgeHandles(wb, bhNow, winCtrl)) {
        w.addSubview_(edgeView);
      }
      w.addSubview_(makeCornerHandle(wb, false, winCtrl));
      w.addSubview_(makeCornerHandle(wb, true, winCtrl));
    }
  });
}

function positionAndPopWindow(w, knownOrient) {
  safe("posPop", () => {
    const o = knownOrient || orientation();
    const [W, H] = screenSizeFor(o);
    const ins = safeInsets(o);
    const ratio = defaultSizeRatio();
    const shortEdge = Math.min(W, H);
    const bar = w.titleBar();
    const titleH = bar ? (Number(bar.bounds()[3]) || 24) : 24;
    const cur = w.frame();
    const cw = Number(cur[2]) || 200, ch = Number(cur[3]) || 360;
    const contentAspect = (cw > 10 && ch > titleH + 10)
      ? Math.max(0.45, Math.min(2.4, (ch - titleH) / cw))
      : (Math.max(W, H) / shortEdge);

    let targetW;
    if (o >= 3 && contentAspect < 1.0) {
      // Landscape-native video/app window inside landscape game
      targetW = Math.round(W * Math.min(0.62, ratio * 0.72));
    } else {
      targetW = Math.round((o >= 3 ? shortEdge : W) * ratio);
    }
    let targetH = Math.round(titleH + targetW * contentAspect);
    const maxH = H - ins.top - ins.bottom - (o >= 3 ? 8 : 24);
    const maxW = W - ins.left - ins.right;
    if (targetH > maxH) {
      targetH = maxH;
      targetW = Math.max(o >= 3 ? 162 : 145, Math.round((targetH - titleH) / contentAspect));
    }
    if (targetW > maxW) {
      targetW = maxW;
      targetH = Math.min(maxH, Math.round(titleH + targetW * contentAspect));
    }

    const existingCount = Math.max(0, getMWWindows().length - 1);
    const offset = (existingCount % 3) * 18;
    const x = Math.max(ins.left, Math.min(W - targetW - ins.right, Math.round((W - targetW) / 2) + offset));
    const y = Math.min(H - targetH - ins.bottom, ins.top + (o >= 3 ? 4 : 14) + offset);

    w.setFrame_([x, y, targetW, targetH]);
    w.layoutSubviews();

    fadeLayer(w, 0.0, 1.0, 0.20);
    springScale(w, 0.68, 1.0, 18, 330);
  });
}

// ---------------- Lightweight Edge Floating Mini Bubbles ----------------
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
      if (st === 1) info.dragOrient = orientation();
      const o = info.dragOrient || 1;
      const [W, H] = screenSizeFor(o);
      const ins = safeInsets(o);
      const trans = g.translationInView_(info.win);
      const curF = info.win.frame();
      const [ix, iy] = fixedPointToInterface([curF[0], curF[1]], o);
      const [dx, dy] = fixedVecToInterface(trans, o);
      const newX = ix + dx, newY = iy + dy;
      g.setTranslation_inView_([0, 0], info.win);
      const size = 52;
      if (st === 2) {
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        const clampX = Math.max(0, Math.min(W - size, newX));
        info.win.setFrame_(toFixedRect([clampX, clampY, size, size], o));
      } else if (st === 3 || st === 4) {
        info.side = (newX + size / 2) < W / 2 ? 0 : 1;
        const snapX = info.side === 0 ? 4 : W - size - 4;
        const clampY = Math.max(ins.top + 8, Math.min(H - ins.bottom - size - 8, newY));
        info.pos = [snapX + size / 2, clampY + size / 2];
        springMoveFrame(info.win, toFixedRect([snapX, clampY, size, size], o), 20, 320);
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
    const [W, H] = screenSizeFor(o);
    const ins = safeInsets(o);
    const savedFrame = mw.frame();
    const cx = Number(savedFrame[0]) + Number(savedFrame[2]) / 2;
    const side = preferredSide !== undefined ? preferredSide : (cx < W / 2 ? 0 : 1);
    const size = 52;
    const idx = bubbles.size;
    const y = Math.max(ins.top + 18, Math.min(H - ins.bottom - size - 18, Math.round(Number(savedFrame[1]) || (ins.top + 80)) + idx * 60));
    const x = side === 0 ? 4 : W - size - 4;

    const l = mw.layer();
    const NV = cls("NSValue");
    if (l && NV) {
      l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.28, 0.18), "fw_dock_s");
      l.addAnimation_forKey_(basicAnim("position", NV.valueWithCGPoint_([cx, Number(savedFrame[1]) + Number(savedFrame[3]) / 2]), NV.valueWithCGPoint_([x + size / 2, y + size / 2]), 0.18), "fw_dock_p");
      l.addAnimation_forKey_(basicAnim("opacity", 1.0, 0.0, 0.16), "fw_dock_o");
    }

    const bWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
    bWin.setWindowLevel_(1095);
    bWin.setTag_(TAG + 2);
    bWin.setBackgroundColor_(color("clearColor"));
    bWin.setFrame_(toFixedRect([x, y, size, size], o));

    const box = cls("UIView").alloc().initWithFrame_([0, 0, size, size]);
    box.setBackgroundColor_(adaptiveSurface(0.92));
    box.setClipsToBounds_(true);
    box.layer().setCornerRadius_(16);
    if (box.layer().respondsToSelector_("setCornerCurve:")) box.layer().setCornerCurve_("continuous");
    orientContainer(box, size, size, o);

    const img = getAppIcon(bid);
    if (img) {
      const iv = cls("UIImageView").alloc().initWithFrame_([5, 5, size - 10, size - 10]);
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

    after(0.15, () => {
      if (!bubbles.has(bid)) return;
      safe("showBubble", () => {
        mw.setHidden_(true);
        bWin.setHidden_(false);
        fadeLayer(box, 0.0, 1.0, 0.16);
        springScale(box, 0.38, 1.0, 16, 360);
      });
    });
  });
}

function syncAllBubblesOrientation(o) {
  if (!bubbles.size) return;
  const [W, H] = screenSizeFor(o);
  const ins = safeInsets(o);
  const size = 52;
  let idx = 0;
  for (const info of bubbles.values()) {
    safe("syncBub", () => {
      const x = info.side === 0 ? 4 : W - size - 4;
      const y = Math.max(ins.top + 12, Math.min(H - ins.bottom - size - 12, ins.top + 28 + idx * 60));
      info.pos = [x + size / 2, y + size / 2];
      if (info.win) info.win.setFrame_(toFixedRect([x, y, size, size], o));
      if (info.view) orientContainer(info.view, size, size, o);
    });
    idx++;
  }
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
    syncMWHostOrientation(o, true);
    const [W, H] = screenSizeFor(o);
    const ins = safeInsets(o);
    const maxW = W - ins.left - ins.right;
    const maxH = H - ins.top - ins.bottom - 8;
    let [x, y, w, h] = info.savedFrame || [40, ins.top + 20, Math.round(W * 0.68), Math.round(H * 0.52)];
    if (w > maxW || h > maxH) {
      const sc = Math.min(maxW / Math.max(1, w), maxH / Math.max(1, h));
      w = Math.max(145, Math.round(w * sc));
      h = Math.max(160, Math.round(h * sc));
    }
    x = Math.max(ins.left, Math.min(W - w - ins.right, x));
    y = Math.max(ins.top + 6, Math.min(H - h - ins.bottom, y));

    mw.setAlpha_(1);
    mw.setHidden_(false);
    mw.setFrame_([x, y, w, h]);
    mw.layoutSubviews();
    if (mw.superview()) mw.superview().bringSubviewToFront_(mw);

    if (!silent) {
      fadeLayer(mw, 0.0, 1.0, 0.18);
      springScale(mw, 0.38, 1.0, 18, 320);
      if (fromPos) springMoveCenter(mw, fromPos, [x + w / 2, y + h / 2], 19, 310);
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

// ---------------- Fix MilkyWay Closed-Window Background Sleep (Stop Audio & Battery Drain!) ----------------
// MilkyWay's MWWindowView.closeButtonAction: removes sceneID from foregroundSceneIDs,
// but FORGETS [MWBackgrounderManager setForeground:bundleID enabled:NO], so MilkyWay's
// FBScene hook keeps overriding sleepScene's foreground=NO back to YES forever!
// Intercepting setForeground: during sleep transitions restores true iOS backgrounding -> audio stops cleanly.
function frontmostAppBundleID() {
  return safe("frontBid", () => {
    const front = app()._accessibilityFrontMostApplication();
    if (front && front.respondsToSelector_("bundleIdentifier")) return String(front.bundleIdentifier() || "");
    return "";
  }) || "";
}

function sleepClosedAppScene(bid, knownScene) {
  if (!bid || expandingToFullSet.has(bid) || findMWWindow(bid) || bubbles.has(bid)) return;
  if (frontmostAppBundleID() === bid) return; // User switched full-screen to this app
  safe("sleepClosed", () => {
    let sc = knownScene;
    if (!sc) {
      const fbCls = cls("FBSceneManager");
      const fb = fbCls && fbCls.respondsToSelector_("sharedInstance") ? fbCls.sharedInstance() : null;
      if (fb && fb.respondsToSelector_("allScenes")) {
        for (const s of toList(fb.allScenes())) {
          const sid = s && s.respondsToSelector_("identifier") ? String(s.identifier() || "") : "";
          if (sid && sid.includes(bid)) { sc = s; break; }
        }
      }
    }
    if (!sc || !sc.respondsToSelector_("settings")) return;
    const st = sc.settings();
    if (!st || !st.respondsToSelector_("isForeground") || !st.isForeground()) return;
    const mut = st.mutableCopy();
    if (!mut || !mut.respondsToSelector_("setForeground:")) return;
    mut.setForeground_(false);
    forceNextForegroundFalse++;
    try {
      if (sc.respondsToSelector_("updateSettings:withTransitionContext:")) {
        sc.updateSettings_withTransitionContext_(mut, null);
      } else if (sc.respondsToSelector_("updateSettings:withTransitionContext:completion:")) {
        sc.updateSettings_withTransitionContext_completion_(mut, null, null);
      }
    } finally {
      forceNextForegroundFalse--;
    }
    const stillFg = safe("chkFg", () => !!sc.settings().isForeground());
    log("关闭小窗休眠 " + bid + " -> fg=" + stillFg);
  });
}

// ---------------- Hook MilkyWay Windows (lazy on demand) ----------------
let mwHooksInstalled = false;
function ensureMWHooks() {
  if (mwHooksInstalled) return true;
  if (!cls("MWWindowView")) return false;

  const okInit = hook("MWWindowView", "initWithContentView:identifier:scene:", (self, orig, cv, bid, sc) => {
    const res = orig();
    if (bid) everWindowedBids.add(String(bid));
    if (active && res) {
      after(0.10, () => {
        if (!active) return;
        const o = orientation();
        syncMWHostOrientation(o, true);
        dressMWWindow(res, true, o);
        startHintSyncIfNeeded();
      });
    }
    return res;
  });

  // Override MilkyWay's blind UIDevice-only rotation with our foreground-game-aware orientation!
  if (cls("MWPassthroughWindow")) {
    hook("MWPassthroughWindow", "deviceOrientationDidChange:", (self, orig, note) => {
      if (!active) { orig(); return; }
      syncMWHostOrientation(orientation(), false);
    });
  }

  // Defeat MilkyWay's leaked foregroundBundleIDs hijack ONLY when a closed small-window app is entering background!
  const fgGuard = (self, orig, fg) => {
    if (forceNextForegroundFalse > 0 && fg) {
      orig(false);
      return;
    }
    orig();
  };
  let fgHooked = false;
  if (cls("FBSMutableSceneSettings")) {
    fgHooked = !!hook("FBSMutableSceneSettings", "setForeground:", fgGuard);
  }
  if (!fgHooked && cls("UIMutableApplicationSceneSettings")) {
    hook("UIMutableApplicationSceneSettings", "setForeground:", fgGuard);
  }
  if (cls("FBScene")) {
    hook("FBScene", "updateSettings:withTransitionContext:completion:", (self, orig, settings, ctx, comp) => {
      if (!active || everWindowedBids.size === 0) {
        orig();
        return;
      }
      let shouldAllowSleep = false;
      safe("fbSleepGuard", () => {
        if (!settings || !settings.respondsToSelector_("isForeground") || settings.isForeground()) return;
        const sid = self && self.respondsToSelector_("identifier") ? String(self.identifier() || "") : "";
        if (!sid) return;
        for (const bid of everWindowedBids) {
          if (sid.includes(bid)) {
            if (!expandingToFullSet.has(bid) && !findMWWindow(bid) && !bubbles.has(bid)) {
              shouldAllowSleep = true;
            }
            break;
          }
        }
      });
      if (shouldAllowSleep) {
        forceNextForegroundFalse++;
        try { orig(); } finally { forceNextForegroundFalse--; }
      } else {
        orig();
      }
    });
  }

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
    const sc = safe("closeScene", () => self.respondsToSelector_("scene") ? self.scene() : null);
    if (bid) {
      removeBubble(bid);
      everWindowedBids.add(bid);
    }
    const wantSleep = active && bid && !expandingToFullSet.has(bid);
    if (wantSleep) {
      forceNextForegroundFalse++;
      try { orig(); } finally { forceNextForegroundFalse--; }
      for (const d of [0.10, 0.50]) {
        after(d, () => {
          if (!active) return;
          sleepClosedAppScene(bid, sc);
        });
      }
    } else {
      orig();
    }
  });

  mwHooksInstalled = !!okInit;
  if (mwHooksInstalled) {
    for (const w of getMWWindows()) dressMWWindow(w, false);
  }
  return mwHooksInstalled;
}

// ============================================================
// Lower, Snugger, Zero-Lag Flyme Fan Dock (双圈扇形小窗菜单)
// ============================================================
// Anchored lower into the true bottom-right corner with tighter 1-thumb arc radii!
// 4+1 layout when user pins <= 4 apps (outer 4 favorites + centered inner "More"),
// or 5+1 layout when user pins 5+ apps (outer 4 + inner 5th + "More").
const FAN_SLOTS_5_RIGHT = [
  { r: 168, deg: -106 },
  { r: 168, deg: -127 },
  { r: 168, deg: -148 },
  { r: 168, deg: -169 },
  { r: 100, deg: -120 },
  { r: 100, deg: -154 } // slot 5 = "More"
];
const FAN_SLOTS_4_RIGHT = [
  { r: 168, deg: -106 },
  { r: 168, deg: -127 },
  { r: 168, deg: -148 },
  { r: 168, deg: -169 },
  { r: 96, deg: -137.5 } // slot 4 = centered "More"
];
let activeFanSpecs = FAN_SLOTS_4_RIGHT;
const FAN_ICON_SIZE = 52;
const FAN_BG_RADIUS = 210;

let FanHandlerCls = null, fanHandler = null;
let fanWin = null, fanRoot = null, fanDisc = null, fanPill = null, fanPillLbl = null;
let fanOpen = false, fanSide = 1, fanOrient = 1;
let fanAnchor = [391, 854], fanItems = [], fanSelected = -1;

function fanScale(o) {
  return o >= 3 ? 0.86 : 1.0;
}

function fanSlotCenter(slotIdx, anchor, side, o) {
  const spec = activeFanSpecs[slotIdx];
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
  fanRoot.setBackgroundColor_(rgba(0, 0, 0, 0.20));
  fanRoot.setClipsToBounds_(true);
  fanRoot.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(fanHandler, "fw_fanBgTap:"));
  fanWin.addSubview_(fanRoot);

  // Lightweight adaptive translucent quarter-circle disc (NO heavy blur pass, NO CGColor border!)
  const d = FAN_BG_RADIUS * 2;
  fanDisc = cls("UIView").alloc().initWithFrame_([0, 0, d, d]);
  fanDisc.setBackgroundColor_(adaptiveSurface(0.90));
  fanDisc.setClipsToBounds_(true);
  fanDisc.layer().setCornerRadius_(FAN_BG_RADIUS);
  fanDisc.setUserInteractionEnabled_(false);
  fanRoot.addSubview_(fanDisc);

  fanPill = cls("UIView").alloc().initWithFrame_([0, 0, 144, 30]);
  fanPill.setBackgroundColor_(adaptiveSurface(0.94));
  fanPill.setClipsToBounds_(true);
  fanPill.layer().setCornerRadius_(15);
  fanPill.setUserInteractionEnabled_(false);
  fanPillLbl = cls("UILabel").alloc().initWithFrame_([10, 0, 124, 30]);
  fanPillLbl.setTextAlignment_(1);
  fanPillLbl.setFont_(cls("UIFont").boldSystemFontOfSize_(13.5));
  fanPillLbl.setTextColor_(color("labelColor"));
  fanPill.addSubview_(fanPillLbl);
  fanRoot.addSubview_(fanPill);
}

function clearFanItemViews() {
  for (const it of fanItems) safe("rmFan", () => { if (it.btn) it.btn.removeFromSuperview(); });
  fanItems = [];
  fanSelected = -1;
}

function buildFanItemButton(slotIdx, entry, isMore, targetCenter) {
  const s = FAN_ICON_SIZE;
  const ring = 2;
  const innerS = s - ring * 2;
  const b = cls("UIButton").buttonWithType_(0);
  b.setTag_(2000 + slotIdx);
  b.setBounds_([0, 0, s, s]);
  b.setCenter_(targetCenter);
  b.setClipsToBounds_(true);
  b.layer().setCornerRadius_(s / 2);
  // Pure UIView background ring (switches smoothly to bright blue on selection without CGColor!)
  b.setBackgroundColor_(rgba(1, 1, 1, 0.44));
  b.addTarget_action_forControlEvents_(fanHandler, "fw_fanSlotTap:", 64);

  if (isMore) {
    const circle = cls("UIView").alloc().initWithFrame_([ring, ring, innerS, innerS]);
    circle.setBackgroundColor_(rgba(0.16, 0.48, 0.98, 0.96));
    circle.setClipsToBounds_(true);
    circle.layer().setCornerRadius_(innerS / 2);
    circle.setUserInteractionEnabled_(false);
    const sym = makeSymbolImage(["square.grid.2x2.fill", "ellipsis"], 19, 6);
    if (sym) {
      const iv = cls("UIImageView").alloc().initWithFrame_([12, 12, innerS - 24, innerS - 24]);
      iv.setImage_(sym);
      iv.setTintColor_(color("whiteColor"));
      iv.setContentMode_(1);
      iv.setUserInteractionEnabled_(false);
      circle.addSubview_(iv);
    } else {
      const lbl = cls("UILabel").alloc().initWithFrame_([0, 0, innerS, innerS]);
      lbl.setText_("更多");
      lbl.setTextAlignment_(1);
      lbl.setFont_(cls("UIFont").boldSystemFontOfSize_(13));
      lbl.setTextColor_(color("whiteColor"));
      lbl.setUserInteractionEnabled_(false);
      circle.addSubview_(lbl);
    }
    b.addSubview_(circle);
  } else {
    const img = entry ? getAppIcon(entry.bid) : null;
    if (img) {
      const iv = cls("UIImageView").alloc().initWithFrame_([ring, ring, innerS, innerS]);
      iv.setImage_(img);
      iv.setContentMode_(2);
      iv.setClipsToBounds_(true);
      iv.layer().setCornerRadius_(innerS / 2);
      iv.setUserInteractionEnabled_(false);
      b.addSubview_(iv);
    } else {
      const lbl = cls("UILabel").alloc().initWithFrame_([ring, ring, innerS, innerS]);
      lbl.setText_(entry ? entry.name.slice(0, 2) : "App");
      lbl.setTextAlignment_(1);
      lbl.setBackgroundColor_(adaptiveSurface(0.95));
      lbl.setClipsToBounds_(true);
      lbl.layer().setCornerRadius_(innerS / 2);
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
    b.setBackgroundColor_(rgba(1, 1, 1, 0.44));
    springScale(b, 1.24, 1.0, 19, 380);
  }
  if (idx >= 0 && fanItems[idx]) {
    const it = fanItems[idx];
    const b = it.btn;
    b.setTransform_([1.24, 0, 0, 1.24, 0, 0]);
    b.setBackgroundColor_(rgba(0.20, 0.58, 1.0, 0.98));
    fanRoot.bringSubviewToFront_(b);
    springScale(b, 1.0, 1.24, 16, 400);
    updateFanPill(it.isMore ? "更多应用" : it.entry.name, true);
  } else {
    updateFanPill("滑向图标松手即开", true);
  }
}

function openFan(side, knownOrient) {
  if (!active || typeof newClass !== "function") return;
  closeGrid();
  const scene = sceneNow();
  if (!scene) return;
  ensureFanUI(scene);
  if (!fanWin) return;

  refreshAppList(false); // 0ms cached hit!
  const o = knownOrient || orientation();
  fanOrient = o;
  const [W, H] = screenSizeFor(o);
  fanSide = side === 0 ? 0 : 1;
  // Slightly lower anchor so the fan hugs the very bottom corner naturally
  fanAnchor = fanSide === 1 ? [W - 2, H + 4] : [2, H + 4];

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

    const pillW = 144, pillH = 30;
    const pillX = fanSide === 1 ? Math.max(16, W - Math.round(192 * fScale)) : Math.min(W - pillW - 16, Math.round(52 * fScale));
    const pillY = Math.max(safeInsets(o).top + 10, H - bgRad - 36);
    fanPill.setFrame_([pillX, pillY, pillW, pillH]);
    fanPillLbl.setFrame_([10, 0, pillW - 20, pillH]);
    updateFanPill("滑向图标松手即开", true);

    // Use clean 4+1 layout when user pinned 1..4 apps; use 5+1 layout when 5+ apps are pinned
    const useFive = pinnedCount >= 5;
    activeFanSpecs = useFive ? FAN_SLOTS_5_RIGHT : FAN_SLOTS_4_RIGHT;
    const favSlots = useFive ? 5 : 4;
    const moreSlot = favSlots;
    const topFavs = appEntries.slice(0, favSlots);

    for (let i = 0; i <= moreSlot; i++) {
      const isMore = i === moreSlot;
      const entry = isMore ? null : topFavs[i];
      if (!isMore && !entry) continue;
      const targetCenter = fanSlotCenter(i, fanAnchor, fanSide, o);
      const btn = buildFanItemButton(i, entry, isMore, targetCenter);
      fanItems.push({ idx: i, isMore, entry, center: targetCenter, btn });
    }

    fanWin.setHidden_(false);
    fanOpen = true;

    fadeLayer(fanRoot, 0.0, 1.0, 0.16);
    springScale(fanDisc, 0.30, 1.0, 20, 340);
    springScale(fanPill, 0.84, 1.0, 19, 360);
    for (const it of fanItems) {
      springMoveCenter(it.btn, fanAnchor, it.center, 18, 330);
      springScale(it.btn, 0.40, 1.0, 18, 350);
    }
  });
}

function closeFan() {
  if (!fanOpen) return;
  fanOpen = false;
  fanSelected = -1;
  safe("closeFan", () => {
    fadeLayer(fanRoot, 1.0, 0.0, 0.14);
    const l = fanDisc.layer();
    if (l) l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.38, 0.14), "fw_cdisc");
    const NV = cls("NSValue");
    for (const it of fanItems) {
      const bl = it.btn.layer();
      if (bl && NV) {
        bl.addAnimation_forKey_(basicAnim("position", NV.valueWithCGPoint_(it.center), NV.valueWithCGPoint_(fanAnchor), 0.13), "fw_cp");
        bl.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.38, 0.13), "fw_cs");
      }
    }
    after(0.15, () => { if (!fanOpen && fanWin) fanWin.setHidden_(true); });
  });
}

function activateFanSlot(idx) {
  const it = fanItems.find(x => x.idx === idx);
  if (!it) { closeFan(); return; }
  const openO = fanOrient || orientation();
  haptic(1);
  closeFan();
  if (it.isMore) after(0.13, openGrid);
  else if (it.entry) after(0.10, () => openAppInWindow(it.entry.bid, openO));
}

function hitTestFan(ix, iy) {
  let best = -1, bestDist = 46;
  for (let i = 0; i < fanItems.length; i++) {
    const [cx, cy] = fanItems[i].center;
    const d = Math.hypot(ix - cx, iy - cy);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  if (best >= 0) return best;

  const fScale = fanScale(fanOrient);
  const distFromAnchor = Math.hypot(ix - fanAnchor[0], iy - fanAnchor[1]);
  if (distFromAnchor >= Math.round(132 * fScale) && distFromAnchor <= Math.round(265 * fScale)) {
    const deg = Math.atan2(iy - fanAnchor[1], ix - fanAnchor[0]) * 180 / Math.PI;
    let bestAngDiff = 14;
    for (let i = 0; i < fanItems.length; i++) {
      const slotIdx = fanItems[i].idx;
      if (slotIdx >= 4) continue;
      const specDeg = fanSide === 1 ? activeFanSpecs[slotIdx].deg : (-180 - activeFanSpecs[slotIdx].deg);
      let diff = Math.abs(deg - specDeg);
      if (diff > 180) diff = 360 - diff;
      if (diff < bestAngDiff) { bestAngDiff = diff; best = i; }
    }
  }
  return best;
}

// ============================================================
// 4/6-Column App Icon Grid ("更多应用")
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
    "fw_gridCloseAll:": ["v24@0:8@16", () => { closeGrid(); after(0.1, () => closeAllWindows(false)); }],
    "fw_gridPick:": ["v24@0:8@16", (self, orig, btn) => {
      const idx = Number(btn.tag()) - 5000;
      const item = appEntries[idx];
      const openO = gridOrient || orientation();
      closeGrid();
      if (item) { haptic(1); after(0.10, () => openAppInWindow(item.bid, openO)); }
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
  gridCard.setBackgroundColor_(adaptiveSurface(0.95));
  gridBgWin.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gridCard, "fw_gridClose:"));

  gridWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
  gridWin.setWindowLevel_(1102);
  gridWin.setTag_(TAG + 21);
  gridWin.setBackgroundColor_(color("clearColor"));
  gridWin.setClipsToBounds_(true);
  gridWin.layer().setCornerRadius_(28);
  if (gridWin.layer().respondsToSelector_("setCornerCurve:")) gridWin.layer().setCornerCurve_("continuous");
  gridWin.addSubview_(gridCard);
  gridWin.setHidden_(true);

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
        const dotRing = cls("UIView").alloc().initWithFrame_([ix + iconS - 10, 1, 11, 11]);
        dotRing.setBackgroundColor_(color("whiteColor"));
        dotRing.layer().setCornerRadius_(5.5);
        dotRing.setUserInteractionEnabled_(false);
        const dot = cls("UIView").alloc().initWithFrame_([2, 2, 7, 7]);
        dot.setBackgroundColor_(color("systemGreenColor"));
        dot.layer().setCornerRadius_(3.5);
        dot.setUserInteractionEnabled_(false);
        dotRing.addSubview_(dot);
        btn.addSubview_(dotRing);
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
  const [W, H] = screenSizeFor(o);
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

  refreshAppList(true); // refresh running-app dots when opening full grid
  gridOrient = orientation();
  const [W, H] = screenSizeFor(gridOrient);

  safe("openGrid", () => {
    if (!scene.isEqual_(gridWin.windowScene())) {
      gridWin.setWindowScene_(scene);
      gridBgWin.setWindowScene_(scene);
    }
    gridBgWin.setFrame_(toFixedRect([0, 0, W, H], gridOrient));
    gridBgWin.setHidden_(false);
    fadeLayer(gridBgWin, 0.0, 1.0, 0.18);

    const hiddenF = gridRect(false, gridOrient);
    const shownF = gridRect(true, gridOrient);
    gridWin.setFrame_(shownF);
    orientContainer(gridCard, gridW, gridH, gridOrient);
    populateGridIcons();
    gridWin.setHidden_(false);
    gridOpen = true;

    fadeLayer(gridWin, 0.0, 1.0, 0.18);
    springMoveCenter(
      gridWin,
      [hiddenF[0] + hiddenF[2] / 2, hiddenF[1] + hiddenF[3] / 2],
      [shownF[0] + shownF[2] / 2, shownF[1] + shownF[3] / 2],
      20, 320
    );
  });
}

function closeGrid() {
  if (!gridOpen) return;
  gridOpen = false;
  safe("closeGrid", () => {
    fadeLayer(gridBgWin, 1.0, 0.0, 0.16);
    fadeLayer(gridWin, 1.0, 0.0, 0.16);
    const l = gridWin.layer();
    if (l) l.addAnimation_forKey_(basicAnim("transform.scale", 1.0, 0.92, 0.16), "fw_gclose");
    after(0.18, () => {
      if (!gridOpen) {
        if (gridBgWin) gridBgWin.setHidden_(true);
        if (gridWin) gridWin.setHidden_(true);
      }
    });
  });
}

// ============================================================
// Flyme Corner Diagonal Swipe Gesture (O(1) Pre-Check, Zero Lag)
// ============================================================
let GestureCls = null, gestureDelegate = null, sysGestures = [], hintWin = null, hintContent = null;
let dragSide = 1, dragOrient = 1;

let lastRejectLog = 0;

function fingerInFanInterface(g) {
  const s = cls("UIScreen").mainScreen();
  const v = g.view();
  const fixedPt = v.convertPoint_toCoordinateSpace_(g.locationInView_(v), s.fixedCoordinateSpace());
  return fixedPointToInterface(fixedPt, fanOrient);
}

function handleFanPanGesture(g, side, knownOrient) {
  const st = Number(g.state());
  if (st === 1) {
    haptic(1);
    openFan(side, knownOrient);
  } else if (st === 2 && fanOpen) {
    safe("fanMove", () => {
      const [fx, fy] = fingerInFanInterface(g);
      highlightFanSlot(hitTestFan(fx, fy));
    });
  } else if ((st === 3 || st === 4) && fanOpen) {
    safe("fanEnd", () => {
      const [fx, fy] = fingerInFanInterface(g);
      const hit = hitTestFan(fx, fy);
      if (hit >= 0) {
        activateFanSlot(fanItems[hit].idx);
      } else {
        const distFromCorner = Math.hypot(fx - fanAnchor[0], fy - fanAnchor[1]);
        if (distFromCorner < 58) closeFan();
        else { highlightFanSlot(-1); updateFanPill("轻点图标打开小窗", true); }
      }
    });
  }
}

function setupCornerGesture() {
  if (typeof newClass !== "function") return;
  if (!GestureCls) {
    GestureCls = newClass("FWCornerGestureDelegate", "NSObject", {
      // Allow firing simultaneously with iOS full-screen game edge-deferring / home-bar recognizers!
      "gestureRecognizer:shouldRecognizeSimultaneouslyWithGestureRecognizer:": ["B32@0:8@16@24", () => true],
      "gestureRecognizerShouldBegin:": ["B24@0:8@16", (self, orig, g) => {
        if (!active || fanOpen || gridOpen) return false;
        return safe("shouldBegin", () => {
          const s = cls("UIScreen").mainScreen();
          const v = g.view();
          if (!v || !s) return false;

          // Ultra-fast O(1) corner pre-check: 98% of touches exit immediately with 0 scene queries!
          const baseHot = numPref("hotzone", 80);
          const maxEdge = Math.max(120, baseHot + 34);
          const [UW, UH] = uprightSize();
          const locV = g.locationInView_(v);
          const fixedSpace = s.fixedCoordinateSpace();
          const fixedPt = v.convertPoint_toCoordinateSpace_(locV, fixedSpace);
          const fx = Number(fixedPt[0]), fy = Number(fixedPt[1]);
          const nearLR = fx <= maxEdge || fx >= UW - maxEdge;
          const nearTB = fy <= maxEdge || fy >= UH - maxEdge;
          if (!nearLR || !nearTB) return false;

          const o = orientation();
          const [W, H] = o >= 3 ? [UH, UW] : [UW, UH];
          const [x, y] = fixedPointToInterface(fixedPt, o);
          const hotW = o >= 3 ? Math.max(baseHot, 118) : baseHot;
          const hotH = o >= 3 ? Math.max(baseHot + 20, 114) : Math.max(96, baseHot + 20);

          if (o !== lastTrackedOrient) {
            lastTrackedOrient = o;
            after(0.05, () => { if (active && !isScreenLocked()) updateEdgeHint(o); });
          }

          const corner = strPref("corner", "右下角");
          const allowRight = corner === "右下角" || corner === "左右下角";
          const allowLeft = corner === "左下角" || corner === "左右下角";

          const inRight = allowRight && x >= W - hotW && y >= H - hotH;
          const inLeft = allowLeft && x <= hotW && y >= H - hotH;
          if (!inRight && !inLeft) return false;

          // Use BOTH translationInView_ and velocityInView_ (on 120Hz screens first-tick velocity can be [0,0] while translation is non-zero!)
          const trV = g.translationInView_(v);
          const velV = g.velocityInView_(v);
          const useTr = Math.hypot(Number(trV[0]), Number(trV[1])) >= 4;
          const rawDx = useTr ? Number(trV[0]) : Number(velV[0]) * 0.05;
          const rawDy = useTr ? Number(trV[1]) : Number(velV[1]) * 0.05;

          const fixedPt2 = v.convertPoint_toCoordinateSpace_([Number(locV[0]) + rawDx, Number(locV[1]) + rawDy], fixedSpace);
          const fixedDelta = [Number(fixedPt2[0]) - fx, Number(fixedPt2[1]) - fy];
          const [dx, dy] = fixedVecToInterface(fixedDelta, o);
          const ax = Math.abs(dx), ay = Math.abs(dy);

          // In landscape games, accept inward swipe from bottom-right edge even if slightly flatter (mostly left or diagonal up-left)
          const minMove = o >= 3 ? 3 : 4;
          if (o >= 3) {
            if (inRight && dx < -minMove && dy <= 14) { dragSide = 1; dragOrient = o; return true; }
            if (inLeft && dx > minMove && dy <= 14) { dragSide = 0; dragOrient = o; return true; }
          } else {
            if (dy < -minMove && ax >= ay * 0.20 && ay >= ax * 0.20) {
              if (inRight && dx < -minMove) { dragSide = 1; dragOrient = o; return true; }
              if (inLeft && dx > minMove) { dragSide = 0; dragOrient = o; return true; }
            }
          }

          if (o >= 3 && Date.now() - lastRejectLog > 2500) {
            lastRejectLog = Date.now();
            log("横屏角落划动未命中: o=" + o + " pt=" + Math.round(x) + "," + Math.round(y) + " d=" + Math.round(dx) + "," + Math.round(dy));
          }
          return false;
        }) === true;
      }],
      "fw_cornerPan:": ["v24@0:8@16", (self, orig, g) => {
        handleFanPanGesture(g, dragSide, dragOrient);
      }],
      // Direct pan on hintWin (UIWindow level 1099): 100% bypasses full-screen game Edge Deferring!
      "fw_hintPan:": ["v24@0:8@16", (self, orig, g) => {
        if (!active) return;
        const st = Number(g.state());
        if (st === 1) {
          dragSide = strPref("corner", "右下角") === "左下角" ? 0 : 1;
          dragOrient = orientation();
        }
        handleFanPanGesture(g, dragSide, dragOrient);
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
      log("魅族自由小窗 v1.4.3 关闭静音省电版已就绪");
    });
  }
  for (const g of sysGestures) safe("enG", () => g.setEnabled_(active));
}

function updateEdgeHint(forceOrient) {
  if (typeof newClass !== "function") return;
  const show = active && boolPref("showHint", true);
  if (!show) {
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    return;
  }
  const scene = sceneNow();
  if (!scene || !gestureDelegate) return;

  safe("placeHint", () => {
    const o = forceOrient || orientation();
    lastTrackedOrient = o;
    const [W, H] = screenSizeFor(o);
    const isLeft = strPref("corner", "右下角") === "左下角";
    // Generous 18pt edge touch target so swiping directly on the edge strip ALWAYS fires in landscape games!
    const hw = o >= 3 ? 20 : 16;
    const hh = o >= 3 ? 64 : 52;
    const bottomOff = numPref("hintBottomOffset", 68);
    const x = isLeft ? 0 : W - hw;
    const y = o >= 3
      ? Math.max(24, Math.min(H - hh - 8, Math.round(H - Math.min(bottomOff, 54) - hh / 2)))
      : Math.max(80, Math.min(H - hh - 16, Math.round(H - bottomOff - hh / 2)));

    if (!hintWin) {
      hintWin = cls("UIWindow").alloc().initWithWindowScene_(scene);
      hintWin.setWindowLevel_(1099);
      hintWin.setTag_(TAG + 3);
      hintWin.setBackgroundColor_(color("clearColor"));

      hintContent = cls("UIView").alloc().initWithFrame_([0, 0, hw, hh]);
      hintContent.setBackgroundColor_(color("clearColor"));
      hintWin.addSubview_(hintContent);

      const bar = makeContrastPill([isLeft ? 3 : hw - 7.5, 10, 4.5, hh - 20], 0, 0);
      bar.setTag_(7788);
      hintContent.addSubview_(bar);

      // Attach BOTH pan (direct Flyme swipe-and-pick!) AND tap on hintWin so games can NEVER block it!
      const hPan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintPan:");
      hPan.setMaximumNumberOfTouches_(1);
      hintWin.addGestureRecognizer_(hPan);
      hintWin.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "fw_hintTap:"));
    }
    hintWin.setFrame_(toFixedRect([x, y, hw, hh], o));
    orientContainer(hintContent, hw, hh, o);
    const pill = hintContent.viewWithTag_(7788);
    if (pill) pill.setFrame_([isLeft ? 3 : hw - 7.5, 10, 4.5, hh - 20]);
    hintWin.setHidden_(false);
  });
}

// Awake-only gentle orientation sync (runs when showHint is ON or any small window/bubble is open; stops immediately on lock!)
let stopHintSync = null;
function needsOrientSync() {
  return active && !isScreenLocked() && (boolPref("showHint", true) || getMWWindows().length > 0 || bubbles.size > 0);
}
function startHintSyncIfNeeded() {
  if (stopHintSync) { stopHintSync(); stopHintSync = null; }
  if (!needsOrientSync()) return;
  stopHintSync = every(2.5, () => {
    if (!needsOrientSync()) {
      if (stopHintSync) { stopHintSync(); stopHintSync = null; }
      return;
    }
    const o = orientation();
    if (o !== lastTrackedOrient) {
      lastTrackedOrient = o;
      if (boolPref("showHint", true)) updateEdgeHint(o);
    }
    if (getMWWindows().length > 0 || bubbles.size > 0) {
      syncMWHostOrientation(o, false);
    }
  });
}

// Event-driven lock handler (hides overlays & cleans up forgotten idle windows after timeout)
let lockSeq = 0;
function handleLockState() {
  if (!active) return;
  const locked = isScreenLocked();
  const mySeq = ++lockSeq;
  if (locked) {
    if (stopHintSync) { stopHintSync(); stopHintSync = null; }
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
    after(0.4, () => {
      if (!active || isScreenLocked()) return;
      updateEdgeHint();
      startHintSyncIfNeeded();
    });
  }
}

if (typeof onPost === "function") {
  onPost("com.apple.springboard.lockstate", () => {
    after(0.25, handleLockState);
  });
}

// ---------------- Lifecycle (Ultra-safe minimal startup) ----------------
function applyAll() {
  setupCornerGesture();
  if (!isScreenLocked()) {
    updateEdgeHint(1);
    after(2.0, () => { if (active && !isScreenLocked()) { ensureDeviceOrientOn(); startHintSyncIfNeeded(); } });
  }
  ensureMWHooks();
}

after(2.0, () => {
  if (!active) return;
  applyAll();
});

onPrefs(() => {
  appListBuiltAt = 0;
  if (!active) return;
  if (!isScreenLocked()) {
    updateEdgeHint();
    startHintSyncIfNeeded();
  }
  for (const w of getMWWindows()) dressMWWindow(w, false);
});

onSwitch(on => {
  active = !!on;
  lockSeq++;
  if (!active) {
    if (stopHintSync) { stopHintSync(); stopHintSync = null; }
    closeFan();
    closeGrid();
    for (const g of sysGestures) safe("disG", () => g.setEnabled_(false));
    if (hintWin) safe("hideHint", () => hintWin.setHidden_(true));
    for (const bid of [...bubbles.keys()]) restoreBubble(bid, true);
  } else {
    applyAll();
  }
});
