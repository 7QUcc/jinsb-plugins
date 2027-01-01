// JinsbKeepAlive v1.1.0 (jinsb 后台保活 - 锁屏休眠省电版) - runs resident inside SpringBoard
// Power-efficient three-layer protection for jinsb on iOS 27:
//  1. Zero-overhead passive hook: prevents swipe-to-kill in App Switcher at all times.
//  2. Awake-only RBSAssertion: keeps jinsb responsive while unlocked, automatically releases on screen lock
//     so iOS can enter deep CPU sleep without battery drain!
//  3. Event-driven lock/unlock + gentle awake watchdog: pauses all timers while locked; instantly verifies
//     and restores jinsb on unlock.

let active = true;
let detectedBid = null;
let searchedOnce = false;
let heldAssertion = null;
let heldPid = 0;
let lastRelaunchAt = 0;
let stopTimer = null;
let lockSeq = 0;
let isLockedCached = false;

const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : String(v).trim(); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) && n >= 15 ? n : d; };

// BKSProcessAssertion flags (proven on iOS 27)
const BKS_PREVENT_SUSPEND = 1 << 0;
const BKS_PREVENT_THROTTLE = 1 << 1;
const BKS_WANTS_FG_PRIORITY = 1 << 3;
const BKS_PREVENT_THROTTLE_UI = 1 << 5;
const BKS_REASON_BACKGROUND_UI = 19;

function isScreenLocked() {
  return safe("lockState", () => {
    const mgr = cls("SBLockScreenManager").sharedInstance();
    if (!mgr) return false;
    if (mgr.respondsToSelector_("isUILocked")) return !!mgr.isUILocked();
    if (mgr.respondsToSelector_("isLockScreenVisible")) return !!mgr.isLockScreenVisible();
    return false;
  }) === true;
}

function findJinsbBundleID(forceScan) {
  const custom = strPref("bundleId", "");
  if (custom) return custom;
  if (detectedBid) return detectedBid;
  if (searchedOnce && !forceScan) return null;
  searchedOnce = true;

  const found = safe("findJinsb", () => {
    const ws = cls("LSApplicationWorkspace").defaultWorkspace();
    const all = ws ? ws.allInstalledApplications() : [];
    let fallback = null;
    for (const p of all || []) {
      const kind = String(p.applicationType() || "");
      if (kind !== "User") continue;
      const bid = String(p.applicationIdentifier() || "");
      const name = String(p.localizedName() || "");
      const lbid = bid.toLowerCase(), lname = name.toLowerCase();
      if (lname === "jinsb" || lbid.endsWith(".jinsb")) return bid;
      if (!fallback && (lname.includes("jinsb") || lbid.includes("jinsb"))) fallback = bid;
    }
    return fallback;
  });

  if (found) {
    detectedBid = found;
    log("自动识别到 jinsb 包名: " + found);
  }
  return found;
}

function getAppPid(bid) {
  if (!bid) return 0;
  return safe("getPid", () => {
    const ctrl = cls("SBApplicationController").sharedInstance();
    if (!ctrl) return 0;
    const sbApp = ctrl.applicationWithBundleIdentifier_(bid);
    if (!sbApp) return 0;
    const ps = sbApp.processState();
    if (!ps || !ps.isRunning()) return 0;
    return Number(ps.pid()) || 0;
  }) || 0;
}

function releaseAssertion(reason) {
  if (!heldAssertion) return;
  safe("releaseAssertion", () => {
    if (heldAssertion.respondsToSelector_("invalidate")) heldAssertion.invalidate();
  });
  heldAssertion = null;
  heldPid = 0;
  if (reason) log("已释放防冻结锁（" + reason + "）");
}

function acquireAssertionForPid(pid, bid) {
  if (pid <= 0) { releaseAssertion(); return; }
  if (heldAssertion && heldPid === pid) return;
  releaseAssertion();

  safe("acquireAssertion", () => {
    const TargetCls = cls("RBSTarget");
    const AttrCls = cls("RBSLegacyAttribute");
    const AssertCls = cls("RBSAssertion");
    if (!TargetCls || !AttrCls || !AssertCls) return;

    const target = TargetCls.targetWithPid_(pid);
    const flags = BKS_PREVENT_SUSPEND | BKS_PREVENT_THROTTLE | BKS_WANTS_FG_PRIORITY | BKS_PREVENT_THROTTLE_UI;
    const attr = AttrCls.attributeWithReason_flags_(BKS_REASON_BACKGROUND_UI, flags);
    const assertion = AssertCls.alloc().initWithExplanation_target_attributes_("JinsbKeepAlive awake guard", target, [attr]);
    if (assertion.acquireWithError_(null)) {
      heldAssertion = assertion;
      heldPid = pid;
      log("亮屏保活锁已生效 (PID " + pid + ")");
    }
  });
}

