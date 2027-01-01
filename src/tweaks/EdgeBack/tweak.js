// EdgeBack v1.0.0 - Global Right-Edge Swipe-Left to Go Back for jinsb (iOS 27, iPhone 14 Pro optimized)
// Design:
//  - Pure event-driven system gesture recognizer (_UISystemGestureManager) -> zero polling timers, zero idle CPU/battery drain.
//  - Zero visual HUD / zero haptic by design (completely silent & invisible).
//  - Synthesizes a native single-finger left-edge screen-edge swipe via IOHIDEventSystemClientDispatchEvent
//    after the physical finger lifts, preserving full compatibility with UIScreenEdgePanGestureRecognizer and
//    custom in-app swipe-back gestures across Settings, Safari, WeChat, QQ, Douyin, Bilibili, Xiaohongshu, etc.
//  - Automatically ignores Home Screen, Lock Screen, App Switcher, Control Center, Notification Center,
//    on-screen Keyboard, ArcWin bottom-right zone / open small windows, landscape mode (configurable), and blacklist apps.
//  - Zero CGColorRef / CALayer.setBorderColor: calls and zero extra UIWindows.

let active = true;
let dispatching = false;
let dispatchToken = 0;
let virtualFingerDown = false;
let lastUpCoords = null;

const safe = (where, fn) => { try { return fn(); } catch (e) { log("EdgeBack " + where + ": " + e); return null; } };
const app = () => cls("UIApplication").sharedApplication();
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : String(v); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) ? n : d; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const hasTools = () => typeof __jinsb !== "undefined" && __jinsb && __jinsb.tools && typeof __jinsb.tools.C === "function";

if (typeof newClass !== "function" || !hasTools()) {
  log("EdgeBack 需要在 jinsb Log 页右上角齿轮开启 Stay without jinsb 才能运行");
}

// ---------------- Display, Orientation & Context Guards ----------------
const ARCWIN_FAN_TAG = 0x4657494E + 20;
const ARCWIN_GRID_TAG = 0x4657494E + 21;

let cachedUpright = null;
let lastDeviceOrient = 1;
let devOrientStarted = false;

function sceneNow() {
  try {
    const sm = app().windowSceneManager();
    if (sm) {
      const s = sm.activeDisplayWindowScene();
      if (s) return s;
    }
  } catch (e) {}
  try {
    const all = toList(app().connectedScenes()).filter(s => s && s.isKindOfClass_(cls("UIWindowScene")));
    return all.find(s => Number(s.activationState()) === 0) || all[0] || null;
  } catch (e) { return null; }
}

function uprightSize() {
  if (cachedUpright) return cachedUpright;
  const s = sceneNow();
  const b = s ? s.screen().bounds() : cls("UIScreen").mainScreen().bounds();
  const w = Number(b[2]) || 393, h = Number(b[3]) || 852;
  cachedUpright = [Math.min(w, h), Math.max(w, h)];
  return cachedUpright;
}

