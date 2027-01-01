# 项目笔记（jinsb-plugins）

## 基本信息
- 本地路径：`d:\1\dylib`
- GitHub 仓库：`https://github.com/7QUcc/jinsb-plugins`
- 插件源地址（GitHub Pages）：`https://7qucc.github.io/jinsb-plugins/`
- 目标设备与系统：iPhone 14 Pro / iOS 27.0.1（jinsb 独立脚本插件源）

## 变更记录

### 2027-01-01 初始化插件源并发布首批 3 款插件
- **小晨的需求与选择**：
  - 选择独立插件源方式（不重编 jinsb 本体），新建 GitHub 仓库作为后续插件发布源。
  - 确定 3 款首发插件：
    1. **魅族自由小窗 (`com.xiaochen.flymewindow`)**：默认模式 A（右下角往左上斜划呼出应用面板，带「当前小窗 / 上下分屏 / 贴边还原 / 全关」快捷按钮，配合 jinsb 自带 MilkyWay 实现真小窗、贴边迷你气泡、真全屏与上下分屏）。
    2. **jinsb 后台保活 (`com.xiaochen.jinsbkeepalive`)**：三重保活（防卡片上滑误杀 + RBSAssertion 防冻结锁 + 掉线静默拉起）。
    3. **智能低电量省电 (`com.xiaochen.smartpowersaver`)**：锁屏延迟自动开低电量模式、解锁自动恢复、低电量自动开与充电自动关。
- **关键技术核实与踩坑预防**：
  - `Powercuff` 需注入 `thermalmonitord` 守护进程，jinsb 独立插件只能跑在 SpringBoard 或用户 App 内，因此省电方案采用 SpringBoard 原生 `_PMLowPowerMode`（兼容 `_CDBatterySaver`）智能切换低电量模式。
  - `FlymeWindow` 借力 jinsb 已在 iOS 27 跑通的 `MilkyWay`（通过 `SBSApplicationShortcutItem` `com.milkyway.reborn.openwindow` 唤起 `mw_openInWindow`），手势采用 `_UISystemGestureManager` + `UIPanGestureRecognizer` 精确判定右下角斜划，不挡底部按钮；贴边气泡采用独立 54×54 `UIWindow` 避免手势穿透风险；对 `MWWindowView` 的 hook 带懒加载重试，避免加载顺序问题。
  - `JinsbKeepAlive` 复用 iOS 27.0.1 已验证的 `SBDeviceApplicationSceneHandle.prefersKillingInSwitcherDisabled` 与 `RBSAssertion`，并带 60 秒拉起冷却。
- **验证方式**：
  - `tools/make_source.py` 打包通过，`node --check` 语法检查通过，本地模拟沙盒 Dry-Run 全流程无报错，线上 GitHub Pages `repo.json` 校验可访问。

### 2027-01-02 经典 iOS 18 动画 v1.2.1 修复部分小组件打开动画发怪
- **小晨的反馈**：大部分效果很好，但部分小组件打开时的动画有一点点怪。
- **根因定位**（核对 `SBFluidSwitcherAnimationSettings.m` 第 968–974 行）：
  - v1.1.0/v1.2.0 误将 `homeScreenCenterZoomInitialScale` 设成了 iPad 专用值 `0.86`（iPhone 原厂应为 `0.50`），导致走居中缩放通道打开的小组件和搜索入口突然从 86% 闪出显得很怪；
  - 此外 v1.2.0 给中/大组件缩放加了额外 `retargetImpulse` 并强改了 `allowIconZoomFromMedium/LargeWidgets` 布尔值，以及 `extraCloseSprings` 过宽匹配了 `widget+zoom`。
- **修复**：彻底移除对 `homeScreenCenterZoomInitialScale` 和 `allowIconZoomFrom*Widgets` 的改动保留 iPhone 原厂 0.50 居中展开；`centerZoomSettings` 改为干净无冲击的临界阻尼（`d=1.0, r=0.38, ri=0`）；中/大组件 Scale 遵循原厂 `ri=0` 并收窄自动发现过滤条件。