function stopWatcher() {
  if (stopTimer) { stopTimer(); stopTimer = null; }
}

function startWatcher() {
  stopWatcher();
  if (!active) return;
  if (boolPref("sleepOnLock", true) && isLockedCached) return;
  stopTimer = every(numPref("checkInterval", 45), checkOnce);
}

function checkOnce() {
  if (!active) return;
  if (boolPref("sleepOnLock", true) && isScreenLocked()) {
    // Safety net: ensure completely idle while locked
    stopWatcher();
    releaseAssertion("锁屏休眠");
    return;
  }

  const bid = findJinsbBundleID();
  if (!bid) return;

  const pid = getAppPid(bid);
  if (pid > 0) {
    if (boolPref("holdAssertion", true)) acquireAssertionForPid(pid, bid);
    else releaseAssertion();
    return;
  }

  releaseAssertion();
  if (!boolPref("autoRelaunch", true)) return;

  const now = Date.now();
  if (now - lastRelaunchAt < 60000) return;
  lastRelaunchAt = now;

  safe("relaunch", () => {
    log("检测到 jinsb 已退出，亮屏静默拉起: " + bid);
    cls("UIApplication").sharedApplication().launchApplicationWithIdentifier_suspended_(bid, true);
    after(3, () => {
      if (!active || !boolPref("holdAssertion", true)) return;
      if (boolPref("sleepOnLock", true) && isScreenLocked()) return;
      const newPid = getAppPid(bid);
      if (newPid > 0) acquireAssertionForPid(newPid, bid);
    });
  });
}

function handleLockChange() {
  if (!active) return;
  const locked = isScreenLocked();
  isLockedCached = locked;
  const seq = ++lockSeq;

  if (!boolPref("sleepOnLock", true)) {
    if (!stopTimer) startWatcher();
    return;
  }

  if (locked) {
    // Delay 5s so brief screen-off/quick-check doesn't churn assertions
    after(5, () => {
      if (!active || seq !== lockSeq || !isScreenLocked()) return;
      stopWatcher();
      releaseAssertion("锁屏休眠省电");
    });
  } else {
    // Unlocked: immediately restore protection & awake watcher
    after(0.8, () => {
      if (!active || seq !== lockSeq || isScreenLocked()) return;
      checkOnce();
      startWatcher();
    });
  }
}

// Layer 1: Zero-overhead passive hook to block accidental swipe-to-kill in App Switcher
hook("SBDeviceApplicationSceneHandle", "prefersKillingInSwitcherDisabled", (self, orig) => {
  if (active && boolPref("preventSwipeKill", true)) {
    const bid = findJinsbBundleID();
    if (bid) {
      const appObj = safe("sceneApp", () => self.application());
      const curBid = appObj ? safe("sceneBid", () => String(appObj.bundleIdentifier() || "")) : "";
      if (curBid && curBid === bid) return true;
    }
  }
  return orig();
});

// Pure event-driven lock/unlock listener (zero polling while locked!)
if (typeof onPost === "function") {
  onPost("com.apple.springboard.lockstate", () => {
    after(0.25, handleLockChange);
  });
}

after(2, () => {
  if (!active) return;
  isLockedCached = isScreenLocked();
  findJinsbBundleID(true);
  if (!boolPref("sleepOnLock", true) || !isLockedCached) {
    checkOnce();
    startWatcher();
  }
  log("jinsb 后台保活 v1.1.0 已启动（锁屏自动休眠）");
});

onPrefs(() => {
  detectedBid = null;
  searchedOnce = false;
  if (!active) return;
  findJinsbBundleID(true);
  handleLockChange();
});

onSwitch(on => {
  active = !!on;
  lockSeq++;
  if (!active) {
    stopWatcher();
    releaseAssertion("插件已关闭");
  } else {
    handleLockChange();
  }
});