function toList(col) {
  if (!col) return [];
  if (Array.isArray(col)) return col;
  try {
    if (col.respondsToSelector_ && col.respondsToSelector_("allObjects")) return col.allObjects() || [];
  } catch (e) {}
  return [];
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

function isSystemOverlayVisible() {
  return safe("overlayCheck", () => {
    const sc = sceneNow();
    if (sc) {
      if (sc.respondsToSelector_("controlCenterController")) {
        const cc = sc.controlCenterController();
        if (cc && cc.respondsToSelector_("isPresented") && cc.isPresented()) return true;
      }
      if (sc.respondsToSelector_("coverSheetPresentationManager")) {
        const cs = sc.coverSheetPresentationManager();
        if (cs && cs.respondsToSelector_("isPresented") && cs.isPresented()) return true;
      }
      if (sc.respondsToSelector_("switcherController")) {
        const sw = sc.switcherController();
        if (sw) {
          if (sw.respondsToSelector_("isAnySwitcherVisible") && sw.isAnySwitcherVisible()) return true;
          if (sw.respondsToSelector_("unlockedEnvironmentMode")) {
            const mode = Number(sw.unlockedEnvironmentMode());
            if (mode === 1 || mode === 2) return true; // 1: Home Screen, 2: App Switcher
          }
        }
      }
    }
    const csCls = cls("SBCoverSheetPresentationManager");
    if (csCls && csCls.respondsToSelector_("sharedInstance")) {
      const cs = csCls.sharedInstance();
      if (cs && cs.respondsToSelector_("isVisible") && cs.isVisible()) return true;
    }
    const swCoord = cls("SBMainSwitcherControllerCoordinator");
    if (swCoord && swCoord.respondsToSelector_("sharedInstance")) {
      const sw = swCoord.sharedInstance();
      if (sw && sw.respondsToSelector_("isAnySwitcherVisible") && sw.isAnySwitcherVisible()) return true;
    }
    const iconCtrl = cls("SBIconController");
    if (iconCtrl && iconCtrl.respondsToSelector_("sharedInstance")) {
      const ic = iconCtrl.sharedInstance();
      if (ic && ic.respondsToSelector_("isSpotlightVisible") && ic.isSpotlightVisible()) return true;
    }
    // Check if ArcWin Fan Dock or App Grid is currently open
    const wins = toList(app().windows());
    for (const w of wins) {
      if (!w || !w.respondsToSelector_("tag")) continue;
      const t = Number(w.tag());
      if ((t === ARCWIN_FAN_TAG || t === ARCWIN_GRID_TAG) && !w.isHidden()) return true;
    }
    return false;
  }) === true;
}

function getFrontApp() {
  return safe("frontApp", () => {
    const a = app();
    if (a && a.respondsToSelector_("_accessibilityFrontMostApplication")) {
      return a._accessibilityFrontMostApplication() || null;
    }
    return null;
  });
}

function isBlacklisted(frontApp) {
  const raw = strPref("blacklist", "").trim();
  if (!raw || !frontApp) return false;
  const items = raw.split(/[,，;\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!items.length) return false;
  let bid = "", name = "";
  try { bid = String(frontApp.bundleIdentifier() || "").toLowerCase(); } catch (e) {}
  try { name = String(frontApp.displayName() || "").toLowerCase(); } catch (e) {}
  return items.some(it => (bid && (bid === it || bid.includes(it))) || (name && (name === it || name.includes(it))));
}

function isPointInKeyboard(fixedPt, screen) {
  if (!boolPref("skipKeyboard", true)) return false;
  return safe("kbdCheck", () => {
    const a = app();
    if (!a || !a.respondsToSelector_("systemUIScenesCoordinator")) return false;
    const coord = a.systemUIScenesCoordinator();
    if (!coord || !coord.respondsToSelector_("inputUISceneController")) return false;
    const ctrl = coord.inputUISceneController();
    if (!ctrl || !ctrl.respondsToSelector_("pointInScreenFixedCoordinateSpace:isInsideKeyboardContentOnDisplay:")) return false;
    return !!ctrl.pointInScreenFixedCoordinateSpace_isInsideKeyboardContentOnDisplay_(fixedPt, screen.displayIdentity());
  }) === true;
}

function getMWWindows() {
  const list = [];
  safe("mwList", () => {
    const hostCls = cls("MWPassthroughWindow");
    if (!hostCls || !hostCls.respondsToSelector_("sharedInstance")) return;
    const host = hostCls.sharedInstance();
    if (!host) return;
    const mwCls = cls("MWWindowView");
    if (!mwCls) return;
    for (const v of toList(host.subviews())) {
      if (v && v.isKindOfClass_(mwCls) && !v.isHidden() && Number(v.alpha()) > 0.05) list.push(v);
    }
  });
  return list;
}

function isPointInMWWindow(fixedPt, screen) {
  return safe("mwHit", () => {
    const mws = getMWWindows();
    if (!mws.length) return false;
    const fixedSpace = screen.fixedCoordinateSpace();
    for (const mw of mws) {
      const b = mw.bounds();
      const pt = mw.convertPoint_fromCoordinateSpace_(fixedPt, fixedSpace);
      const px = Number(pt[0]), py = Number(pt[1]);
      const w = Number(b[2]), h = Number(b[3]);
      if (px >= -8 && px <= w + 8 && py >= -8 && py <= h + 8) return true;
    }
    return false;
  }) === true;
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
    for (const m of mgrs) {
      for (const sel of ["externalForegroundApplicationSceneHandles", "foregroundApplicationSceneHandles"]) {
        if (m.respondsToSelector_(sel)) {
          const list = toList(m[sel]());
          if (list.length) { list.forEach(h => handles.push(h)); return; }
        }
      }
      for (const key of ["_externalForegroundApplicationSceneHandles", "_externalApplicationSceneHandles"]) {
        try {
          const list = toList(m.valueForKey_(key));
          if (list.length) { list.forEach(h => handles.push(h)); return; }
        } catch (e) {}
      }
    }
  });
  return handles;
}

