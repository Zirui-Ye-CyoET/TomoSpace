# TomoSpace v0.9.7f 实验室部署与操作指南

## v0.9.7f 更新说明

1. **Gallery 卡片布局重构**：修复多行卡片垂直重叠与底部名称/按钮被遮挡问题，卡片预览区改为 1:1 比例以消除左右黑边，长文件名采用中间省略保留后缀编号。
2. **View 3D 渲染与交互优化**：首次进入与拖动旋转期间自动采用快速预览分辨率并合并在途请求，保持上一帧画面不闪烁，松手后自动切换高清渲染。
3. **QC Tag 会话候选**：移除默认示例提示词并关闭浏览器自动填充，点击 Tag 输入框后自动弹出本 Session 已输入过的 Tag 供一键添加。
4. **Slicer（XYZP）实时响应优化**：拖动或微调 X/Y/Z/P 轴旋转与偏移时自动启用交互式快速渲染与 `display8` 传输，松手后自动精修全分辨率。
5. **View 切换自动 Fit**：在 View 中切换不同 Tomogram 再返回时，无论处于 Slicer、XY、XZ、YZ 还是 3D 视图，均自动重置为 1× Fit 居中位置。
6. **切换数据防卡顿**：切换 Tomogram 时立即取消过期流式/斜切请求，并将次要侧栏/剖面计算延后至首帧绘制之后。
7. **Library 入库控制与三处联动删除**：Start 加载数据不再自动进入 Library，仅在从 Start 送入 Gallery（顶部菜单或右下角按钮）时入库；在 Start、Gallery、Library 任意一处删除数据时，其余两处同步删除（支持 Ctrl+Z 撤销）。
8. **Web · Online 状态标识移至左下角**：避免遮挡右下角操作按钮。

## 给同学的操作步骤

1. 通过 SSH 登录自己的 Linux 账号，进入管理员放置安装包和 TomoSpace.site 的只读目录。先保存并关闭旧项目，用 squeue 确认自己没有正在运行的 tomospace 作业。无需 sudo，无需激活 Conda。
2. 执行下面第一行，设置并确认独立密码，最短 8 个字符，推荐使用密码管理器生成 12 位以上随机密码。旧配置匹配时沿用密码。第二行可随时查看地址和作业状态。

~~~bash
bash TomoSpace-v0.9.7f-Offline.run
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

在 GitHub Releases 下载校验文件和所需安装包，在同目录执行 sha256sum -c SHA256SUMS-v0.9.7f.txt --ignore-missing 并确认所用文件 OK。离线版针对 x86-64 Linux、glibc 2.28+、CPython 3.12，内含 NumPy、SciPy、aiohttp 及依赖的 wheels。在线版需可访问 PyPI。两者均需系统提供 Python venv/ensurepip、Slurm 命令、OpenSSL、flock、常用 GNU 工具和登录节点与计算节点可见的相同路径。视频导出另需 FFmpeg。普通工作站没有 Slurm 时使用 Workstation.zip，参见 QUICKSTART.txt。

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
