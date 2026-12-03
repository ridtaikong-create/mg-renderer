# P1 交付与质量报告

P0 完成干净检出复现并收尾后，PR #1、PR #2 依次使用 merge commit 合入 main，原提交和 evidence/p0 保留。P1 从合并后的 main 建立独立分支，提交独立 PR 待审。

## 交付能力

- `compile` 将严格导演 JSON、资产目录编译为不可变执行计划，检查引用、父图、生命周期、属性冲突、视图、动作和绑定依赖。
- `evaluateFrame` 根据绝对帧计算完整对象树、局部/世界变换、Camera、骨骼姿态、状态、绑定和绘制顺序。调用顺序不参与结果。
- SceneGraph 支持任意数量的 group、rect、asset、screen text，布局和父子关系全部来自数据。内部没有人物调度或场景选择分支。
- Camera 支持明确的中心、缩放、旋转及数值轨道。Timeline 支持 linear/step、状态视图事件、版本匹配的资产动作片段。
- 锚点 snap 绑定按区间编译依赖顺序，支持不同 JSON 选择人物握持或道具位于独立表面的关系。
- CLI/SDK 可独立安装，提供 capabilities、validate、inspect、render 和已知旧资产格式转换入口。

这组能力是 P1 的基础执行范围。完整动作混合、自然拿取放置、接触 IK、共享元素转场、音频及完整字幕管线按后续阶段验收。

## 协议与可复制资产

资产格式为 `1.0.0`，机器可读 [manifest Schema](../schemas/assets/v1/manifest.schema.json) 与 [lock Schema](../schemas/assets/v1/lock.schema.json) 已固定。必需字段、人物图层、坐标、骨架、视图、动作兼容及锚点规范见 [资产兼容协议](asset-contract-v1.md)。

[示例包](../examples/asset-pack/manifest.json) 与 [资源锁](../examples/asset-pack.lock.json) 可直接复制，包含新的技术分层角色、front/left/back 视图、手臂动作、道具和固定中文字体。它的 artwork 状态为 technical-fixture。正式人物仍由 mg-assets 交付分层资源并单独审阅。

导演执行格式为 `1.0.0` 的 P1 基础协议，见 [导演 Schema](../schemas/director/v1/project.schema.json)。早期 docs/protocol.md 的草案保留完整引擎规划，当前可执行字段及限制以该 Schema、CLI capabilities 和本报告为准。Schema 与 TypeScript 类型由同一份 TypeBox 定义产生，测试检查发布 Schema 与类型源完全一致。

## 画面与实际视频

| 产物 | 参数与用途 |
| --- | --- |
| [JSON A 视频](../evidence/p1/a.mp4) | 1080×1920、30fps、120 帧。角色从左侧移动、执行抬臂动作，手机绑定手掌锚点 |
| [JSON B 视频](../evidence/p1/b.mp4) | 同一背景，角色位于右侧，使用不同手臂轨道、left→back 视图，手机位于独立表面，Camera 参数也不同 |
| [横屏视频](../evidence/p1/landscape.mp4) | 1280×720、30fps，验证同一执行器接收不同画幅 |
| [mg-assets 插画读取视频](../evidence/p1/illustrated.mp4) | 实际读取外部公园、人物图集及手机，执行来源动作与图层变换 |
| [独立 Git 消费视频](../evidence/p1/consumer.mp4) | 全新目录固定 Git 安装 renderer，重新克隆 mg-assets 后生成，文件字节与上项完全一致 |
| [无资产短场景](../evidence/p1/asset-free-3-frames.mp4) | 1080×1920、30fps、3 帧，仅含父子节点及旋转矩形，验证任意时长和无资产入口 |

主对照的原始人工数据为 [A](../examples/p1/a.json)、[B](../examples/p1/b.json)。这两份可离线使用示例纸张背景。跨仓库验收将相同背景对象明确替换为 mg-assets 的同一个公园资产，转换后的精确输入、资源锁保存在 artifacts/p1-input，并可用 p1/prepare-consumer-fixtures.ts 重建。

[A 抽帧](../evidence/p1/a-frames.png) 与 [B 抽帧](../evidence/p1/b-frames.png) 展示 0、60、90 帧，按从左到右排列。所有屏幕文字使用锁定 OTF 字体，加载后检查真实浏览器文字边界和最大宽度。

## 自动验收结果

[机器质量报告](../evidence/p1/quality-report.json) 记录全部结果。

