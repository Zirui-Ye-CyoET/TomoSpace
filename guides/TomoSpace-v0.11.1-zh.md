# TomoSpace v0.11.1 实验室部署与操作指南

## 从 v0.9.7e 至 v0.10.0 离线升级

在有外网的电脑下载 Release 中的 TomoSpace-v0.11.1-Offline-run.tar.gz 和 SHA256SUMS-v0.11.1.txt。将两者上传到自己的 HOME。请先在所有浏览器保存工程，升级会停止本账号已登记的 Slurm 作业。

~~~bash
cd ~ &&
grep '  TomoSpace-v0.11.1-Offline-run.tar.gz$' SHA256SUMS-v0.11.1.txt | sha256sum -c - &&
tar -xzf TomoSpace-v0.11.1-Offline-run.tar.gz &&
grep '  TomoSpace-v0.11.1-Offline.run$' SHA256SUMS-v0.11.1.txt | sha256sum -c - &&
bash TomoSpace-v0.11.1-Offline.run --upgrade
~~~

也可以直接下载 .run，跳过外层压缩包的校验和解压。升级会读回旧版保存的七项站点配置，保留密码和证书。找不到配置时请使用下方管理员配置或在命令后追加原有七个参数。遇到无法确认归属的作业会中止。升级期间会等待停止完成，最长两分钟。安装失败会尝试还原原有启动器及设置，作业需要手动检查并重新启动。安装成功只代表已提交作业，请确认 RUNNING 和 HTTPS 日志。

## v0.11.1 颗粒交换快速上手

1. 已有数据时，在 Model Manager 点 Open 或在 Particles 点 + Import。选 STAR 及其参考表，或选一套 MOD、XYZ、POINT、PTS 中的一种并配上可选 MOTL CSV。一次处理一个格式家族。原生模型 JSON 单独打开。带线和轮廓的 IMOD 仍按模型处理。
2. 核对文件名匹配。优先采用工程中的映射，再尝试标准名称。歧义或无匹配时手动指定，Skip 会跳过对应数据。保存工程以保留 STAR 映射。
3. 查看预检中的行数、类别、姿态、网格和越界数量。确认采样再追加。PEET 单对文件归当前 tomogram，导入前请核对目标。多套按名称配对。没有可靠编号时，重复识别依赖原表内容与行号。改名或重排可能无法识别。重复提示可以只加新点、另建集、替换或取消。替换会删除匹配记录的编辑，请先保存副本。
4. 在 Review 打开 Inspector，按 ID 搜索，Locate 定位，切换 Current / Original、源网格体素 / 居中 Å。可复制 XYZ 与欧拉角。Restore geometry 只恢复原始几何，保留 QC。旧工程缺少来源快照时显示 Legacy，无法凭空恢复。筛选 Modified、Added、Excluded 和 Outside grid 便于复查。
5. Particle sets 管理当前 tomogram 中的集合。可重命名、复制、锁定、删除、从选区建集、合并或按类别、方向状态、来源拆分。多套数据导入时已分属不同 tomogram。合并和拆分替换选中的集合。副本保留来源行，请只导出其中一个版本。
6. Model Manager → Export 下的 Relion5 star / Relion3 star 快捷键作用于当前 tomogram。Particles → Export 可选当前集合与复核范围。两处共享验证流程。原生 Save 和 IMOD 模型保存仍保留几何用途。纯点 MOD 本身不能携带完整姿态。
7. Full pose 沿用完整姿态。Axis only 的轴向自转未知，默认以零自转初始化，也可指定角度或按种子和颗粒 ID 生成可重复的角度。Center only 不生成假角度。混合新表分为 particles.star 和 centers.star，选择 Oriented only 会排除无方向点。
8. 预览和正式导出都会在写入前重新解析生成内容，核对数量、位置和旋转。已知类别和原表受保护列也会检查。核验针对内存中的文件内容，不代替在外部程序中的验证。请检查最终保存回执。受管工程按格式独立编号，写至 Export/job001_relion5 等目录，最后写 export.json。中断后没有回执的目录不要继续使用。浏览器无工作目录时下载 ZIP。
9. Presets 只在本浏览器保存格式和转换选项。不会保存参考坐标或工程数据。切换数据后重新核对 bin、采样率与网格。后台任务窗口可以取消解析或验证。单个转换输入限制 128 MiB。
10. 未加载体数据时从欢迎页进入 Particle Converter。选择文件、参考表或 bin-1 尺寸和采样、输入与输出 bin。Preview 后点 Convert。界面与命令行转换器都生成新表并将位移合入中心。保留原表专属列请用工程中的 Patch source STAR。

### 在服务器终端转换

离线受管安装含命令行所需的 Node.js 运行时。单独部署源码或工作站包时，请准备 Node.js 22 或更新版。先用 --dry-run 核对。去掉该参数才会生成文件。不要向公共仓库提交数据或转换目录。

