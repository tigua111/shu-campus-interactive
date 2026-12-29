# 伺服器設定範本

依學校使用的網站伺服器，選擇對應的設定檔。完整步驟見 [docs/部署手冊.md](../docs/部署手冊.md) 第 4 節。

| 伺服器 | 放在獨立網址（例如 `https://campus3d.學校網域/`） | 放在現有網站的子路徑（例如 `https://www.學校網域/campus3d/`） | 測試狀態 |
| --- | --- | --- | --- |
| Nginx | `nginx/shu-campus-tour.conf`＋`nginx/shu-campus-tour-headers.conf` | `nginx/subpath-campus3d.conf`＋`nginx/shu-campus-tour-headers.conf` | Nginx 1.24 實測 |
| Apache | `apache/shu-campus-tour.conf`＋`apache/.htaccess` | 只需要 `apache/.htaccess` | Apache 2.4.58 實測 |
| Windows IIS | `iis/web.config` | `iis/web.config` | 依官方設定結構撰寫，未在實際 IIS 上測試 |

每個檔案開頭都有中文註解，說明要放的位置與需要修改的地方。

這些設定負責以下幾件事：

| 項目 | 說明 |
| --- | --- |
| MIME 類型 | 讓 `.js`、`.json`、`.woff2` 以正確的類型傳送。主程式是 JavaScript 模組，類型錯誤時瀏覽器會拒絕執行 |
| 快取 | `assets/` 中的檔案名稱含版本雜湊，可以長期快取；`index.html` 與 `version.json` 每次都向伺服器確認，更新版本後訪客會立刻拿到新版 |
| 壓縮 | 以 gzip 傳送，主程式約可縮小到三分之一 |
| 導覽影片 | `tour/tour-1080.mp4`、`tour-720.mp4`（自動導覽預設播放的影片）以 `video/mp4` 傳送、不壓縮、快取 7 天（網址帶版本 `?v=`，換新影片網址就會變）；伺服器要支援分段下載（Range，三種伺服器預設都支援），影片才能邊下載邊播、iPhone 才能播放。訪客打開網站後會在背景預先下載其中一支（流量估算見 `docs/部署手冊.md`）。`node scripts/deploy-check.mjs <網址>` 會檢查 |
| 安全標頭 | 內容安全政策（只載入自己的檔案）、禁止 MIME 猜測、限制相機與麥克風等權限、控制哪些網站可以用 iframe 嵌入 |
| 子路徑補斜線 | 子路徑網址少了結尾斜線時自動導向，避免程式檔找不到 |

設定好之後，用 `pnpm deploy-check https://網址/` 檢查（見《部署手冊》第 5 節）。