### 2027-01-02 经典 iOS 18 动画 v1.2.0 修复关闭过快 & 专项优化 App/小组件打断动画
- **小晨的反馈**：v1.1.0 关闭动画变得特别快、整体不如 v1.0.1 顺滑，希望保留略快优雅的打开节奏，并专项优化 App 打断动画和小组件打断动画。
- **原因与优化**（对照 iOS 18.2 `SBFluidSwitcherAnimationSettings.m` 与 `SBGestureInitiatedIconZoomAnimationAttributesSwitcherModifier.m`）：
  1. **关闭不再「一巴掌拍回去」**：v1.1.0 把底排关闭弹簧压低到 `0.355`，叠加系统快滑倍速系数 `zoomDownVelocityYLayoutResponseMultiplier = 0.7` 后低至 `0.248s` 导致关闭极快。v1.2.0 将关闭弹簧回调回 1.0.1 广受好评的优雅曲线（上排 `0.445/0.515/0.560`、底排 `0.415/0.545/0.560`），并柔化快滑倍速至 `0.82`；打开保持比 1.0.1 略轻快（`0.415/0.375`），同时拆分为独立的「打开舒缓度」「关闭舒缓度」双滑块。
  2. **专项优化连续打断与小组件打断**：将关闭变形期的防误触锁死延迟 `disableTapDuringMorphFromInAppViewTransitionDelay`（原厂 `0.25s`）和 `disallowAcceleratedHomeButtonPressTransitionPercentage` 归零，杜绝快速连续切换吞点击；全面补足全链路 `retargetImpulse`（开/关/大中小组件/弧线切应用/圆角/壁纸/桌面），并为小/中/大三种小组件独立调校返回弹簧与柔和过冲（`0.90/0.84/0.08s`），彻底消除小组件中途打断卡顿或塌缩感。

### 2027-01-02 经典 iOS 18 动画 v1.1.0 精调优化版（更轻快顺手 + 细节完善）
- **小晨的反馈**：表示效果非常完美，希望能再优化一下并把速度稍微调快一点点。
- **改动**：
  - 默认预设「iOS 16-18 经典优雅」再轻快约 8%（打开中心行 `0.44 -> 0.405`、边缘行 `0.40 -> 0.365`，壁纸/桌面缩放同步提速保持节奏严丝合缝），并将舒缓度滑块范围拓宽到 `0.60–1.50`；
  - 细化上排图标与下排/Dock 图标关闭返回时的差异化弧线弹簧（还原 iOS 18 原厂上下排视觉等速手感）；
  - 补全底部横划切软件的经典纵深（`dosidoScale=0.80`）与 Spotlight/App 资源库居中缩放（`homeScreenCenterZoomInitialScale=0.86`），并增加零开销的 `setDefaultValues` 防重置守卫（防止系统偶尔重置默认参数导致失效）。

### 2027-01-02 经典 iOS 18 动画 v1.0.1 精简设置项标题 & 微调默认节奏略轻快
- **小晨的反馈**：实测效果非常完美，但「动画舒缓度」等设置项标题太长把右侧数值挤没了，且默认动画节奏略慢了一点点。
- **改动**：精简所有滑块与开关标题（如「动画舒缓度」「壁纸缩放幅度」），详细说明移到底部注释栏确保右侧数值清晰可见；默认预设「iOS 16-18 经典优雅」整体加快约 8%（打开中心行 `0.48 -> 0.44`、边缘行 `0.44 -> 0.40`），更利落优雅。

### 2027-01-02 新增插件：经典 iOS 18 动画 (`com.xiaochen.classicanims` v1.0.0)
- **小晨的需求与选择**：反馈 iOS 26/27 打开 App 动画「傻快傻快不够优雅」、且经典的「壁纸缩放」没了，希望改回 iOS 16–18 优雅手感，并顺带把关闭/多任务/文件夹等其它桌面动画一并优化。
- **实现方案**（参考真实 iOS 18.2 `SBFluidSwitcherAnimationSettings.m`、`SBHIconAnimationRootSettings.m` 以及 iOS 27 `BounceIt` 实测属性名）：
  - 采用**零 hook、零定时器、零耗电**的原生 `PTSettings` 直改架构：通过 `SBAppSwitcherDomain.rootSettings().animationSettings()` 与 `SBHHomeScreenDomain.rootSettings().iconAnimationSettings()` 实时修改弹簧与景深参数，并从全新 `initWithDefaultValues()` 备份 iOS 27 原厂值以便关闭开关时 100% 干净还原；
  - 重点覆盖 iOS 26/27 新增的 `genieFullScreenCenterRowZoomUpSettings` / `genieFullScreenEdgeRowZoomUpSettings` 及传统 `homeGesture*ZoomUpSettings`（附带 `archiveDictionary` 自动发现未知新弹簧），恢复 iOS 18 原厂壁纸缩放 `wallpaperScaleInApplication = 1.20`、`wallpaperScaleInSwitcher = 1.10`、`homeScreenScaleInApplication = 0.88`、`wallpaperScaleSettings`（`response=0.75, dampingRatio=1.30`）与 `maxAppLaunchWallpaperScale`；
  - 提供 4 套预设（`iOS 16-18 经典优雅` / `iOS 16 极致舒缓` / `iOS 18 原厂参数` / `柔和微弹经典`）、舒缓度滑块、壁纸缩放幅度滑块与全面还原开关，修改即刻生效无需重新注入。