```bash
tomospace convert particles.star --tomograms tomograms.star --bin 4 --to peet --output ./PEET --dry-run
tomospace convert particles.star --tomograms tomograms.star --bin 4 --to peet --output ./PEET
tomospace convert T1.mod T1.csv --tomograms tomograms.star --input-bin 4 --to relion5 --output ./STAR
```

--bin 是输出分箱。--input-bin 指定点文件或 Relion3 star 的输入分箱。无参考表时可用 --size X,Y,Z 和 --pixel 指定 bin-1 信息。--name 指定点文件对应的参考名称。只有核对显示采样和越界中心后才分别使用 --accept-display、--accept-outside。用 --subtract 读取反号 MOTL 偏移。用 --legacy-half 读取或写入旧式半像素 MOD。

## 颗粒格式转换

### 从 STAR 导入

1. 在 Particle exchange 选择 Load STAR files。建议同时选择 particles.star 和 tomograms.star。优化集只提供引用，需同时提供引用文件。按 tomogram 核对名称、bin-1 尺寸、像素和 picking bin。
2. Relion5 star 用居中 Å 坐标。标记为显示像素的颗粒字段与 bin-1 采样不同时，确认两者满足倍数关系后才接受。原列保留。只有颗粒表时，无法从有取整的重建图可靠推断原始尺寸，请手动核实。完整参考尺寸除以 bin 后 XY 四舍五入、Z 截断。裁剪请填写 bin-1 单位的 Offset 并确认。
3. Relion3 star 使用零起点像素。检查 Relion3 star bin，尤其是缺少采样信息的文件。不同输入 bin 的文件请分批读入。修改输出 bin 会换算坐标和像素 Origin。需要原列回写时应恢复输入 bin。
4. 点击 Append matched particles。遇到范围外坐标，核对后可以保留全部原值或取消。范围外的点可能不可见。若成批越界，请检查参考尺寸、轴符号和偏移。
5. 保存 .tsp。原始表、来源行号、物理中心、完整姿态和网格信息随工程保存。原始姿态用于追溯，编辑后导出使用当前几何。未知方向与已知零角度分开表示。

### 从 PEET 导入

打开原始网格，确认 PEET bin。留空时采用 picking bin。MOD 或文本点文件应对应完整参考网格。文本每行按 X Y Z 写三个数，允许空白或逗号分隔。选择对应的 20 列 MOTL CSV，通过 pIndex 从 1 开始对应点位。相同行数不能保证配对正确，请核对文件来源。MOD 头与图像尺寸不同时先检查坐标系，确认后按给定网格读入，不会自动拉伸。

默认中心为点坐标加 MOTL 偏移。如果 CSV 表示原始位置减精修位置，导入时勾选 Subtract stored Origin offsets。旧模型的半像素选项应在读写两端保持一致。仅导入点文件时方向保持未知。

### 导出与复核

- 在 Advanced export settings 检查导出范围和预览。原表同版本优先使用 Patch source STAR。只选当前对象会省略其他行。未编辑的完整表可原样回写。VisibleFrames 等字段不会重新计算。
- Relion5 star 中的两组姿态转为 Relion3 star 或 PEET 时先合成完整旋转。反向新建表可以恢复等效空间姿态，但不能推断原先两组角的唯一分解。跨格式时保留原生工程，文件专属字段和原始编号可能无法携带。
- PEET 默认把位移合入中心，MOTL 偏移为零。需要原始 STAR 提取位置时选择 Preserve source offsets，勾选 MOTL offsets，回读时选 Subtract。默认方向参考为 +Z。没有姿态的颗粒单独输出到 undirected 目录，不生成虚假的方向。
- 用相同参考网格回读，按颗粒核对中心与姿态。MOD 使用单精度，文本可有舍入。姿态应比较旋转矩阵，欧拉角数字不必逐项相同。坐标转换验证不包含外部重建或图像配准验证。

## 保存、恢复与冲突处理

