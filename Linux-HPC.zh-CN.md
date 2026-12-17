# TomoSpace v0.2.6 · Linux HPC 测试版

**本页用于旧版独立 SSH 入口。v0.2.7 请优先阅读 [JupyterLab 按需读取说明](HPC-Stream.zh-CN.md)。**

使用单个计算节点提供文件服务，Windows 或 macOS 浏览器运行交互、切片、分析和 WebGL 渲染。节点无需桌面、X11、GPU、管理员权限或 pip 安装。需要 Python 3.9+、可访问的共享文件系统，以及集群允许通过 SSH 进入已分配的节点并转发端口。使用较新的 Edge 或 Chrome。脚本使用标准 SLURM 命令，队列、账户和时限请按本地集群选择。

## 1. 上传和解压

在本地电脑的下载目录打开 PowerShell 或终端。将 USER 和 LOGIN 替换为集群账号、登录节点地址。

```bash
scp TomoSpace-v0.2.6-HPC.tar.gz USER@LOGIN:~/
ssh USER@LOGIN
```

以下命令在登录节点执行。解压到计算节点也能访问的共享目录。请勿用它覆盖现有 Windows 目录。

```bash
tar -xzf ~/TomoSpace-v0.2.6-HPC.tar.gz
cd TomoSpace-v0.2.6-HPC
python3 --version
bash -n tomospace.sbatch
```

如果需要 module 或 conda，请先按平台说明加载 Python，并确认计算节点可访问该解释器。启动前设置 PYTHON 可指定其绝对路径。无需把数据移动到软件目录。

## 2. 在计算节点自检

```bash
export PYTHON="$(command -v python3)"
srun --nodes=1 --ntasks=1 --cpus-per-task=1 --mem=1G --time=00:05:00 "$PYTHON" selftest.py
```

如需指定分区和计费账户，请在 srun 和 sbatch 后添加 -p 分区名 -A 账户名。自检使用临时合成 MRC，验证启动、认证、目录范围、文件读取、校验、MDOC 和写出，成功时输出 PASS。该测试不验证本地电脑到节点的 SSH 通道。

## 3. 提交单节点服务

只需修改 DATA 和 WORK。DATA 指向实际数据目录，WORK 应是你独占的独立结果目录，登录与计算节点都能访问。避免让多个作业同时使用同一 WORK。

```bash
DATA=/shared/lab/tomograms
WORK="$HOME/tomospace-work"
mkdir -p -m 700 "$WORK"
JOB=$(sbatch --parsable tomospace.sbatch "$DATA" "$WORK" 8765)
JOB=${JOB%%;*}
echo "$JOB"
squeue -j "$JOB"
```

默认单节点、2 CPU、8 GiB、2 小时、不申请 GPU。更改资源可在 sbatch 后、脚本名之前加 --time=04:00:00 等参数。8765 是本地浏览器端口，可换成其他空闲端口。节点端口由操作系统分配，不需要向外开放。脚本必须从解压目录提交。

## 4. 获取本次作业的连接命令

等待作业进入 R 状态，且 WORK 中出现 tomospace-作业号.json。在登录节点执行以下命令，将 LOGIN 换为本地电脑可访问的登录节点域名或 SSH 别名。

```bash
python3 connection.py "$WORK/tomospace-$JOB.json" --user "$USER" --jump "$USER@LOGIN"
```

生成器将显示一条 SSH 命令和一个带 #session= 的浏览器链接。把 SSH 命令复制到**本地电脑的第二个终端**执行，保持窗口打开。示意如下，节点和端口以生成器输出为准。

```bash
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -J USER@LOGIN -L 127.0.0.1:8765:127.0.0.1:41327 USER@compute017
```

随后在本机浏览器打开生成器给出的**完整链接**。不要把链接、私有 JSON 文件或截图发给他人。打开后地址栏会隐藏密钥，同一标签可刷新，打开新标签需重新使用完整链接。每次新作业都有新密钥。双因素认证时请分别完成跳板与计算节点认证。

- 如果计算节点可直接 SSH，省略 --jump 参数。若实际主机名与 SLURM 节点名不同，可增加 --node 别名。
- MobaXterm 可在 Local terminal 执行上述 ssh 命令。使用图形转发配置时，SSH 终点是计算节点，登录节点作为跳板，远端目标是该计算节点的 127.0.0.1。
- 本地端口冲突时用其他本地端口重新提交作业。请使用 127.0.0.1，域名和端口会被校验。
- 如果平台禁止 SSH 进入已分配节点，当前跳板方式无法使用。应采用平台认可的作业端口代理或请管理员提供允许的转发路径。不要把服务改为公网上监听。

## 5. 读取和保存数据

点击 Open MRC 即可浏览节点数据，Data 与 Work 切换数据根目录和工作根目录。可粘贴节点上的绝对目录、按文件名过滤或输入 *.mrc，支持批量选择。Shift + Open MRC 保留本地文件入口。模型、STAR、掩膜、ROI、测量、标签和项目导入也支持服务器选择器及 Local file。MDOC 可选目录或文件。Working Directory 的 Browse 选择 WORK 下已存在的子目录。

- 请只指定可信的项目目录。浏览器只展示允许的格式，隐藏点文件和符号链接。需要使用符号链接的数据时，指定真实目标所在目录。节点账户本身需有读取权限。
- 启动器默认将项目、备份、截图、报告及其他输出写到 WORK 各功能子目录。不会因为使用节点模式而直接改写原始 MRC。项目内的原文件关联依赖本机目录，续接作业时使用相同的 DATA 和 WORK。
- 数据仍会经过隧道进入本地浏览器内存。Gallery 先读中间切片，随后预加载所导入的完整体积。对于超出预览缓存的体积，进入 Navigate 时可能再次传输。保存项目所需的服务器 MRC 内容哈希由节点计算。
- 1024 × 1024 × 512 的 float32 体积约 2 GiB，1 Gbit/s 链路理论最短约 17 秒，100 Mbit/s 约 172 秒。实际还受存储、加密及解码影响。建议先导入一套，再尝试三套和十套，记录 Gallery 首张可用时间、全部完成时间、进入 Navigate 时间和浏览器内存。沿用现有单卷 3 GiB 限制。
- 自检和服务日志都不需要真实数据路径以外的凭证。若服务没有启动，查看解压目录下的 tomospace-作业号.log，并检查 WORK 模式是否为 700。不要对共用目录执行权限修改。

## 6. 保存并结束

确认项目已保存，关闭浏览器标签，在本地隧道终端按 Ctrl+C。然后在登录节点执行：

```bash
scancel "$JOB"
```

隧道断开不会自动结束作业。重连仍在运行的作业时可复用其连接文件。如已断开登录会话，重新设置 WORK、JOB 后运行连接生成器。

## 7. 已经获得交互节点时

在分配到的计算节点中直接启动，保持终端在线。下面的 WORK 需提前建立为私人目录。

```bash
python3 TomoSpace_HPC.py --data-root "$DATA" --work-root "$WORK" --local-port 8765 --session-file "$WORK/interactive-$$.json"
```

用 connection.py 读取屏幕上打印出的实际 JSON 路径。也可在命令末尾追加一个或多个 MRC 绝对路径。避免向他人共享连接文件或带会话密钥的链接。
