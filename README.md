# SyncFit — 個人力量訓練、組間計時與 Google 試算表同步系統

專為你的 **Synchronous Training Status**（`DEC FIT` / `DEC PAY`）與 **鵬哥固定重量遞增組數計畫** 打造的 Mobile-First PWA 雛形。

## 專案結構

- `app/` — 零建置依賴的現代化 PWA（可直接瀏覽器預覽、加到 Android 主畫面、未來亦可透過 Capacitor 直接包成 `.apk`）
  - `app/index.html` — 主殼層（AMOLED 純黑風格、底部 5 分頁、左側整合選單欄）
  - `app/css/styles.css` — 復刻計時器截圖的純黑圓角卡片與矢車菊藍主題
  - `app/js/data.js` — 預載你 `DEC FIT` / `DEC PAY` 的真實動作庫、課表與 12 月訓練紀錄
  - `app/js/formulas.js` — 三種 1RM／熱身換算模型（RTS 非線性多組、Epley 單組、原表 -2%/組）
  - `app/js/pengge.js` — 鵬哥 `BP/SQ × 儲備(容量)/轉化(強度)` 動態主項與輔項組數引擎
  - `app/js/timer.js` — 防背景漂移時間戳計時引擎（含 Wake Lock、提示音與震動）
  - `app/js/sync.js` — Google 試算表自動月分頁（`27JAN FIT` / `27NOV FIT`）同步與 TSV 匯出
  - `app/js/app.js` — 完整互動邏輯（訓練、月曆/年曆、課表與規則編輯、動作庫、計時器、側欄 PAY 記帳預覽）
- `google-apps-script/Code.gs` — 貼進試算表即可啟用的免費雲端同步橋接腳本

## 在電腦與手機上執行

### 1. 電腦即時預覽（已內建 Python，不需裝任何套件）
```bash
cd /home/shawnho1029/FitApp/app
python3 -m http.server 8080 --bind 0.0.0.0
```
接著用電腦瀏覽器打開 `http://localhost:8080` 即可直接操作（畫面已內建手機框比例）。

### 2. 手機連線預覽與安裝
- **同 Wi-Fi 測試**：手機 Chrome 開啟 `http://<你的電腦區域網IP>:8080`
- **正式安裝成 Android 桌面 App（PWA）**：把 `app/` 免費部署到 GitHub Pages / Cloudflare Pages（具備 HTTPS），用手機 Chrome 開啟後點右上角「加到主畫面」即可全螢幕離線使用。
- **未來升級純原生背景鬧鐘 APK**：等介面與流程都調到 100% 滿意後，用 Capacitor (`npx cap add android`) 即可將這套 `app/` 直接包成 Android `.apk` 並接上系統級鎖屏通知。
