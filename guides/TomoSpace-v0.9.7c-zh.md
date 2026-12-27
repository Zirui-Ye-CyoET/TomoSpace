# TomoSpace v0.9.7c 联动修复与升级

已有 Windows Bridge 时只需下载 Linux Server。首次使用选 Workstation ZIP，里面也有服务器包。保存项目，退出旧 Bridge 和自己的旧服务。在 Ubuntu 的空目录中放入服务器包并运行以下命令。

```sh
sudo apt-get install python3-numpy python3-scipy g++ ffmpeg
tar -xzf TomoSpace-v0.9.7c-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

发布包按版本分目录安装，公共启动入口指向最后安装的版本。重新连接 Bridge，刷新浏览器并查看标题中的 v0.9.7c。后端未变，命令行仍显示 0.9.7。源码中的基础安装脚本仍使用基础版本路径，升级推荐使用 Release 安装包。

## 快速复核

1. 在 Model 开启 Crop 和 Z-range，悬停并单击颗粒或平滑丝、膜轮廓。关闭半径显示后仅中心小范围可选，便于在大颗粒附近补点。
2. 选中颗粒后打开 View particles。右键拖动旋转，直接关闭，原相机和选区应保持。弹窗中的丝与膜作为参考线显示。重叠颗粒优先命中前景，按 Delete 只删除未锁定项，状态提示跳过的锁定项数。
3. 隐藏颗粒对象时姿态轴同步消失。已排除的颗粒不再阻挡原位补点。重新显示交接源后，Class 和 Score 着色生效。接收集不能重复交接，锁定集不会自动成为编辑目标。
4. 各向异性体素下新采样的丝状颗粒按各轴间距生成头尾。旧项目已有坐标不会自动重写。
