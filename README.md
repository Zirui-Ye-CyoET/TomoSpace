# TomoSpace v0.3.0 · Windows

[下载 Windows 压缩包](packages/TomoSpace-v0.3.0-Windows.zip) · [中文操作手册](outputs/Manual.zh-CN.md) · [开发与验证](docs/ARCHITECTURE.md)

将整个 ZIP 解压到可写目录。安装 Python 3（推荐 3.11+），双击 Start_TomoSpace.bat。保留终端窗口，用新版 Edge 访问终端显示的本机地址。保存项目后按 Ctrl+C 停止。使用预构建版无需 Node.js。

本分支从 Windows v0.2.9 继续开发，合并交付 v0.2.10 的渲染模块、v0.2.11 的工具和功能模块及 v0.3.0 的项目与历史管理。HPC 没有更新。仓库中的旧部署文件不用于这个 Windows 包。

### 使用变化

- Ctrl+Z 撤销。Ctrl+Y 或 Ctrl+Shift+Z 重做。Model 编辑、View 评分、Navigate 的测量及已保存 ROI 分别按当前上下文处理。文本输入保留原生键盘操作。
- 旧版 TSP2 项目可以直接打开。建议先另存副本，再用已知距离与导出区域做一次实验数据核对。
- 已在 Linux Chromium 使用合成数据验证。Windows Edge、物理显卡及实验室大体积数据仍需实测。