### 2027-01-02 魅族自由小窗 v1.4.3 修复关闭抖音等视频小窗后后台持续发声与偷跑电
- **小晨的反馈**：横屏小窗已经正常转正，但发现抖音小窗点关闭后还一直在后台播放声音。
- **根因定位**（核对 `34306/jinsb/tweak_sources/MilkyWay/Tweak.x` 与 `MWWindowView.m`）：
  - 原版 MilkyWay 打开小窗时会把 `bundleID` 加入 `MWBackgrounderManager.foregroundBundleIDs`（`Tweak.x:153`），但关闭小窗 `MWWindowView.closeButtonAction:`（`MWWindowView.m:544`）只移除了 `sceneID`，**漏掉了移除 `bundleID`**；
  - 导致关闭时调用 `sleepScene` 发出的 `foreground=NO` 被 MilkyWay 自己的 `FBScene updateSettings:` hook 立刻强行篡改回 `foreground=YES`，所有关掉的小窗 App（抖音/B站/微信/QQ 等）实际上一直处于伪前台状态，既不停播声音又持续耗电。
- **修复**：
  - 懒挂载 `FBScene updateSettings:withTransitionContext:completion:` 与 `FBSMutableSceneSettings setForeground:` 精准守卫：仅针对「曾经开过小窗、且当前已关闭小窗（非贴边气泡、非切真全屏）」的 App 在进入后台时放行 `foreground=NO`，阻止 MilkyWay 漏清理的列表把它们再劫持回前台；
  - 在 `MWWindowView.closeButtonAction:` 中包裹放行并在 0.1s / 0.5s 后二次复核确保场景已切入后台休眠，同时保留切「真全屏」和正常点击桌面图标切前台不受影响。

### 2027-01-02 魅族自由小窗 v1.4.2 修复打游戏横屏切出小窗仍是竖着的问题
- **小晨的反馈**：横屏打游戏时划出的扇形菜单已经正常横屏，但点开的小窗本身还是竖着的（没跟着横屏转正）。
- **根因定位**（核对 `34306/jinsb/tweak_sources/MilkyWay/MWPassthroughWindow.m` 与 `MWKeyboard.m`）：
  - 直板 iPhone 上 MilkyWay 的小窗容器 `MWPassthroughWindow` 启动时停留在竖屏 0°，且只监听 `UIDeviceOrientationDidChangeNotification`，既不会在创建时按当前游戏方向旋转，也会在开启竖屏锁定或平放/斜拿手机时保持竖屏，甚至在手机微倾时把横屏小窗强制掰回竖屏；
  - 此外 `MWKeyboard.m` 会把小窗的 `FBSceneHandle` 也加入 `_externalForegroundApplicationSceneHandles`，需要过滤掉小窗自身的句柄以精准识别底层游戏/桌面方向。
- **修复**：
  - 新增 `syncMWHostOrientation()`：在打开小窗、装饰小窗、恢复气泡与亮屏方向巡检时，直接按底层前台游戏的实时方向旋转 `MWPassthroughWindow`（精确 `0/±90/180°`），并 hook `MWPassthroughWindow.deviceOrientationDidChange:` 拦截原版盲目掰回竖屏的行为；
  - `orientation()` 过滤已打开小窗的 scene 句柄，退出横屏游戏回桌面时自动转正回竖屏并把小窗安全回弹进屏幕内；
  - 同步修正横屏下的小窗安全区边距与居中尺寸（约 `162×361pt` 居中直立不遮挡游戏左右摇杆/技能键），以及贴边迷你气泡图标的横屏旋转。