- **正式保存**。按 Ctrl+S 或在 Session 中点 Save。先确认保存回执中的路径和文件名。保存过程中又做的修改会继续显示为未保存。重要操作后主动保存，退出前等待回执。
- **恢复点**。默认在停止编辑 8 秒后尝试，另每 30 秒检查。加载、重连、工具操作或标注尚未完成时会推迟，浏览器挂起也可能延迟。关闭网页或节点故障前尚未写完的修改可能丢失。Session 中可关闭定时恢复，切换工程前仍会保护未保存的修改。
- **故障后**。重启服务，重新打开服务器上的同一会话。如果提示有更新的自动恢复点，确认可先查看，取消会打开正式文件。核对数据、标注和 QC 后再保存。也可在 Session 的 Recent sessions 下展开 Recovery points，或从欢迎页浏览恢复文件。独立打开的备份建议 Save As 到新名称。仅有自动保存而从未手动保存时，请在原工作目录查找恢复点。
- **存放位置**。服务器把文件写入 Project，恢复点位于 Project/.recovery。每个文件名最多保留本版最近 5 个自动恢复点和 5 个手动覆盖前版本，旧版备份不参与轮换。纯浏览器模式的恢复副本仅在当前浏览器的 IndexedDB，清理站点数据会删除它们。不要用相同名称保存不同会话。
- **冲突**。两个窗口打开同一份服务器工程，先保存者成功。另一个窗口应点 Save As 另存并核对差异，不能自动合并。禁止混用旧服务同时编辑同一目录。保护范围为工程文件，外部源数据和 Library 数据库需要独立备份。
- **兼容性**。延续 TSP2 和 schema 1。旧版空白会话进入 Start。旧版复制会话若内外 ID 不一致，只在受管理的会话内提示作为独立副本检查。原始数据需仍可访问。备份整个工作目录并保留 MRC，单个 .tsp 无法替代原始数据。
- **集群验证**。使用测试工程保存、重新打开、修改并恢复一次，确认该挂载点支持文件锁、原子重命名、目录同步且配额足够。若出现 Save failed 请勿直接关闭页面，先排查服务、权限和磁盘空间。

## 六个工作区的变化

1. Library 勾选多个日期后可以保存为动态筛选器。点条件上的 × 可单独移除，Clear filters 也会清除日期和 OR 状态。以前的筛选器若未写入日期，需要重新勾选并保存一次。
2. Start 选中数据后编辑属性。输入像素尺寸按 Enter 仅更新工程草稿，确认 Start 后生效。支持写入的桌面端仍需明确确认磁盘修改。批量改名只改显示名。已有 Bin4 数据在 Current bin 填 4，保持 Resample 关闭。只有生成 Bin8 时才勾选并填写 8。
3. Gallery 可分别按完成进度和 Decision 过滤。已选 Keep 但未 Done 仍属未完成。排序会用于 View、快速 QC 和 Send to Summary。筛选会保留之前的选择，只需要当前筛选结果时先用 Select all。
4. Linked Mask 和 Score map 分别显示首个相应链接的中央层。Tomogram + Mask 仅适用于与原图匹配的网格，青绿色表示大于零的采样点。缩略图只用于定位，细小结构请用 Navigate 复核。Auto · Highest contrast 从 Z 剖面找高对比度层，XZ cross-section 不代表实测厚度。
5. View 和 Navigate 的参数修改显示 Pending，Apply 才会改变滤镜，Auto 估算并应用，Reset 取消。已校准正交视图可选 Å，未校准或斜切视图使用 cyc/px。物理滤镜在不支持的平面暂停。3D 不显示二维比例尺设置。
6. Summary 用 Center slices 时每套数据可单独替换成 Snapshot。比例尺仅应用于自动切片。Dimensions & voxel size 对截图显示来源体数据的信息。导出 TIFF、JPEG、WebP 时，工程内另存 PNG 预览。旧版自带的未压缩 RGB TIFF 也可预览。

## 对象属性

在 Navigate 中选择对象。引导模式可用 Edit particle set、Edit filament 或 Edit membrane 进入高级属性。只有空对象可改 Type。More · Naming 中，Instance 单独改名，Basename 可按 Enter 或点击 Rename all 批量改名。锁定后须先解锁才能修改。

| 对象 | 常用操作 | 生效条件 |
|---|---|---|
| Particle set | 设置 Diameter (nm) 或 Radius (vox)，二者联动 | 直径 = 2 × 半径 × X 轴体素间距（Å）÷ 10。例子为 4 Å/vox、直径 10 nm 对应半径 12.5 vox。缺少标定时使用体素。旧工程仍保存体素半径。 |
| Filament | Line width 调整轨迹线宽。Smooth curve 控制平滑。Interval 设置采样间隔 | 调线宽不改变采样间隔。3D 颗粒总览线宽上限仍是 3 px。Generate Particles 保留来源和版本关系。Standalone samples 生成独立点集。 |
| Membrane | Line width 设置轮廓线宽。Open contour 控制开口。Loft 工具用于轮廓间插值和表面操作 | 线宽不改变膜的几何位置或真实厚度。 |
| Segment | Brush 显示半径，Slab 显示深度。Ball 只适用于 Brush | 切到 Polygon 或 Lasso 时原球形笔刷回到 Plane。Density range 显示密度上下限，布尔操作显示另一标签，Remove islands 显示最小体素数。 |

关闭 Show radius 时颗粒显示为小标记，修改半径仍会影响后续使用该尺寸的工具。Class、Score 或清洗预览可覆盖基础色。Warn within 只警告，Prevent overlaps 会阻止重叠选点。

Spatial Selection 根据参考对象切换标签内外、近曲线或近表面。Cleaning Pro 在 k-NN 和 Radius 间切换对应参数。Axial 不判断方向翻转。Inside / Outside 使用中心所在侧，Near 和 Custom range 才使用 Side。更换 Score 或 Mask 后重新确认空间对齐。手动 Roll 和 PEET 原点偏移只在相关模式显示。

