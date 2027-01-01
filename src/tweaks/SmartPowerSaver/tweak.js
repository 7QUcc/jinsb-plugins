// SmartPowerSaver (智能低电量省电) - runs resident inside SpringBoard
// Controls iOS native Low Power Mode via _PMLowPowerMode (iOS 16-27) with _CDBatterySaver fallback:
//  - Auto-enable on screen lock (with configurable delay), auto-restore on unlock if enabled by this tweak.
//  - Auto-enable below battery threshold, auto-disable while charging.
//  - Respects user's manual Low Power Mode state.

let active = true;
let autoEnabledByLock = false;
let autoEnabledByBattery = false;
let lockSeq = 0;
let stopBatteryTimer = null;

const safe = (where, fn) => { try { return fn(); } catch (e) { log(where + ": " + e); return null; } };
const boolPref = (k, d) => { const v = pref(k); return v === null || v === undefined ? d : !!v; };
const numPref = (k, d) => { const n = Number(pref(k)); return Number.isFinite(n) ? n : d; };

// ---------------- Native Low Power Mode Bridge ----------------
function pmController() {
  const pm = cls("_PMLowPowerMode");
  if (pm && pm.respondsToSelector_("sharedInstance")) {
    const inst = pm.sharedInstance();
    if (inst) return { kind: "pm", obj: inst };
  }
  const cd = cls("_CDBatterySaver");
  if (cd && cd.respondsToSelector_("batterySaver")) {
    const inst = cd.batterySaver();
    if (inst) return { kind: "cd", obj: inst };
  }
  return null;
}

function getLowPowerMode() {
  return safe("getLPM", () => {
    const c = pmController();
    if (!c) return false;
    return Number(c.obj.getPowerMode()) === 1;
  }) === true;
}

function setLowPowerMode(on, reason) {
  const target = on ? 1 : 0;
  const cur = getLowPowerMode();
  if (cur === !!on) return true;
  return safe("setLPM", () => {
    const c = pmController();
    if (!c) { log("未找到系统低电量控制接口"); return false; }
    if (c.kind === "pm") {
      if (c.obj.respondsToSelector_("setPowerMode:fromSource:")) {
        c.obj.setPowerMode_fromSource_(target, "SpringBoard");
      } else {
        c.obj.setPowerMode_(target);
      }
    } else {
      c.obj.setMode_(target);
    }
    log((on ? "已开启" : "已关闭") + "系统低电量模式（" + reason + "）");
    return true;
  }) === true;
}

// ---------------- Battery & Lock State ----------------
function batteryInfo() {
  return safe("battery", () => {
    const dev = cls("UIDevice").currentDevice();
    if (!dev) return { level: -1, charging: false };
    if (!dev.isBatteryMonitoringEnabled()) dev.setBatteryMonitoringEnabled_(true);
    const lv = Number(dev.batteryLevel());
    const st = Number(dev.batteryState()); // 2 = charging, 3 = full
    return {
      level: lv >= 0 ? Math.round(lv * 100) : -1,
      charging: st === 2 || st === 3
    };
  }) || { level: -1, charging: false };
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

// ---------------- Policy Evaluation ----------------
function evaluateBatteryPolicy() {
  if (!active) return;
  const { level, charging } = batteryInfo();

  if (boolPref("alwaysOn", false)) {
    if (!getLowPowerMode()) {
      autoEnabledByBattery = true;
      setLowPowerMode(true, "强制长续航模式");
    }
    return;
  }

  if (charging && boolPref("disableOnCharge", true)) {
    if (getLowPowerMode()) {
      autoEnabledByLock = false;
      autoEnabledByBattery = false;
      setLowPowerMode(false, "正在充电");
    }
    return;
  }

  if (boolPref("lowBatteryEnable", true) && level > 0) {
    const threshold = numPref("lowBatteryThreshold", 30);
    if (level <= threshold) {
      if (!getLowPowerMode()) {
        autoEnabledByBattery = true;
        setLowPowerMode(true, "电量 " + level + "% <= " + threshold + "%");
      }
    } else if (autoEnabledByBattery && !isScreenLocked()) {
      autoEnabledByBattery = false;
      setLowPowerMode(false, "电量已回升至 " + level + "%");
    }
  }
}

function handleLockStateChange() {
  if (!active) return;
  const locked = isScreenLocked();
  const mySeq = ++lockSeq;

  if (locked) {
    if (!boolPref("lockEnable", true)) return;
    const { charging } = batteryInfo();
    if (charging && boolPref("disableOnCharge", true)) return;

    const delay = Math.max(0, numPref("lockDelay", 5));
    const applyLock = () => {
      if (!active || mySeq !== lockSeq || !isScreenLocked()) return;
      const b = batteryInfo();
      if (b.charging && boolPref("disableOnCharge", true)) return;
      if (!getLowPowerMode()) {
        if (setLowPowerMode(true, "锁屏自动省电")) {
          autoEnabledByLock = true;
        }
      }
    };
    if (delay > 0) after(delay, applyLock);
    else applyLock();
  } else {
    // Unlocked
    if (!boolPref("unlockRestore", true)) return;
    if (boolPref("alwaysOn", false)) return;
    if (autoEnabledByLock) {
      autoEnabledByLock = false;
      const { level } = batteryInfo();
      const threshold = numPref("lowBatteryThreshold", 30);
      const stillLow = boolPref("lowBatteryEnable", true) && level > 0 && level <= threshold;
      if (!stillLow) {
        setLowPowerMode(false, "解锁恢复性能");
      }
    }
  }
}

// Listen to iOS native lock/unlock Darwin notification (zero-overhead!)
if (typeof onPost === "function") {
  onPost("com.apple.springboard.lockstate", () => {
    after(0.25, handleLockStateChange);
  });
}

// Fallback lightweight lock check + battery check every 30s
let lastLocked = false;
function startTimers() {
  if (stopBatteryTimer) { stopBatteryTimer(); stopBatteryTimer = null; }
  lastLocked = isScreenLocked();
  stopBatteryTimer = every(30, () => {
    if (!active) return;
    evaluateBatteryPolicy();
    if (typeof onPost !== "function") {
      const curLocked = isScreenLocked();
      if (curLocked !== lastLocked) {
        lastLocked = curLocked;
        handleLockStateChange();
      }
    }
  });
}

after(1.5, () => {
  if (!active) return;
  evaluateBatteryPolicy();
  startTimers();
  log("智能低电量省电已启动（当前模式: " + (getLowPowerMode() ? "低电量" : "正常") + "）");
});

onPrefs(() => {
  if (!active) return;
  if (!boolPref("alwaysOn", false) && autoEnabledByBattery) {
    const { level } = batteryInfo();
    const threshold = numPref("lowBatteryThreshold", 30);
    if (level > threshold) {
      autoEnabledByBattery = false;
      setLowPowerMode(false, "设置更新");
    }
  }
  evaluateBatteryPolicy();
});

onSwitch(on => {
  active = !!on;
  if (!active) {
    lockSeq++;
    if (stopBatteryTimer) { stopBatteryTimer(); stopBatteryTimer = null; }
    if (autoEnabledByLock || autoEnabledByBattery) {
      autoEnabledByLock = false;
      autoEnabledByBattery = false;
      setLowPowerMode(false, "插件已关闭");
    }
  } else {
    evaluateBatteryPolicy();
    startTimers();
  }
});