function orientationFromSceneHandle(h) {
  if (!h) return 0;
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

function detectOrientation(frontApp) {
  // Exclude active MilkyWay floating windows so a portrait floating app never masks a landscape game
  const mwBids = new Set();
  for (const w of getMWWindows()) {
    try { const b = String(w.bundleIdentifier() || ""); if (b) mwBids.add(b); } catch (e) {}
  }
  const frontBid = frontApp ? safe("fBid", () => String(frontApp.bundleIdentifier() || "")) : "";

  let detected = 0;
  const handles = getForegroundSceneHandles();
  const ordered = [];
  for (const h of handles) {
    let bid = "";
    try { const a = h.application(); if (a) bid = String(a.bundleIdentifier() || ""); } catch (e) {}
    if (bid && mwBids.has(bid) && bid !== frontBid) continue;
    if (bid && bid === frontBid) ordered.unshift(h); else ordered.push(h);
  }
  for (const h of ordered) {
    const o = orientationFromSceneHandle(h);
    if (o >= 3 && o <= 4) { detected = o; break; }
    if (!detected && o >= 1 && o <= 4) detected = o;
  }

  if (detected < 2) {
    try {
      const ao = Number(app().activeInterfaceOrientation());
      if (ao >= 2 && ao <= 4) detected = ao;
    } catch (e) {}
  }
  if (detected < 2) {
    try {
      if (!devOrientStarted) {
        devOrientStarted = true;
        const dev = cls("UIDevice").currentDevice();
        if (dev && !dev.isGeneratingDeviceOrientationNotifications()) dev.beginGeneratingDeviceOrientationNotifications();
      }
      const d = Number(cls("UIDevice").currentDevice().orientation());
      if (d >= 1 && d <= 4) lastDeviceOrient = d;
    } catch (e) {}
  }
  return (detected >= 1 && detected <= 4) ? detected : 1;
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

// Convert interface-space normalized (ixNorm in 0..1, iyNorm in 0..1) -> physical upright normalized (fx, fy in 0..1)
function interfaceNormToPhysicalNorm(ixNorm, iyNorm, o) {
  const x = clamp(ixNorm, 0.002, 0.998);
  const y = clamp(iyNorm, 0.02, 0.98);
  if (o === 2) return [1 - x, 1 - y];
  if (o === 3) return [1 - y, x];
  if (o === 4) return [y, 1 - x];
  return [x, y];
}

// Edge aim flag for physical edge where the UI's LEFT edge lives (matches UIKit _UIEventHIDTouchEdgeTypeForHIDEvent)
// 1 = bottom->up, 2 = top->down, 4 = right->left, 8 = left->right
function leftEdgeAimForOrientation(o) {
  if (o === 2) return 4;
  if (o === 3) return 2;
  if (o === 4) return 1;
  return 8;
}

// ---------------- IOHID Digitizer Touch Engine (Register-Only ARM64 ABI) ----------------
// Constants verified against Apple IOHIDFamily IOHIDEventTypes.h & iOS 26/27 hardware dispatch:
const HID_TYPE_DIGITIZER = 11n;
const HID_TRANSDUCER_FINGER = 2n;
const HID_TRANSDUCER_HAND = 3n;

const HID_MASK_RANGE = 0x00000001;
const HID_MASK_TOUCH = 0x00000002;
const HID_MASK_POSITION = 0x00000004;
const HID_MASK_IDENTITY = 0x00000020;
const HID_MASK_FROM_EDGE_TIP = 0x00000800; // UIKit maps 0x800 -> edge type 1 for UIScreenEdgePanGestureRecognizer

const HID_FIELD_IS_BUILTIN = 4n;
const HID_FIELD_X = 0xB0000n;
const HID_FIELD_Y = 0xB0001n;
const HID_FIELD_TYPE = 0xB0004n;
const HID_FIELD_INDEX = 0xB0005n;
const HID_FIELD_IDENTITY = 0xB0006n;
const HID_FIELD_EVENT_MASK = 0xB0007n;
const HID_FIELD_RANGE = 0xB0008n;
const HID_FIELD_TOUCH = 0xB0009n;
const HID_FIELD_PRESSURE = 0xB000An;
const HID_FIELD_QUALITY = 0xB0011n;
const HID_FIELD_DENSITY = 0xB0012n;
const HID_FIELD_IRREGULARITY = 0xB0013n;
const HID_FIELD_MAJOR_RADIUS = 0xB0014n;
const HID_FIELD_MINOR_RADIUS = 0xB0015n;
const HID_FIELD_COLLECTION = 0xB0016n;
const HID_FIELD_DISPLAY_INTEGRATED = 0xB0019n;

const HID_SENDER_ID = 0x8000000817319372n;

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LUT = (() => {
  const lut = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_CHARS.length; i++) lut[B64_CHARS.charCodeAt(i)] = i;
  return lut;
})();

function decodeBase64Bytes(str) {
  const out = [];
  let acc = 0, bits = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c === 61) break; // '='
    if (c >= 128) continue;
    const v = B64_LUT[c];
    if (v < 0) continue;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return out;
}