Show XY thumbnail 控制侧栏缩略图。Overlay opacity 独立控制主视图叠加。两者不改变分割数据。旧版输入和修改参数的测试使用合成体数据，正式分析前仍需核实实际体素间距、采样及坐标映射。

## 常用入口

- 比例尺恢复早期样式，默认白线白字，取消黑色底框。亮背景可选细描边。已保存到截图中的像素保持不变。
- 右上角齿轮打开 Settings。自动恢复、布局、主题、内存预算、切片预取和快捷键集中在这里。Web 连接正常时不显示常驻浮框。退出请用 Sign out。待接收文件、掉线和登录失效仍有提示。
- 悬停 Tasks 查看队列，点击固定，再点解除固定。Library 的 Edit tags 管理标签，Import / export 导入 QC、导出 CSV，Source tools 负责修复链接和固定目录。
- Start 用 Apply to session 只修改工程内的像素尺寸。Write original 会写入原始文件头。View 中在 Quality 导出 QC。快速打分时按空格截图，与 S 共用格式和自动书签选项。
- 本地导入 Mask 后在对象树选择并点击 Use mask。叠加透明度在 Masks · Calibration 中调整。三维表面采用抽样，在薄结构边界请核对正交切片。
- 通过 Labels & instances 扫描连通区域，核对数量和坐标，再生成中心。挑选可用 Center、Axis 和 Full 三种模式。通过 Particle Gallery 统一复核。Cleaning Pro 下展开分数、掩膜或丝状工具。Export 提供高级格式和 ZIP。取消了单独修改选中高亮颜色的入口，保留 Class、Score 和清洗着色。
- 旧工程建议先另存副本。旧版浏览器恢复区首次打开时补齐缺少的存储区。若提示升级受阻，请保存后关闭其他同站点标签。未曾成功写入的数据无法补回。

## 第一次使用

在 Navigate 里打开一套数据，点击 Particles，再点右侧 Tasks。左栏 Objects 显示对象，右栏按当前操作更新。+ Add 可随时回到任务选择。Focus 收起复杂参数，Advanced 恢复原有工具。Tasks 中取消 Show tips 可关闭底部提示。Exit 退出任务面板，工程仍须保存。

| 想做的事 | 操作顺序 | 确认结果 |
|---|---|---|
| 只有中心的核糖体 | Particles → Center Only → 逐个点击 → Finish Picking | Review 核对颗粒数，未知方向保持未知 |
| 已知极性的膜蛋白 | Particles → Directed → 先点尾再点头 | 以中点为中心，Flip last axis 可纠正最近一对，绕轴角未知 |
| 沿丝等距采样 | Tasks → Trace filaments → 点击控制点 → Finish tracing → 调整 Spacing nm | 右侧 XY 小图和数量用于预览，Generate Particles 才生成颗粒 |
| 已有分割 | Segment → Import Mask 或选已关联 Mask → Create Surface 或 Extract Centers | 检查标签、连通区域和当前裁剪范围 |
| 已有 STAR | Particles → Import Particles → Particle exchangeR → Grid & matches | 核对名称、像素、binning 和范围，再追加匹配颗粒 |

### 从膜到颗粒

1. 在原始网格关联 Mask。存在多种正值时请显式选择 Label ID 或阈值，再导入并分析。单个连通区域可直接生成表面。多个区域可选最大区域、ID 列表或体素数阈值，合并建面最多选 300 万个前景体素。裁剪边界会带来人工切面。
2. 用 Inspect normals 核实朝向。Pick on Surface → Start Picking 后点击中心，使用最近三角面的法向。Offset nm 沿法向移动点击位置，不会自动吸附至表面。附近法向冲突或膜的两侧过近时应人工检查。超出范围的轴不生成。
3. Orient Existing Picks 只给已选、未锁定且无已有姿态的合格中心补方向。一次最多检查 300 万个中心与面的组合。Sample Surface 对三角形重心做间距筛选，采样数量受网格密度影响，最多 2 万颗。这些候选标为 Uncertain。请在真数据上检查极性和漏采，不能直接当成精修结果。
4. 左栏选颗粒集，Review → Particle Gallery 查看截面。Filters 中按类、分值、状态等筛选。Rejected 仍可能参与导出，明确 Exclude 后才排除。Clean 打开原 Cleaning Pro，作用于当前 tomogram 全部活动且未锁定的颗粒集，务必先核实预览。
5. Export 默认针对当前集，可选全部纳入、仅 Accepted 或仅选中。CSV 和 IMOD 快捷导出使用当前网格体素坐标，CSV 只含 ID、中心和复核状态。RELION / PEET 使用原有坐标转换和检查。多套导出或调整详细参数请打开 Advanced export settings。

### 对象管理

