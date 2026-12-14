# Blockbench MCP

Blockbench MCP 在 Blockbench 桌面版中直接运行。使用兼容 Streamable HTTP 的 MCP 客户端即可检查和修改当前可见的模型。默认连接需要 Bearer 认证。无需额外桥接进程，编辑器可自由选择。

本仓库派生自 Jason J. Gardner 的 `blockbench-mcp-plugin`，不是上游项目的官方发行版。

## 功能

- 建模、贴图、UV、动画、材质、工程与导入导出。
- 支持定位点、空对象、面向相机的平面、边界框与曲线控制点，也提供动画控制器、动画文件接口、分层纹理尺寸调整与格式能力查询。
- 包含 138 个核心工具和 14 个 YSM 工具。启用 Hytale 插件后另有 12 个实验性工具。
- 每个工具直接接收本操作所需的参数，不再使用分组的 `command.action` 封装。
- 涉及项目的工具以调用开始时可见的标签页为目标。`select_project` 可切换标签页。内置提示词供按需选用，模型结构、操作顺序和检查方式由使用者决定。
- 实验性的模型验证工具支持变换后接触分析、类型化 UV 检查、项目内存快照（每个项目保留最新 8 个）、可复现相机/调试通道、遮挡证据和原生动画姿态扫描。
- YSM 工具支持配置受目录限制的工作区、同步模型扩展、发现 JSONC 边车文件、检查和模拟有源码依据的 Molang、仅作用于克隆的姿态预览，以及预览或应用定点单文件编辑。
- 项目可显式设为对用户和 MCP 均只读，同时仍可进行相机导航和检查。
- 本机 MCP 服务默认监听 `127.0.0.1` 并启用 Bearer 认证。
- 按工程保存的操作记录、Undo/Redo，以及不改变骨骼层级的 Collection 整理。

## 构建

开发环境使用 [Bun](https://bun.sh/)。CI 使用 Bun 1.3.14。

```powershell
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
```

可安装文件为 `dist/blockbench_mcp.js`。调试构建使用 `bun run dev`。

需要 Blockbench 5.1 或以上。服务采用 MCP SDK 2，同时支持 2026-07-28 协议与 2025 系列无状态客户端。需要保留已安装的产物时，可运行 `bun ./build/index.ts --outdir <绝对调试目录> --minify`，再从该目录加载同名插件文件。

## 安装

1. 在 Blockbench 桌面版中打开“文件 → 插件”。
2. 选择“从文件加载插件”。
3. 加载 `dist/blockbench_mcp.js`，保留原文件名。
4. 更新后如仍运行旧实例，重启 Blockbench。

客户端连接示例见 [llms-install.md](llms-install.md)。

## 开发文档

项目结构、代码风格和本地检查方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

项目使用 `GPL-3.0-only`，详见 [LICENSE](LICENSE)。保留原作者 Jason J. Gardner 的署名。随包依赖与兼容性源码声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
