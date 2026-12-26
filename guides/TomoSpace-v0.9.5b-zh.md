# TomoSpace v0.9.5b 使用与升级指南

本版沿用 v0.9.5 的项目和颗粒格式。重点是远程浏览、Model 审阅工具和客户端统一。重要项目请先另存一份，并保留原始 MRC、关联图和变换文件。

## 1. 在工作站升级

1. 保存当前项目，在 Windows 托盘退出旧版 Bridge。解压 Workstation.zip，把其中的 Server.tar.gz 传到 Linux 的新空目录。
2. 在该目录执行以下命令。系统安装只做一次，日常使用无需 sudo 或激活 Conda。若只下载了 Linux 包，可以沿用已配置的 Windows Bridge。

```bash
sudo apt-get install python3-numpy g++ ffmpeg
tar -xzf TomoSpace-v0.9.5b-Server.tar.gz
sudo bash install-system.sh
type -a tomospace
/usr/local/bin/tomospace --check
```

3. 确认输出为 0.9.5b。安装程序会保留原版本目录，切换系统入口。若有个人旧版或别名抢先命中，可直接运行绝对路径。系统安装依赖 /usr/bin/python3 和系统 NumPy。编译 CUDA 需要可用的 nvcc 和兼容的驱动，缺少时可用 CPU。
4. Windows 运行 TomoSpace-Bridge.cmd。首次按提示输入 SSH 用户、服务器和端口。需要修改时在 CMD 里执行 `TomoSpace-Bridge.cmd -Configure`。已配置密钥或代理且确认过主机指纹后，可运行 TomoSpace-Background.cmd 常驻托盘。连接期间请勿分享浏览器会话链接。
5. 在常用 SSH 终端进入可写的工作路径，按需选择一条命令。

| 命令 | 作用 |
| --- | --- |
| `tomospace &` | 新建或导入项目。默认工作目录在启动位置的 TomoSpace 子目录 |
| `tomospace "one volume.mrc"` | 单个支持的文件直接进入 View |
| `tomospace *.mrc` | 多个文件进入 Gallery，双击进入 View，点 Navigate 进入详细操作 |

从欢迎页导入项目时选择 Linux 上的 .tsp。在 Start 中通过 +Tomo 继续添加文件，Delete 只从列表移除，Ctrl+Z 可在当前会话撤销。重开项目会清空旧的删除撤销记录。工作目录与原始数据目录可以分开。

## 2. 保持原始像素网格浏览

- 使用 View 的 Adaptive 浏览。远程常规正交切片按原始网格传输 8 位显示值。需要浮点切片时手动选 Original，传输量通常为显示模式的四倍。Preview 用于主动预览。不要把显示灰度当成原始密度进行定量分析。
- 在浏览模式下中键播放或暂停，Esc 停止。Movie 中选择轴、范围、循环方式与帧率。Buffer 有 Quick、Steady、Long 三档，分别预备 8、32、64 帧，实际数量受缓存上限约束。View 默认 Quick，Navigate 默认 Steady。
- 播放以 20 FPS 为默认目标。等待迟到的帧会降低实际速度。悬停在播放状态上可看帧间隔 P95 和缓存量。网络不稳定时可提前增加缓冲。即时滚动更重要时可缩短缓冲。
- View 会推迟尚未开始的侧视图及 Z 分布读取。Navigate 播放时刷新当前平面和辅助线，停止后同步其它视图。Movie 可导出灰度 PNG ZIP、FFV1 MKV、H.264 MP4。导出不包含标注叠层，后两者依赖 FFmpeg。

## 3. Model 高级工具

进入 Navigate，按 M 打开 Model。先核实像素尺寸及单位。以下工具按当前对象操作。

### Particle Cleaning

1. 在 Gallery 关联 Score、Mask 后，用 Compare 核对方向、原点、对齐和实际空间位置。回到 Original 数据网格。仅做距离去重时可以不选关联图。
2. 展开 PARTICLE CLEANING。设置 Duplicate radius，单位 nm，填 0 关闭去重。可选择 Score map、Mask 并设置阈值。使用地图时须确认 I checked spatial alignment。
3. 点 Preview。只对当前裁剪范围内的中心做检查，读取最近体素。低于 Score 下限或小于等于 Mask 阈值的点将被选中。在其余点中按分数从高到低保留相邻点，分数相同或没有分数时按列表顺序处理。
4. 检查高亮后优先用 Mark rejected 保留记录，确定要移除时使用 Delete 并确认。可按 Ctrl+Z 撤销。更改参数、对象、裁剪或选区后重新 Preview。
5. 网格不匹配、越界或非有限值会阻止操作。尺寸相同也可能存在镜像或错位，软件无法代替人工对齐检查。

### Filament 与 Membrane

- 在 Filament 的 TRACE INSPECTION 中设置最大转角和点间距，点 Scan traces 查看异常数量和原始折线总长度，Next issue 依次定位。缺少方向的连续性检查结果会显示 unknown。清理前会用当前参数重算。
- Membrane 的 MEMBRANE LOFT 中，Measure surface 显示不含端盖的三角网面积，单位 nm²。要生成标签，使用至少两个不同 Z 层上的闭合 XY 轮廓，每层一条，保持顶点数、起点对应关系和绕向一致，再点 Interpolate to label。插值只适合对应轮廓，请检查中间层。

### Segment

在裁剪范围中选择 Keep largest 保留最大连通域，或 Remove islands 删除少于 Min voxels 的小区域。以三维六邻接判断，边角接触不相连。点击 Preview in crop 检查再应用。单次最多 16,777,216 体素，裁剪边界外的连通关系不参与计算。

## 4. 验证边界

本版没有更改 RELION 或 PEET 角度约定。不同软件的坐标、方向、分箱和多次往返验证列入 v0.9.6。请勿把版本更新视作外部软件兼容性认证。旧版操作细节见同仓库 guides/TomoSpace-v0.9.5-zh.md。
