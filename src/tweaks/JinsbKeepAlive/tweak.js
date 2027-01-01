// JinsbKeepAlive (jinsb 后台保活) - runs resident inside SpringBoard
// Three-layer protection for jinsb on iOS 27:
//  1. Prevent swipe-to-kill in App Switcher (hooks SBDeviceApplicationSceneHandle prefersKillingInSwitcherDisabled).
//  2. Acquire & retain RBSAssertion on jinsb's PID to stop iOS from suspending/throttling jinsb in background.
//  3. Watchdog timer that silently relaunches jinsb in background if iOS ever terminates it under memory pressure.

let active = true;
let detectedBid = null;
let searchedOnce = false;
let heldAssertion = null;
let heldPid = 0;
let lastRelaunchAt = 0;
let stopTimer = null;

const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const strPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : String(v).trim(); };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) && n >= 10 ? n : d; };

// BKSProcessAssertion flags (same proven constants used in jinsb MilkyWay)
const BKS_PREVENT_SUSPEND = 1 << 0;
const BKS_PREVENT_THROTTLE = 1 << 1;
const BKS_ALLOW_IDLE_SLEEP = 1 << 2;
const BKS_WANTS_FG_PRIORITY = 1 << 3;
const BKS_PREVENT_THROTTLE_UI = 1 << 5;
const BKS_REASON_BACKGROUND_UI = 19;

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

function releaseAssertion() {
  if (!heldAssertion) return;
  safe("releaseAssertion", () => {
    if (heldAssertion.respondsToSelector_("invalidate")) heldAssertion.invalidate();
  });
  heldAssertion = null;
  heldPid = 0;
}

function acquireAssertionForPid(pid, bid) {
  if (pid <= 0) { releaseAssertion(); return; }
  if (heldAssertion && heldPid === pid) return;
  releaseAssertion();

  safe("acquireAssertion", () => {
    const TargetCls = cls("RBSTarget");
    const AttrCls = cls("RBSLegacyAttribute");
    const AssertCls = cls("RBSAssertion");
    if (!TargetCls || !AttrCls || !AssertCls) {
      log("系统缺少 RBSAssertion 类，跳过防冻结锁");
      return;
    }
    const target = TargetCls.targetWithPid_(pid);
    const flags = BKS_PREVENT_SUSPEND | BKS_PREVENT_THROTTLE | BKS_WANTS_FG_PRIORITY | BKS_PREVENT_THROTTLE_UI;
    const attr = AttrCls.attributeWithReason_flags_(BKS_REASON_BACKGROUND_UI, flags);
    const assertion = AssertCls.alloc().initWithExplanation_target_attributes_("JinsbKeepAlive holding background process", target, [attr]);
    const ok = assertion.acquireWithError_(null);
    if (ok) {
      heldAssertion = assertion;
      heldPid = pid;
      log("已为 jinsb (PID " + pid + ", " + bid + ") 加上防冻结保活锁");
    } else {
      log("防冻结保活锁申请失败 (PID " + pid + ")");
    }
  });
}

function checkOnce() {
  if (!active) return;
  const bid = findJinsbBundleID();
  if (!bid) return;

  const pid = getAppPid(bid);
  if (pid > 0) {
    if (boolPref("holdAssertion", true)) {
      acquireAssertionForPid(pid, bid);
    } else {
      releaseAssertion();
    }
    return;
  }

  // Not running right now
  releaseAssertion();
  if (!boolPref("autoRelaunch", true)) return;

  const now = Date.now();
  // Cooldown: at least 60 seconds between auto relaunches to avoid battery drain loops
  if (now - lastRelaunchAt < 60000) return;
  lastRelaunchAt = now;

  safe("relaunch", () => {
    log("检测到 jinsb 已退出，正在后台静默拉起: " + bid);
    cls("UIApplication").sharedApplication().launchApplicationWithIdentifier_suspended_(bid, true);
    after(3, () => {
      if (!active || !boolPref("holdAssertion", true)) return;
      const newPid = getAppPid(bid);
      if (newPid > 0) acquireAssertionForPid(newPid, bid);
    });
  });
}

function restartWatcher() {
  if (stopTimer) { stopTimer(); stopTimer = null; }
  if (!active) return;
  const interval = numPref("checkInterval", 20);
  stopTimer = every(interval, checkOnce);
}

// Layer 1: Prevent accidental swipe-to-kill in App Switcher (proven on iOS 27.0.1)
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

after(2, () => {
  if (!active) return;
  checkOnce();
  restartWatcher();
});

onPrefs(() => {
  detectedBid = null; // re-evaluate if user edited bundleId
  searchedOnce = false;
  if (!active) return;
  findJinsbBundleID(true);
  checkOnce();
  restartWatcher();
});

onSwitch(on => {
  active = !!on;
  if (!active) {
    if (stopTimer) { stopTimer(); stopTimer = null; }
    releaseAssertion();
    log("jinsb 后台保活已暂停");
  } else {
    checkOnce();
    restartWatcher();
    log("jinsb 后台保活已恢复");
  }
});
