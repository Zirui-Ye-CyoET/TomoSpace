# TomoSpace v0.2.7 · HPC Stream 测试版

本版使用节点 CPU 从原始 MRC 按需取数。本地浏览器保留 Gallery、View、Navigate 及现有交互。建议先进行单用户测试。无需替换 v0.2.6 或已有 Windows 安装。

## 从云工具启动

1. 云工具中选 JupyterLab。镜像先选 jupyterlab-default，CMD 留空，设置独立登录密码。队列 guil_lab，8 核 CPU，GPU 留空或 0，时限 4h。若可选，内存 32 GiB，节点 smtg3010。实际资源以平台分配为准。
2. 将 TomoSpace-v0.2.7-HPC.tar.gz 上传到 JupyterLab 可见的个人目录。在同一 JupyterLab 中打开 Terminal，切换到上传目录。
3. 执行下面的检查。需要 Python 3.8+ 和 NumPy。Jupyter 服务端需启用 jupyter-server-proxy 并允许代理本会话的本地端口。终端中列出的扩展未必来自正在运行的服务端环境，最终以实际访问为准。

```bash
tar -xzf TomoSpace-v0.2.7-HPC.tar.gz
cd TomoSpace-v0.2.7-HPC
hostname
python3 -c 'import sys,numpy;print(sys.version,numpy.__version__)'
jupyter server extension list 2>&1 | grep -i proxy
python3 check_stream.py
```

4. 如有已挂载的 MRC 数据目录，可直接指定 DATA。WORK 请使用自己独占的目录，软件会以私有权限创建。下方最后一行会询问浏览器中的 JupyterLab 地址。

```bash
export WORK="$HOME/tomospace-work-027"
python3 start_jupyter.py
```

未设置 DATA 时粘贴 MRC 目录的绝对路径。出现 JupyterLab URL 时，粘贴浏览器外部 HTTPS 地址，保留前缀，截止到 /lab。例如 https://portal.example/user/example/lab 。删除 /tree/ 后的文件名、查询参数、# 片段和 token。不要把登录密码填入此处。如果平台把 JupyterLab 放在框架里，需要使用实际 JupyterLab 页面地址。

5. 将输出的完整私有链接复制到已登录的同一浏览器新标签。保持终端运行。请勿分享包含 #session= 的链接、截图或终端记录。点击 Open MRC，使用 Data 选择节点数据。Shift + Open MRC 使用本地读取流程。
6. 结束前保存项目，关闭 TomoSpace 标签，在终端按 Ctrl+C，再通过平台停止 JupyterLab 实例。

## 如何判断按需传输已经工作

- Gallery 获取中心切片预览、采样体和逐层的 Z 统计。预览体最长边不超过 144，多个体积共享预览预算。MRC 头、原始轴序、坐标和全卷尺寸独立保留。
- View、Navigate 的 Preview 表示当前仍是快速预览。停下操作后，Source 表示节点已从原始数据重算。View Slicer 按显示网格插值，Navigate 的正交视图接收完整二维原始分辨率的浮点投影。放大正交切片不会重复传输同一张。切片结果复用上限 96 MiB，快速滚轮会合并请求。
- HPC 计数显示当前页面累计收到的密度负载，包括预览、切片、局部网格和 ROI 块。它不包含 HTML、MRC 头、项目、辅助文件、重传或网络协议开销。打开浏览器开发工具的 Network 面板可查看 remote/stream。允许的 /input 请求只有文件头。
- 3D 由浏览器 WebGL 绘制采样体。在 Virtual Crop 或 Z Slab 区域，未使用外部掩膜时，Navigate 体渲染可请求局部采样网格。全图 Z 统计在原始每层按桌面版 XY 采样规则计算。Virtual Crop 内重新估计的 Z 分界来自预览，定量使用前请人工核查。
- 节点用只读内存映射，最多缓存六个文件映射，同时最多处理四个密度请求。没有要求 32 GiB 全部常驻。首次载入、跨轴切片及项目校验仍可能触发大量共享盘读取。项目指纹在节点读取整卷，避免经浏览器传回。
- 建议先打开一套，再试三套和十套。记录第一张 Gallery 可用时间、浏览斜切面与三视图的累计 MiB、滚轮停下到 Source 的时间，以及本机内存和浏览器崩溃情况。用相同坐标对照原版后再做定量分析。

## 范围及兼容模式

本版按需路径针对通过 Data 或 Work 打开的主 MRC 体积。外部掩膜、模型和项目等辅助文件仍按原有机制传输。单平面最大 16 MP，单维不超过 16384。单次斜切最多 128 Mi 个采样点。ROI 导出使用原始密度分块，单个 ROI 上限 256 MiB，不能导出整卷；导出会经过浏览器组装并回写节点。仅支持会话校准，不允许写原始头。密度驱动的轮廓分割按需读取涵盖轮廓和背景的原始区域，限制 256 MiB，不能覆盖整卷。重新 bin 和校准副本请使用完整加载模式。预览体不作为这些计算的输入。请勿将这些限制理解为所有类型的数据都已实现服务端计算。

若需兼容模式，在同一个 JupyterLab Terminal 中终止服务后使用下方命令，按实际目录设置变量。省略 --stream 会恢复 v0.2.6 完整加载行为，包括向浏览器传输完整 MRC。需要现有默认内存和文件限制能够容纳数据。

```bash
python3 TomoSpace_HPC.py --data-root "$DATA" --work-root "$WORK" --jupyter-base "https://portal.example/user/example/lab"
```

## 连接排查

- 404 或平台首页跳转可能来自错误的外部路径前缀、代理未启用或只允许指定端口。请向管理员确认 jupyter-server-proxy 的 /proxy/<port>/ 路由和访问权限。不要开放公网监听。
- 403 时检查是否同一浏览器登录，重新用完整私有 URL 访问，检查输入的协议、域名、端口是否和实际页面一致。不要关闭平台认证或 XSRF 保护。
- 502 时检查 TomoSpace 进程是否仍在当前 JupyterLab 环境运行。不能在另一个计算节点单独提交服务再把地址拼在当前 JupyterLab 下。
- 如果共享盘目录不可见，检查容器挂载路径。使用真实目录，符号链接不在浏览列表中。WORK 需要当前账号所有且权限 700。
- 浏览器显示 Preview 且迟迟不切换到 Source 时，检查 HPC 状态栏、终端和 Network 中 remote/stream 的状态码，先降低投影厚度。无需发送私有链接。
- guil_lab.sbatch 是独立的 SLURM 按需读取入口，预设 8 核、32 GiB、4 小时和 smtg3010，仍需平台允许的连接通道。它不能解决旧 SSH 通道被禁止的问题。tomospace.sbatch 保留旧版完整加载入口。走 JupyterLab 流程时不要提交这些脚本。

代理路径参考 [Jupyter Server Proxy 文档](https://jupyter-server-proxy.readthedocs.io/en/latest/arbitrary-ports-hosts.html)。
