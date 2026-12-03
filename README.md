# mg-renderer

独立、数据驱动的 2D MG 动画渲染引擎。输入标准导演 JSON 和版本化资产，执行对象、镜头、人物、道具、音频与字幕动画，输出画面和视频。

当前完成 P0 收尾，交付 P1 基础执行器待审。通用对象树、相机、时间轴及 compile/evaluateFrame 已可由人工 JSON 独立驱动。

- [架构与技术选型](docs/architecture.md)
- [导演 JSON、资产与能力协议草案](docs/protocol.md)
- [实施计划与实际画面验收](docs/implementation-plan.md)

项目由 `mg-renderer`、未来的 `mg-director` 和 `mg-assets` 通过发布版本协作。渲染器可以直接执行人工编写的导演 JSON。场景由独立对象组合，导演数据决定布局、动作和镜头。

完整引擎的版本号、命令和导演数据示例均为拟议接口。P0 的实际复现命令和范围见 [P0 技术验证](p0/README.md)。

- [P1 交付、真实视频与质量报告](docs/p1-results.md)
- [mg-assets 兼容协议 1.0.0](docs/asset-contract-v1.md)

P1 使用 `npm ci` 构建，执行 `npm run p1:test` 验证。CLI 位于 `dist/cli.js`，SDK 入口为 `dist/index.js`。实际命令、固定 Git 消费步骤及能力限制见 P1 报告。
