# Windows v0.3.0 开发与验证

基线为 windows/v0.2.9 的 164a8a3。此分支只改 Windows 路径。无需安装或启动 HPC 服务。

## 构建

使用 Node.js 22.12+、npm、Python 3 和新版 Edge。在根目录运行

    npm ci
    npm run build
    npm test
    npm run e2e
    npm run audit:legacy

npm run build 先执行 TypeScript 严格检查，再由 Vite 分别构建 Science 与 Runtime。npm run dev 会构建并启动本地 Python。修改 src 后重建，保存项目再刷新。不要直接修改 outputs/TomoSpace.html。

scripts/build.mjs 将 CSS、GLSL 和脚本嵌入 HTML。保留首个普通 script 给 Python 注入本地设置。Science 保持独立，Gallery Worker 复用其代码和四个自包含的预览函数。Runtime 通过 src/runtime.mjs 汇集应用模块。按文件名顺序加载的 17 个兼容脚本仍在同一作用域。Windows ZIP 根目录包含 Start_TomoSpace.bat、TomoSpace.py、outputs/TomoSpace.html 和 outputs/Manual.zh-CN.md。

## 模块边界

| 目录 | 职责 |
|---|---|
| src/core | MRC 轴序、大小端、掩膜、裁剪、Binning、坐标、统计与本地 VolumeSource，保持无 DOM 依赖 |
| src/engine | 相机投影和斜切基底，三平面、3D 体渲染、拾取、覆盖层及 WebGL 生命周期 |
| src/app/runtime.ts | 工作区列表、项目标识和修订号、工具与快捷键调度、预览任务队列 |
| src/app/project.mjs | TSP2 对象引用表、校验与版本迁移 |
| src/app/history.mjs | 历史方向、重做失效条件、记录数量限制和评分历史 |
| src/features | 测量、ROI、分割、模型、QC、Gallery 和图像历史的控制逻辑 |
| src/legacy | 原有窗口函数、页面事件、跨模块绑定和暂未迁移的操作 |

92 个函数实现已迁入独立功能或引擎模块。01-startup.js 的 bindings 用访问器连接旧状态，避免在切换体数据后捕获过期对象。仍有 174 个绑定。docs/legacy-map.json 是兼容层静态引用表，不含动态调用和完整模块依赖。新增逻辑应放入对应模块，逐步缩小共享接口。工具管理器统一窗口键盘路由及面板选择，局部指针事件仍由工具与视图处理。

## 资源与历史

每个 WebGL 画布拥有自己的程序、缓冲和纹理。上下文丢失只影响所属视图。切换数据或页面退出时释放渲染器。Canvas 回退路径保留。预览队列最多运行两个解码任务，估算输入合计超过 400 MiB 时串行，单个大文件可独立运行。切换任务使用 AbortController 清理等待队列，Worker 在 finally 终止并释放对象 URL。预览缓存按可用预算和卡片数量分配，预算不包含全部浏览器、纹理和原始文件开销。

模型快照和 QC 评分历史各保留最多 30 步。标注重做按对象列表和修订号隔离，最多 100 步。分割和图像沿用原来的历史分支。会话级重做不写入项目。文件夹整理和临时操作不支持统一重做。TSP2 继续使用原有引用表，旧文件无 schema 时按第一版解析，新文件写 schema 1，未知版本拒绝打开。异步保存时用实际序列化的修订号判断是否仍有未保存编辑。

## 科学约定

原始 XYZ 从零起，区域边界左闭右开。MAPC/MAPR/MAPS 决定磁盘轴序。均值降采样的体素中心按 start + (working + 0.5) × factor − 0.5 映射，不能把半体素修正应用到边界。正交物理坐标为 origin + index × spacing，长度为 Å，10 Å 等于 1 nm。保持 Windows 原始体 2 GiB 及单平面 16 MP 限制。

## 验证记录

Linux Chromium 软件 WebGL 下，30 项单元测试和 24 套浏览器回归通过。circles 的大文件上传曾超过 6 秒，单独将该操作的超时设为 30 秒，重跑验证了 145 层、1616428 个前景体素和 485 个待填充空隙。另用 v0.2.9 原页面写项目、v0.3.0 重开，核对恢复、重定位、标注与多体积。

复测时默认运行 Edge。可通过 TOMO_CHROMIUM 指定 Chromium 可执行文件。若 file URL 不可用，运行 python -m http.server 8313 --bind 127.0.0.1 --directory outputs 并设置 TOMO_PAGE 为 http://127.0.0.1:8313/TomoSpace.html。将 TOMO_BASELINE 指向 v0.2.9 的 HTML 后执行 node -r ./scripts/browser.cjs tests/projects.cjs 可复测跨版本打开。

未在 Windows 原生环境执行批处理，未测物理 GPU 驱动、长时间显存占用、真实实验项目和 HPC。发布包用于 Windows 验证。