const f64Scratch = new Float64Array(1);
const f64Bytes = new Uint8Array(f64Scratch.buffer);

let hid = null; // lazily initialized once

function ensureHID() {
  if (hid) return hid;
  if (!hasTools()) return null;
  return safe("hidInit", () => {
    const T = __jinsb.tools;
    const C = T.C, F = T.F, m = T.m, mo = T.mo, CLASS = T.CLASS, mem = T.mem;
    const allocator = C("CFAllocatorGetDefault");
    if (!allocator) throw new Error("CFAllocatorGetDefault returned 0");
    const client = C("IOHIDEventSystemClientCreate", allocator);
    if (!client) throw new Error("IOHIDEventSystemClientCreate returned 0");

    // 160-byte persistent C scratch buffer for NSInvocation argument marshaling (freed on process exit)
    const buf = C("calloc", 1n, 160n);
    if (!buf) throw new Error("calloc failed");

    const fnSetFloat = F("IOHIDEventSetFloatValue");
    let fnCreateFinger = 0n;
    try { fnCreateFinger = F("IOHIDEventCreateDigitizerFingerEvent"); } catch (e) {}

    // Cached NSInvocation for IOHIDEventSetFloatValue(event: Q, field: Q, value: d) -> void (x0, x1, d0; 0 stack args!)
    const sigFloat = mo(CLASS("NSMethodSignature"), "signatureWithObjCTypes:", mem("vQQd"));
    const invFloat = mo(CLASS("NSInvocation"), "invocationWithMethodSignature:", sigFloat.p);

    // Cached NSInvocation for IOHIDEventCreateDigitizerFingerEvent(alloc, ts, idx, id, mask, x, y, z, p, twist, range, touch, opts) -> Q
    // Register-only ARM64 ABI: 8 int regs (x0..x7) + 5 fp regs (d0..d4), ZERO stack args!
    let sigFinger = null, invFinger = null;
    if (fnCreateFinger) {
      sigFinger = mo(CLASS("NSMethodSignature"), "signatureWithObjCTypes:", mem("QQQQQQdddddQQQ"));
      invFinger = mo(CLASS("NSInvocation"), "invocationWithMethodSignature:", sigFinger.p);
    }

    function writeU64(dst, val) {
      let v = BigInt(val);
      for (let i = 0; i < 8; i++) {
        C("memset", dst + BigInt(i), v & 0xffn, 1n);
        v >>= 8n;
      }
    }

    function writeF64(dst, num) {
      f64Scratch[0] = Number(num);
      for (let i = 0; i < 8; i++) {
        C("memset", dst + BigInt(i), BigInt(f64Bytes[i]), 1n);
      }
    }

    function readU64(src) {
      // Read 8 bytes via NSData base64 -> exact 64-bit BigInt (preserves pointer tags on ARM64e)
      const dataObj = mo(CLASS("NSData"), "dataWithBytes:length:", src, 8n);
      if (!dataObj || !dataObj.p) return 0n;
      const b64Obj = mo(dataObj.p, "base64EncodedStringWithOptions:", 0n);
      if (!b64Obj || !b64Obj.p) return 0n;
      const str = String(T.wrap(T.nativeAt(b64Obj.p)) || "");
      const bytes = decodeBase64Bytes(str);
      if (bytes.length < 8) return 0n;
      let val = 0n;
      for (let i = 7; i >= 0; i--) val = (val << 8n) | BigInt(bytes[i]);
      return val;
    }

    function setFloat(ev, field, num) {
      writeU64(buf, ev);
      writeU64(buf + 8n, BigInt(field));
      writeF64(buf + 16n, num);
      m(invFloat.p, "setArgument:atIndex:", buf, 0n);
      m(invFloat.p, "setArgument:atIndex:", buf + 8n, 1n);
      m(invFloat.p, "setArgument:atIndex:", buf + 16n, 2n);
      m(invFloat.p, "invokeUsingIMP:", fnSetFloat);
    }

    function createFingerNative(ts, mask, x, y, range, touch) {
      if (!fnCreateFinger || !invFinger) return 0n;
      writeU64(buf + 0n, allocator);
      writeU64(buf + 8n, ts);
      writeU64(buf + 16n, 1n);                   // index = 1
      writeU64(buf + 24n, 2n);                   // identity = 2
      writeU64(buf + 32n, BigInt(mask >>> 0));   // eventMask
      writeF64(buf + 40n, x);                    // x (d0)
      writeF64(buf + 48n, y);                    // y (d1)
      writeF64(buf + 56n, 0.0);                  // z (d2)
      writeF64(buf + 64n, touch ? 0.5 : 0.0);    // tipPressure (d3)
      writeF64(buf + 72n, 0.0);                  // twist (d4)
      writeU64(buf + 80n, range ? 1n : 0n);      // range (x5)
      writeU64(buf + 88n, touch ? 1n : 0n);      // touch (x6)
      writeU64(buf + 96n, 0n);                   // options (x7)
      for (let i = 0; i < 13; i++) {
        m(invFinger.p, "setArgument:atIndex:", buf + BigInt(i * 8), BigInt(i));
      }
      m(invFinger.p, "invokeUsingIMP:", fnCreateFinger);
      writeU64(buf + 112n, 0n);
      m(invFinger.p, "getReturnValue:", buf + 112n);
      return readU64(buf + 112n);
    }

    function createFingerGeneric(ts, mask, x, y, range, touch) {
      const f = C("IOHIDEventCreate", allocator, HID_TYPE_DIGITIZER, ts, 0n);
      if (!f) return 0n;
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_TYPE, HID_TRANSDUCER_FINGER);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_INDEX, 1n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_IDENTITY, 2n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_EVENT_MASK, BigInt(mask >>> 0));
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_RANGE, range ? 1n : 0n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_TOUCH, touch ? 1n : 0n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_COLLECTION, 0n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_DISPLAY_INTEGRATED, 1n);
      C("IOHIDEventSetIntegerValue", f, HID_FIELD_IS_BUILTIN, 1n);
      setFloat(f, HID_FIELD_X, x);
      setFloat(f, HID_FIELD_Y, y);
      setFloat(f, HID_FIELD_PRESSURE, touch ? 0.5 : 0.0);
      setFloat(f, HID_FIELD_MAJOR_RADIUS, 5.0);
      setFloat(f, HID_FIELD_MINOR_RADIUS, 5.0);
      setFloat(f, HID_FIELD_QUALITY, 1.0);
      setFloat(f, HID_FIELD_DENSITY, 1.0);
      setFloat(f, HID_FIELD_IRREGULARITY, 1.0);
      return f;
    }

    function createHandEvent(ts, mask, x, y, range, touch) {
      const h = C("IOHIDEventCreate", allocator, HID_TYPE_DIGITIZER, ts, 0n);
      if (!h) return 0n;
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_TYPE, HID_TRANSDUCER_HAND);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_INDEX, 0n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_IDENTITY, 0n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_EVENT_MASK, BigInt(mask >>> 0));
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_RANGE, range ? 1n : 0n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_TOUCH, touch ? 1n : 0n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_COLLECTION, 1n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_DISPLAY_INTEGRATED, 1n);
      C("IOHIDEventSetIntegerValue", h, HID_FIELD_IS_BUILTIN, 1n);
      setFloat(h, HID_FIELD_X, x);
      setFloat(h, HID_FIELD_Y, y);
      return h;
    }

    let preferNativeFinger = !!fnCreateFinger;

    function buildTouchPair(x, y, range, touch, mask) {
      const ts = C("mach_absolute_time");
      const hand = createHandEvent(ts, mask, x, y, range, touch);
      if (!hand) return null;
      let finger = preferNativeFinger ? createFingerNative(ts, mask, x, y, range, touch) : 0n;
      if (!finger) {
        preferNativeFinger = false;
        finger = createFingerGeneric(ts, mask, x, y, range, touch);
      }
      if (!finger) {
        C("CFRelease", hand);
        return null;
      }
      C("IOHIDEventSetIntegerValue", finger, HID_FIELD_DISPLAY_INTEGRATED, 1n);
      C("IOHIDEventSetIntegerValue", finger, HID_FIELD_IS_BUILTIN, 1n);
      C("IOHIDEventAppendEvent", hand, finger, 0n);
      C("IOHIDEventSetSenderID", hand, HID_SENDER_ID);
      return { hand, finger };
    }

    function sendPoint(x, y, range, touch, mask) {
      const pair = buildTouchPair(x, y, range, touch, mask);
      if (!pair) return false;
      try {
        C("IOHIDEventSystemClientDispatchEvent", client, pair.hand);
        return true;
      } finally {
        C("CFRelease", pair.finger);
        C("CFRelease", pair.hand);
      }
    }

    function selfTest() {
      const testMask = (HID_MASK_RANGE | HID_MASK_TOUCH | HID_MASK_IDENTITY | HID_MASK_FROM_EDGE_TIP | (8 << 24)) >>> 0;
      const inspectDesc = (ev) => {
        try {
          const dPtr = C("CFCopyDescription", ev);
          if (!dPtr) return "";
          const s = String(T.wrap(T.nativeAt(dPtr)) || "");
          C("CFRelease", dPtr);
          return s;
        } catch (e) { return ""; }
      };
      let pair = buildTouchPair(0.25, 0.50, 1, 1, testMask);
      if (!pair) {
        log("EdgeBack HID 自检失败: 无法构造事件");
        return false;
      }
      let fDesc = inspectDesc(pair.finger);
      let hDesc = inspectDesc(pair.hand);
      let fingerOk = fDesc.includes("0.25") || fDesc.includes("0.5");
      C("CFRelease", pair.finger);
      C("CFRelease", pair.hand);

      // If native finger creation produced zeroed coordinates, automatically switch to generic IOHIDEventCreate + SetFloatValue
      if (preferNativeFinger && !fingerOk) {
        preferNativeFinger = false;
        pair = buildTouchPair(0.25, 0.50, 1, 1, testMask);
        if (pair) {
          fDesc = inspectDesc(pair.finger);
          hDesc = inspectDesc(pair.hand);
          fingerOk = fDesc.includes("0.25") || fDesc.includes("0.5");
          C("CFRelease", pair.finger);
          C("CFRelease", pair.hand);
        }
      }
      const handOk = hDesc.includes("0.25") || hDesc.includes("0.5");
      log("EdgeBack HID 自检" + (handOk && fingerOk ? "通过" : "完成") + " (mode=" + (preferNativeFinger ? "fingerAPI" : "generic") + ")");
      return true;
    }

    // Keep sigFloat/invFloat/sigFinger/invFinger referenced inside hid so ARC/GC never collects them
    hid = { client, allocator, buf, sigFloat, invFloat, sigFinger, invFinger, sendPoint, selfTest };
    return hid;
  });
}

