# TomoSpace v0.9.1a 完整使用手册

适用版本为 **Linux 工作站系统安装版（Ubuntu + Windows SSH Bridge）**、Linux 个人安装版与 Windows 桌面版。软件按钮与提示统一为英文，本文保留界面原名方便检索。

### v0.9.1a　工作站服务端性能、显存回收与重采样优化

- **升级步骤（Ubuntu 工作站统一安装）**　先保存项目并退出旧版 Windows Bridge，在 Linux 工作站执行：
  ```bash
  mkdir -p ~/TomoSpace-install-0.9.1a && cd ~/TomoSpace-install-0.9.1a
  tar -xzf ~/TomoSpace-v0.9.1a-Server.tar.gz
  sudo bash install-system.sh
  /usr/local/bin/tomospace --check
  ```
  安装过程会自动检测 `g++` 与 `nvcc` 并编译 `ray_cpu.so` / `ray_cuda.so` 到 `/usr/local/lib/tomospace/0.9.1a`。普通用户直接运行 `tomospace &` 或 `tomospace sample.mrc`，无需 `sudo`。
- **原生精度 3D 渲染与显存自动释放**　3D 体渲染在保持原始体素网格的前提下，直接按 `int8`/`uint8`/`int16`/`uint16`/`float32` 原生精度缓存与计算（非 Float32 卷可减少 50%–75% 内存与显存占用）；CUDA 输出缓冲跨帧复用；空闲超过 90 秒（可用 `TOMOSPACE_IDLE_RELEASE` 调整秒数，设 `0` 关闭）自动释放 GPU 显存与主机体数据缓存，降低多用户共享 RTX 4090 时的显存竞争。
- **自适应多线程与并发切片优化**　CPU 渲染与重采样自动按进程可用核心数分配 OpenMP 线程（可用 `TOMOSPACE_THREADS` 指定）；`YZ` 切面与后台 `projection`/`profile`/`proxy` 解耦，`Stripe` 升级为多段 LRU 块缓存并新增 `MemmapPool` 句柄复用；HTTP/1.1 Keep-Alive + 分块流式帧传输 + 首屏 Gzip 压缩显著降低 SSH 隧道连接与加载开销。严格保持原始空间分辨率，不自动降采样。
- **薄片调平与斜切 C++ 加速**　Lamella Leveling 导出与 Oblique 斜切优先走 C++/OpenMP 三线性重采样快路径（缺少 `.so` 时自动回退 NumPy），并启用双缓冲异步写盘。
- **工作流与界面交互全面优化**　彻底废除 `Navigate · Stream`，无论单卷还是多卷进入 Navigate 均统一打开完整功能分析界面；启动路由改为打开 1 套数据直接进 **View**、打开多套数据直接进 **Gallery**；修复 View / Compare / Slicer / Lamella Leveling 滚轮切层时的黑闪与变暗问题；Compare 新增按 `\` 打开 Slicer；View 的 Movie 控制条停靠至底部导航栏，Navigate 左侧菜单同步新增 **MOVIE** 播放与导出面板；移除 View 中多余的 `Load Full Volume` 按钮；顶栏右侧统一放置 `Compare` 与 `↩ Navigate` 按钮（顺序一致）；View 的 QC 栏按「四项 QC → Overall 总评分 → Tags / Notes → Done」重排，Rapid QC 升级为 5 项全覆盖（`Tab` / `Z`/`X`/`C`，完成第 5 项后再按 `Tab` 自动点击 Done）；View 中 `Captures` 移至 `Image Presets` 正下方并实时显示 `Image/` 保存路径。


### v0.8.6　连续播放与导出

**升级**　退出旧 Bridge，按下方步骤安装后重新连接。工作站推荐安装 g++、OpenMP、FFmpeg。安装时如能找到 nvcc 且可编译当前设备架构，会构建 CUDA 后端。默认使用进程可见的 GPU 0。可在启动服务前用 TOMOSPACE_GPU 选择可见设备编号，设为 off 强制 CPU。服务继承启动 Bridge 的环境。界面 Image Quality 区域显示 3D 实际后端。缺少 CUDA 时用 CPU，缺少编译器时仍可使用 NumPy，但完整体渲染可能很慢。

**打开**　在数据目录输入 `tomospace sample.mrc`。工作站大文件直接进入 Navigate · Stream。也可用 `tomospace &` 后从项目进入 View。关闭 Download originals。原尺寸连续浏览首选 Adaptive，传输灰度显示帧。Original 传输 Float32 切片，带宽需求约为前者四倍。只有用户主动选择 Preview 时才采用降采样预览，开始播放会切换回 Adaptive。

**播放**　在工作站 View 或 Navigate · Stream 的 XY、XZ、YZ 图上单击中键播放，再按一次暂停。双击中键从范围起点开始。按住中键向上或向下拖动设定方向和速度。滚轮回到手动逐层查看，Esc 暂停。底栏也可选择正放或倒放。默认 20 FPS，允许 1 到 60。计数器报告播放期间实际推进的层数与时间。缓存不足会显示 Buffering 并依次等待。切换页面或隐藏浏览器标签时暂停。完整编辑界面与任意角度 Slicer 不含这套播放栏。

**范围**　单击 Movie 展开设置。Full 播放当前轴的全部层，Z slab 使用 XY 下的已设范围，Custom 输入包含首尾的零起始层号。Loop 循环，Ping-pong 往返且不重复端点，Once 单程停止。双击中键可从头开始。自动播放期间直方图可能延迟至暂停更新。

**导出**　选定范围和速度，单击 Export movie。文件由工作站写入项目的 Movie 文件夹。界面显示进度与最终路径，支持取消。单次导出一个周期，Ping-pong 会增加回程。Reverse export 反转导出顺序。MP4 使用 H.264，奇数尺寸补齐至偶数。MKV 使用 FFV1 无损保存 8 位显示画面。没有 FFmpeg 时选 PNG ZIP。视频与图片只含灰度画面，不包含屏幕控件、标注、比例尺或二维缩放裁剪，导出前关闭图像滤镜。请保留原始 MRC 做定量分析。导出期间保持服务运行。

**3D**　在工作站流式视图点 3D，选择 Volume、Maximum 或 Minimum。渲染使用原始体素网格，最高支持 2^31 个体素、单轴 16384。渲染输出按视窗大小生成，不代表原始体数据被缩小。非 Float32 输入可能需要额外内存。3D 下 Movie 默认导出围绕物理 Y 轴旋转一周的 360 帧，Custom 的单位为度，范围 0 至 359。首次加载、显存不足回退以及 YZ 冷读可能更慢。连续切片的 20 FPS 目标不适用于 3D 旋转。

### v0.8.6　工作站快速浏览

1. 保存项目，断开旧 Bridge。按下方步骤升级工作站，确认 tomospace --check 为 0.8.6，再启动新版 Bridge。
2. 在数据目录执行 tomospace tomo.mrc，或使用 tomospace & 打开项目。在 Start → Originals 保持 **Download originals** 关闭。旧项目保存的自动下载开关会被忽略。
3. 通过 SSH 使用 Linux 的 NumPy 服务时，16 MiB 及以上的受支持文件默认在服务器按需读取。看到 Preview 即可浏览，不需要等待 Ready。Adaptive 获取原尺寸灰度切片，Original 请求当前层浮点密度。浏览器处理显示调节、辅助线与交互。
4. 首次打开 View 先显示当前面。Z slab 侧图改为中央 XZ 切面，剖面统计在后台计算。3D 在服务器采样原始体素，输出分辨率随视窗变化，最长边 2048 像素。首次旋转和冷盘 YZ 仍可能较慢。滚动时上一帧会变暗，待新画面显示后再标注或截图。
5. 常规查看用 Navigate · Stream。Full analysis、Load Full Volume、恢复完整编辑会话、实际分箱及部分导出仍可能传输整卷。小于 16 MiB 的文件保留原有路径。仅设置已有 Bin4 时将 Input 设为 4，Target 留空或填 4。

### v0.8.1　从导入到复核

1. **升级**　先保存项目并关闭旧版服务和 Bridge。按下文安装后用 /usr/local/bin/tomospace --check 检查版本，重新连接新版 Bridge。普通用户无需 sudo 启动。首次打开旧项目建议保留原始 .tsp 备份。
2. **Start**　导入后检查体素尺寸、同名和尺寸差异提示。选中多行可用 Ctrl+C 和 Ctrl+V 与表格软件交换名称、X、Y、Z 和 Bin 列。核对行序和单位。Library 支持组合标签、排除标签、按 Z 深度筛选和排序。
3. **后台任务**　悬停底部任务栏查看排队、进度和错误。单击固定，再点恢复悬浮。可暂停队列、优先处理某套或重试失败任务。Preview 只代表有预览，Cached 表示已有副本，Ready 表示完整数据已解码。缓存预算不足时可能需要再次解码。Generate Leveled Tomogram 后可以继续浏览，保留页面与服务连接，完成后回 Gallery 选新版本并保存项目。
4. **Gallery**　按住 Alt 滚轮调整封面深度，可选自动切片、中央层、平均或最大值投影，也能用快照星标设置单套封面。缩略图投影最多抽取 12 层，仅用于预览。批量评分前核对筛选后选中的数据。右上角返回 Navigate 可恢复上次工作区，在 ROI/Measure 中管理书签。
5. **View → Quality → Rapid QC**　按 Tab 选第一项，继续按切换高亮项，Shift+Tab 反向。Z、X、C 依次代表差、中、好，具体标签随项目变化。1 上一套，2 下一套，空格拍快照，B 记书签，Ctrl+Z 撤销评分。Rapid options 可跳过已完成数据或完成后自动前进。已锁定数据须先解锁。输入框编辑期间快捷键让位于文字输入。可保存图像调整预设、查看比例尺并从快照恢复显示参数。
6. **Score / Mask**　在 Start 或 Gallery 选择匹配图或掩膜。先按名称匹配，重名、短名及未匹配项请手动选原图再确认。使用服务器文件选择器并保存项目，重开时会校验引用。纯浏览器本地关联仅在当前会话有效。名称匹配不验证空间配准。
7. **Compare**　在 Navigate 旁打开，每格选择原图、派生版本或关联图，最多四格。可同步切面、位置、缩放和对比度，滚轮换层，拖动平移，双击适配。已登记的调平变换可映射到原图。外部图若按相对位置联动，请先核对原点、体素尺寸和轴向，勿把相同百分比当作同一物理位置。
8. **View particles**　导入颗粒后在完整分析的 3D 工具栏或 Model 打开。流式模式先进入 Full analysis。左侧用 Ctrl+左右方向键切换 XY、XZ、YZ 和 3D，右侧看全局。红绿蓝分别表示 X、Y、Z。只有中心的颗粒没有方向，只有头尾轴时绕轴角为参考值。两侧点选联动，左键拖框，Ctrl 或 Shift 追加，右键旋转，中键平移，滚轮缩放。Delete 删除所选模型记录，Ctrl+Z 撤销。原始 MRC 保持不变。

### v0.8.6　同一套数据的多个版本

1. 调平后点击 Generate Leveled Tomogram，再回到 Gallery。原卡片上会出现版本下拉框。选 Original、Leveled 或已登记的 Bin 版本，双击卡片进入 View，或点 Navigate。生成文件不会替换原图。另行导入的第三方 MRC 不会按文件名猜测来源。
2. QC、标签、书签和 Model 随版本切换。用 RELION · STA 导出时，颗粒位置和方向回到原始坐标系。保留原图、派生文件、变换文件及项目，保存 .tsp 后可恢复上次选中的版本。派生文件缺失时优先回到 Original。
3. 切回 Original 时，派生版本的 ROI、测量和当前分割图层生成带来源的副本。旋转区域取外接框，矩形测量取对角线，掩膜使用最近邻采样。边缘可能发生变化，原图范围外的内容无法完整投影。请切回创建版本查看精确记录及该版本的编辑历史。
4. Start 中选中一行或多行，按 Delete 移出列表。立即点击 Undo 可恢复。磁盘文件保留，移除前请保存需要的项目记录。
5. Linux 安装和连接 Bridge 均不新建可见项目目录。在个人可写目录执行 tomospace & 会创建当前目录下的 TomoSpace/。如果你就在家目录运行，仍会得到 ~/TomoSpace/。显式指定工作路径时以指定路径为准。

## 01　先选合适的入口

| 你正在做什么 | 推荐入口 |
|---|---|
| 第一次试用 | Windows 解压桌面包，双击 `Try_Demo.cmd`，选择 Continue in… |
| 在本机开始新课题 | `Start_TomoSpace.cmd` → New Project → Start |
| 恢复上次的正式分析 | Import Project → 选工作目录和 .tsp → Done → 保存时的界面 |
| 看已有工作目录的数据 | Continue in… → 切片浏览器，或 Full analysis → Library |
| 从 Windows 查看 Linux 数据 | 第一次 Configure.cmd，以后 TomoSpace.cmd |
| 逐套筛查几十套大体数据 | 切片浏览器，先用 Preview 512 |
| 批量打分、书签、截图、报告 | Library → Review 或 Gallery → View → Summary |
| 精细定位、截取、测量、分割或建模 | 单套 Navigate |

**最短完整流程**　打开 New Project，选父目录并输入项目名。进入 Start 后点 +Tomo，先用两套数据确认体素尺寸，按 Confirm → Gallery。单击两张卡片，再双击其中一张进入 View。打分后点 Done，按 2 切到下一套。在 Session 中依次保存项目和 QC JSON。重开应用，进入 Library 检查 Done 状态，再用 Import Project 恢复书签与分析状态。

## 02　安装、启动和升级

### Windows 本机

1. 把 Desktop.zip 完整解压到可写目录，保留子目录结构。建议使用 64 位 Python 3.11 或 3.12、最新版 Edge 或 Chrome。先在 CMD 运行 `py -3 --version` 或 `python --version` 确认解释器可用。
2. 双击 `Start_TomoSpace.cmd`。缺少 NumPy 时可以同意安装到隔离的个人环境。拒绝安装会进入经典分析模式，按需切片和部分预览功能不可用。
3. 保持终端运行。浏览器未自动打开时，复制终端本次打印的完整本机地址。地址包含会话凭据，不要转发，也不要保存成长期书签。
4. 用 `Try_Demo.cmd` 体验合成体数据。演示使用独立的 TomoSpace-Demo 工作目录。正常启动不会自动插入这些数据。

### Ubuntu 本地桌面

解压 Source.tar.gz，进入包含 install.sh 的目录。在自己的 Python 环境中执行以下命令。无需管理员权限。

```bash
python3 -m pip install 'numpy>=1.23,<3'
python3 tomospace --check
sh install.sh
~/.local/bin/tomospace
```

也可在装有原始数据的终端执行 `~/.local/bin/tomospace --workspace "$HOME/TomoSpace" *.mrc`。命令行文件会传入应用，自动进入 Navigate。卸载个人安装用 `sh install.sh --uninstall`，另行保管项目数据。

### 共享工作站安装与启动

**管理员只需安装一次**　解压 Workstation.zip，将 TomoSpace-v0.8.6-Server.tar.gz 上传到 Ubuntu 管理员的家目录。先检查压缩包来源和 SHA256SUMS。使用 Ubuntu 22.04 或更新版本的系统 Python 与 NumPy，无需 Conda。不要用 root 运行分析服务。

```bash
mkdir -p ~/TomoSpace-install-0.8.6
cd ~/TomoSpace-install-0.8.6
tar -xzf ~/TomoSpace-v0.8.6-Server.tar.gz
sudo apt-get install python3 python3-numpy
sudo bash install-system.sh
```

程序安装在 /usr/local/lib/tomospace/0.8.6，共享入口为 /usr/local/bin/tomospace。安装器遇到已有非托管同名命令或已安装的目标版本会停止，旧版程序与数据文件不受影响。每位用户用自己的账号登录，在运行命令的当前目录创建 TomoSpace/，请检查新版个人配置中的数据目录。新账号默认可浏览家目录和有权限访问的 /data1。用户可在 ~/.bashrc 中加入以下一行，避免旧版个人命令优先。

```bash
alias tomospace='/usr/local/bin/tomospace'
```

在当前会话运行 `source ~/.bashrc` 后执行 `tomospace --check`。如需定制数据目录，编辑个人 ~/.local/state/tomospace/profile/workspace.json 的 roots 列表，使用绝对路径，例如 `{"roots":["/home/zirui","/data1"]}`，然后重连。只修改自己有权使用的目录。显式传入的本机文件参数依照 Linux 账号权限处理。不同用户不要同时写同一个项目。

**Windows 连接**　双击 TomoSpace-Bridge.cmd，输入 SSH 账号与主机、端口，按需完成认证。登录后程序尝试隐藏控制台，在系统托盘保留连接。右键可显示窗口或选择 Disconnect and exit。Windows Terminal 可能保留一个空窗口。有可用密钥或 ssh-agent 且已核验主机指纹时，可改用 TomoSpace-Background.cmd 从后台连接，不必保持命令提示符可见。它不接受密码提示。连接失败请运行前台版本 `TomoSpace-Bridge.cmd -Foreground`，换主机用 `TomoSpace-Bridge.cmd -Configure`。自动打开浏览器依赖这个连接，不要直接结束后台进程。桥接优先使用共享命令，并兼容新版个人安装。Windows OpenSSH 的密钥和主机配置独立于 MobaXterm。

| SSH 终端命令 | 用途 |
|---|---|
| `tomospace &` | 欢迎页 → 新建后进入 Start，导入后恢复保存时的界面 |
| `tomospace Tomo1.mrc` | 跳过欢迎页，直接进入 Navigate |
| `tomospace *.mrc` | 在当前工作区登记匹配文件，大文件直接进入流式导航 |
| `tomospace --slices *.mrc` | 轻量切片预览 |

**项目与导入**　New Project 选择已有可写的父目录并填写项目名。在工作站上点击 Browse…，单击文件夹进入，可用 Filter folders 筛选当前层，点 Up 或上方路径返回。核对底部完整路径，点 Select Folder 确认。Cancel 或 Esc 保留原路径。也可手动输入绝对路径。软件创建同名子目录和所需文件夹。Import Project 选择已有项目根目录，选择 .tsp 并点 Done，或从保存列表恢复。

Start 中 +Tomo 和 + Folders 都能追加批次。选择文件夹时，单击名称或复选框切换，Ctrl 可累加，Shift 可连续选择同类行，All folders 选中当前层的所有文件夹，Open 进入子目录。换目录会清空未提交选择。可以先提交当前层，再继续添加其他目录。Windows 桌面版使用 + Folders，可点 Browse 更换数据根目录。文件夹导入递归查找 MRC、REC、MAP 和 ST，跳过隐藏项、符号链接和其他附属文件。用下方文件名过滤框限制子目录内的匹配结果，例如只要名称包含 _rec_bin4 的文件。未过滤时请留意半图和掩膜也可能使用 .mrc 后缀。

索引和预览按批次处理。Pending 时可以继续提交，打开或保存另一个项目之前请等待队列完成。一次提交内按路径去重，Library 已有记录保留分组与 QC。完整 Navigate 优先复用当前缓存；大批远程数据优先用 --slices 预览。

### v0.8.6 工作站流式浏览

**升级后先重连**　保存项目，在 Windows 托盘右键 TomoSpace → Disconnect and exit。管理员安装后，用新版 TomoSpace-Bridge.cmd 或 TomoSpace-Background.cmd 重新连接。工作站执行 `/usr/local/bin/tomospace --check`，再执行 `tomospace &`。新命令会检查桥接协议。遇到 Outdated Windows bridge 或 CLI and bridge versions differ 时，核对 `type -a tomospace`，用共享入口并重新连接。

**导入与像素大小**　用 +Tomo 或 + Folders 选择服务器文件。启用 NumPy 服务后，16 MiB 以上（含）的文件在 Start 先查文件头，Gallery 获取最长边不超过 512 的中心图。默认不下载整卷。大文件批次可以在缩略图仍在生成时选中目标并点 Write original。请先确认像素大小和选中数量。只改 MRC 的 CELLA，保留写前备份、并发变更检查、同步落盘和回读校验。小文件混合批次仍可能等待后台队列。只需修改项目内校准时选 Session only。

**View**　XY、XZ、YZ 显示 Stream 时表示切片已经返回。Slicer 由服务器插值，采样数超过 1600 万请减小 Img。Z slab 使用服务器逐层抽样得到的均值和标准差，3D 预览用于定位。定量分析请核对原始体素。

**Navigate · Stream**　从 Gallery 单击 Navigate，或在 SSH 中传入大文件。联动 XY、XZ、YZ，单击定位，滚轮翻层，Shift 加滚轮跨 10 层，Guides 切换辅助线。Previous 和 Next 按导入列表切换。Lamella Leveling 仍支持虚拟调平与落点。预加载尚未完成时可先用流式界面。Full analysis 会复用当前传输。点 Save project 保存当前切片位置、辅助线和对比度。已完整打开的数据可以直接回到完整 Navigate。大文件完整分析、重新分箱和部分导出仍可能传输整套数据。

**保存和重载**　工作站校验文件，网络只传校验结果。第一次校验仍需在工作站读取完整文件，Linux 服务在个人配置目录的 Project/.fingerprints 中保存校验结果。文件标识、大小或修改与状态变更时间改变时会重新校验。旧项目首次恢复可能需要逐套读取和校验。浏览器直接选的文件、经典模式和小于 16 MiB 的输入沿用本机流程。

### 个人安装备选

没有管理员权限时，可使用已有的 Python 3.9+ 和 NumPy，在解压后的目录执行 `bash install-cli.sh /data1`，再将 ~/.local/bin 加入 PATH。安装器记录 Python 的绝对路径，此后无需激活环境。共享安装和个人安装选择一种即可。

### Windows 浏览器连接 Linux 服务器（单次启动）

以下示例假设压缩包放在远端家目录下。用 MobaXterm 连接后，激活含有 NumPy 的环境。把示例数据路径换成实际、可读的目录。

```bash
mkdir -p "$HOME/TomoSpace"
cd "$HOME/TomoSpace"
tar -xzf "$HOME/TomoSpace-v0.8.6-Server.tar.gz"
bash setup.sh /absolute/path/to/data /absolute/path/to/another/folder
```

只需要一个数据根目录时省掉第二个。配置保存在当前路径的 workspace.json，start.sh 记录执行配置时的 Python。更换 Conda 环境或根目录后重新运行 setup.sh。不要把文件系统根目录作为数据根目录。

在 Windows 桌面包里运行 Configure.cmd，依次输入 SSH 用户名和主机、SSH 端口、服务器端工作路径。默认端口可回车，家目录下的 TomoSpace 可使用默认路径。连接参数保存在 Windows 的 `%LOCALAPPDATA%\TomoSpace-SSH.json`。以后的启动使用 TomoSpace.cmd。只在本机浏览器操作，无需在远端启动 Firefox、VNC 或 JupyterLab。

需要手动排查时，在 Linux 的工作目录运行以下命令并保持会话。

```bash
sh start.sh 8765
```

另开一个 Windows 终端，替换用户名和服务器名称，保持隧道运行。

```text
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@server
```

默认先选择或新建项目，使用 sh start.sh 8765 --slices 可以保留旧版轻量浏览入口。在本机浏览器粘贴服务器打印的完整地址。上述手动方式与自动启动器选一种使用。自动启动器会选择其他端口。仅在服务器本身有权限读取数据时才可通过 TomoSpace 访问数据。

### 从 v0.5.8 至 v0.6.5 升级

先保存工作，关闭旧服务。完整备份工作目录和原始数据，再将新版应用解压到新目录。保留旧安装包。让新版继续使用原工作目录。对服务器版，先在备份副本上确认 app、setup.sh、start.sh 和目录配置的关系，避免覆盖旧项目。若换用新的服务目录，重新配置数据根目录，并检查旧源文件授权和链接是否可用。

升级后打开 Library，趁原文件在线，运行一次 **Source tools → Check duplicates**。旧记录需要这次操作才能补齐移位重连所用的样本指纹。不要等到原文件移动后再补做。建议先用项目副本演练一次保存、退出和恢复。

## 03　理解工作目录、项目与原始数据

**工作目录**存放 Library 索引及各类输出。**Library 项目文件夹**按课题和采集日期分组。**.tsp 文件**保存一次可恢复的分析会话。一个工作目录可以有多个分组和多个 .tsp。只复制 .tsp 无法独立恢复原始密度。

| 位置 | 内容 |
|---|---|
| Library/catalog.sqlite3 | 数据路径、QC 摘要、标签、动态筛选、收藏、访问记录、缩略图缓存 |
| Library/项目名/采集日期/ | 指向原始体数据的软链接，或系统不允许软链接时的 .tslink 引用 |
| Project/ | 正式保存的 .tsp 项目文件 |
| Project/.recovery/ | 自动恢复文件、previous 和 older 历史副本 |
| Summary/ | QC JSON 和报告等汇总结果 |
| Image/ | 按格式存放的截图 |
| ROI/、Measure/ | 裁切体、坐标和测量结果 |
| Selection/、Model/ | 选择、标签及模型相关输出 |
| Volume/ | 体数据相关输出 |

实际保存位置以应用回执为准。浏览器下载方式可能写入本机 Downloads。备份时保留隐藏文件，注意复制工具是否会展开软链接。**同一工作目录只用一个写入会话。**

- **New Project** 选择可写的父目录，再输入尚不存在的文件夹名。软件建立工作目录和必要子目录后直接进入 Start。
- **Import Project** 在 Windows 浏览器连接 Linux 时点 Choose server .tsp…，选择服务器工作目录。列表自动显示其中 Project/ 下的文件和标有 Recovery 的恢复副本。也可直接输入绝对路径并点 Go。核对文件名后点 Done。已进入软件时用 Project → Open server…。只有文件确实在 Windows 上时才选 Import from this computer…。
- **Continue in…** 继续使用欢迎页显示的路径。切换路径后确认窗口顶部和 Library 显示的一致。
- **Pin workspace** 把当前工作目录设为后续启动的默认位置。命令行指定的目录或服务器配置可能优先。
- Start 与 Navigate 中的路径呈灰色并带绿色勾，表示已经配置。双击修改，Enter 确认，Esc 取消。变更路径不会搬迁旧输出。

## 04　Library 2.0 管理多项目

### 新建分组及导入

1. 打开 Library，在左侧填写项目名并点击 **+ Folder**。选中该项目，点击 **Open in Start**。
2. 检查 Start 显示的目标，点击 +Tomo。服务器文件选择器中选择配置过的根目录、子目录和文件，核对 Project 与日期后添加。
3. 有本机文件选择器时，也可在 Library 顶部填 Project、Acquired，再用 + Link MRC files…。日期留空时会尝试按路径或文件日期推断。建议按采集日志人工核对。
4. 在左侧依次点项目和日期。选择记录后用 Move links here 调整归属。原始 MRC 保留在原处。
5. 更名时选中项目，改左侧名称，点 Rename project。要纠正采集日期，选中项目下的日期，在左侧日期框输入正确日期，例如 2026-12-11，点 Rename date。目录名保留八位数字格式。已有同名日期时不会覆盖或合并。检查确认提示。应用更新本工作目录中匹配的索引、链接目录、受管理项目、恢复副本、相关 Review JSON 和动态筛选引用。外部副本、已导出的图像或文档、原始文件和工作目录根名称不会随之重命名。

### 查找、标记和保存筛选条件

- 搜索栏可查文件名、别名、路径、备注和标签。状态可选 To review、Done 或 Missing links。四项 QC 与 Grade 可以组合。
- 勾选记录，在下方输入逗号分隔的标签，点 **+ Tags** 或 **− Tags**。星标按钮独立于勾选框。单击星标可加入或移出收藏。
- **Smart collections** 中的 Favorites 显示收藏，Recently opened 按访问时间倒序，To review 查未完成，Revisit 查建议复核，Possible duplicates 查疑似重复。
- 选定条件后输入名称，点 **Save filter**。将来用 Saved filters… 重新运行。保存的是条件，新导入或修改 QC 后符合条件的记录也会出现。同名替换会确认。Delete 只删除筛选条件。
- **Batch progress** 对当前筛选结果按项目和日期显示 Done 数和 Keep 数。Keep 和 Done 是不同字段。要看完整批次先 Clear filters，再点项目或日期。
- **Gallery、Review、Export CSV** 优先使用已勾选的行。未勾选时使用全部匹配结果。开始大批量操作前先核对顶部计数。Move、修复、重连和批量标签必须先选行。
- **QC from .tsp…** 可读取已保存项目的 QC 快照，不必加载完整密度。此时只读，用 Back to library 返回。

**示例**　在 Virus 项目下输入 `microtubule, mitochondria`，选 All tags · AND，再选 Decision 为 Keep，保存为 `Virus · both · Keep`。要同时查看仅带其中一个标签的记录，改为 Any tag · OR。标签按大小写不敏感的完整名称匹配，不会自动合并不同语言的同义词。

### 缩略图、排重与源文件重连

展开 Source tools。列表只给可见区域附近的记录生成中心 XY 缩略图，复用 SQLite 中的缓存，最多保留 2,000 个条目。共享盘较慢时可以关闭 Thumbnails。缩略图用于识别，不能代表整套数据的质量。

| 现象 | 操作 |
|---|---|
| 文件还在原处，链接坏了 | 选中记录 → Repair links → Refresh |
| 数据盘未挂载或临时无权限 | 先恢复访问，避免误换文件 |
| 原始文件转移到新路径 | 关闭已加载的副本，选离线行 → Source tools → Relink selected… |
| 文件名字相同，来源不同 | 拆成不同批次，核对源路径和采集信息 |
| 旧版数据没有样本指纹 | 回到原路径恢复访问后先扫描，或在项目里独立定位源数据 |

重新关联时，本机可选实际文件。服务器选择一个已配置根目录，填写该根目录下的相对路径，例如 `20261104/recon`，不要填文件名。每批最多 500 条，文件名须保持一致。应用先检查整批文件，再更新 Library 的路径。重连保留记录 ID、QC 和收藏，不会重写历史 .tsp。完成后重新打开一条，核对原图和 QC。

**Check duplicates** 比较长度、部分头信息和三个采样块，忽略可变校准区。它会列出候选组，不执行删除。采样匹配不能证明文件完全相同，特别是大量空白区域、稀疏体积或不同重构版本。删除任何原件前须另行逐字节核验并备份。

## 05　Start 导入与校准

支持 .mrc、.rec、.map 和 .st。+Tomo、Select all、Deselect all 在列表区域上方。核对每行名称、XYZ 体素数、Voxel · Å 与 Bin。可选择 MDOC 文件或文件夹并用 Match 匹配，逐项检查匹配结果，Clear 清除匹配。

- **Voxel Size · Å** 按轴输入每体素的 Å 数。Link XYZ 用于各向同性采样。各向异性数据取消联动，分别输入三个方向。
- **Session only** 仅应用于会话。**Write original** 需要明确确认，会直接修改选中的原始 MRC 文件头，写入前会备份。它不会对体素重新采样。**Undo header** 要求当前头信息与写入后的记录匹配。批次中每个文件单独写入，遇到报错应逐文件检查。Reset 无法撤销已经写入磁盘的文件头。
- **Rename** 用 Basename 和 From 批量生成显示名。Edit names 支持单项修改、查找替换、删除片段、前后插入和指定位置插入。Original names 恢复源名称。不要据此推断原始文件已经在磁盘改名。
- **Binning** 核对 Input × 和 Target ×，看预览后点 Set binning。举例，原始采样 2 Å，已有 bin4 体的有效体素通常是 8 Å。若文件头已记为 8 Å，不能再乘四。只需改校准时不要重复降采样。
- 操作结束后点 Confirm → Gallery。遇到要求先确认 Start 改动的提示，回到 Start 提交或重置草稿。

## 06　Gallery 和 View 批量质控

Gallery 单击缩略图切换选中状态，再点一次取消。双击缩略图打开所选数据进入 View。卡片下方的 Navigate 只打开该套。Select all 和 Deselect all 适合全选后剔除少量异常数据。

View 支持 XY、XZ、YZ、3D 和 Slicer。先看中心层，再沿深度检查上下边界、厚度变化和局部异常。**F** 切换 Focus，默认保留 Bookmarks 和 Quality。**Ctrl+T** 隐藏或恢复评分栏和定位标记。3D · Face XZ 便于检查侧面，再点一次恢复先前方向。

| 质量字段 | 可选值 | 使用建议 |
|---|---|---|
| Thickness | Bad / Medium / Good | 按实验室厚度标准评价 |
| Alignment | Unsatisfactory / Marginal / Satisfactory | 结合轮廓重影和对齐记录 |
| Ice damage | Severe / Moderate / Not visible | Not visible 表示当前没有看到明显损伤 |
| Decision | Exclude / Revisit / Keep | 表示排除、复核或保留 |
| Grade | Bad / Medium / Good | 独立的总体评价 |

这些是人工评分。先统一课题组标准，软件不会根据四项自动做出科学结论。补写 Note 和 Tags，按 **B** 添加书签，按 **S** 保存当前 PNG。点 **Done** 完成并锁定。需要修改时双击锁定提示，改动后再次确认。已连接 Library 的记录会同步 QC 摘要。书签、捕获图和完整分析状态需另存项目。

### 单击定位与 Slicer Pin

在 View 的 XY、XZ、YZ 或 Slicer 中左键单击，使用与 Navigate 一致的青色横纵辅助线定位，Ctrl+T 切换显示。辅助线独立于图像，不会写入原始体或 View 截图。拖动平移和旋转时不会把拖动终点误认为一次单击。切片浏览器也支持单击定位。3D 投影不自动猜测任意像素的深度。

在 Slicer · View 中开启 **Pin**，会将上一次选点移到中心。再点其他位置可改换中心，旋转围绕新中心进行。关闭 Pin 可恢复平移。Reset 清除选点和固定状态。双点、三点对齐时优先处理对齐操作。

### View 的图像精度与网络用量

在右栏 **Image Quality** 切换。Preview 适合快速扫层。默认 Adaptive 按需请求服务器灰度切片。Original 等待源数据，不用预览代替。工作站的 XY、XZ、YZ 按原网格请求 Float32，Slicer 用三线性插值和有效层平均，输出长边最多 1800 像素，超过 1600 万次采样请减小 Img。工作站 3D 使用原始体素网格进行可视化。状态栏显示当前输出尺寸和数据来源。

Original 的 Density 直方图位于滤镜前。Image 中的黑白点、Gamma、亮度和滤镜作用于显示。PNG 是带来源信息的显示截图，定量分析请用原始 MRC。Slice cache 可选 128、256 或 512 MiB，预取可选下一层、上一层或关闭。这些设置只影响浏览器切片缓存。

**Download originals** 默认关闭。只在确实需要本地完整分析且浏览器内存与磁盘充足时开启。开启后会按顺序传输并解码整卷文件。下表描述可选的完整下载状态。

| Start 状态 | 含义 |
| --- | --- |
| Queued | 等待前一套完成 |
| 百分比 | 前 80% 为网络传输，后 20% 为解码 |
| Ready | 原始体素已解码，View 和 Navigate 可直接复用 |
| Cached | 本次会话中保留了原文件，返回时在本机重新解码 |
| Failed | 检查连接和可用空间，在 View 点击 Load Full Volume 重试 |

默认解码缓存预算为 16 GiB，可选 2、4、8、16、32 GiB。它不限制浏览器总内存。当前查看和分析中的数据、预览、显示缓冲及文件副本另占资源。超出预算时优先释放较久未用的解码块，保留本地文件副本。Windows 浏览器可能使用临时磁盘空间，11 套各 1.3 GB 的原文件合计约 14.3 GB。内存紧张可改用 8 GiB，磁盘或网络紧张时请关闭预加载。状态仅适用于当前会话。刷新页面、关闭标签、切换项目或手动 Release Full Volume 后可能需要重新传输。项目文件不包含缓存数据。

在 Adaptive 下可边传输边做 QC。Original 会优先使用就绪的原始体素。未完成时可使用流式切片，Full analysis 可将选中的任务提前到当前任务之后。3D 预览、切片、项目校验与整卷缓存各自独立，切换时仍可能产生少量请求。

### Image、Z slab 和截图

1. 在 Image 拖动直方图黑白端点，或输入 Black、White。Gamma 调中间调，Brightness 调亮度，Invert 反相。Auto 自动估计显示窗口，Reset 恢复。对比不同数据时使用一致窗口，并记录滤镜设置。
2. Pseudo HR 为显示插值。放大后视觉平滑不等于原始分辨率提升。可用低通、高通、带通、Gaussian blur 和 Wiener 等可用滤镜辅助观察。用 Original 对照未处理图像。
3. View 的 Z slab · XZ 与 Navigate 的 Z slabs 共享 −Z 和 +Z 两侧比例。默认**每侧 15%**，范围 0–100%。例如初始厚度 100 层，在两端均有空间时会扩到约 130 层。应用向外取整并限制在有效范围内。拖动分界或手填边界修正。XZ only 只影响该侧面预览。
4. 导出的 QC 坐标按零起点、上界不含在内。有效厚度可按层数乘 Z 方向 Å/voxel 再除以 10 得到 nm。自动结果若提示 Check，应人工核实。带 margin 的选区厚度不能直接当成样品真实厚度。
5. Captures 可设置比例尺。View 的 PNG 截图可供 Summary 选择。Navigate 的 Snapshot 可选择 PNG、TIFF、JPEG、WebP 等输出。

### Lamella Leveling 三维刚性调平

已有 Bin4 数据时，在 Start 中把 Input × 设为 4，Target × 留空或填 4，点击 Set binning 并确认。重新查看记录时，Input 4× · No resampling 表示只标记了采样倍数。v0.7.8 保存过的 4× → 4× 项目可直接打开，无需重新导入或写入文件头。若在软件内做过 4× → 8× 等实际重采样，请回到原始网格调平。

1. 通过工作站启动器或带 NumPy 的桌面启动器导入原始 MRC。在 View 的 Z slab · XZ 或 Navigate 的 Z SLABS 中点击 Lamella Leveling。三个切面使用同一个空间位置。调平在独立工作区生效，关闭后主视图仍是原始坐标；再次进入可接着上次操作。仅支持启动器登记的原始三维网格、各向同性体素。浏览器直接打开的文件、会话内重新分箱的副本和单纯的 --slices 模式不支持调平。
2. 点 Auto Level，检查 XZ 和 YZ。自动估计使用局部纹理与鲁棒平面拟合，置信度是启发式指标。弯曲薄片、污染或信号弱时可能估错。也可点 Draw slopes，分别在原始 XZ、YZ 拖线，点 Finish。未画的方向按 0° 处理。滑块与角度输入框用于微调。Reset 预览原始网格，点 Apply to View 才覆盖已保存的设置。
3. 完整保留旋转后 XY 包围范围，外部填零。勾选 Fit Z 后，Lower、Upper 为相对旋转中心的有符号体素距离，向两端各加 15% 余量，可改为 0–100%。角度调整后请重新核对上下边界。未勾选时保留完整旋转体积。原 Z slab 和 QC 厚度不随调平改变。
4. 点 Apply to View 进入虚拟调平。单击定位、滚轮切片、Shift 加滚轮跨五层。可围绕当前位置放大到 8 倍。Guides 显隐辅助线。选择 Particle 模式后单击中心，或依次点击尾、头、可选的侧向点。Shift 加单击只移动切面。Undo last point 撤销草稿点或本次最后一个颗粒。切换模式会清空未完成的点。
5. 已完成的点立即映射回原图，进入 Model 中的 Leveled 对象。保存 Project 以保留设置、标注与派生文件记录。导出时回到原始数据的 Navigate → Model → RELION，核对 STAR name、bin-1 尺寸、像素大小、轴符号与偏移，再选择 Current tomogram。两点只确定主轴，三点才确定完整局部坐标系。不要对导出的坐标再次逆旋转。
6. 可选的 Generate Leveled Tomogram 在当前项目 Volume/Derived 写出独立 float32 MRC 与同名 .transform.json。大体积写入时请保持连接。Library 中展开原数据的 Virtual level 可查看本项目记录的路径。矩阵作用于从零开始的 XYZ 体素中心列向量，forward 从原图到新图，inverse 从新图回原图。新 MRC 自有局部原点，未复制原文件的扩展头或倾转元数据。裁剪、插值不可逆。单独重新导入派生 MRC 不会自动套用 sidecar，请在原项目的 Gallery 中选择对应版本，或在调平工作区内挑选。
7. TomoSpace 不更改 RELION 对齐。真实使用前用少量已知颗粒试提取、核对中心和朝向。若去噪前后发生过裁剪、翻转或重采样，须另行确认网格关系。此版本不做非刚性展开，也不在调平工作区变形分割掩膜。

## 07　Navigate 精细观察

在 XY、XZ、YZ 中定位同一体素。滚轮翻层，+ / − 缩放，Fit 恢复取景。Ctrl 加左右方向键切换主视图。**XY 标题栏的 T** 控制各导航视图的辅助线，不改变坐标或标注。主菜单没有这个按钮。Project 内可选 Reset layout、Analysis layout 并设置工具开启时保留 Image 面板。

- **Volume 与切片投影**　调整相邻层数，选择 Mean、Min、Max。厚投影可能把不同深度的结构叠到一起，测量前回到单层核查。
- **Slicer**　按反斜杠进入斜切。开启 Rotate 后左拖改变方向，右拖滚转，中键拖动平移。用两个点确定方向，三个不共线点确定平面。Img 设置投影层数。Pin 可让游标居中。Reset orientation & center 恢复初始方向与中心。
- **3D · Density**　用 Main 3D、Reset 3D 和 XY/XZ/YZ 平面开关调整布局。拖动旋转，中键平移，滚轮缩放。Low/High 指原始密度区间，Use black / white 只复制一次显示阈值。可调不透明度和高低密度权重，用 Highlight in 2D 检查选区。Open mask 载入匹配的掩膜，Inside mask 限制为正值区域。
- **Scale bar**　选像素或物理长度，可使用 Å、nm、µm，设置长度和轮廓。校准不可靠时请用像素。
- **图层与历史**　Original 保留作为参照，New 从原图建立图层，Copy 复制活动图层。History 可搜索、撤销、重做，保留最近 100 个图层和选择状态。在旧状态继续编辑会替换后续历史，需要保留时先点 Branch to new layer。图层 Undo 不会恢复已经改写的原始文件头。
- **外观**　可以切换 Classic、Polar Blue、Iris、Amber、Daylight。显示主题和数据处理是独立的。

## 08　ROI、测量和坐标

1. 在右侧建立 ROI folder 或 Measure folder。点击 + Create ROI 或按 R，在视图拖出区域，核对三个方向的范围。Slicer 中的矩形按 Img 设深度，保存为 XYZ 外接框。
2. ROI 的 Start 包含起点、End excl. 不含终点。例如 X 为 100 到 200，宽度为 100 体素。按 Enter 完成，Esc 取消。Virtual Crop 用于局部查看，Parent view 返回母体。
3. 选中目标，检查 This folder 或 All folders 的范围。Export MRC 输出裁切体，批量导出前核对列表。Export checked · JSON 保存区域定义，Import ROIs 读回。保留配套坐标文件。
4. 按 D 或点 + New Measure，定义 A、B 两端并拖动端点修正。Slicer 可中键点击两个点。Go to A/B 定位，Export JSON 和 Import JSON 交换测量记录。右键或 Esc 可取消尚未完成的操作。
5. 内部以零起点 XYZ 体素中心为基准。没有重采样时，裁切局部坐标加起始偏移得到母体坐标。距离按每轴物理间距换算。涉及原点、轴交换、翻转、bin 或投影时，先用已知地标对照，不能只靠文件名推断。

## 09　空间选择、手动分割与 Model

### Spatial Selection

建立选择组，选择 Brush、Lasso、Polygon 或 Sphere。调整半径与深度，查看是否开启 Apply density band 或贯穿体数据的选择方式。用 Highlight、Isolate、Exclude 分别高亮、隔离、排除。Alt 擦除，Polygon 用 Enter 结束，Esc 取消。使用 Selection histogram 或 2D 高亮检查结果。Export selection · MRC 导出时保留母体坐标信息。

### Manual Segment

创建标签并命名，进入 Edit label。Brush、Lasso、Polygon 适合逐层修订；Copy −1 / +1 在相邻切片之间辅助复制，复制后要重新检查。可调整轮廓模式与覆盖透明度。

Contour Segment 支持圆形和自由轮廓。先画引导轮廓，再选内外自动比较、原始密度阈值或 3D density band。需要时调整 margin、平滑和填洞，点 Update preview，检查多个切面后再 Apply preview。使用 Save labels 保存本层标签 JSON，Load labels 读回，Export label · MRC 输出单个标签。该流程依赖人工检查。

### Model

按 M，建立对象并选 Particle、Filament 或 Membrane，调整名称、颜色、半径或线宽。左键选点，中键加点，右键移动已选点。连续轮廓用 Enter 完成，Esc 退出添加。Ctrl 或 Shift 进行多选、范围选择。Delete 删除前先核对选中项，必要时用 Undo。锁定或隐藏的对象不能直接编辑。

Model 的 Open、Save 和 Export 与整个 Project 的保存分开。可用格式包括 IMOD .mod、RELION 3 .star、RELION 5 .star。配套 .roi.json 记录局部区域相关信息，转移时一同保留。跨软件处理前核对至少三个分散地标、体素尺寸、原点和轴方向。版本提供格式支持，尚未完成实验室真实数据的全链路坐标认证。

### 联动挑选 Filament

1. 进入 Navigate。若在 Stream，点 Full analysis，优先打开当前一套。先在原图把定位点放到目标附近。按 M，新建对象，Type 选 Filament，展开 Geometry 并点 **Trace · 3D center + XY direction**。
2. 左侧是以当前位置为中心的局部三维极值投影。Field 选 48、96 或 160 个体素。按密度极性选 Dark density 或 Bright density。拖动旋转，单击目标处，以该射线上最暗或最亮的体素作为候选中心。Reset camera 回到正视。投影在体素坐标系显示，非等距体素的视觉角度会失真。
3. 用左侧滚轮或 Center Z 调整深度。核对右侧 XY 切片，Shift 加单击可修正中心。交叉点附近要换个角度并逐层确认，极值可能落在另一根丝上。
4. 右侧沿纤维前进方向单击，设置下一中心点。对于斜向纤维，右侧滚轮或 End Z 可切换到端点深度，再单击修正。两侧同时显示箭头。点 **Add & continue** 以上一个端点为新中心重复操作。Undo point 撤回一点，Reverse 切换整条线的极性。
5. **Finish filament** 将整条线写成一条可编辑曲线。Cancel 放弃草稿。完成后可用 Model Undo 撤回。保存项目保留曲线。用 Smooth curve 和 Interval (nm) 设置采样，再点 Sample particles 生成独立颗粒组。改动原线或反向后需要重新采样。
6. 要将曲线切线用作 RELION 初始方向，请选中采样组，在 RELION 面板开启 **Use filament tangent as +Z**。默认关闭。切线只决定轴向，绕轴旋转仍需指定或后续优化。核对 Preview STAR 后再导出。

### 联动挑选 Particle

Center 用单点，Axis 依次标记尾、头，Full 再标记局部 +X。也可用 **3D center + XY axis** 指定中心和头部，软件按中心对称生成尾部。Save axis 前确保头尾都在体积和当前裁切区内。Reverse 或 Flip 可反向。Diameter 按 X 轴校准，Show radius 和 Show IDs 控制覆盖层。RELION 的 Center % from tail 默认 50，修改只调整导出和预览中心。

### v0.8.6　RELION 5 与 RELION 3

**第一次操作**　先在 Start 加载 MRC，核对像素大小与实际 binning。进入 Navigate，按 M，选择 Particle 对象，展开 Particle Picking → RELION · STA。旧 Export 中的 R3 / R5 coordinates only 只传坐标和类别。需要角度、多套数据或受控网格转换时，请使用 RELION · STA。

1. **关联工程**　点 Project folder 选择本机可访问的 RELION 工程目录。若包含多个 optimisation_set.star，请在下拉框选择具体任务。软件在选定目录内查找 `_rlnTomoTomogramsFile` 和 `_rlnTomoParticlesFile`。也可用 Load STAR files 多选同一任务的 tomograms.star 与 particles.star。SSH 数据可将这两个小文件复制到本机后选择。浏览器无法凭远程文件名读取服务器目录。导入元数据不会自动加载或移动原始 MRC。
2. **核对映射**　在 Grid & Matches 展开每套数据。优先匹配文件名、重构文件和降噪文件，再按独立名称片段匹配。检查 STAR name 是否逐字对应 RELION 项目的 TomoName。存在多个候选时请单独选择对应文件，重复映射会阻止批量处理。没有工程元数据时按当前名称和尺寸推算，未知 bin 默认为 1。检查 Bin-1 Å/px、Picking bin 和原始尺寸。仅支持各向同性、各轴平行的重构。任意旋转、轴交换或非线性变换需先配准。
3. **校正坐标**　Bin-1 XYZ 是未分箱的完整尺寸。Offset px 为裁剪区域在原始网格的低端偏移，单位为 bin-1 像素。Signs 输入三个 1 或 -1，例如 `1 1 -1` 翻转 Z。负号沿当前轴以 N−1−q 反向。发生奇数次反射时保留局部 X、Z，反转局部 Y 维持右手系。仅在明确验证来源后勾选 Confirm grid override。保存 .tsp 可保留匹配参数。
4. **读入已有颗粒**　选择作用范围，点 Append matched particles。导入按类别追加新对象，不替换已有拾取。Current object 导入时以当前 Tomogram 为范围，导出时只取所选对象。All tomograms 要求所有输入行有唯一匹配。Selected tomograms 采用 Start 列表的选择状态。重复加载并追加会产生重复颗粒，批量导入前请保存项目副本。读入带有角度的颗粒会显示长度为 8 个体素的方向示意轴，端点不代表实际结构尺寸。
5. **新建与验证方向**　Center only 仅选中心。Tail → Head 以尾到头为局部 +Z。Full 连点尾、头和偏离轴线的第三点，第三点在垂直于 Z 的平面上的投影确定 +X。共线时重新点第三点。Move +X 后右键修改。局部 XY、XZ、YZ 显示按当前方向重采样的中心截面。主图红、绿、蓝对应 X、Y、Z。ZYZ 为合成方向，可能与文件中分开保存的两组角不同。
6. **调整与筛选**　Center % from tail 默认 50，0 为尾，100 为头，不改变从 STAR 读入的中心。Reverse Z 反转导出方向。Rotate by angle 按局部 Z 轴增加旋转，Apply roll to selection 将该角度应用到选中且未锁定的有向颗粒并可撤销。Randomize 只作用于两点拾取，同一会话预览与导出沿用同一随机值。用 QC 下拉框筛选。All reviews 包括 Rejected。
7. **导出与复核**　Preview STAR 核对行数、名称、列和数值，Export STAR 保存至 Model 或浏览器下载。只有中心时不写欧拉角。混合时 ZIP 内的 particles.star 有方向，centers.star 无方向。文件用于坐标与初始姿态交换，不能替代 refinement 的完整元数据、optics、CTF、trajectory 或 optimisation set。合并前注意不同对象的类别号可能相同。

**换算示例**　完整尺寸 4096 × 4096 × 2048，bin-1 像素 1.35 Å，拾取 bin 4，无裁剪和反向。局部点 (522, 512, 256) 对应 bin-1 坐标 (2088, 2048, 1024)，RELION 5 导出 (54, 0, 0) Å。R3 STAR bin 设为 1 时导出 (2088, 2048, 1024)，设为 4 时导出 (522, 512, 256)。

**角度与位移**　RELION 5 使用原始尺寸除以 2 的中心，位置为 (bin-1 坐标 − 中心) × 原始像素大小。新方向写入 TomoSubtomogramRot/Tilt/Psi，AngleRot/Tilt/Psi 置零。读入时以 Subtomogram × Particle 合成，OriginAngst 经 Subtomogram 旋转后从坐标扣除。已有方向未改动时保留双组角，位置以修正后的中心输出。RELION 3 使用 MicrographName、零基 XYZ 像素和合成后的 AngleRot/Tilt/Psi。R3 STAR bin 同时控制读入和导出。R3 的像素 Origin 按所选 STAR 网格换算，Å 位移按物理单位换算。不能将已提取图像的偏移量误作原始网格偏移。

**验证边界**　先选择至少三个已知且不共线的地标，并在 RELION 中对照坐标、极性、侧向和手性。合成数据及矩阵测试已通过，真实 RELION 任务还需本地验证。仅支持常见 RELION STAR 循环表，每文件最大 128 MiB，不支持分号多行文本。请保留原始 STAR 和 .tsp。

### 从膜蛋白到核糖体

进入 Navigate 后按 M。选择现有 Particle 对象，或点 + New object 并命名。在左侧 Object Properties 展开 Particle Picking。右侧对象树列出每颗粒子，箭头表示有方向。保存项目时请另存副本，旧版无法完整解释新标注。

| 任务 | 操作 | 保存结果 |
|---|---|---|
| 未知方向的颗粒 | 选 Center only，点 Pick center 后左键点中心，或直接中键放置 | 一个中心，方向留空 |
| 有方向的颗粒 | 选 Tail → Head，依次点尾和头 | 一个 ID，两个端点，自动生成中点 |
| 修正位置 | 选中粒子，选择 Move center、Move head 或 Move tail，右键点新位置 | 移中心会平移两端，移端点会重算中心 |
| 修正极性 | 单选或多选后点 Flip | 中心和 ID 不变，头尾互换 |
| 检查结果 | 点 Review，单击多选或 Select page，选 Accepted、Uncertain、Rejected 或 Unrated | 双击缩略图定位，翻页前完成批量评分 |

点完尾部后可滚动到另一层或切换正交视图。斜切时先关闭 Rotate，等待清晰图像出现。虚线和空心圈提示方向，头部落点后自动准备下一颗。Esc 或撤销先取消未完成的尾点。保存、计数和导出都不包含半对坐标。方向沿切片法向时可在另一个正交视图确认。切换模式只影响新颗粒。

Center only 下左键遇到既有标记时优先选中，可开启 Always add on click 继续密集放置。Warn within 按当前网格的三维体素距离提示邻近颗粒，0 关闭提示。局部 XY、XZ、YZ 窗口显示所选中心处的单层原始密度，跟随显示灰阶。Review 每页最多 30 个中心切片。创建掩膜和导出默认针对当前整个对象，如只需选中粒子，先在 Spatial Selection 点 Copy to group。

### 颗粒导出与 PEET

点 Export particles · ZIP。桌面启动器保存到 Model 目录，网页独立打开时由浏览器下载。Export options 中可以只保留 Accepted，或开启 Randomize axial roll。后者每次生成新的绕轴初值。默认不开启，便于复现。导出前在面板核对 total、directed 和 undirected 计数。

| 文件 | 内容 |
|---|---|
| coordinates.csv | 所有导出粒子的稳定 ID、QC、中心、尾、头、校准后的单位方向、长度及 PEET 行号 |
| all_centers.mod | 所有导出粒子的中心，包含方向未知者 |
| pairs.mod | 仅有方向的粒子，每个轮廓按 Head、Tail 排列 |
| head.mod、centroid.mod、tail.mod | 与角度表顺序一致的三个散点模型 |
| pairs_InitMOTL.csv、pairs_RotAxes.csv | 初始角度表和未归一化的网格方向向量 |
| manifest.json | 来源、坐标约定、对象 ID、逐行关系、初始化选项和绕轴角，单位为弧度 |

没有有向粒子时只生成通用坐标、全部中心模型和清单。混合对象中的 PEET 角度表必须搭配 centroid.mod 使用。不要将 all_centers.mod 与较短的角度表配对。表格使用当前加载体的零基 XYZ 体素中心，IMOD 的 X/Y 写出时加 0.5。若输入本身为裁切体，请核对原点和偏移。Start 创建新分箱体时，Model 坐标按体素中心映射并保留 ID；分割标签仍属于原网格。Use previous volume 返回旧体时读取其独立标注，两个网格的编辑不会自动合并。

方向定义为头减尾。两点不能确定绕轴旋转。当前初始角度按 PEET 的 Y 轴参考和体素坐标计算，按 Z1、Z3、X2 顺序以度写入第 17 至 19 列。各向异性数据请区分物理方向与网格方向。未使用真实 PEET 程序完成互操作认证，正式分析前请用已知方向的地标及本地工具核对。PEET 方向导出请使用专门的 ZIP，原有通用 STAR 和 MOD 出口主要传递坐标。完整编辑记录请用原生 Model JSON 或 .tsp 保存。

### Segment、曲线与膜的联用

- 在 Segment 选择 Plane、Slab 或 Ball。Slab 使用给定层数，Ball 的半径以 X 轴体素为基准，校准有效时按物理间距调整。Marked slices 可跳到有绘制记录的切片。Refine label 可做膨胀、腐蚀、开闭运算、取反、布尔操作及密度范围选择。Preview in crop 会在当前区域内生成候选变化，先检查，再 Apply preview 或 Cancel。密度范围与取反可能影响整个当前区域，建议先裁切。
- Particle → Create mask 用对象半径产生近似球形掩膜。Label to particles → Preview centers 按六邻域连通域计算质心。设置最小体素数并检查数量，再点 Create particles。新颗粒标为 Uncertain。粘连区域可能只有一个中心，凹形区域的质心也可能在外部。候选计算框上限为 1600 万体素，过大时请先裁切。
- Filament 用 + Trace 和 Enter 描线。选择顶点后可插入中点、拆分，从末端延长或反向。Join 按列表顺序连接同一对象的两条线，先核对端点。Smooth curve 使用向心 Catmull-Rom 曲线，Sample particles 按实际弧长采样，记录切线和来源。Create tube mask 用密集球体近似实心管。
- Membrane 可切换 Open contour。Fill XY contours 对闭合 XY 轮廓逐层填充，中间层可继续用 Segment 插值。Export loft OBJ 需要每层一个轮廓、等量且顺序对应的顶点。生成以 nm 为单位、两端未封口的三角面。导出前检查起点与绕行方向，避免扭转。
- 在 Particle 的 Spatial Selection 选择标签及 Inside label 或 Outside label，或选择曲线及 Near curve、膜及 Near surface。设置距离后点 Select matching。Copy to group 创建独立副本，不会随来源自动更新。选择一个无方向粒子和膜对象，指定轴长，点 Preview normal，核对箭头后点 Accept axis。方向取最近三角面法线，必要时 Flip。这些端点由几何推导，不代表实测头尾。修改膜后需重新核对。

## 10　保存、恢复和交付结果

| 目的 | 使用入口 | 说明 |
|---|---|---|
| 下次继续完整分析 | Project → Save 或 View → Session → Save project | 保存 .tsp，记录原件引用和分析状态 |
| 保留独立阶段 | Project → Save As… → Save copy | 使用不同名称，适合重大修改前 |
| 交付结构化 QC | View → Session → Export QC JSON | 当前会话全部 Tomograms 的 Review.json，含 QC、标签、书签、截图元数据等 |
| 筛选后的统计表 | Library → Export CSV | 勾选项或全部匹配项，含源路径，外发前注意隐私 |
| 图文汇报 | Summary → Export .docx | 中心切片或 View 截图，可附 QC、备注与比例尺 |
| 可重新编辑的局部结果 | ROI、Measure、Selection、Model 各自的保存入口 | 与项目文件一起保存 |

**中心切片与截图混排**　保留 Summary → Images → Center slices。给第二套数据替换图片时，先在 View 对第二套按 S 保存一张或多张截图，再回到 Summary，在 Tomograms 列表的第二套名称下选择任意一张截图。其余项目仍使用自动中心切片，列表顺序不变。选回 Center slice 可取消替换。截图保留拍摄时的比例尺。替换选择会随项目保存。若要单独汇总所有截图，选择 View snapshots。

在 Summary 中填写标题、日期和说明，选择每页 1、2 或 4 张图。设置是否包含 QC、体积与校准信息，选择比例尺单位、位置和样式。核对纳入的 Tomograms、顺序与截图后再导出。

首次保存项目可能要读取数据以计算文件身份，批量大体会明显慢于预览。等待成功回执，确认实际目录和文件名。项目序列化数据在压缩前限制为 512 MiB，过大时拆分项目或减少嵌入截图、标签和历史。QC JSON 与 CSV 无法恢复完整会话。

**重新导入项目**　Done 后按保存时的页面恢复到 Start、Gallery、View、Summary 或 Navigate。View 会定位到保存的 tomogram、切片、方向和评分。Model 和 Slicer 随完整 Navigate 会话恢复。Start 保留文件列表、已应用的 binning 和待确认设置。旧项目只能恢复当时已写入的字段。程序不会从未保存的操作推断上次状态。

**原始数据移动后**　工作站项目通常位于 Linux 的 <工作目录>/Project/<项目名>.tsp。文件保存的是引用和分析状态。请保留个人配置目录 Project/.links 和原始 MRC。出现 Missing 时点 Locate on server…，在服务器选择对应 MRC 或文件夹，软件校验内容后再恢复。建议用 Save as 另存并验证副本。若主文件损坏，使用标有 Recovery 的备份。

**缓存位置**　新版自动恢复及轮换副本直接写入 Project/.recovery/。正常关闭后仍可从 Recent & recovery 找回，备份时请包含隐藏目录。旧版本留在 Project 根目录的文件不会自动删除或搬移。

**异常退出恢复**　Project → Recent & recovery → Refresh。先保留现有文件副本，再按时间打开最近的恢复文件或 previous 版本，核对原始路径、校准和标注，最后 Save As… 到新名称。自动恢复默认每 60 秒检查一次，要求有改动且操作处于允许保存的状态。正在绘制、载入、重连或导出时可能延后。

## 11　远程浏览、性能和断线

切片浏览器的左右方向键翻层，上下键换数据。滚轮翻一层，Shift 加滚轮翻十层，Ctrl 加滚轮缩放，拖动平移。XY、XZ、YZ 可切换切面。Single 查看单层，Mean 3、5、9、21 用于平均投影。

| 模式 | 建议用途 |
|---|---|
| Fast 256 | 网络较慢、快速找位置 |
| Preview 512 | 在笔记本连续筛查 |
| Full grayscale | 原平面尺寸的 8 位显示，不等于原始浮点数 |
| Float32 | 核对密度值，传输量较大 |
| Full analysis | 载入当前体用于 Navigate 等完整工具，先检查内存 |

通过 Back to browser 返回。大体可能触发内存确认或超限提示。完整分析的单体原始体素数据上限为 8 GiB，另限 2^32 个体素、单平面 16 MP、单轴 16384，系统内存开销会更高。50 套数据适合先做按需浏览，不宜把所有体同时载入完整分析。

### Performance

Browser slice cache 可选 32、64、128、256、512 MiB。内存较少的笔记本从 64 MiB 起步。Clear local cache 清除浏览器切片缓存。预取开关控制邻层及下一套中心层。远端默认切片缓存预算 256 MiB，可在直接启动 tomospace 时通过 `--cache-mb` 指定。这些预算不覆盖完整分析、临时数组或系统文件缓存。

点 Reset timing 后依次切换若干套数据，连续滚动，再点 Export metrics JSON。报告保留最近 500 条绘制计时，以及缓存、取消、传输、重试等计数。Reset timing 只重置计时样本。First drawn slice 从选择数据算起，Scroll p95 指已绘制请求的第 95 百分位耗时，包含中间预览，不含取消且没有绘制的请求。它不能代替实际帧率。

### 断线时先保留原标签页

1. 短时网络故障会触发部分只读请求重试，最多三次。切片浏览器的未保存 QC 会排队重试。View 的待同步记录也会在当前会话尝试重发。
2. 切片浏览器会尝试把未保存评分暂存到当前标签页会话。相同地址、同一标签页重新载入并继续原目录时，可以选择恢复草稿。浏览器阻止存储、关掉标签页、服务换端口后不能依赖这一机制。若有新评分，核对后再决定是否覆盖。
3. 在切片浏览器停留约 650 毫秒后，应用会尝试保存当前轴和位置。文件版本变化时不直接套用旧坐标。此功能不替代 .tsp。
4. Windows SSH 启动器收到退出码 255 时最多重新尝试三次，可能需要再次认证。新连接会打开新标签页。继续原工作目录，核对最近的评分和恢复文件。新标签页不会自动继承旧标签页里尚未写到服务器的内容。
5. 若显示 Connection refused，在 Windows CMD 运行 `netstat -ano | findstr :8765`，改成实际本地端口。需要看到 LISTENING。TIME_WAIT 不能说明隧道仍在监听。检查 SSH 窗口、服务器进程、端口及转发权限，必要时重新运行 Configure.cmd。旧地址失效后使用新会话地址。

## 12　常用快捷键速查

| 环境 | 快捷键 | 功能 |
|---|---|---|
| Gallery | Ctrl+A | 全选 |
| View | 1 / 2 | 上一套 / 下一套 |
| View | F / Shift+F | Focus / 恢复适配缩放 |
| View | B / S / Ctrl+S | 书签 / PNG / 保存项目 |
| View | G / 连按两次 Enter | 回到 Gallery / 进入 Navigate |
| View / Navigate | Ctrl+T | 切换 QC 和定位标记 / 切换辅助线及标注显示 |
| View、Navigate、切片浏览器 | `;` | 切换左面板，View 中对应 Bookmarks 和 Quality |
| View、Navigate、切片浏览器 | `'` | 切换右面板，View 中对应 Image 和 Slicer 等工具 |
| View / Navigate | 反斜杠 | 切换 Slicer |
| Navigate | R / D / M | ROI / 测量 / Model |
| Navigate | Ctrl+左 / 右 | 切换主视图 |
| Slicer | Tab / 0 | 切换活动轴 / 当前轴归零 |
| 编辑 | Enter / Esc | 完成 / 取消或退出 |
| 支持撤销的工具 | Ctrl+Z | 撤销相应编辑 |
| 切片浏览器 | 左右 / 上下 | 翻层 / 切换数据 |

快捷键会随当前工具和输入焦点变化。先点图像区域，避免在输入框内触发。浏览器可能拦截 Ctrl+T，此时点击 View 的 QC 按钮或 Navigate 的 XY 菜单栏 T 按钮。单独按键盘 T 不切换标记。

## 13　建议的验收与日常备份

首次使用真实数据时，先用副本完成一次小规模闭环。确认两套数据的名称、采集日期、XYZ、像素尺寸和源路径；各做一次评分和标签；保存、关闭、重新导入；检查书签、QC、筛选、路径和比例尺；再导出 CSV、JSON 与一份 DOCX。

定期备份工作目录、所有原始体数据和外部输出。共享盘只读时，把工作目录放到个人可写位置。不要在多个标签页或账户中同时写同一工作目录。出现异常先保留原件和最后的成功回执，再做恢复。对外分享日志或报告前移除会话链接、账户和敏感文件路径。
