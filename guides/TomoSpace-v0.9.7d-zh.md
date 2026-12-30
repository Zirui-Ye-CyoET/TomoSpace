# TomoSpace v0.9.7d 原生 HTTPS 部署

面向单个 Linux 账号的受限内网试用版。每个服务只有一个所有者，所有登录会话共享这个账号的项目和数据权限。不要把账号或私钥交给其他人。多人部署需另行隔离账号、作业和端口。旧工作站仍可按 QUICKSTART.txt 使用 Bridge。

## 1. 准备环境

确认管理员已允许计算节点运行个人服务，代理透明转发 TCP 到分配节点的固定端口，防火墙也限制节点直连来源。请 IT 提供独立的浏览器主机名和可信证书，或核对证书中的 IP。Cookie 按主机隔离，同一主机的其他 HTTPS 端口也必须可信。请勿直接向互联网开放。

下载 Release 的 Server.tar.gz 和 SHA256SUMS 到空目录。Linux 个人账号执行以下命令，无需 sudo。Python 3.10 以上，建议使用 3.12，需有 OpenSSL 1.1.1 以上命令行以及 NumPy、SciPy、aiohttp。FFmpeg 用于导出视频，g++ 可选。

```bash
grep -- '-Server.tar.gz$' SHA256SUMS-v0.9.7d.txt | sha256sum -c -
tar -xzf TomoSpace-v0.9.7d-Server.tar.gz
python3 -m venv --system-site-packages "$HOME/.venvs/tomospace-097d"
export TOMOSPACE_PYTHON="$HOME/.venvs/tomospace-097d/bin/python"
"$TOMOSPACE_PYTHON" -m pip install --only-binary=:all: numpy scipy 'aiohttp>=3.12,<4'
bash install-web.sh
export PATH="$HOME/.local/bin:$PATH"
"$HOME/.local/bin/tomospace" --check
```

如果有满足依赖的个人环境，可直接将 TOMOSPACE_PYTHON 设为该环境 Python 的绝对路径，跳过创建环境和安装依赖。安装脚本记录解释器路径。登录节点和计算节点都要能访问该路径及动态库。已有受管理的个人启动器会保留在版本目录的 previous 中，原命令参数转交给它。若同版本已安装，直接重新 configure 即可。

## 2. 配置

把以下变量换为管理员提供的值。BIND_IP 是计算节点内网 IPv4，WEB_HOST 是浏览器访问的代理 IP 或主机名。两端使用相同端口，默认 8765。只指定需要的目录，不要填写整个共享盘、家目录或 /。工作目录限本人写入，原始数据放在项目树外，多个数据目录可以多次指定 --data。

```bash
"$HOME/.local/bin/tomospace" configure --bind "$BIND_IP" --host "$WEB_HOST" \
  --work "$HOME/TomoProjects" --data "$DATA_DIR" \
  --cert "$CERT_CHAIN" --key "$PRIVATE_KEY"
```

私钥必须归本人所有，权限 600。用户名默认为当前账号，可用 --user 指定。交互输入两次独立的 TomoSpace 密码，至少 14 个字符。请勿复用 SSH 密码。配置保存在 ~/.config/tomospace-web，签发给浏览器访问地址的证书链放在 --cert。

首次省略 --cert 和 --key 会生成 90 天自签名测试证书。记录 SSH 终端给出的 SHA-256 指纹。首次连接请通过可信渠道核对浏览器证书指纹，按单位政策建立信任，切勿直接忽略证书警告。正式数据使用 IT 信任的证书。换证或改密码后重新 configure 并重启作业。自签名文件不会被自动覆盖，新证书需指定路径。

## 3. 启动

在已经分配的目标计算节点前台运行 `~/.local/bin/tomospace serve`。若测试用 HTTP 服务仍占用端口，先停止自己的测试进程。不要在登录节点绑定计算节点的 IP。用 Ctrl+C 停止前台服务。

长期使用时，在登录节点解包目录中按站点政策提交 Slurm 作业。不要同时运行两个实例。

```bash
sbatch -p "$PARTITION" -w "$NODE" tomospace-web.sbatch
squeue -u "$USER"
```

模板使用 8 CPU、32 GiB、8 小时，不申请 GPU。运行期间可关闭 SSH。作业结束后需重新提交。用 scancel 作业号停止，日志在提交目录 tomospace-作业号.log。站点若要求额外的账号或模块，请相应设置。服务缓存默认 1024 MiB，可用 serve --cache-mb 调整至 0–4096，作业内存还包含计算和文件映射。

## 4. 浏览和导入

在授权网络用 HTTPS 打开代理地址和端口，登录后点击 New Session 或 Open Session。用 +Tomo 选择服务器数据。Web 模式禁用原始头文件写入，校准优先保留为项目记录。

在共享同一 HOME 的终端中可执行 `~/.local/bin/tomospace send *.mrc`。每批最多 1000 个文件，队列仅保存路径，24 小时后失效。进入目标项目后点右下角 Web → Add to Start。每批只在一个标签页接收。旧命令仍供 Bridge 模式使用。

短时断网会自动检查连接，作业仍在时保留页面，失败的写操作请核对保存结果。Web → Sign out 退出本次登录。会话最长 12 小时，服务重启后失效。停止作业前保存项目，再次登录用 Open Session 恢复已保存的 .tsp。未保存的内存状态不会跨作业恢复。