- 30 项核心及资产测试通过，包含结构 Schema、已发布 Schema 一致性、矩阵、父子 opacity、Camera、生命周期、动作、视图事件、绑定、错误指令、损坏资源及图像实际尺寸。
- A/B 共完成 960 次乱序、倒序及对象声明顺序改变后的帧状态比较。
- 同相机对照中，背景区域变化像素为 0，人物/道具区域变化像素为 127,907，证明不同对象数据实际改变画面。
- left→back 头部区域变化像素为 18,986，状态视图变化具有实际可见效果。
- 两个并发重复抽帧与原始第 60 帧的无损像素完全一致。
- 四段主视频均通过 ffprobe 参数/帧数检查，并将实际视频第 90 帧解码后与独立 PNG 比较，误差低于阈值 4/255。
- 3 帧无资产短场景通过安装后的 CLI 实际输出，默认抽帧与时长均由输入计算。

P1 增加嵌套 Schema 目录后，修复了 P0 哈希枚举把目录当文件读取的兼容问题。P0 validate 与哈希枚举检查通过，原 P0 提交及证据文件保持原样。

## 跨 GitHub 仓库验证

固定 renderer commit 为 `c9c7f7143a4f9561728b537f050eab734a5108a9`，该 commit 包含本轮所有发布运行时代码、协议、示例包与独立消费脚本。后续提交追加验收文档、证据和测试兼容修正，机器报告同时核对实际安装的运行时 JS 哈希。

mg-assets 固定 commit 为 `83d6e63fd5f96545370b49514e70a94ba85a0189`。实际 Git clone、读取、文件哈希与库自带 validate 均通过，后者检查了 8 份 manifest。该 commit 属于 mg-assets 待审 PR #1，保留其未审阅状态。

消费测试使用全新的临时目录和 npm 缓存，执行 `npm install git+https` 固定 renderer commit，重新克隆资产库，经安装后的 CLI 转换、验证和渲染。输入来自安装包中的示例和新检出的资产。执行未读取原工作区的源文件、node_modules 或临时绝对路径。

[消费报告](../evidence/p1/consumer-report.json)、[消费输入](../evidence/p1/consumer-director.json)、[资源锁](../evidence/p1/consumer-assets.lock.json) 和 [npm 锁](../evidence/p1/consumer-package-lock.json) 随 PR 保存。独立消费视频 SHA-256 为 `5972c237ea9e155d3e33b36a71bfc32d98a9bc3afd0dd2646ae2cace8807c893`，与本工作区的插画测试视频逐字节一致。

## 美术质量与限制

本轮没有将任何技术角色标记为正式人物。mg-assets 的实际插画装配仍有肩肘、膝部接缝，源握持锚点靠近手腕，尚未达到自然握持效果。转换保留这些数据与限制，没有进行隐式修形或猜测骨长。

正式人物需由 mg-assets 按新设定图校准图层、实际骨长、手掌/鞋/表情拆分及多视图，并附独立美术审阅结果。当前读取成功只验证图像、图层、动作和数据关系可以执行。技术报告中的 passed 对应本阶段功能测试，美术审阅为 pending。

## 复现

需要 Node 24、Chromium 与 FFmpeg/ffprobe。验证环境为 Node 24.22.3、npm 11.19.1、Remotion 4.0.548、React 19.3.1、TypeScript 5.9.3、Chromium 156、FFmpeg 7.1.5。所有依赖版本由锁文件和消费报告记录。

```sh
npm ci --cache .cache/npm --no-audit --no-fund
npm run typecheck
npm run p1:test
node dist/cli.js validate examples/p1/a.json --asset-pack examples/asset-pack --lock examples/asset-pack.lock.json
node dist/cli.js render examples/p1/a.json --asset-pack examples/asset-pack --lock examples/asset-pack.lock.json --out artifacts/manual-a
node dist/cli.js render examples/p1/primitives.json --out artifacts/short
bash p1/clean-consumer.sh c9c7f7143a4f9561728b537f050eab734a5108a9
```

完整 A/B、公园背景、横屏和插画验收可按以下步骤重建，独立消费脚本已包含 Git 获取与版本锁定。

```sh
git clone https://github.com/ridtaikong-create/mg-assets.git .cache/mg-assets-source
git -C .cache/mg-assets-source checkout --detach 83d6e63fd5f96545370b49514e70a94ba85a0189
npx --no-install tsx p1/import-mg-assets.ts .cache/mg-assets-source
npx --no-install tsx p1/prepare-consumer-fixtures.ts
npx --no-install tsx p1/render.ts
npx --no-install tsx p1/verify.ts
```

验收保留主视频、抽帧、运行时 JS 哈希、输入/资源哈希和独立安装锁。未进入 P2–P5 实现，P1 PR 等待本阶段审阅。
