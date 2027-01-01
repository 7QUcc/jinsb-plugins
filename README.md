# 小晨的 jinsb 插件源

专为 iOS 27（iPhone 14 Pro 等全面屏机型实测适配）打造的 [jinsb](https://github.com/34306/jinsb) 独立插件源。

## 添加源地址

在手机上打开 **jinsb → Sources（源）→ 添加源**，填入以下地址即可：

```text
https://7qucc.github.io/jinsb-plugins/
```

## 包含插件

| 插件名称 | 版本 | 功能简介 |
| --- | --- | --- |
| **魅族自由小窗** (`FlymeWindow`) | 1.3.0 | 极速丝滑低功耗版：贴合右下角魅族双圈扇形 + 4/6 列图标宫格 + 本地 120Hz 小窗拖移与纯 GPU 底角缩放拉大全屏 + 零模糊卡顿 + 横屏游戏自动转向 + 锁屏自动清理闲置小窗 |
| **jinsb 后台保活** (`JinsbKeepAlive`) | 1.1.0 | 锁屏自动休眠省电版：防多任务卡片上滑误杀（零耗电全程生效）+ 亮屏防冻结保活 + 锁屏自动释放锁让手机深度休眠 + 解锁自动恢复 |
| **智能低电量省电** (`SmartPowerSaver`) | 1.0.0 | 锁屏自动开系统低电量模式降频省电、解锁恢复全速；支持低电量自动开启与充电自动关闭，不干扰手动低电量模式 |

## 后续新增/更新插件

1. 在 `src/tweaks/<插件名>/` 中编辑 `package.json`、`tweak.js` 和 `icon.png`。
2. 运行打包脚本重新生成 `docs/`：
   ```bash
   python tools/make_source.py src -o docs
   ```
3. 提交并推送到 GitHub `main` 分支，等待约 30 秒后在 jinsb 里刷新源即可更新。
