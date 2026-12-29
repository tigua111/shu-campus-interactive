# 世新模擬器・校園互動版

這份獨立遊戲副本使用 `shu-campus-tour`（`5b751da`）的校園與操作介面，移植 `shu-simulator`（`fd9d97d`）的五段互動。保留直線隧道、校門與周邊街道轉向、新聞大樓斜坡、手機跳躍、四語介面及原有兩種導覽播放方式。沒有 VR 模式，也未設定網站自動發布。

**遊戲中的人物、對話與事件純屬虛構，不代表真實校方或校園事件。** 本版本不是校方招生用的導覽版。預錄導覽沿用原版影片，請選「從前校門開始步行」體驗互動。

| 場景 | 操作 |
| --- | --- |
| 校門警衛 | 按 W 朝校門前進，按 1、2、3 或點選回答。空白鍵推進對話，平時用來跳躍。 |
| 隧道投影 | 通行後走近隧道出口，抬頭看投影。 |
| 董事會專車 | 在行政大樓斜坡頂靠近黑色專車，按滑鼠左鍵或手機動作鈕，接著再次按下觸發車損。 |
| 言論廣場 | 靠近銅像，觀看演講及對話泡泡。 |
| 舍我樓電梯 | 到電梯前按 F 或點選手機動作鈕，觸發劇情回覆。 |

> **概念模型／非精密測繪或正式路線指引。** 建築位置、步道與坡度依公開圖資與實地拍攝影像判讀，為近似值。

技術：Three.js＋TypeScript＋Vite，純前端靜態網站。沒有後端、資料庫、帳號系統、Cookie 或追蹤程式，可以放在任何網站空間，包括學校自有主機。

## 文件

| 文件 | 給誰看 |
| --- | --- |
| [docs/部署手冊.md](docs/部署手冊.md) | 架設網站的資訊人員：系統需求、Nginx／Apache／IIS 設定、部署檢查、更新與回復、疑難排解 |
| [docs/使用說明.md](docs/使用說明.md) | 學校同仁、導覽人員與訪客：各模式操作、畫面設定、簡報建議 |
| [docs/驗收測試清單.md](docs/驗收測試清單.md) | 驗收人員：逐項測試與簽核 |
| [docs/資料來源與授權.md](docs/資料來源與授權.md) | 所有人：資料來源、第三方授權、公開使用時的注意事項 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 維護與修改的開發者：改動規則、資料產生方式、檢查工具 |
| [CHANGELOG.md](CHANGELOG.md) | 版本紀錄 |
| [deploy/](deploy/) | 伺服器設定範本 |

## 功能

| 功能 | 說明 |
| --- | --- |
| 第一人稱步行 | 電腦用 WASD／方向鍵與滑鼠，空白鍵跳躍；手機用左半邊虛擬搖桿、右半邊拖曳環顧，右側「跳」按鈕跳躍。有建築碰撞、坡道與樓梯高低差，主動線以紅磚步道與白色箭頭引導 |
| 三種模式 | 步行、俯瞰總覽（拖曳旋轉、縮放）、自動導覽（約 2 分 50 秒的電影式導覽：運鏡、上下黑邊、電影調色、器樂配樂與文字字幕，左上「退出導覽」回到原本模式；預設播放預錄影片，舊電腦也流暢；打開網站就在背景預先下載影片，按下即可立即播放） |
| 地標索引與跳轉 | 依官方校園導覽圖編號 01–21，點一下即可前往 |
| 小地圖 | 顯示目前位置與主動線，點擊即可移動 |
| 四語介面 | 繁體中文（預設）、简体中文、English、日本語。在開始畫面或齒輪設定切換，按鈕、建築標籤、地標介紹、操作說明、導覽字幕與參考來源都會跟著換；切換時保留目前的位置、模式與設定面板，導覽中切換會回到進入導覽前的狀態。網址加 `?lang=en`、`?lang=zh-CN`、`?lang=ja` 可直接以指定語言開啟。場景裡的實體招牌（例如圓柱塔上的「舍我樓」）維持原文 |
| 手機兼容 | 建議橫向、可切換全螢幕、可加入主畫面當作 App 使用；依裝置效能自動調整畫質 |
| 畫面設定 | 齒輪面板可調畫質（自動、720p、1080p、2K、4K）、幀率上限（30、60、120 FPS）、導覽配樂開關、導覽播放方式（影片／即時 3D）與介面語言，設定記在瀏覽器 |

