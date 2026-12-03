# mg-assets 兼容协议 1.0.0

本协议为 P1 固定的资产交换格式。结构由 `packages/schema.ts` 的 TypeBox 定义生成，TypeScript 类型与发布 JSON Schema 共用同一来源。旧 P0 `0.1.0-p0.1` Schema 和证据保留在原路径。

- manifest Schema 位于 `schemas/assets/v1/manifest.schema.json`。
- 资源锁 Schema 位于 `schemas/assets/v1/lock.schema.json`。
- 可复制资产包为 `examples/asset-pack/`，配套锁为 `examples/asset-pack.lock.json`。
- 两份可直接执行的人工 JSON 为 `examples/p1/a.json` 与 `b.json`。

## 版本与兼容

`formatVersion` 为精确值 `1.0.0`。`packageId` 标识资产包，`version` 为该包的 SemVer。骨架另有 `rig.id` 与 `rig.version`，动作必须精确匹配骨架版本。消费者锁定包版本、manifest SHA-256 和各文件哈希。改变文件内容必须变更包版本并更新锁，不允许复用已发布版本覆盖内容。

增加可选字段可以通过协议次版本发布，但旧版本解析器将按精确 formatVersion 拒绝未安装协议。破坏性变更升级主版本。迁移必须输出新包及转换报告。P1 的协议提供给素材库对齐开发，素材资源的正式美术签核单独进行。

## manifest 必需字段

| 字段 | 规范 |
| --- | --- |
| formatVersion、packageId、version | 协议及包身份 |
| coordinates | unit=`design-pixel`，xDirection=`right`，yDirection=`down`，positiveRotation=`clockwise` |
| files | 文件 ID 到相对路径、mime、bytes、sha256 的映射；图像必须有 width/height |
| entries | 非空资产条目数组，ID 在包内唯一 |
| license、attribution | 真实来源及授权记录，可明确 pending，不自动附加开放许可 |

文件路径相对于包根，禁止绝对路径、`..` 和指向包外的符号链接。文件加载检查实际字节和哈希。图集 sourceRect 为原始图像内的像素矩形，保留小数坐标，不能超过实际图像边界。P1 支持 PNG、SVG 与 OTF 字体文件。P0 Lottie 实验的通过不自动扩大 P1 通用资产支持范围。

## 条目、人物图层与骨架

每个条目必须提供 id、type、width/height、rig、bones、layers、anchors、views、actions、artwork。type 支持 character、prop、image；font 条目可用于登记元数据，实际文字通过 files 中的 font/otf 文件加载。无骨架、锚点或动作时显式提供空数组。

- bone 包含 id、parentId、length 和 transform。父子关系必须无环，parentId 为 null 或现有骨骼。length 为已测定长度，无法确认时显式 null。null 长度可以用于图层旋转验证，但不能作为 IK 或正式人物验收依据。
- layer 包含 id、fileId、boneId、transform、zIndex、width/height，可选 sourceRect。boneId 为 null 时采用资产局部空间，否则相对于该骨骼。一个源文件可以被多个图层引用。
- transform 必须完整提供 position、scale、rotation、pivot。局部矩阵为 `T(position) × R(rotation) × S(scale) × T(-pivot)`。骨骼世界矩阵包含完整父变换；图层视觉缩放由其独立 transform 定义。
- 同一资产内的显示图层按 zIndex 与稳定 ID 排序。不同人物实例保持独立命名空间。遮挡顺序由数据明确声明。
- state.pose 中的骨骼 rotation 为相对 bind transform 的旋转偏移，缺省为零。动作和轨道写入同一偏移路径，冲突报错。

建议人物拆分头发前后层、眉眼嘴、头部、躯干、上下臂、手掌、上下腿和鞋。每个关节提供原点、覆盖余量及标定长度。完整正式人物须满足美术验收清单，部件存在只代表结构交付。

## 锚点与视图

anchor 必须提供 id、boneId、position、rotation。坐标位于所属骨骼局部空间；boneId 为 null 时位于资产根坐标。建议提供 grip、seat-contact、ground、neck 等语义锚点，其精度应在资产制作文档中标注。

人物视图通过 views 条目定义 id、layerIds 和 mirrorAllowed。建议明确 front、left、right、back，必要时提供 three-quarter 等额外名称。每个视图列出全部可见图层，渲染器按当前 state.view 选择。缺失视图报错，不能将镜像当作未提供的视图。P1 的镜像必须在 layer.transform.scale 中显式表达，mirrorAllowed 只声明制作侧许可。

对象可以补充自身局部锚点，禁止与资产锚点重名。P1 snap 绑定使 source 锚点对齐 target 锚点及显式 offset，支持按半开时间区间选择所有权。keepWorld、拿取/释放完整接触和 IK 继续在 P3 验收。

## 动作兼容

动作包含 id、rigId、rigVersion、fps、durationFrames、tracks。每条 track 包含 boneId 和严格递增的关键帧，关键帧为 frame/value/easing。P1 支持 linear、step 旋转轨道，动作时长和项目 fps 必须精确匹配，调用者明确 from/to。

同一属性在一个 P1 项目中只允许一条写入轨道。需要动作混合、时间伸缩、循环或重定向时明确报告能力不足。新动作资源必须提供真实渲染验收样例后才能声明可用于正式人物。

## 锁文件

锁包含 formatVersion 和非空 packages。每项必需 packageId、version、manifestSha256、files。files 的键必须与 manifest files 完全一致，值为每个资源的 SHA-256。锁允许组合多个独立包，项目通过 packageId/entryId 引用资产。

标准包不携带原机器的绝对路径。`mg-renderer validate/render` 通过 `--asset-pack` 和 `--lock` 显式传入本机安装位置，解析过程独立于原项目目录。

## 当前 mg-assets 的转换

实际可读取仓库为 `https://github.com/ridtaikong-create/mg-assets`，本轮固定源码 commit `83d6e63fd5f96545370b49514e70a94ba85a0189`，属于该仓库待审 PR #1。main 初始化提交为 `65227c995bab71ad8a8e67123eb1252dfc02c622`。

该仓库当前 registry 为 0.1.0。显式转换器保留图集 sourceRect、图层顺序、原始文件哈希、已声明三分之四视图及动作角度。原图鉴的父层只传递平移/旋转，转换为未缩放的关节 frame，再将图像缩放与 pivot 放在叶图层；这项差异记录在 conversion-report.json。

原资源缺少确认骨长，保留为 null。缺少装配坐标的 separated kit 会报错，不能生成猜测布局。源 states、compatibleAssets、rendererCapabilities 作为制作侧元数据记录，不能成为渲染器支持承诺。正式人物的关节缝隙、图层拆分和多视图尚需资产库继续校准。

```sh
mg-renderer import-assets ./mg-assets --commit 83d6e63fd5f96545370b49514e70a94ba85a0189 \
  --manifest registry/park.asset.json --manifest registry/male.asset.json \
  --manifest registry/prop.phone.blank.asset.json --out ./asset-pack
```

长期协作建议 mg-assets 直接交付本协议标准包，保留自身 registry 作为索引。转换器是已知旧格式的显式入口，新增格式及表现属性须验证后增加。

## 正式美术门槛

technical-fixture 与 unreviewed 资产可用于技术测试。approved 必须附审阅证据，人物需有 front/left/right/back 视图，并完成比例、多视图一致性、面部、服装、变形、接触和场景风格审阅。机器结构验证无法替代人工美术签核。

本轮可复制包中的角色为新制作的技术夹具。跨仓库人物来自 mg-assets 的待审资源，P1 只确认实际加载和图层/动作执行，正式人物美术状态仍待独立验收。
