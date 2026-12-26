# TomoSpace v0.9.6a 颗粒交换与升级

## 工作站安装

保存项目、退出旧 Bridge，保留旧安装。将 Workstation.zip 解压在 Windows，把其中的 Server.tar.gz 包复制到 Ubuntu 的空目录。需要系统 Python 3.9+、NumPy、g++ 和 FFmpeg，详见 QUICKSTART.txt。

```bash
tar -xzf TomoSpace-v0.9.6a-Server.tar.gz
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

## v0.9.6a 新表、网格和导出保护

- 在 Navigate → Model → RELION · STA 中，新建 RELION 5 表写入版本 50001、每个文件内顺序生成的 ParticleID、TomoParticleName 和各套数据的原始 tilt-series 像素尺寸。新 ID 只在当前文件内有效。仅在全部输出行有可靠来源时沿用 OpticsGroup 编号。不要把新表作为原精修文件的完整替代品。
- 例如原始像素 2.024 Å，Picking bin 为 4，MRC 体素应为 8.096 Å。三轴允许相对偏差 0.5%。Confirm crop mapping 只确认裁剪尺寸，不能跳过采样检查。Offset 使用 bin-1 像素。转平的派生图需保留项目与变换文件。
- 批量清洗前先做无修改导入和导出。勾选全部对象和全部 QC 状态，检查排除数为 0。若混合来源、转换格式或仅导出子集，请阅读确认框。取消不会写文件。新表和 Patch 的用途不同，原始 ID 和未知列只能由 Patch 完整保留。
- Windows 首次升级可从 CMD 运行 TomoSpace-Bridge.cmd -Foreground，保留原生 SSH 密码和报错提示。核对登录、浏览器启动、断开重连后，再用默认托盘模式验证拒绝转发提示。两种模式不要同时连接。

## 4090 工作站独立验证

以下操作在 RELION 项目根目录运行，保持 STAR 引用的相对路径有效。需要可运行的 RELION 5。使用你已有的 Python 环境或独立验证环境，不要把依赖装进共享系统 Python。将安装包中的 verify_sta.py 和 sta-requirements.txt 放在一起，下面假设二者在当前目录。服务器压缩包内的路径为 app/scripts/。

```bash
python -m venv .sta-check
.sta-check/bin/python -m pip install -r sta-requirements.txt
.sta-check/bin/python verify_sta.py particles.star patched.star
```

只对同一组未经清洗的有方向颗粒做此验收。脚本按 TomoName 和 ParticleID 配对，缺少 ID 时用 TomoParticleName。SciPy 使用内禀 ZYZ 的逆旋转，先组合 A × B，并以坐标减 A × Origin 还原物理中心。角度与坐标阈值分别为 10⁻⁶ 度和 10⁻⁶ Å。允许 Bake 和等价欧拉角。删除点、改方向或改 ID 会使对照失败。

### 两次独立重建

仅当已有真实的 rlnRandomSubset 1 和 2 且两表分组相同时使用。没有该列时请使用含原始半集分配的配套文件。不要随机补列。下例 box 和 bin 仅供示范，按项目修改。若有轨迹文件，追加 --motion trajectories.star。默认 C1，对称性或参数更复杂时可用下面的已有半图模式。

```bash
command -v relion_tomo_reconstruct_particle
.sta-check/bin/python verify_sta.py particles.star patched.star \
  --tomograms tomograms.star --box 128 --bin 4 --threads 8 --output check-01
```

脚本调用两次 relion_tomo_reconstruct_particle，共用 tomograms、采样、盒子和线程设置，写入全新目录 reference 和 candidate。已有结果目录不会被覆盖。重建程序和倾转数据需自行可访问，本工具不申请 GPU 或 Slurm 资源。

### 已有半图

```bash
.sta-check/bin/python verify_sta.py particles.star patched.star \
  --maps reference_dir candidate_dir --output check-02
```

各目录应包含同网格的 half1.mrc 和 half2.mrc。脚本输出两组各自的未掩膜 half-map FSC 曲线至 fsc.csv，另报告同编号半图和两半图之和的实空间 Pearson CC。默认最小 CC 0.9999、最大逐壳 FSC 差 0.001，可用 --min-cc 和 --max-fsc-delta 修改。它们是复现性阈值，不是分辨率标准。FSC 排除直流和无能量壳，不做掩膜、配准或锐化。两次输入必须使用相同的采样、半集、对称性和预处理。比较不能替代独立的结构学判断。