## 涵蓋範圍

前校門（01）→ 隧道 → 行政大樓（05）→ 言論廣場與成舍我銅像（06）→ 通識大樓（09）→ 舍我樓 R・S（12・13）→ 學校廣場與八風舞台（14）→ 後校門與警衛室（16）→ 大禮堂（17）→ 操場（18）→ 傳播大廈 C 棟（19）。另含世界大廈、新聞大樓、學生宿舍、管理學院與噴水池、全媒體大樓等周邊建築，以及山坡、樹林與校門前的木柵路街景。

## 快速開始

需要 [Node.js](https://nodejs.org/) 22（或 20.19 以上）。pnpm 由 Node.js 內建的 corepack 提供。

```bash
corepack enable          # 啟用 pnpm
pnpm install --frozen-lockfile  # 安裝鎖定版本
pnpm dev                 # 開發伺服器 http://localhost:3000
pnpm typecheck && pnpm test     # 型別檢查與單元測試
pnpm build                      # 本機建置，輸出至 dist/
pnpm story                      # 建置後用 Playwright Chromium 檢查互動
pnpm preview             # 預覽建置結果 http://localhost:4173
```

執行 `pnpm story` 前先執行 `pnpm exec playwright install chromium`，或透過 `CHROMIUM_PATH` 指定本機 Chromium。`pnpm preview` 僅供本機預覽。部署範本沿用自校園版。

> **為什麼直接雙擊 `index.html` 會是空白？** 根目錄的 `index.html` 是原始碼入口，要經過建置才會顯示。建置後的網站也一樣：瀏覽器不允許以檔案方式（`file://`）執行網頁模組程式，必須經由網站伺服器開啟，例如 `pnpm preview`，或放到網站空間。

## 指令

| 指令 | 用途 |
| --- | --- |
| `pnpm dev` | 開發伺服器 |
| `pnpm build` | 型別檢查＋正式建置，輸出到 `dist/` |
| `pnpm release [正式網址] [輸出資料夾]` | 建置並輸出可部署的網站（預設 `release/site/`），寫入 `version.json` 與分享預覽網址 |
| `pnpm preview` | 在本機預覽 `dist/` |
| `pnpm typecheck` | 型別檢查 |
| `pnpm test` | 單元測試 |
| `pnpm smoke` | 瀏覽器煙霧測試（桌機與手機） |
| `pnpm mobile` | 手機版面檢查 |
| `pnpm i18n` | 從原始碼擷取所有介面文字到 `src/i18n/keys.json`；`pnpm i18n --check` 檢查字典是否缺漏 |
| `pnpm i18n-check` | 四語介面瀏覽器檢查：`?lang=` 載入、切換後保留位置與模式、手機版面 |
| `pnpm deploy-check <網址>` | 部署後自我檢查：伺服器設定與瀏覽器實際載入 |

瀏覽器相關檢查第一次使用前，需要執行 `pnpm exec playwright install chromium`。

## 專案結構

| 路徑 | 內容 |
| --- | --- |
| `src/main.ts` | 進入點：渲染器、主迴圈、模式切換、各模組串接 |
| `src/campus/data.ts` | 座標系（x 向東、z 向南，單位公尺）、建物、步道、地形高度、路線、樓梯步行高度 |
| `src/campus/site.ts`、`canopy.ts` | 由 `tools/` 的腳本產生的場地與樹冠資料（勿手改） |
| `src/campus/world.ts` | 3D 世界建構：地形、校舍、鄰房、樹木、廣場與各項設施，以及各模組的組裝 |
| `src/campus/gateFront.ts`、`tunnel.ts` | 前校門、新聞大樓與世界大樓臨街構造、校門前街景與公車站；隧道內裝與校內出口 |
| `src/campus/audPlaza.ts`、`plazaSurvey.ts` | 大禮堂樓梯與平台、學校廣場、八風舞台、後校門與警衛室 |
| `src/campus/geometry.ts` | 可步行範圍與碰撞判定 |
| `src/campus/explorer.ts` | 第一人稱移動、環顧、跳躍與俯瞰鏡頭；進入導覽前的狀態記錄與還原 |
| `src/campus/cinema.ts` | 電影導覽的鏡頭表（機位、注視點、FOV、轉場、字幕與時間） |
| `src/campus/cinemaTour.ts` | 電影導覽控制：進入／退出、預錄影片播放（失敗時改即時 3D）、鏡頭驅動、配樂淡入淡出、電影調色 |
| `src/campus/tourPreload.ts` | 導覽影片預先下載：打開網站後在背景整支下載，導覽時直接播放本機影片 |
| `src/campus/filmGrade.ts` | 電影調色濾鏡（後製：對比、冷暖色調、暗角、顆粒、色差） |
| `src/ui/cinemaOverlay.ts` | 電影導覽畫面層：上下黑邊、黑幕、片頭片尾字卡、字幕、退出導覽與設定齒輪 |
| `src/campus/flush.ts` | 偵測相鄰建築貼齊同一條線的外牆，把較矮的一棟外推 3 公分，避免兩面外牆互搶深度而閃爍 |
| `src/campus/depthSplit.ts` | 深度分段繪製（遠景、近景各畫一段），避免遠處牆面細部與輪廓線互搶深度而閃爍 |
| `src/campus/renderSettings.ts` | 畫面設定：畫質換算像素比、幀率上限、螢幕更新率估算、設定保存 |
| `src/ui/settingsPanel.ts` | 齒輪設定面板（語言、畫質、幀率、導覽配樂、導覽播放方式） |
| `src/i18n/index.ts` | 介面語言：`t()` 依目前語言查字典（繁中原文就是字典的鍵，查不到時顯示繁中）、語言保存、`<html lang>` 與網頁標題 |
| `src/i18n/en.json`、`zh-CN.json`、`ja.json` | 英文、簡體中文、日文字典；`keys.json` 是所有要翻譯的繁中原文（`pnpm i18n` 產生） |
| `src/i18n/resume.ts` | 切換語言時記住位置、模式與設定面板，重新載入後還原一次 |
| `public/tour/tour-1080.mp4`、`tour-720.mp4` | 預錄的自動導覽影片（3D 畫面、調色與配樂；字幕、黑邊與按鈕由網頁疊上） |
| `src/campus/tourVideo.json` | 導覽影片資訊：版本、錄製時的鏡頭表指紋與檔案大小（由 `pnpm record` 產生） |
| `scripts/record-tour.mjs` | 把自動導覽逐格錄成上面兩支影片 |
| `src/campus/textures.ts`、`appearance.ts` | 程式化立面與材質、各棟外觀設定 |
| `src/campus/landmarks.ts` | 地標清單與站位 |
| `src/ui/` | 介面：開始畫面、功能列、地標索引、小地圖、說明與來源、手機版面 |
| `src/styles/main.css` | 全部樣式 |
| `public/` | 網站圖示、字型（Sora）與第三方授權聲明 |
| `assets/share/` | 分享預覽圖與圖示原檔 |
| `tests/` | 單元測試 |
| `scripts/` | 建置、部署輸出與瀏覽器自動化檢查 |
| `tools/` | 產生場地資料與診斷用的 Python 工具；原始 GIS 資料在 `tools/geo/` |
| `deploy/` | Nginx、Apache、IIS 設定範本 |
| `docs/` | 部署、使用、驗收、授權文件 |

## 授權

本專案程式碼、3D 場景與介面設計的著作權與使用範圍，見 [LICENSE](LICENSE) 與雙方的授權約定。第三方元件與資料依其各自授權：three.js 為 MIT License；Sora 字型為 SIL Open Font License 1.1；地圖資料 © OpenStreetMap 貢獻者，依 ODbL 提供。詳見 [docs/資料來源與授權.md](docs/資料來源與授權.md)。
