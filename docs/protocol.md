# 导演 JSON、资产与能力协议草案

## 1. 协议状态

拟议首版为 `0.1.0-draft.1`。本文件定义字段语义、校验顺序和错误行为，供实现评审。机器可读 JSON Schema 将在 P1 实现并配套正反例测试。本文示例用于解释协议，当前仓库尚无可执行渲染器。

协议输入为纯 JSON，使用版本化判别联合。JSON Schema 采用 draft 2020-12，并从 Schema 生成 TypeScript 输入类型，避免两份定义漂移。求值使用的内部类型可更严格，但每个输入字段都必须在编译或绘制路径中有明确用途。

## 2. 项目根结构

| 字段 | 类型与约束 | 含义 |
| --- | --- | --- |
| `$schema` | 可选 URI | 发布的精确版本 Schema 地址，离线验证读取本地副本 |
| `protocolVersion` | 必填精确版本字符串 | 选择协议解析器 |
| `projectId` | 非空字符串 | 文档身份 |
| `requires` | 能力请求数组 | 每项为 `id`、精确 `version`，执行前协商 |
| `composition` | 对象 | width、height、fps、durationFrames、seed、background |
| `assets` | 资产引用数组 | 锁定 ID、版本及所在资产包，见第 8 节 |
| `objects` | 对象数组 | ID、父子关系、生命周期、变换、类型属性和初始状态 |
| `tracks` | 数值动画轨道数组 | 属性路径、关键帧、插值和组合方式 |
| `actions` | 人物动作数组 | 明确动作资源、作用对象、时间区间和混合规则 |
| `events` | 离散状态事件数组 | 在特定帧更新注册的状态字段 |
| `bindings` | 约束数组 | 带时间范围的锚点绑定与接触约束 |
| `cameras` | Camera 对象数组 | 独立 ID、中心、zoom、rotation |
| `shots` | 镜头数组 | 时间范围、cameraId、visibility 和 transition |
| `audio` | 音频片段数组 | 资产、开始帧、源采样裁切和增益 |
| `subtitles` | 字幕条目数组 | ID、文本、时间范围、样式及位置 |

根结构中集合字段显式提供空数组。每个具体对象分支关闭额外属性，组合 Schema 在适当层使用 `unevaluatedProperties: false`。单位和必需初始值明示。可以插入默认值的字段仅限协议明确规定的可选元数据，编译结果记录使用情况。

所有数值必须有限。width/height 为正整数，fps numerator/denominator 为正整数，durationFrames 为正整数。P1 初版支持整数 fps，其余帧率在能力表中标记。帧边界位于 `[0, durationFrames]`，实际帧索引为 `[0, durationFrames)`。

事件 frame 必须是实际帧索引，关键帧可以位于项目结束边界以定义最后一段插值。生命周期、shot、动作和绑定满足 `0 <= from < to <= durationFrames`。

metadata 中的标签和镜头备注用于追踪，不承担布局或动画控制。扩展字段统一进入有命名空间和 Schema 的 `extensions`，未知扩展返回能力缺口。

## 3. 对象、相机与属性路径

### 通用对象字段

| 字段 | 规则 |
| --- | --- |
| `id` | 全项目唯一，创建后保持稳定 |
| `type` | registry 中登记的组件类型 |
| `parentId` | 对象 ID 或 null，父节点必须存活并且不形成环 |
| `space` | `world` 或 `screen`，子节点继承同一空间 |
| `lifetime` | `{from, to}`，半开区间，父节点覆盖子节点区间 |
| `transform` | position `{x,y}`、scale `{x,y}`、rotation、pivot `{x,y}` |
| `zIndex` | 同一父节点内的整数层级 |
| `opacity` | `[0,1]` |
| `visible` | 初始布尔值 |
| `anchors` | 显式局部锚点映射，可补充资产允许的锚点 |
| `props` | 类型专属、创建后固定的几何或资产参数 |
| `state` | 类型专属、可被事件或轨道修改的初始状态 |