### 2027-01-02 魅族自由小窗 v1.4.1 彻底修复调用 `setBorderColor:` 导致 SpringBoard 崩溃
- **小晨的反馈**：上传 jinsb 报错弹窗截图「SpringBoard 崩溃了：崩溃发生在“魅族自由小窗”调用“setBorderColor:”时」。
- **根因定位**（核对 `34306/jinsb/jinsb/resident.js`）：
  - `resident.js` 里 `rgba(...).CGColor()` 返回的是**未 retain 的原始 C 指针 (`^{CGColor=}`)**，且临时 `UIColor` 未被持久变量持有；小晨机子上同时开了 30+ 个插件共用同一个 SpringBoard JSC 虚拟机，GC 回收频繁，临时 `UIColor` 释放后其内部 `CGColorRef` 立即悬空，随后传给 `CALayer.setBorderColor:` 触发悬空指针崩溃（v1.4.0 新增全边框高频亮蓝反馈与边角指示条让触发率大幅升高）。
- **彻底修复**：**全文件彻底清零所有 `setBorderColor:` 和 `.CGColor()` 调用**（经审计和 Node VM 强断言验证调用次数为 0），所有边框、扇形图标蓝圈选中态、小窗缩放/全屏蓝光边框、运行中小绿点白边、引导小细条深浅双色描边全部改用纯 ObjC `UIView` + `UIColor` 渲染，从根源杜绝悬空指针崩溃。

### 2027-01-02 魅族自由小窗 v1.4.0 升级全边框（左/右/底/双底角）120Hz 自由缩放
- **小晨的反馈**：只靠两个底角调大小太难按准，希望拖动边框都可以调大小。
- **改动**：在小窗左边框（14pt）、右边框（14pt）、整条底边框（16pt，居中加优雅底条指示）以及扩大后的双底角（38×38pt）全线挂载 120Hz 纯 GPU 缩放手势；左/右/底/角分别按最符合直觉的对侧或顶部中心锚定，拖动时整圈边框柔和亮蓝反馈，拉大超过 86% 松手同样自动变真全屏。

### 2027-01-02 魅族自由小窗 v1.3.4 解决横屏已转向但划了没反应
- **原因定位**：
  1. 边缘小细条 `hintWin`（位于游戏上方 level 1099）之前只挂了轻点 `UITapGestureRecognizer`，没有挂滑动 `UIPanGestureRecognizer`，直接从横屏小细条往里划时触摸被小细条吃掉导致没反应；
  2. 全屏横屏游戏开启边缘防误触后，系统手势可能被拦截，且 120Hz 屏上 `UIPanGestureRecognizer` 首帧 `velocityInView_` 有时为 `[0, 0]` 导致方向判定被拒。
- **修复**：给 `hintWin` 直接挂载完整魅族 `fw_hintPan:` 滑动选应用手势（100% 穿透所有全屏游戏防误触！横屏触控热区扩大到 20×64pt）；系统手势改用 `translationInView_` + `velocityInView_` 双判，并放宽横屏向内水平/斜滑容差。

### 2027-01-01 魅族自由小窗 v1.3.3 修复置顶模糊匹配误顶 QQ邮箱/微信输入法 + 4+1 扇形
- **原因**：旧版置顶使用 `includes` 模糊匹配且不限制一对一占位，导致 `微信` 匹配到「微信输入法/微信读书」，`QQ` 匹配到「QQ邮箱/QQ音乐」并全部顶到最前。
- **修复**：
  - 改为严格**一对一精准占位**（优先完全同名 → 内置官方包名别名表 → 精确包名 → 最短前缀回退），每个词最多只绑定 1 个正牌本体 App；
  - 默认置顶按小晨要求改为 `微信,QQ,抖音,哔哩哔哩`；
  - 当置顶 ≤4 个时自动启用清爽的 **4+1 扇形**（外圈 4 个正牌常用 + 内圈居中 1 个「更多」），填满 5 个及以上时自动切回 5+1。

