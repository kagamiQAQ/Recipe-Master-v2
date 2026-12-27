# 配方大师 v2.0.4（React + TypeScript + Capacitor Android）

- **APP 名称**：`配方大师`
- **版本号**：`2.0.4`（`versionCode = 5`）
- **包名**：`com.recipemaster.app`

## 方式一：本地预览
```bash
npm install
npm run dev
```

## 方式二：GitHub Actions 自动打包 APK
1. 将本压缩包解压后推送到你的 GitHub 仓库 `main` 分支。
2. 打开仓库 **Actions** 页面，等待 **Build 配方大师 Android APK (v2.0.4)** 运行完成。
3. 在构建结果的 **Artifacts** 中下载 `配方大师-v2.0.4-debug` 即可安装到手机或平板。

## 方式三：本地 Android Studio 打包
```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
