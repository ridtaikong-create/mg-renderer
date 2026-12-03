# P0 技术验证

该目录是独立执行实验，验证 Remotion 视频输出、SVG/Lottie 绝对帧控制、双骨 IK 与手掌锚点、中文字体/安全区及确定性。正式导演协议、通用 SceneGraph、完整拿取/放置和其他阶段系统按实施计划推进。

## 复现

已验证环境为 Node 24.22.3、npm 11.19.1、Chromium 156、FFmpeg 7.1.5。依赖由 package-lock.json 固定。需要本机 Chromium 和 ffprobe/FFmpeg，浏览器路径可通过 `P0_BROWSER` 配置。

在仓库根目录执行。

```sh
npm ci --cache .cache/npm --no-audit --no-fund
npm run typecheck
npm run p0:validate
npm run p0:render
npm run p0:verify
```

输出位于 `artifacts/p0/`。render 每次清理自己拥有的 landscape/portrait 输出目录；verify 核对当前视频、抽帧和锁定输入，并生成 report.json。失败命令保留非零退出码。

两份人工 JSON 夹具在 `fixtures/`。横屏为 1280×720，竖屏为 1080×1920，均为 30fps、120 帧、4 秒。两种画幅分别设置相机缩放、字幕字号和安全区。安全区参数用于本次测试，可由后续项目配置调整。

## 实验版资产协议

- `schemas/asset-manifest.schema.json` 为 draft 2020-12 机器可读 Schema。
- `schemas/asset-lock.schema.json` 固定 manifest 和实际文件哈希。
- `public/test-art` 为可独立复制的测试资产包，包含人物 SVG、Lottie JSON、动作兼容元数据、中文字体子集和许可。
- `p0/validate.ts` 校验结构、文件与锁的完整性、骨骼环、图层/锚点/视图引用及动作 rig/version 兼容性。

格式版本为 `0.1.0-p0.1`，状态为 experimental，P1 冻结给 mg-assets 的首个兼容版本。当前资产仅声明 front 视图，标记为 technical-fixture。art-approved 必须具备四个视图和审阅证据。正式角色需要设定图与实际美术审阅，Schema 字段本身不能形成美术签核。

测试角色与 Lottie 形状由本项目原创，图形按 CC0-1.0 提供。中文字体是系统 Noto Sans CJK SC 的静态子集，保留的字体许可见资产包 FONT-LICENSE.txt。运行时从包中加载该字体，不依赖系统字体回退。再生成字体子集可使用 fontTools 从 Noto CJK Regular TTC 的 SC face 提取本文和夹具所用字符，更新 manifest 及资源锁哈希。

## 测试范围与后续门槛

纯求值覆盖两种画幅各 120 帧，比较乱序和倒序结果。实际画面核对 SVG 与 Lottie 的已知坐标、手机裁切和可见握持锚点，并比较同帧并发渲染的无损像素。实际 MP4 使用 ffprobe 检查，再解码抽帧与预期 PNG 对照。

试验中的双骨 IK 由明确目标驱动，手机握持锚点跟随手腕。该数据覆盖手持接触，完整拿起/放下及坐姿按 P3 验收。字幕为本实验的屏幕空间绘制，完整音频/字幕导出接口在 P2 交付。

P1–P2 将使用可访问的 mg-assets GitHub 仓库及固定 commit 完成独立安装和真实视频消费测试。当前仓库查询返回 404，不能据此认定仓库已创建或授权完成。
