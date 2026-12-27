# TomoSpace v0.9.7 使用指南

## 安装与升级

下载 Workstation.zip，退出旧 Bridge，保存并备份旧项目。解压 ZIP，把其中 Server.tar.gz 复制到 Ubuntu 的空目录，在该目录执行以下命令。原有项目仍用 Import Project 打开，首次保存建议用副本。只运行已有浏览功能无需 SciPy，全图 Mask 距离查询需要服务端 Python 能导入 SciPy。

```sh
sudo apt-get install python3-numpy python3-scipy g++ ffmpeg
tar -xzf TomoSpace-v0.9.7-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

Windows 运行 TomoSpace-Bridge.cmd，保持连接。SSH 中用 tomospace & 打开项目入口，或用 tomospace *.mrc 打开数据。若版本不符先检查 type -a tomospace。切勿分享会话链接。

## 从绘制到颗粒复核

1. 在 Navigate 的 Segment 管理 Mask。先核对它和原图的尺寸、轴序、原点与采样。标定优先使用项目覆盖。只有确认同一物理网格后才考虑同步头文件，提前备份。改写间距无法纠正裁剪、旋转或错位。
2. 用 Model 绘制和采样，选中对象后点 Send to Particles →。重复发送时 Update 会替换关联结果，可能丢失下游修改。需对比两版选 Append as New Set，取消则保持现状。注意多套副本可能被一起去重。
3. 已有 STAR 或 MOTL 可直接到 Particles 导入。Color by 选择 Class 或 Score。点图例控制类别显隐，Shift 点击单独查看。隐藏仅改变显示，不能代替筛选。不同精修任务的概率和似然未必可比。

## Cleaning Pro

只处理当前 tomogram 中参与清洗的未锁定颗粒集。先检查范围，再按需展开四项。预览绿色保留、红色待排除、橙色建议翻转、紫色证据不足。调参不会提交。多个筛选条件同时启用时，任一排除原因都可使颗粒变红。

- Remove Duplicates 按 Å 输入最小间距。Advanced 可切换保留优先级。默认先比较概率和似然，再看来源和稳定标识。建议先独立完成去重，避免重复点影响邻域。
- Orientation Outlier 可按同一丝、类别、对象或所有集合计算。选择 k-NN 或固定半径。Directed 区分正反，Axial 将正反视为同一轴。默认至少 4 个邻居、共识度 0.7，定向偏差超过 135° 才建议翻转。无足够证据时不凭角度排除。先核对橙色颗粒，再按 Apply Suggested Flips 单独提交，之后复核刷新后的预览。
- Filter by Mask 选择服务器上的已校准 Mask。Inside 和 Outside 以体素归属判断，Near surface 和 Custom range 按距离绝对值筛选，可指定侧别。距离为最近采样体素中心到相反类别体素中心的距离，内负外正，单位 Å。它不是连续曲面距离，也不表示膜的生物学朝向。首次建立距离场可能很慢，1024×1024×500 单个双精度场约 3.91 GiB，构建还需要数十 GiB 临时内存。内存不足会拒绝请求。
- Score / Class 可勾选类别并指定最低概率、对数似然。缺失分数不按零处理。Advanced 中密度为指定半径球内的邻居数除以球体积，单位为颗粒数/µm³，不含自身，边缘未校正。

点击 Apply 才排除红色颗粒。Undo 可撤销近期操作。Restore excluded 恢复被排除的颗粒，不能还原已提交的翻转。保存项目以保留清洗状态。Export Metrics 导出当前预览，坐标按原图零基体素换算为 Å，关闭 Mask 时距离列留空。建议在 Apply 前导出 CSV，操作后再导出 JSON 报告。

## 复用与导出

RECIPE & HISTORY 中 Save preset 保存参数，Load preset 从浏览器所在电脑选 JSON。若保存到服务器先取回本地。加载后重新选择 Mask，核对类别和阈值，手动应用。预设不携带数据，不在其他 tomogram 后台执行。

仅修改源颗粒时选 Patch source STAR，并保存对应清单。若包含新颗粒，优先 Split Export，分别保留各源表和新颗粒表。检查新表使用的 bin-1 采样。Export Reduced STAR 会丢失不能统一表示的列。验证时用对应原表，勿把多个源表混用。

```sh
python -m pip install -r sta-requirements.txt
python verify_sta.py original.star source_1_patched.star --mode cleaning --manifest source_1_manifest.json
```

默认 strict 检查未清洗往返，subset 允许有序子集，cleaning 按清单核验排除和翻转。通过只证明表格范围内的一致性。真实重构仍需有效的两组 RandomSubset 和下游独立验证。
