# mg-renderer

独立、数据驱动的 2D MG 动画渲染引擎。输入标准导演 JSON 和版本化资产，执行对象、镜头、人物、道具、音频与字幕动画，输出画面和视频。

当前处于架构设计阶段。以下文档定义拟实现的契约、技术路线和验收门槛，运行时、CLI、机器可读 Schema 和视频样片将在后续阶段实现。

- [架构与技术选型](docs/architecture.md)
- [导演 JSON、资产与能力协议草案](docs/protocol.md)
- [实施计划与实际画面验收](docs/implementation-plan.md)

项目由 `mg-renderer`、未来的 `mg-director` 和 `mg-assets` 通过发布版本协作。渲染器可以直接执行人工编写的导演 JSON。场景由独立对象组合，导演数据决定布局、动作和镜头。

本轮交付为设计文档。文中的版本号、命令和数据示例均为拟议接口。
