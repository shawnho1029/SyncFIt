# SyncFit — 個人力量訓練、鎖屏計時與 Google 試算表同步系統

專為個人力量訓練（FIT）、日常記帳（PAY）與 **Google 試算表雙向同步** 打造的 AMOLED 純黑 Mobile-First App（同時支援 **Web / PWA** 與 **Android 原生 APK**）。

## 線上使用與下載

- **網頁版 / PWA**：https://shawnho1029.github.io/SyncFit/
- **Android APK（永久指向最新版）**：https://github.com/shawnho1029/SyncFit/releases/latest/download/SyncFit.apk
- **所有版本頁面**：https://github.com/shawnho1029/SyncFit/releases

## 主要功能

- **FIT 訓練 & 日曆**：AMOLED 純黑介面、可滑動滾輪組間計時器（Android APK 內建原生 `AlarmManager` 鎖屏鬧鐘與倒數通知）、1RM／熱身換算、訓練備註顯示於日曆、鵬哥動態規則引擎。
- **完全解耦的方案系統**：獨立的「課表方案（Plan Packs）」與「動作庫方案（Library Packs）」，皆支援套用／新增／複製／改名／刪除。訓練重量歸屬課表項目管理（新增動作時即時設定重量與預覽 1RM），動作庫只維護純動作、預設組次與組休。
- **PAY 記帳 & Google 試算表雙向同步**：支援整月手動上傳（格式 `47.5×5` / `6下`，相容舊格式讀取）與開啟 App 自動背景拉取本月 FIT + PAY。另附純讀取版 `Code-ReadOnly.gs`，搭配 App 的「唯讀檢視模式」即可提供家人獨立唯讀連結。
- **本機備份與自動更新偵測**：支援 JSON 備份還原（Android APK 原生寫入 `Download/SyncFit/`）；APK 啟動時會於背景非同步檢查 GitHub Release 新版並提示下載。

## 專案結構

- `app/` — 零建置依賴的 PWA 前端（含 `icons/splash.gif` 開屏動畫、`manifest.webmanifest`、`sw.js` 離線快取、CSS 與 JS 模組）
- `android-native/` — Capacitor 7 原生 Android 插件與資源（`RestAlarmPlugin`/`Service`/`Receiver` 鎖屏鬧鐘、`BackupPlugin` 下載備份與版本更新檢查、`MainActivity` 鍵盤與狀態列適配）
- `scripts/` — CI 自動設定 Android 專案與產生圖示腳本（`configure-android.mjs`、`generate-android-icons.py`）
- `google-apps-script/`
  - `Code.gs` — 雙向整月動態同步腳本（FIT + PAY 讀寫）
  - `Code-ReadOnly.gs` — 純讀取檢視專用腳本（給家人拉取用，拒絕任何寫入）
- `.github/workflows/`
  - `deploy-pages.yml` — push 至 `main` 自動部署 PWA 至 GitHub Pages
  - `build-android-apk.yml` — 雲端自動編譯簽章版 Android APK 並發布 GitHub Release

## 快速開始

### 1. 本機預覽網頁版
```bash
cd app
python3 -m http.server 8080 --bind 0.0.0.0
```
開啟 `http://localhost:8080` 即可操作（亦支援網址參數如 `?readonly=1&module=pay`）。

### 2. 設定 Google 試算表同步
1. 開啟你的 Google 試算表 →「擴充功能」→「Apps Script」，貼上 `google-apps-script/Code.gs`。
2. 點「部署」→「新增部署作業」→ 類型選「網頁應用程式」（執行身分：我／存取權：所有人）。
3. 複製產生的 `/exec` 網址，貼進 App 左側選單「Apps Script 網址」並儲存即可。
4. 更新腳本時只需覆蓋程式碼 →「管理部署作業」→ 編輯 → 版本選「建立新版本」→ 部署（網址不變）。

### 3. 給家人唯讀檢視（選用）
在 Apps Script 另外新增一份部署並貼上 `google-apps-script/Code-ReadOnly.gs`，把獨立的唯讀 `/exec` 網址貼進家人的 App，並開啟側欄「唯讀檢視模式（僅拉取不上傳）」即可。

### 4. Android APK 雲端自動編譯
不需在本機安裝 Android Studio。推送影響 App／原生程式碼的變更至 `main` 後，GitHub Actions 會透過 GitHub Secrets 內的 Release Keystore 自動簽章編譯新版 APK（版號自動遞增），直接從上方永久連結覆蓋安裝即可保留本機紀錄。