组件注册表定义 `props` 与 `state` 的差异，例如人物骨架资产位于 props，人物视图、表情位于 state。资产预定义锚点覆盖需显式配置，重复命名默认报错。

Camera 使用独立命名空间，结构为 `id`、`center`、`zoom`、`rotation`。首版 Camera 位于世界坐标，zoom 必须大于零。相机轨道通过统一的 target 定位。

轨道 target 为 `{kind, id, path}`，kind 为 `object` 或 `camera`。path 使用 JSON Pointer，例如 `/transform/position/x`、`/state/scrollOffset`、`/center/x`。组件或相机注册表声明各路径类型、范围及可动画性。禁止任意动态属性访问。

### 轨道与事件

轨道有唯一 ID、target、`blend`、keyframes。关键帧按 frame 严格递增，value 为该路径支持的值，`easing` 决定当前关键帧至下一关键帧的区间插值。首版数值 replace 轨道默认首帧前用初始值、末帧后保持。离散字段通过事件更新。

事件 `{id, frame, objectId, op, path, value}` 初版支持 `state.set`，path 限定在 `/state` 下的注册可写字段。相同帧对同一字段或互相包含的路径重复写入默认报错。批量消息更新可通过一次设置完整 messages 数组表达，组件验证消息 ID 唯一及必要字段。

语义便利指令如 `phone.appendMessage` 后续由版本化编译器转换成同一套离散状态结果，并提供展开诊断。事件在指定帧开始生效，持续至下一次显式更新。

### 动作和接触

动作 `{id, objectId, assetId, from, to, layer, weight, parameters}` 显式引用动作资产。资源定义骨骼遮罩、长度、可循环性、root motion、接触目标参数及覆盖规则。时长与资产不一致时，导演必须提供时间伸缩策略。初版不自动填补缺失动作。

绑定共同字段为 `id`、`kind`、`source`、`target`、`from`、`to`、`entry`。source/target 为 `{objectId, anchor}`。`kind` 为 `attach`、`position`、`twoBoneIK` 等判别联合，各自参数独立验证。

- `attach` 用完整仿射变换匹配锚点，`entry` 取 `snap` 或 `keepWorld`。snap 使用显式 offset，keepWorld 在边界求解保持世界姿态的 offset。
- `position` 仅匹配平移，需要显式声明旋转与缩放的驱动来源。
- `twoBoneIK` 指定 chain、目标、bendDirection、关节限制和允许误差。不可达时默认报错。
- 同一自由度同时存在两个有效约束，或与 replace 轨道争夺驱动权时，编译报错。

拾取时需要同一帧结束手机到桌面的 attach、结束手臂到手机的 IK，并开始手机到手的 attach。放置时先通过动作或 IK 抵达桌面，再结束手持并开启桌面绑定。协议只描述执行细节，动作编排由手写数据或导演提供。

## 4. 镜头和转场

shot 具有唯一 ID、`from`、`to`、`cameraId`、`visibility` 和可选 `transition`。首版 shots 按时间无缝覆盖项目且互不重叠，空镜头也需要明确给出。时间缺口和重叠均报错。

visibility 为显式判别联合，例如 `{mode: "all"}` 或 `{mode: "include", objectIds: [...]}`。include 绘制列出的对象及其所有存活子节点，并求值必要祖先的变换、opacity 和裁切。未被选中的祖先自身几何保持隐藏。对象的 visible 和生命周期继续生效。

transition 声明从前镜头到当前镜头，包含 type、durationFrames 和类型参数。duration 不能超过当前 shot 长度，首个 shot 不可引用前镜头。crossfade 采用同一全局时刻的两视图合成。

`sharedElement` 指定 objectIds、锚点、插值和支持的变换范围，依赖对象持续存活及资产几何兼容。同一个 ID 在转场前后代表同一个逻辑对象，临时显示代理由适配器生成。

## 5. 结构示例

以下示例使用 240 帧、三个镜头和桌面手机，展示独立对象、人物调度、相机特写、语义消息及跨镜头状态。资产包名称为设计占位，实施后以真实已发布资源锁替换。拾取与放下将作为独立的完整验收夹具，覆盖动作和绑定切换。