单击选择，双击定位首个实例或查看表面。Ctrl 或 Shift 多选，F2 改名，Delete 删除前会确认。Surface 版本保留。切换或删除前先完成当前绘制。Source history 可查来源。丝状几何或采样间隔修改后需主动更新，避免覆盖已复核的结果。旧工程建议先另存副本。


## 三个模块共用的工作台

在 Navigate 打开数据，再从 Model、Particles 或 Segment 进入工作台。顶部标签可以直接切换。操作范围是当前一套数据。建议先另存一个工程副本，旧版能否保留新版字段未经验证。

### 颗粒复核与导出

1. 进入 Particles → Particle Gallery。Orthogonal 查看正交截面，Pose aligned 按颗粒局部坐标查看，带星号的截面已对齐。只有中心时保留原轴，只有方向轴时绕轴角不确定。Width nm 控制视野。Table 显示数值。
2. 可以按集合、类别、审核状态、是否纳入和数值区间筛选。Sample map 读取已关联且同网格的 Score 中心值，限 Original。Assign 写入独立的自定义分值。Read preview metrics 读取当前 Cleaning Pro 预览，缺失值不代表零。
3. 单击多选，双击定位。Select filtered 跨页追加，Clear 清空。切换筛选不会清空已选项，批量操作前检查底部总数。Selected only 可并排比较。Use in 3D 将选择交给现有的颗粒视图。
4. Save IDs 固定成员，Save filter 保存筛选条件。先输入名称再保存。Load 支持替换、并集、交集和差集。临时清洗指标请保存 ID。选择组按当前网格保存，更新来源后不会自动猜测新成员。
5. Z、X、C 分别标记 Rejected、Uncertain、Accepted。**Rejected 是审核意见，仍可能导出。** Exclude 排除，Include 重新纳入。锁定对象跳过批量修改。隐藏只影响显示。关闭工作台后可使用原有撤销功能回退模型编辑。
6. Generate Particles 再次发送时，Append 保留两套，Update 归档旧集。仅来源、位置与方向等匹配时迁移复核结果。Versions 可查看来源变化、恢复历史集或导出工作台操作记录。恢复会提示归档同来源的其他活动版本。归档和已交接的来源不参与常规颗粒导出。原生 Model 文件保留编辑信息。
7. 新建 RELION-5 表时普通和丝状颗粒分文件，检查 tube ID 和轨迹长度。回写原表仍优先选 Patch。导入源行重复时先检查是否有重复活动集。保留原 STAR 以便外部核对。

### 标签、实例和表面

1. 先在 Start 关联 Mask，检查校准。回到 Original，打开 Segment → Labels & instances。选择已匹配的 Mask。Positive 取正值，Label ID 取指定值，Above 取严格大于阈值，Range 包含两端。Import as editable label 建立独立标签。原文件不会改写。
2. 分析前确认 Crop、Z range。Analyze instances 按面相接的六邻域跨层合并。列表显示最大的 500 个实例，全部结果可导出 CSV。坐标为当前网格 XYZ 体素中心。面积含裁剪切面。Isolate、Remove、Keep ≥ min 会把当前分析范围的结果写入新标签。
3. Centers ≥ min → Particles 生成待复核的中心点。凹形物体的几何质心可能在外部，请检查。Create surface 从选中实例提取体素边界。也可以在 Model 中选中具有等量顶点、层序不同的 XY 轮廓，使用 Surfaces → Loft active membrane。
4. 在 Surfaces 切换投影、检查青色法向和金色面片。较大网格仅抽样显示。Smooth、Simplify、Reverse normals、删除面或手工补三角形均创建新版本。面与顶点编号从 1 开始。简化可能改变拓扑，补面后请检查绕序。OBJ 以当前网格局部 nm 输出，CSV 中 laplacian_nm 是邻域位移幅度，不能直接当作曲率。
5. 在图库选中无方向的手动中心，切到 Surfaces，设最大距离与轴长，选择 Orient selected centers。确认后使用最近三角面法向。已锁定、已排除、已精修及已有方向的颗粒受保护。方向依赖绕序，须人工核对。
6. 分块处理每块最多 4,194,304 体素，XY 单层超限请裁剪。最多 150 万个连续前景段。提取表面限 300 万前景体素、单次 25 万三角形，同工作区累计 50 万三角形。工程未压缩大小上限 512 MiB，复杂标签建议分工程处理。

### 丝状轨迹

在 Model 选中一条丝的实例，进入 Filament。Step nm 为沿轨迹步长，Pixel nm 为横向采样间距。Straighten 生成宽 65 像素的纵向展开图。单击某一列查看对应法向截面，单击截面定位。最多 1024 个采样位置。长丝可调大步长。PNG 使用显示灰度和最近邻采样，定量处理请回原始体。Mapping JSON 含中心、局部物理坐标轴和采样参数。保存 Session 后再次打开可恢复选择组、表面和工作台历史，临时预览需要重新计算。

