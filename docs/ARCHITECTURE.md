# Windows v0.2.9 开发说明

## 构建与启动

使用 Node.js 22.12+、npm、Python 3 及 Edge。在仓库根目录执行

    npm ci
    npm run build
    npm test
    npm run e2e
    npm run audit:legacy

npm run dev 先构建再启动 Python。修改源文件后可以另开终端重新构建，刷新页面前保存项目。输出 HTML 是生成物，请修改 src 后重建。打包时只需在 ZIP 根目录保留 TomoSpace.py、Start_TomoSpace.bat 和 outputs 下的 HTML 及中文手册。

## 依赖与边界

- scripts/build.mjs 使用 Vite 将 src/core/index.mjs 导出的 ES 模块编为独立的 Science 脚本。HTML 模板的第一个普通 script 留给 Python 注入本地输出设置，第二个脚本供主线程及 Gallery Worker 复用。最后一个脚本按文件名顺序加载 src/legacy，内嵌四个 GLSL 文件。六段 CSS 保持级联顺序。启动时无需网络下载前端资源。
- core/volume-source.mjs 提供按字节区间读取的 LocalVolumeSource，以及读取元数据、中心预览、完整体和掩膜的 VolumeSource。读取范围左闭右开。普通文件、带 slice 的延迟读取对象都可用。只读头时不载入体数据。当前 Windows 路径保留 2 GiB 原始体及单平面 16 MP 上限。尚无远程切片服务。
- core/mrc.mjs 处理头、大小端、轴序、块读取、掩膜和预览。统计与分位显示范围在 statistics.mjs。binning.mjs 执行均值降采样和裁剪导出，读取使用 mrc 的块大小。上述模块不访问 DOM。
- src/legacy 仍在同一经典脚本作用域运行，保留窗口函数和已有事件语义。docs/legacy-map.json 由 Acorn 与 eslint-scope 生成，列出顶层函数、变量和跨文件静态引用。事件行号按文本匹配，仅供导航，动态属性和字符串内调用需要另查。新增科学逻辑请写入 core，避免反向依赖 UI。WebGL 生命周期、屏幕拾取、工具状态和历史管理留在原有界面层。

## 坐标约定

原始 XYZ 的体素中心索引从零起，矩形区域使用 [start,end) 边界。MAPC/MAPR/MAPS 决定磁盘顺序。对于按完整块均值降采样的体素中心，原索引为 start + (working + 0.5) × factor − 0.5。余数不构成完整块。边界坐标不使用该半体素修正。toParent 只应用裁剪平移。原有连续网格标注与 .tsp 坐标保持原定义，避免重写历史数据。

正交网格物理位置为 origin + index × spacing，长度单位 Å，10 Å 等于 1 nm。文件 ORIGIN 全零时参考映射到 XYZ 的 grid start。反变换要求已校准且间距为正。不同图像和预览必须显式传入各自的起点和倍率。屏幕与任意斜切面变换仍由视图层负责。

## 复测

tests/projects.cjs 支持把 TOMO_BASELINE 指向原版 34c502e 的 outputs/TomoSpace.html。它先由旧版生成项目和备份，再替换页面，刷新后检查恢复、重开、重定位和标注。默认使用本次构建跑完整流程。

浏览器套件默认启动本机 Edge。其他 Chromium 可设置 TOMO_CHROMIUM 为可执行文件路径。若环境禁用 file URL，可在本机运行 python -m http.server 8311 --bind 127.0.0.1 --directory outputs 并设置 TOMO_PAGE 为 http://127.0.0.1:8311/TomoSpace.html。需要 Python 服务的套件自行开端口。

发布前仍建议用 Windows Edge 和实验数据检查显存、长时间切换、实际路径权限和测量精度。

## 本次验证记录

Linux、Node 24、系统 Chromium 和软件 WebGL 下，16 项科学单元测试及 24 个合成数据浏览器套件通过。禁用 file URL 的用例走本机 HTTP。circles 大体积上传在并发运行时超时，单独复跑通过。另用 Windows v0.2.6 页面生成 .tsp，在本版本重开通过。重建 HTML 的 Git blob 为 47baad84e543e3dcbb8faf62c7fd4f39feb5231e。本次未在 Windows 原生环境执行 bat。