### 2027-01-01 魅族自由小窗 v1.3.2 彻底攻克横屏游戏划不出的 4 个根因
- **根因定位**：
  1. iOS 27 的前台应用句柄存放在私有 ivar `_externalForegroundApplicationSceneHandles`（需通过 KVC `valueForKey_` 读取），且 v1.3.1 误删了 `UIDevice.beginGeneratingDeviceOrientationNotifications()` 导致 `UIDevice.orientation` 恒为 0；
  2. `g.velocityInView_(v)` 未通过 `convertPoint:toCoordinateSpace:` 转到 `fixedCoordinateSpace`，若系统手势宿主视图本身已旋转则速度向量会错转 90° 导致方向判定 100% 拒绝；
  3. 缺少 `gestureRecognizer:shouldRecognizeSimultaneouslyWithGestureRecognizer:` 返回 `true`，全屏横屏游戏开启 Edge Deferring 时系统边缘保护手势会吞掉边角斜划；
  4. 引导小细条缺少亮屏自动同步旋转，导致进横屏游戏后小细条仍停在竖屏位置。
- **修复内容**：补齐 KVC ivar + `FBSceneManager` + `UIDevice`（带防平放记忆）四重方向识别；用两点坐标映射精准计算 `fixedVel`；允许与系统边缘手势同时识别并适当放宽横屏速度/角度阈值；增加仅在亮屏且开启引导条时运行的 3.5s 轻量方向同步（锁屏立刻停止）。

### 2027-01-01 魅族自由小窗 v1.3.1 修复注入期崩溃重启
- **原因排查**：v1.3.0 在注入启动阶段新增了 `FBSDisplayLayoutMonitor` 客户端调用、`SpringBoard` 核心方向切换 hook、`NSNotificationCenter` 向动态脚本类发通知、以及启动期全量扫描已安装应用，这些均存在触发 SpringBoard 崩溃重启的风险。
- **修复**：全部移除以上 4 项启动期高风险调用；注入期仅挂载角落手势与轻量引导条（0 场景查询、0 全量扫描、0 通知监听）；横屏方向改在手指触碰四角时按需读取已验证的 `SBSceneManagerCoordinator` / `UIDevice`，应用列表在首次划出时才缓存。

### 2027-01-01 魅族自由小窗 v1.3.0 极速丝滑版 + 彻底修复横屏游戏旋转 + 下移右下角位置
- **小晨的反馈**：
  - 引导位置和扇形不够贴最右下角，希望往下移一点；
  - 用着有点卡卡的；
  - 横屏打游戏时仍未跟着旋转、划不到。
- **彻底根治**：
  1. **下移更贴底角**：引导条默认距底 68pt（可滑块自由调 36–180pt），扇形圆心沉进最底角、半径收紧至 168/100pt 更顺单手拇指。
  2. **根治卡顿 4 件套**：
     - 取消小窗顶栏、贴边气泡、扇形底盘的实时 `UIVisualEffectView` 离屏高斯模糊，改轻量深浅自适应半透明材质；
     - 顶栏拖动改为 SpringBoard 本地 `fw_localPan:`（不再每帧跨进程往返 jinsb）；
     - 底角缩放改为纯 GPU `transform` 120Hz 实时预览，松手一次性 `setFrame_ + layoutSubviews()`（彻底消除拖动中每秒 120 次跨进程和磁盘 plist 读取）；
     - 应用列表缓存 5 分钟 + 启动预热前 5 个扇形图标 + 扇形拖动使用缓存 `fanOrient`（0 延迟弹出、0 滑动查询）。
  3. **横屏游戏方向彻底修通**：改用 iOS 27 实测有效的 `SBSceneManagerCoordinator.mainDisplaySceneManager().externalForegroundApplicationSceneHandles()` + `FBSDisplayLayoutMonitor` + `UIDevice`（不依赖可能为空的 `_accessibilityFrontMostApplication`），横屏自动加宽底角热区至 108pt，且增加 SpringBoard 方向变化 hook + 方向诊断日志。

### 2027-01-01 低功耗专项优化：魅族自由小窗 v1.2.2 + jinsb 后台保活 v1.1.0
- **小晨的反馈与拍板**：
  - 反馈开启插件后掉电加快，拍板专门优化「魅族自由小窗」和「jinsb 后台保活」（不动智能低电量省电）。
