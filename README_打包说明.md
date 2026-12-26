# 配方计算器 · Kotlin + Jetpack Compose 原生安卓工程

完全使用 **Kotlin + Jetpack Compose + Material 3** 原生重构，无 WebView，内置完整的中餐配方（82 种食材 / 14 套预设）与烘焙室吐司 V4（28 种食材 / 14 套含种面预设）全部数据与交互功能：

- 沉浸式全面屏（`enableEdgeToEdge` + 刘海/状态栏/手势条统一 `#F7F1E5`）。
- 顶部切换 **中餐配方 / 烘焙室**，底部 6 页导航（配方 / 目录 / 素材 / 统计 / 热量 / 参数）。
- 精确到 `0.1g` 去尾不四舍五入、整数省略 `.0`。
- 比例锁默认开启，长按材料行 260ms 左右滑动调克数（步进最小 1、最小 1g），数字预览框固定显示在滑动框上方约两个框高处。
- 原生 `ModalBottomSheet` 分类选择器（带搜索）、种面卡片紧凑管理、食材替换（等水/等脂/等糖/等重换算）。
- 原生 SAF **导出/导入 JSON 备份**（`CreateDocument` / `OpenDocument`），无需存储权限。

## 方式一：GitHub Actions 一键构建 APK
1. 在 GitHub 新建仓库，上传解压后的整个文件夹。
2. 打开 **Actions → Build Compose Android APK → Run workflow**。
3. 构建完成后下载 `recipe-master-compose-debug-apk` 得到 `app-debug.apk`。

## 方式二：Android Studio 本地打包
1. 打开此文件夹，等待 Gradle 同步完成。
2. 点击 **Build → Build Bundle(s) / APK(s) → Build APK(s)**。