## v0.11.1 首次使用

- 默认不申请 Slurm GPU。Windows 请用启用硬件加速的浏览器。打开 View 或 Navigate，进入 3D，打开 Studio → Rendering。Local grid 默认 Full · R8，GPU cache 默认 768 MiB。先出现快速预览，完整纹理就绪后状态显示 WebGL2 · Full R8。此时在当前网格内旋转、松手由本地完成。移动时保留画布像素和源网格，沿射线最多取 192 个样本，静止后增加沿深度的采样。Full 表示空间网格完整，不代表原始数据精度。
- 在 Performance 查看下载进度、常驻纹理量并用 Measure orbit 测试。建议以实机结果判断。若显示 Adaptive 或服务端渲染，请检查显存预算、硬件加速及浏览器三维纹理上限。较大体积可在 Navigate 裁剪到预算内，按需分块加载，Full · ROI 只覆盖当前范围。换范围需要重新传输。Server only 可禁用本地纹理。
- 一套 1024×1024×512 R8 约 512 MiB，Float16 约 1 GiB。Apply Mask 另用一张最近邻二值纹理，约 512 MiB。先调高缓存预算再用对应功能。最多缓存两套，开启 Preload next if it fits 时，在空间足够时预取下一套。缓存预算只估算常驻体纹理，上传暂存、画布、驱动和预览需额外空间。内存紧张时选 Adaptive + server。WebGPU 是可选实验管线，需要安全上下文、兼容设备、WebGL2 和额外一份纹理空间，Surface、Mask 和切片仍由 WebGL2 处理。
- 显示纹理按体数据抽样灰度区间归一化。完整体可直接供普通 XY、XZ、YZ 和 Slicer 显示。切片显示回读为 8 位。极端灰度可能被截断，定量复核请使用 Original、Server only 或原始文件。原始精度数据、部分滤镜及超限切片仍会请求服务器。
- 在 View particles 的三维窗格，左键拖动旋转，左键单击点选，Shift 拖动追加框选。切到 Box select 可直接左键框选。中键平移，滚轮缩放。浏览器插件或触控板有独立后退手势时请使用左键。
- 在完整本地三维视图中保存同一视图的至少两个关键帧。Camera path & video 勾选 HD path 再 Record path，会按画布比例以短边 1080 像素重绘，不包含标注。普通录制保留画布标注。二者均为实时 WebM，最长两分钟，实际帧率取决于硬件，录制期间请保持前台。

## Adaptive + server 模式及通用工具

1. 进入 Navigate 的 3D · DENSITY 或 View 的 3D，打开 Studio。先用默认 Eco 旋转，观察松手后的本地补帧和服务端最终图。开启 Local refinement before native frame 可在原网格结果返回前显示较细的本地预览。初次下载、软件渲染和 Server only 下可能没有本地帧。
2. 再试 Balanced 或 High。24、64、128、512 MiB 是单套显示纹理的预算，缓存最多两套，另有画布及驱动开销。Ultra 会增加网络与显存负担。纹理为 8 位显示采样，不能用于定量测量。Target FPS 是调度目标，无法保证实际帧率。
3. 在 Projection 比较 Maximum、Minimum、Volume 与 Surface。Transfer & lighting 提供五点曲线与预设。Surface 使用梯度和局部遮蔽近似光照，噪声会形成假表面。纯 NumPy 后备不支持此模式。Clip & focus 可沿三个轴及相机深度裁剪，在 Navigate 主三维视图用 F 聚焦，Reset clip 复原。以上操作不改 MRC。
4. Layers 管理已配准的 Mask、Score 和模型叠加。先核实网格与坐标系，在切片上比较显隐、透明度与顺序。三维 Mask 为表面采样，无法代替网格模型或任意体数据融合。Image settings 可复制归一化的黑白场、亮度、Gamma 与反相设置，用 To selected 应用于已选数据，或与 Compare 联动。
5. Camera bookmarks 输入名称并 Save，保存项目以保留书签。Camera path & video 在同一视图设置两个以上关键帧，用 Seconds per leg 调节每段时长，Play 预览，再用 Record path 录制。Record viewport 录制当前画布，Stop 提前结束。浏览器须支持 WebM MediaRecorder，最长两分钟。录制包含可见标注并受实时掉帧影响，不是离线逐帧高清输出。服务端工作目录检查 Movie，独立页面检查浏览器下载。Snapshot 可保存静态 PNG。
6. Performance 可暂停、固定和释放本地纹理，查看统计并导出报告。Measure orbit 用于比较相同机器与数据下的交互。另可在已分配资源的计算节点用 tomospace benchmark --size 256 --frames 5 测试合成数据，输出到当前目录 Benchmark。1024 档需预留至少 2 GiB 临时文件空间及额外内存。已获 GPU 资源时可加 --gpu。服务端耗时不含网络、浏览器与显示刷新。

## 服务端与自适应三维渲染