```json
{
  "protocolVersion": "0.1.0-draft.1",
  "projectId": "manual-stage-a",
  "requires": [
    {"id": "scene.graph", "version": "1.0.0"},
    {"id": "camera.transform", "version": "1.0.0"},
    {"id": "character.rig2d", "version": "1.0.0"},
    {"id": "binding.attach", "version": "1.0.0"},
    {"id": "prop.phone.messages", "version": "1.0.0"}
  ],
  "composition": {
    "width": 1280, "height": 720,
    "fps": {"numerator": 30, "denominator": 1},
    "durationFrames": 240, "seed": 42, "background": "#F4E8D6"
  },
  "assets": [
    {"id": "test.character", "version": "1.0.0", "package": "test-art", "entry": "characters/person"}
  ],
  "objects": [
    {
      "id": "person", "type": "character", "parentId": null, "space": "world",
      "lifetime": {"from": 0, "to": 240},
      "transform": {"position": {"x": 300, "y": 570}, "scale": {"x": 1, "y": 1}, "rotation": 0, "pivot": {"x": 0, "y": 0}},
      "zIndex": 10, "opacity": 1, "visible": true, "anchors": {},
      "props": {"assetId": "test.character"},
      "state": {"view": "front", "expression": "neutral", "pose": "stand"}
    },
    {
      "id": "table", "type": "shape", "parentId": null, "space": "world",
      "lifetime": {"from": 0, "to": 240},
      "transform": {"position": {"x": 600, "y": 400}, "scale": {"x": 1, "y": 1}, "rotation": 0, "pivot": {"x": 0, "y": 0}},
      "zIndex": 20, "opacity": 1, "visible": true,
      "anchors": {"surface": {"position": {"x": 120, "y": 0}, "rotation": 0}},
      "props": {"primitive": "rect", "width": 300, "height": 30, "fill": "#B77D53"},
      "state": {}
    },
    {
      "id": "phone", "type": "phone", "parentId": null, "space": "world",
      "lifetime": {"from": 0, "to": 240},
      "transform": {"position": {"x": 720, "y": 400}, "scale": {"x": 1, "y": 1}, "rotation": 0, "pivot": {"x": 0, "y": 0}},
      "zIndex": 21, "opacity": 1, "visible": true, "anchors": {},
      "props": {"width": 100, "height": 180, "theme": "journal-warm"},
      "state": {"messages": [], "scrollOffset": 0, "notificationVisible": false}
    }
  ],
  "tracks": [
    {
      "id": "person-shift", "target": {"kind": "object", "id": "person", "path": "/transform/position/x"}, "blend": "replace",
      "keyframes": [{"frame": 0, "value": 300, "easing": "linear"}, {"frame": 60, "value": 450, "easing": "linear"}]
    }
  ],
  "actions": [],
  "events": [
    {"id": "message-arrives", "frame": 125, "objectId": "phone", "op": "state.set", "path": "/state/messages", "value": [{"id": "m1", "text": "我到楼下了", "side": "incoming"}]}
  ],
  "bindings": [
    {
      "id": "phone-on-table", "kind": "attach", "from": 0, "to": 240,
      "source": {"objectId": "phone", "anchor": "contact"},
      "target": {"objectId": "table", "anchor": "surface"},
      "entry": "snap", "offset": {"position": {"x": 0, "y": 0}, "rotation": 0, "scale": {"x": 1, "y": 1}}
    }
  ],
  "cameras": [
    {"id": "wide", "center": {"x": 640, "y": 360}, "zoom": 1, "rotation": 0},
    {"id": "detail", "center": {"x": 720, "y": 310}, "zoom": 3, "rotation": 0}
  ],
  "shots": [
    {"id": "opening", "from": 0, "to": 90, "cameraId": "wide", "visibility": {"mode": "all"}},
    {"id": "phone-detail", "from": 90, "to": 180, "cameraId": "detail", "visibility": {"mode": "all"}},
    {"id": "return", "from": 180, "to": 240, "cameraId": "wide", "visibility": {"mode": "all"}}
  ],
  "audio": [],
  "subtitles": []
}
```

