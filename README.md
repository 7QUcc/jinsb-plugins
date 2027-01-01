# ChenLab

专为 iOS 27（iPhone 14 Pro 等全面屏机型实测适配）打造的 [jinsb](https://github.com/34306/jinsb) 精品独立插件源。

## 添加源地址

在手机上打开 **jinsb → Sources（源）→ 添加源**，填入以下地址即可：

```text
https://7qucc.github.io/jinsb-plugins/
```

## 包含插件

| 插件名称 | 版本 | 功能简介 |
| --- | --- | --- |
| **ArcWin** (`com.xiaochen.flymewindow`) | 1.4.4 | 魅族风 4+1 扇形小窗菜单 + 横屏游戏全穿透与小窗/气泡自动转正 + 左/右/底/双底角 120Hz 全边框缩放拉大全屏 + 关窗静音防偷电 + 锁屏自动清理 |
| **Velvet** (`com.xiaochen.classicanims`) | 1.2.2 | 还原 iOS 16–18 优雅轻快打开与舒缓关闭（独立双滑块）+ App 与小组件连续打断不吞点击 + 经典壁纸缩放（1.20×）与桌面景深；零后台耗电、实时生效 |
| **EdgeBack** (`com.xiaochen.edgeback`) | 1.0.0 | 全局右边缘左滑返回：单手右边缘轻划松手即可返回上一页，无弹窗无震动打扰；自动避开桌面、锁屏、键盘与右下角 ArcWin 小窗，横屏默认暂停防打游戏误触，零后台轮询省电 |
| **StayCore** (`com.xiaochen.jinsbkeepalive`) | 1.1.1 | 防多任务卡片上滑误杀（零耗电全程生效）+ 亮屏防冻结保活 + 锁屏自动释放锁让手机深度休眠 + 解锁自动恢复 |
| **EcoSleep** (`com.xiaochen.smartpowersaver`) | 1.0.1 | 锁屏自动开系统低电量模式降频省电、解锁恢复全速；支持低电量自动开启与充电自动关闭，不干扰手动低电量模式 |

## 后续新增/更新插件

1. 在 `src/tweaks/<插件名>/` 中编辑 `package.json`、`tweak.js` 和 `icon.png`。
2. 运行打包脚本重新生成 `docs/`：
   ```bash
   python tools/make_source.py src -o docs
   ```
3. 提交并推送到 GitHub `main` 分支，等待约 30 秒后在 jinsb 里刷新源即可更新。