- **改动内容**：
  - **魅族自由小窗 v1.2.2**：彻底移除全部 `every()` 后台轮询（0 周期定时器）；在 `gestureRecognizerShouldBegin:` 前置 O(1) 四角坐标预判，屏幕中间打游戏/滚动零 `FBScene` 查询；引导条改纯事件监听旋转并在锁屏隐藏；新增「锁屏超时自动关闭闲置小窗/气泡」（默认 3 分钟）防止忘关小窗后台偷跑电。
  - **jinsb 后台保活 v1.1.0**：新增「锁屏自动休眠省电」（默认开），锁屏 5 秒后自动停止巡检并释放 `RBSAssertion` 防冻结锁让芯片深度休眠，解锁亮屏自动恢复；亮屏默认巡检拉长至 45 秒；防卡片划杀继续零耗电全程生效。

### 2027-01-01 魅族自由小窗 v1.2.1 修复横屏游戏方向自适应与防误拉通知栏
- **原因定位**：直板 iPhone 14 Pro 上横屏打游戏时，SpringBoard 的 `activeInterfaceOrientation` 仍保持竖屏 `1`，导致右下角触发区和边缘引导条仍留在横屏右上角（紧挨系统下拉通知栏/控制中心）。
- **修复内容**：
  - 优先读取当前前台游戏实时 `FBScene` 的 `clientSettings().interfaceOrientation()`（正确处理 `NSSet.allObjects()`，即使开了竖屏锁定也能 100% 识别横屏游戏方向），辅以 `UIDevice` 方向兜底；
  - 新增 1.2s 轻量方向监听，横竖屏切换时自动旋转引导小细条到真实横屏右下角；
  - 横屏适配：扇形紧凑缩放 0.86x、更多应用自动切 6 列宽宫格、横屏游戏里弹出的竖屏聊天小窗按短边合理 sizing 不超出屏幕高度。

### 2027-01-01 魅族自由小窗 v1.2.0 小窗外观全面重制 + 底角缩放 + 120Hz 弹簧动画
- **小晨的反馈与拍板**：
  - 彻底重制丑陋的原版小窗：隐藏左上角 3 个无图标裸圆点和反人类右上角缩放点；
  - 3 个清晰矢量图标全部放右上角（贴边气泡 / 真全屏 / 关闭 ×），左上放精致迷你 App 图标，居中放胶囊拖动手柄；
  - 改为左下角/右下角等比拽拉缩放，拉大超过 88% 屏宽时高亮蓝边 + 震动提示，松手自动展开成真全屏；
  - 全套动作补齐 120Hz `CASpringAnimation` / `CABasicAnimation` 弹簧动效（打开、关闭、贴边气泡收放、越界防卡灵动岛回弹、扇形与宫格展开）。

### 2027-01-01 魅族自由小窗 v1.1.0 重构为正宗魅族扇形选应用 + 四列宫格
- **小晨的要求与拍板**：
  - 改为正宗魅族 Flyme 右下角扇形小窗菜单，选方案 A（按住滑到图标松手即开 + 轻划停留可点选），去掉「当前 App 变小窗」。
- **改动内容**：
  - **双圈扇形菜单**：右下角（或左下角）1/4 圆弧磨砂玻璃扇形盘，外圈 4 个常用 App + 内圈第 5 个常用 App +「更多」，图标大尺寸 54pt 互不重叠；支持放射角度磁吸选中（放大 + 蓝光圈 + 轻震动 + 顶部悬浮应用名胶囊）。
  - **四列高清图标宫格**：滑向/点选「更多」展开 4 列高清应用图标宫格（运行中带小绿点），顶部保留精简「上下分屏 / 全关」按钮。

### 2027-01-01 魅族自由小窗 v1.0.1 修复点击应用无响应
- **原因定位**：
  1. `MWWindowView` 在 MilkyWay 第一次打开小窗前尚未在 SpringBoard 里延迟创建，`hasMilkyWay()` 误判拦截了首次打开请求。
  2. iOS 17–27 上 MilkyWay hook 的是 `SBHIconViewApplicationShortcutsContextMenuProvider` 的实例方法 `-shouldActivateApplicationShortcutItem:atIndex:forIconView:`，旧版只调了类方法 `+activateShortcut:withBundleIdentifier:forIconView:` 导致空跑。
- **修复内容**：移除首次打开前的 `MWWindowView` 强拦截，优先调用 iOS 27 实测实例方法 `shouldActivateApplicationShortcutItem:atIndex:forIconView:` 唤起 MilkyWay，并在首窗打开后延迟补挂圆角美化与贴边气泡 hook。