示例中的人物位移是基础变换测试。带步态的走路应增加 walk 动作并验证脚部接触。手机默认 contact 为局部底边中点 `(width/2, height)`，默认 grip 为握持位置，screen 为内部裁切区域。绑定后的世界位置由约束计算，初始 transform 仅提供未被约束自由度的基础值。

消息在 125 帧出现后，在最后的全景继续保留。仅修改人物轨道即可形成第二组调度；相机和道具的状态不因此自动变化。示例资产还需提供与设计尺寸一致的骨架和人物锚点，执行前会检查。

## 6. 严格验证与错误

### 校验顺序

1. 读取 protocolVersion 并选择精确 Schema，拒绝未知主版本与未安装版本。
2. 以 Ajv 严格模式校验类型、数值范围、判别联合和额外字段，不进行类型强制转换或删除额外字段。
3. 校验 ID 唯一、父图、引用、生命周期、时间覆盖和区间边界。
4. 解析资产版本、完整性、骨骼、视图、表情、动作和锚点。
5. 校验轨道和事件写入目标、属性冲突、约束环、边界捕获和不可达目标。
6. 协商所有显式及编译器推导的能力，验证参数限制与渲染后端支持。
7. 完成资源与字体预载，再进入实际渲染。

首版 preflight 可以做静态与关键边界检查。需要逐帧才能确定的可达性、接触误差在帧求值时继续验证，任何失败中止输出并报告帧。宣称全片通过时须有覆盖整个验收片段的帧检查证据。

### 错误结构示例

```json
{
  "ok": false,
  "errors": [
    {
      "code": "ASSET_ANCHOR_MISSING",
      "phase": "compile",
      "path": "/bindings/0/target/anchor",
      "objectId": "table",
      "range": {"from": 0, "to": 240},
      "message": "目标资产未提供 surface 锚点",
      "suggestion": "选择已声明的锚点或为资产补充锚点定义"
    }
  ]
}
```

错误码至少包括 `SCHEMA_INVALID`、`PROTOCOL_UNSUPPORTED`、`REFERENCE_MISSING`、`TIME_RANGE_INVALID`、`TRANSFORM_SINGULAR`、`PROPERTY_CONFLICT`、`CONSTRAINT_CYCLE`、`CONTACT_UNREACHABLE`、`ASSET_MISSING`、`ASSET_INTEGRITY_FAILED`、`ASSET_ANCHOR_MISSING`、`FONT_NOT_READY`、`CAPABILITY_UNSUPPORTED`、`RESOURCE_TIMEOUT`、`FRAME_RENDER_FAILED`。

对未知动作、视图、镜头效果或组件，返回能力 ID、所需版本和具体参数路径。导演可以据此重新编排，渲染器保持失败的原始输入用于诊断。

## 7. 能力注册与版本

能力条目包含以下字段。

| 字段 | 用途 |
| --- | --- |
| `id`、`version` | 稳定的能力身份与精确行为版本 |
| `status` | planned、experimental 或 verified |
| `schemaRef` | 支持参数的本地 Schema 引用 |
| `limits` | 对象类型、缩放范围、转场限制等可判定边界 |
| `requires` | 其他能力及后端依赖 |
| `assetRequirements` | 锚点、视图、动作及字体要求 |
| `evidence` | 测试夹具 ID、引擎版本、环境、输出哈希与审阅记录 |

渲染器自省返回已安装能力，导演文档声明所需能力。编译器同时扫描所有实际用到的指令，防止 requires 漏写绕过检查。正式执行须满足 verified 能力及参数限制。

协议、引擎 SDK、资产格式、具体资产和能力分别版本化。协议结构变更使用 SemVer，预发布版本允许变化但必须精确锁定。显式迁移命令生成新文档及变更报告。旧版本解析器只在已声明兼容窗口内保留。