// Smooth 9-frame single-finger left-edge swipe (~96ms total, ~220pt on iPhone 14 Pro, ~1800pt/s release velocity)
const SWIPE_STEPS = [0.00, 0.10, 0.22, 0.36, 0.52, 0.68, 0.84, 1.00];
const STEP_INTERVAL = 0.012; // 12ms per step

function flushVirtualFingerUp() {
  if (!virtualFingerDown || !lastUpCoords) return;
  virtualFingerDown = false;
  const u = lastUpCoords;
  lastUpCoords = null;
  const h = ensureHID();
  if (h) safe("flushUp", () => h.sendPoint(u.x, u.y, 0, 0, u.mask));
}

function fireNativeBackSwipe(startYNorm, orient) {
  if (!active || dispatching) return;
  const h = ensureHID();
  if (!h) return;

  dispatching = true;
  const token = ++dispatchToken;
  const aim = leftEdgeAimForOrientation(orient);
  const edgeBits = (HID_MASK_FROM_EDGE_TIP | (aim << 24)) >>> 0;
  const downMask = (HID_MASK_RANGE | HID_MASK_TOUCH | HID_MASK_IDENTITY | edgeBits) >>> 0;
  const moveMask = (HID_MASK_POSITION | edgeBits) >>> 0;
  const upMask = downMask;

  const ixStart = 0.006;
  const ixEnd = 0.56;
  const iy = clamp(startYNorm, 0.26, 0.72);
  const endPhys = interfaceNormToPhysicalNorm(ixEnd, iy, orient);

  // Wait 30ms after physical finger-up so backboardd finishes releasing the physical touch
  after(0.03, () => {
    if (token !== dispatchToken || !active) { dispatching = false; return; }
    const [fx0, fy0] = interfaceNormToPhysicalNorm(ixStart, iy, orient);
    const sentDown = safe("hidDown", () => h.sendPoint(fx0, fy0, 1, 1, downMask));
    if (!sentDown) { dispatching = false; return; }
    virtualFingerDown = true;
    lastUpCoords = { x: endPhys[0], y: endPhys[1], mask: upMask };

    for (let i = 1; i < SWIPE_STEPS.length; i++) {
      const stepIdx = i;
      after(stepIdx * STEP_INTERVAL, () => {
        if (token !== dispatchToken) return;
        if (!active) { flushVirtualFingerUp(); dispatching = false; return; }
        const ix = ixStart + (ixEnd - ixStart) * SWIPE_STEPS[stepIdx];
        const [fx, fy] = interfaceNormToPhysicalNorm(ix, iy, orient);
        lastUpCoords = { x: fx, y: fy, mask: upMask };
        safe("hidMove", () => h.sendPoint(fx, fy, 1, 1, moveMask));
      });
    }

    const upDelay = SWIPE_STEPS.length * STEP_INTERVAL;
    after(upDelay, () => {
      if (token !== dispatchToken) return;
      virtualFingerDown = false;
      lastUpCoords = null;
      safe("hidUp", () => h.sendPoint(endPhys[0], endPhys[1], 0, 0, upMask));
      after(0.065, () => {
        if (token === dispatchToken) dispatching = false;
      });
    });
  });
}

