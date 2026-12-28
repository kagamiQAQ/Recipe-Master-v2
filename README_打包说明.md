# 配方大师（React + TypeScript + Capacitor Android）

- **APP 名称**：`配方大师`
- **版本号**：唯一来源是 `package.json` 的 `version`（当前 `2.1.0`）
- **versionCode**：构建时自动推导 `MAJOR*10000 + MINOR*100 + PATCH`（`2.1.0 → 20100`），无需手改
- **发新版**：只改 `package.json` 一行 `version`（每段 0-99），推送 main 即自动构建 APK 并按 `v<version>` 建 Release
- **包名**：`com.recipemaster.app`

## 方式一：本地预览
```bash
npm install
npm run dev
```

## 方式二：GitHub Actions 自动打包 APK
1. 将本压缩包解压后推送到你的 GitHub 仓库 `main` 分支。
2. 打开仓库 **Actions** 页面，等待 **Build 配方大师 Android APK** 运行完成。
3. 在构建结果的 **Artifacts** 中下载 `配方大师-v2.1.0` 即可安装到手机或平板。

## 方式三：本地 Android Studio 打包
```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