首批能力 ID 建议包括 `scene.graph`、`timeline.keyframes`、`state.events`、`camera.transform`、`camera.fit`、`character.rig2d`、`character.expression`、`character.ik2d`、`binding.attach`、`prop.phone.messages`、`transition.crossfade`、`transition.shared-element`、`asset.svg`、`asset.lottie`、`media.audio`、`media.subtitles`、`output.mp4`。

上述列表当前均为 planned。实际实施时每项都必须登记版本、限制与证据，完成验收后才提升状态。

## 8. 资产接口

资产包包含 `manifest.json`、版本化文件和许可说明。manifest 的必要字段如下。

| 字段 | 内容 |
| --- | --- |
| `formatVersion` | 资产 manifest 协议版本 |
| `packageId`、`version` | 资产包身份和精确版本 |
| `entries` | 每项为稳定 entry ID、type、文件引用及依赖 |
| `files` | 相对路径、MIME、字节长度及 SHA-256 |
| `geometry` | 画布、viewBox、局部边界和 pivot |
| `anchors` | 名称、位置、方向、用途和可选接触区域 |
| `character` | 骨骼层级、层片、视图映射、表情和动作引用 |
| `constraints` | 支持缩放、关节范围、允许镜像等 |
| `license`、`attribution` | 素材许可与署名要求 |

对象的 assetId 指向项目 assets 中的条目；条目通过 package、entry 和版本解析到 manifest。资源锁 `assets.lock.json` 固定包版本、manifest 哈希和每个实际文件哈希，记录检索来源但不包含认证信息。

CLI 显式指定资产包位置，例如 `--asset-pack ./vendor/test-art`。安装包、Git commit 归档或本地已下载目录都可以成为来源，解析后使用同一格式。文件路径相对于资产包根目录，三仓库协作使用发布产物和版本锁。

人物 entry 至少声明各视图层片、骨骼父子关系、关节原点、绘制顺序、grip 等锚点。动作 entry 声明兼容 rig、局部 fps/duration、关节轨道及 root motion。不同 rig 的动作复用必须有显式重定向映射。

## 9. CLI 与 SDK 契约

以下命令为拟议接口，P1/P2 后分阶段提供。

```sh
mg-renderer capabilities --json
mg-renderer validate examples/manual-stage-a.json --asset-pack ./vendor/test-art --json
mg-renderer inspect examples/manual-stage-a.json --frame 125 --out ./output/frame-state.json
mg-renderer still examples/manual-stage-a.json --frame 125 --out ./output/frame-125.png
mg-renderer render examples/manual-stage-a.json --out ./output/demo.mp4
mg-renderer render examples/manual-stage-a.json --frames 90:180 --out ./output/segment
mg-renderer render examples/manual-stage-a.json --offline --out ./output/offline.mp4
```

CLI 的 `--frames a:b` 为半开区间，全局帧编号写入中间产物元数据。部分输出需要匹配的资源锁和编译计划，主作业负责完整音轨和最终编码。命令可读取统一 job 配置，避免每个子命令重复资产参数。

退出码拟定为 0 成功、2 输入/协议错误、3 资产错误、4 能力不足、5 渲染或编码失败。stdout 可输出机器可读 JSON，诊断与进度进入 stderr。失败输出包含错误数组，禁止输出成功标志后继续忽略帧错误。

SDK 暴露 compile、evaluateFrame、render、capabilities 和版本信息。独立消费测试用发布 tarball 或固定 Git commit 安装，在新的目录直接执行 JSON，并验证对原工作区路径没有引用。

## 10. 音频、字幕与输出字段

audio 条目采用以下固定结构，音频文件引用同一资产注册表。

| 字段 | 规则 |
| --- | --- |
| `id`、`assetId` | 片段唯一身份及音频资产 |
| `startFrame` | 项目绝对开始帧 |
| `sourceRange` | `{fromSample, toSample, sampleRate}`，半开源区间，采样率须与解码元数据一致 |
| `gain` | 线性增益，非负数 |
| `fadeInFrames`、`fadeOutFrames` | 非负整数，区间不能超过片段有效长度 |

