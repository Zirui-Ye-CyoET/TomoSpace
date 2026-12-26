# TomoSpace v0.9.6 颗粒交换与升级

## 工作站安装

保存项目、退出旧 Bridge，保留旧安装。将 Workstation.zip 解压在 Windows，把其中的 Server.tar.gz 包复制到 Ubuntu 的空目录。需要系统 Python 3.9+、NumPy、g++ 和 FFmpeg，详见 QUICKSTART.txt。

```bash
tar -xzf TomoSpace-v0.9.6-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

在 Windows 运行新版 TomoSpace-Bridge.cmd，连接成功后以普通用户在 SSH 工作目录中运行 tomospace。看到 administratively prohibited 时请管理员核查 AllowTcpForwarding local 和目标地址限制。

## 精修后清洗并返回 RELION

1. 进入 Navigate → Model → Particle Picking → RELION · STA。载入 particles.star，在 GRID & MATCHES 核对匹配、采样、原始尺寸、裁剪及翻转。表中像素值只是候选值。已有 bin4 数据请检查 bin1 像素与实际体素的四倍关系，避免重复乘四。
2. 点 Append matched particles。界面显示精修中心。仅有 Angle 角组时，中心为 (坐标 Å − Origin Å) / 体素尺寸 + 尺寸 / 2。双角组先将局部 Origin 转到断层图坐标系。
3. 检查丝状颗粒的次序和极性。Fix flipped 在局部 X 轴旋转 180°，保留原角组结构。Ctrl+Z 可撤销。欧拉角有等价写法，应比较旋转矩阵。
4. 选 Combined STAR、原版本、Patch source STAR 和 Preserve source offsets。点 Preview STAR，核对排除行数、坐标与姿态变更，再 Export STAR 到新文件。只选一个对象、部分断层图或 QC 子集都会排除其他行。混合来源、添加新点或填零角时请另存新表，Auto 可能降为精简列。旧的仅坐标命令不能回写精修元数据。
5. 重新提取且下游不再使用偏移时才选 Bake origins。该模式把偏移合入坐标，Origin 归零。不要再减一次偏移。

## RELION 3、PEET 与 IMOD

- RELION 3 选择目标 STAR bin，Combined STAR 可合表，RELION 3 by tomogram 按断层图拆分。Preserve 使用原提取位置，Bake 输出精修位置。精简表不保存原始完整元数据。
- PEET bundle by tomogram 为每套输出 XYZ、MOD、MOTL CSV、angles CSV 和 coords CSV。默认 +Z 约定。无方向点可选 Oriented only 排除，或明确选择 Zero angles，零角不代表已测定方向。
- 默认 MOD 和 XYZ 直接对应。只有历史 XY 偏移模型需要 Legacy IMOD XY +0.5。Import PEET 同时选择一个 MOTL 和相应 XYZ 或 MOD，确保索引、体素尺寸和当前原图一致。若导出时启用 raw minus refined，导回勾选 Subtract stored Origin offsets。Bake 后使用零偏移。
- 关联 Mask 时仅尺寸与轴序相同才可校准。优先使用项目级覆盖并保存 .tsp。写原头需再次确认，会影响其他项目。校准不能修正裁剪、镜像或错位，仍需检查叠加。

## 验证边界

配对样本为 78 颗，网格 1024 × 1024 × 500，8.096 Å/voxel。运行 node --test tests/unit/scientific-io.test.mjs 可复查。参考 MOTL 的角度有舍入，输出 class 取自 STAR。对照验证覆盖文件数值，不等于在外部软件中完成精修或重建。新项目请先用已知地标和少量颗粒做往返验证。
