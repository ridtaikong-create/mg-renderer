# mg-renderer

独立、数据驱动的 2D MG 动画渲染引擎。输入标准导演 JSON 和版本化资产，执行对象、镜头、人物、道具、音频与字幕动画，输出画面和视频。

当前进行 P0 技术验证。以下文档定义完整引擎的拟议契约、技术路线和验收门槛，P0 实验提供限定范围的真实输出与实验版资产 Schema。

- [架构与技术选型](docs/architecture.md)
- [导演 JSON、资产与能力协议草案](docs/protocol.md)
- [实施计划与实际画面验收](docs/implementation-plan.md)

项目由 `mg-renderer`、未来的 `mg-director` 和 `mg-assets` 通过发布版本协作。渲染器可以直接执行人工编写的导演 JSON。场景由独立对象组合，导演数据决定布局、动作和镜头。

完整引擎的版本号、命令和导演数据示例均为拟议接口。P0 的实际复现命令和范围见 [P0 技术验证](p0/README.md)。