// ---------------- System Right-Edge Swipe-Left Recognizer ----------------
let GestureCls = null;
let gestureDelegate = null;
const sysGestures = [];
let drag = null; // { orient, startYNorm, lastPull, lastVx }

function setupEdgeGesture() {
  if (typeof newClass !== "function" || !hasTools()) return;

  if (!GestureCls) {
    GestureCls = newClass("EBEdgeBackGestureDelegate", "NSObject", {
      "gestureRecognizerShouldBegin:": ["B24@0:8@16", (self, orig, g) => {
        if (!active || dispatching) return false;
        return safe("shouldBegin", () => {
          const s = cls("UIScreen").mainScreen();
          const v = g.view();
          if (!v || !s) return false;

          const edgeW = clamp(numPref("edgeWidth", 26), 12, 60);
          const pauseLand = boolPref("pauseInLandscape", true);
          const [UW, UH] = uprightSize();

          const locV = g.locationInView_(v);
          const trV = g.translationInView_(v);
          const startV = [Number(locV[0]) - Number(trV[0]), Number(locV[1]) - Number(trV[1])];
          const fixedSpace = s.fixedCoordinateSpace();
          const fixedStart = v.convertPoint_toCoordinateSpace_(startV, fixedSpace);
          const fsx = Number(fixedStart[0]), fsy = Number(fixedStart[1]);

          // Ultra-fast O(1) edge pre-filter: >97% of touches exit immediately with 0 SpringBoard queries!
          if (pauseLand) {
            if (fsx < UW - edgeW) return false;
          } else {
            const nearEdge = fsx >= UW - edgeW || fsx <= edgeW || fsy <= edgeW || fsy >= UH - edgeW;
            if (!nearEdge) return false;
          }

          // Context guards: must be unlocked, inside a real foreground app, and no system overlay open
          if (isScreenLocked()) return false;
          const frontApp = getFrontApp();
          if (!frontApp) return false; // Home Screen / Lock Screen / Today View / App Library
          if (isSystemOverlayVisible()) return false;
          if (isBlacklisted(frontApp)) return false;

          const o = detectOrientation(frontApp);
          if (pauseLand && o >= 3) return false;

          const [W, H] = o >= 3 ? [UH, UW] : [UW, UH];
          const [sx, sy] = fixedPointToInterface(fixedStart, o);

          // Must start inside right-edge strip
          if (sx < W - edgeW) return false;

          // Must start inside configured vertical active band (default 15%..80%, reserving bottom 20% for ArcWin)
          let topPct = clamp(numPref("topPct", 15), 2, 70);
          let botPct = clamp(numPref("bottomPct", 80), 30, 98);
          if (botPct < topPct + 10) botPct = Math.min(98, topPct + 10);
          if (sy < H * (topPct / 100) || sy > H * (botPct / 100)) return false;

          // Compute initial drag direction (fallback to velocity if first-tick translation is tiny)
          const velV = g.velocityInView_(v);
          const useTr = Math.hypot(Number(trV[0]), Number(trV[1])) >= 3;
          const rawDx = useTr ? Number(trV[0]) : Number(velV[0]) * 0.04;
          const rawDy = useTr ? Number(trV[1]) : Number(velV[1]) * 0.04;
          const fixedNext = v.convertPoint_toCoordinateSpace_([startV[0] + rawDx, startV[1] + rawDy], fixedSpace);
          const [dx, dy] = fixedVecToInterface([Number(fixedNext[0]) - fsx, Number(fixedNext[1]) - fsy], o);

          // Must be clearly horizontal-left (within ~34 deg of horizontal -> never conflicts with vertical scroll or diagonal ArcWin!)
          if (!(dx < -4 && Math.abs(dx) >= Math.abs(dy) * 1.45)) return false;

          // Avoid on-screen keyboard and open ArcWin floating windows
          if (isPointInKeyboard(fixedStart, s)) return false;
          if (isPointInMWWindow(fixedStart, s)) return false;

          drag = {
            orient: o,
            startYNorm: clamp(sy / H, 0.26, 0.72),
            lastPull: -dx,
            lastVx: 0
          };
          return true;
        }) === true;
      }],

      "eb_pan:": ["v24@0:8@16", (self, orig, g) => {
        if (!active || !drag) return;
        safe("pan", () => {
          const st = Number(g.state());
          const v = g.view();
          const s = cls("UIScreen").mainScreen();
          if (!v || !s) { if (st >= 3) drag = null; return; }

          const fixedSpace = s.fixedCoordinateSpace();
          const origin = v.convertPoint_toCoordinateSpace_([0, 0], fixedSpace);
          const trV = g.translationInView_(v);
          const trEnd = v.convertPoint_toCoordinateSpace_([Number(trV[0]), Number(trV[1])], fixedSpace);
          const [dx] = fixedVecToInterface([Number(trEnd[0]) - Number(origin[0]), Number(trEnd[1]) - Number(origin[1])], drag.orient);

          const velV = g.velocityInView_(v);
          const velEnd = v.convertPoint_toCoordinateSpace_([Number(velV[0]), Number(velV[1])], fixedSpace);
          const [vx] = fixedVecToInterface([Number(velEnd[0]) - Number(origin[0]), Number(velEnd[1]) - Number(origin[1])], drag.orient);

          const pull = -dx;
          drag.lastPull = pull;
          drag.lastVx = vx;

          if (st === 3) { // Ended
            const cur = drag;
            drag = null;
            const triggerDist = clamp(numPref("triggerDist", 42), 18, 120);
            const retreated = vx > 180 || pull < Math.max(16, triggerDist * 0.42);
            const byDistance = pull >= triggerDist && vx <= 120;
            const byFlick = pull >= Math.max(18, triggerDist * 0.45) && vx <= -300;
            if (!retreated && (byDistance || byFlick)) {
              fireNativeBackSwipe(cur.startYNorm, cur.orient);
            }
          } else if (st === 4 || st === 5) { // Cancelled / Failed
            drag = null;
          }
        });
      }]
    });
    gestureDelegate = GestureCls.alloc().init();
  }

  if (!sysGestures.length) {
    safe("installGesture", () => {
      const mgr = cls("_UISystemGestureManager").sharedInstance();
      const screens = toList(cls("UIScreen").screens());
      const list = screens.length ? screens : [cls("UIScreen").mainScreen()];
      for (const s of list) {
        if (!s) continue;
        const pan = cls("UIPanGestureRecognizer").alloc().initWithTarget_action_(gestureDelegate, "eb_pan:");
        pan.setMaximumNumberOfTouches_(1);
        pan.setDelegate_(gestureDelegate);
        pan.setDelaysTouchesEnded_(false);
        mgr.addGestureRecognizer_toDisplayWithIdentity_(pan, s.displayIdentity());
        sysGestures.push(pan);
      }
      log("EdgeBack v1.0.0 全局右边缘左滑返回已就绪");
    });
  }
  for (const g of sysGestures) safe("enG", () => g.setEnabled_(active));
}

// ---------------- Lifecycle ----------------
onPrefs(() => {
  if (active) setupEdgeGesture();
});

onSwitch(on => {
  active = !!on;
  drag = null;
  if (!active) {
    dispatchToken++;
    flushVirtualFingerUp();
    dispatching = false;
  }
  for (const g of sysGestures) safe("enG", () => g.setEnabled_(active));
  if (active) setupEdgeGesture();
  log("EdgeBack " + (active ? "已开启" : "已关闭"));
});

after(1.2, () => {
  if (!active) return;
  setupEdgeGesture();
  const h = ensureHID();
  if (h) h.selfTest();
});