- 默认安装和 `tomospace start` 均不申请服务器 GPU。View 选 3D，Navigate 打开 3D · DENSITY 并启用 Volume。第一次进入等待一帧，客户端有硬件 WebGL2 时会在后台取当前图的显示纹理，默认每张 24 MiB，最多缓存两张。旋转时显示 WebGL2 · motion，停下后用服务器原始网格重绘。运动纹理是近似采样，薄结构和 Mask 边界请用静止图与原始正交切片确认。没有硬件加速时走服务器预览。
- 站点允许 Slurm GPU 时，先加载站点提供的 CUDA Toolkit 模块，确认 nvcc 可用。首次安装或升级时可以在脚本文件名后加 `--gpu`，例如 `bash TomoSpace-v0.11.1-Offline.run --gpu --upgrade`。这会为该次服务申请一张 GPU，作业运行期间持续占用。默认的 `--upgrade` 仍然不申请 GPU。GPU 模式需要站点提供编译器、驱动和 CUDA，离线包不包含这些系统组件。
- 已安装时先保存工作。运行中切换使用 `~/.local/bin/tomospace restart --gpu`，恢复默认使用 `~/.local/bin/tomospace restart`。无作业时使用 `~/.local/bin/tomospace start --gpu` 或 `~/.local/bin/tomospace start`。已有作业时重复 start 不会替换它。重启会中断连接，需要重新登录。GPU 资源不足时可能排队。
- 在 View 的 3D 状态栏看实际后端。CUDA 0 指作业内第一张逻辑卡。CUDA 模式在首帧探测成功后按视口大小请求图像，最长边 1024 像素。若显示 CPU 或 NumPy，请检查 `tomospace status` 提示的日志和作业资源。CUDA 编译或调用失败会回退，作业仍可能占用 GPU。遇到这种情况请保存后重启为普通模式。请求耗时包含网络与处理，不能直接换算成浏览器实际帧率。
- 这是个人账户服务，不能将个人登录密码共享给多人。生产环境请遵守站点的访问控制与 GPU 计费规则。

## 项目与操作

- Start 和 Gallery 删除只影响当前 Session，原始文件和共享 Library 保留。Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。最后一套被移除后可直接在 Start 撤销。项目 Library 删除有独立确认及撤销，可能影响其他 Session 的检索。撤销历史仅在当前会话有效。
- 新保存的 TSP 保留尚未确认入库的状态。旧 TSP 没有这个字段时按已入库处理。QC 标签输入片段仅用于匹配，点候选替换片段，Enter 或离开输入框提交，Esc 放弃。
- 在 Start、Gallery 的 Links… 或 Segment 的 Links… 管理 Mask、Score、Leveled 和 Bin 关联。正在使用的版本请先在 Gallery 切回 Original。解除前单独保存重要派生标注。Unlink 保留磁盘文件，窗口内可 Undo unlink，最后保存 Session。
- 在 + Score / Mask 一次选多张 Mask，检查每一行对应的原图。Apply all 只在本次批量操作有效，按各自原图的像素间距逐一校准，保留原始头文件。尺寸、轴序或校准后原点不一致的文件不自动应用。间距修正不能替代图像配准。写入原始头仍需单独确认，Web 模式禁用。
- Slicer 连续调整显示已到达的切片，停止后按当前质量重绘。3D 运动预览限制沿深度的采样数，静止恢复完整采样。精确判断请等待预览结束。切片和体渲染显示后端和请求耗时，耗时不等于显示帧率。安装时若缺少支持 OpenMP 的 g++，可能退回较慢的 NumPy。默认 Slurm 作业不占用 GPU。
- 本版更新了 STAR 与 PEET 交换。建议先复制一份项目，核对真实数据的关联、标注、切面和导出。

## 给同学的操作步骤

1. 通过 SSH 登录自己的 Linux 账号，进入管理员放置安装包和 TomoSpace.site 的只读目录。先保存并关闭旧项目，用 squeue 确认自己没有正在运行的 tomospace 作业。无需 sudo，无需激活 Conda。
2. 执行下面第一行，设置并确认独立密码，最短 8 个字符，推荐使用密码管理器生成 12 位以上随机密码。旧配置匹配时沿用密码。第二行可随时查看地址和作业状态。

~~~bash
bash TomoSpace-v0.11.1-Offline.run
~/.local/bin/tomospace status
~~~

3. 等待作业 RUNNING，检查日志中 HTTPS 已启动。在本地 Windows、macOS 或 Linux 浏览器打开输出地址。测试用自签名证书须在浏览器中与 SSH 安装输出逐字核对 SHA-256 指纹。证书不符请停止登录并联系管理员。新安装用户名为 Linux 用户名。不要分享密码、证书私钥或浏览器会话。
4. 关闭 SSH 后 Slurm 作业可以继续运行。默认 8 小时、8 CPU、64 GiB、无 GPU。作业到期前保存。重新登录后运行以下命令之一。

