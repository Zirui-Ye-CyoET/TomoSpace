# TomoSpace v0.9.5 中文使用说明

## 一、核心新功能：Filament 挑选、样条重采样与 RELION-5 Round-Trip 清洗

### 1. 3D 中心线追踪（Filament Picking）
- 进入 Navigate 后按 `M` 或点击 `Model` 打开建模面板，新建对象并将 `Type` 设为 `Filament`。
- 支持在正交三视图中键（Middle click）逐点追踪，或点击 `Trace · 3D center + XY direction` 使用局部 3D 投影精调中心与方向。
- `GEOMETRY` 工具条支持 `Reverse`（翻转极性）、`Extend end`、`Insert after`、`Split`、`Join` 与 `Create tube mask`（导出 `.mrc` 掩膜）。

### 2. 平滑样条重采样与导出 RELION-5 STAR
- 勾选 `Smooth curve` 并设置物理步长 `Interval (nm)`（如微管 `8.0 nm`、F-actin `4.0–5.5 nm`）。
- 点击 `Sample active`（仅当前丝）或 `Sample all`（v0.9.5 新增，整对象全部丝合并采样并分配独立 `_rlnHelicalTubeID` 与 `_rlnHelicalTrackLengthAngst`）。
- 重采样自动写入 `tail → head` 极性向量并开启 `Show direction` + `Use filament tangent as +Z`。
- 在 `RELION · STA` 导出 RELION 5 STAR 时自动包含 `_rlnHelicalTubeID`、`_rlnHelicalTrackLengthAngst`、`_rlnAngleTiltPrior` 与 `_rlnAnglePsiPrior`。

### 3. 下游 RELION-5 Round-Trip 沿丝清洗
- 将精修后的 `particles.star` 与 `tomograms.star` 导回 `RELION · STA`（点击 `Load STAR files` → `Append matched particles`）。
- 在 `FILAMENT CLEANING · ROUND-TRIP` 面板设置 `Max spacing (nm)`、`Max angle (°)` 与 `Min tube size`：
  - `Analyze poses`：沿丝诊断并统计 `tubes / valid / flipped / misaligned / isolated`。
  - `Fix flipped`：一键将 180° 翻转颗粒校正为丝内多数极性并重算欧拉角（支持 `Ctrl+Z` 撤回）。
  - `Mark QC`：将合格颗粒标为 `Accepted`、异常颗粒标为 `Rejected`（无损过滤导出）。
  - `Delete bad`：直接删除异常颗粒（支持 `Ctrl+Z` 撤回）。

## 二、v0.9.5 修复清单
1. Navigate 左下角文件名正确显示当前激活的 Leveled 变体文件名。
2. Gallery 切换版本时保留 `lane` 分组，`Finished` 通道项目不再弹回 Import。
3. 修复 Server 流式模式下正交缩略图（`annThumb`）XZ/YZ 灰屏与单像素横条。
4. 修复流式模式下 `Particle · local axis` / `Filament · local projection` 局部投影弹窗灰屏条纹。
5. 修复从 Model / Slicer 返回 Start 时 `Stand by` / `Finished` 区域布局错乱。
6. 记住上次选中的界面主题，重启后欢迎页与工作区自动同步。