首版每个条目播放一次，循环需要显式展开为多个片段。片段超出项目时长默认报错，允许裁切时必须明确指定策略。混音不进行隐式归一化，检查削波并报告超限样本；需要 limiter 时作为独立音频能力声明。

subtitle 条目包含 `id`、`from`、`to`、`text`、`style` 和 `position`。style 至少明确 fontAssetId、fontSize、lineHeight、color、background 及 maxWidth；position 明确屏幕 x/y、对齐和安全区策略。首版 text 为纯文本，重叠字幕需要显式分配不同 track/layer，否则预检报冲突。输出 SRT 时按绝对帧转换为毫秒，统一四舍五入并保持正时长。

输出配置与导演内容分开，作为 CLI/SDK 的 RenderJob 参数。必要项为 container、videoCodec、pixelFormat、audioCodec、sampleRate、frameRange、outputPath 和 renderProfile。profile 包含 browser/encoder 版本、字体和颜色设置、worker 并发及调试选项。profile 不能改变导演文档中的布局、fps 或项目时长。需要变更画幅或 fps 时先生成一份显式修改后的导演文档。

RenderResult 包含 success、输出文件及哈希、实际帧数/区间、音轨信息、诊断、来源清单与耗时。完成标志在编码成功、文件探测和产物校验完成后写入。失败返回已完成中间帧与可重试范围，并以整个作业失败状态结束。


## 11. 前置资产 Schema 与双画幅契约

资产协议交付提前到 P0–P1。P0 提供机器可读实验 Schema 及可验证样例，P1 完成首个冻结版本和独立 mg-assets 消费者测试。Schema 至少覆盖 manifest、文件与图层、骨架、锚点、坐标、人物视图、动作兼容性、资源版本锁。结构校验之外，必须检查骨骼环、图层/骨骼/锚点引用、视图覆盖、动作 rig/version 兼容性及锁与 manifest 的一致性。

坐标元数据明确设计像素、x 右/y 下、顺时针角度、pivot 和 viewBox。图层必须声明局部变换、父骨骼及绘制顺序。骨骼必须声明 rigId/rigVersion、父关节、bind pose 和长度；动作必须声明兼容 rig ID 与版本、作用关节、fps/duration 及 root motion 策略。人物视图必须显式区分 front、left、right、back，缺失视图不得用未声明的镜像补齐。锁文件覆盖 manifest 自身及实际资源文件的 SHA-256。

composition 基础测试支持横屏 1280×720、30fps 和竖屏 1080×1920、30fps。安全区作为显式屏幕坐标矩形或 inset 数据进入画面配置，字幕锚点、最大行宽和中文字体必须经过画幅校验。安全区由具体项目提供，P0 测试值只作为可调夹具参数。改变画幅时使用对应导演数据，裁切策略和字幕位置保留在可追踪输入中。

资产可包含参考设定的来源标识、artworkStatus 和审阅证据引用。测试角色标记 technical-fixture，正式人物通过多视角、比例、服装、细节及变形审阅后才能标记 art-approved。参考图与签核属于资产制作流程，不从输入文案推断。

P1–P2 的消费验收使用 GitHub 固定 commit 或发布 tarball，测试包内路径均相对于包根。manifest、资源锁和 CLI 调用不能嵌入原工作区绝对路径。独立测试必须实际输出视频并核对文件内容及媒体参数。


## 12. P1 可执行版本

P1 资产交换格式与导演基础执行格式均为 1.0.0，机器可读文件分别位于 schemas/assets/v1 和 schemas/director/v1。本文前面的 0.1.0-draft.1 示例属于完整引擎设计草案，当前运行入口以发布 Schema 为准。必需资产字段、图层与锚点规范见 [资产兼容协议](asset-contract-v1.md)，实际 JSON 和能力边界见 [P1 报告](p1-results.md)。未支持的字段及动作保持严格报错。