~~~bash
~/.local/bin/tomospace start
~/.local/bin/tomospace stop
~/.local/bin/tomospace passwd
~/.local/bin/tomospace restart
~~~

改密后重启生效。停止前保存所有设备上的更改。一个账号可多端访问，避免同时编辑同一 Session，修改不会自动合并。更新前先停止，再用 tomospace update 加已校验安装包的绝对路径。旧 Web 配置备份在 ~/.config/tomospace-web/pre-097e.json，含敏感信息，请勿分发。

## 管理员一次配置

在 GitHub Releases 下载校验文件和所需安装包，在同目录执行 sha256sum -c SHA256SUMS-v0.11.1.txt --ignore-missing 并确认所用文件 OK。离线版针对 x86-64 Linux、glibc 2.28+、CPython 3.12，内含 NumPy、SciPy、aiohttp 及依赖的 wheels。在线版需可访问 PyPI。两者均需系统提供 Python venv/ensurepip、Slurm 命令、OpenSSL、flock、常用 GNU 工具和登录节点与计算节点可见的相同路径。视频导出另需 FFmpeg。普通工作站没有 Slurm 时使用 Workstation.zip，参见 QUICKSTART.txt。

在受信只读目录将安装包与纯文本 TomoSpace.site 放在一起。每人一行，字段以空格分隔，不支持带空格的路径，不填密码。以下为示例地址，须替换。

~~~text
# username bind_ipv4 browser_host partition node port python shared_root
alice 192.0.2.11 alice.example.org lab gpu01 8765 /opt/python312/bin/python /srv/shared
bob 192.0.2.11 bob.example.org lab gpu01 8766 /opt/python312/bin/python /srv/shared
~~~

每个 Linux 用户独立进程、配置和作业。需要 IT 预先授权浏览器到目标地址的同端口 TCP 转发，限制来源网络。每个同时运行的服务须独占节点 IP 与端口组合。浏览器 Cookie 不按端口隔离，不同用户请用独立受信主机名和可信证书。单个 TCP 转发不能同时供多人独立部署。生产环境由管理员配置域名和 TLS，参见 [HTTPS 配置](TomoSpace-v0.9.7d-zh.md) 中 configure 的证书参数。不要将服务直接暴露到互联网。自签名测试证书有效期 90 天。

没有站点文件时，首次在安装命令末尾依次加上示例行中用户名之后的七个参数。地址与旧配置不同会中止，需要检查证书和配置。默认工作区 ~/TomoProjects，新安装可浏览个人 HOME 和指定共享数据目录。其他科研数据目录可用 configure 的重复 --data 添加。Web 仅向工作区写入，原始文件只读。隐藏目录、未授权路径和 Linux 权限不足的目录受保护。若共享目录为软链接，请确认实际目标也在授权范围。

## 组织与导入

- New Session 选择工作区、Project、日期和 Session 名，进入 Start 添加 tomograms。单日保存到 工作区/课题/日期/Sessions/会话/Project/，All dates 保存到课题下的 Sessions。可复用 Library 中的记录。
- Open Session 可恢复工程。重命名修改显示名，保留物理路径。Duplicate 基于最近落盘的 TSP 建立独立副本，不复制原始体数据或整个导出目录。Archive 可以恢复。已有项目仍可用原 .tsp 打开。
- Web 的粒子导入默认使用 Browse Server，支持 STAR、MOD、PEET CSV 和 XYZ 等，单文件上限 128 MiB。可搜索、扫描子目录、用 Ctrl 或 Shift 多选。Upload local 才会访问本机文件。

## Mask 复核

在 Segment 用 Load / calibrate mask 关联对应原图，核对尺寸、轴序、像素间距和配准。选择 Mask 并启用叠加。XY、XZ、YZ 可以切换填充、轮廓和透明度。3D 为采样表面预览，薄结构的位置和厚度请回到正交切片核对。

在 Particles → Cleaning Pro 启用 Mask，选择同一张已校准的 Mask。首次计算全图距离场可能需要等待。使用原始体素的物理距离，负值为内部，正值为外部。默认中心距边界 30 Å 内单列复核，可改 Margin。Particle radius (X) 在 Margin 上再加按 X 轴间距换算的半径。Unknown 需要检查配准和坐标。

- Select outside 选中可见外部颗粒，核对后按 Delete 手动删除。Block outside 直接排除明确外部颗粒，可 Undo，不改原始 STAR。边缘和未知点不会随一键排除被删除。
- Review boundary particles 逐个查看，1 / 2 前后移动，Z 标记排除，X 跳过，C 保留，Ctrl+Z 撤销本次复核决定，Esc 离开。先点击 Apply 提交复核结果，再改变筛选条件，以免预览重置。按住 H 检查原始切片。
- 使用正式数据前，建议先在副本上核对几颗内部、外部和边缘颗粒，并保存后重开确认。
