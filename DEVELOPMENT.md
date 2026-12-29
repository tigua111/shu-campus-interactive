# 開發與維護說明

給接手維護、修改這個專案的開發者。安裝、執行、指令與專案結構見 [README.md](README.md)；部署到伺服器見 [docs/部署手冊.md](docs/部署手冊.md)。這份說明補充改動時要遵守的規則、資料怎麼來，以及常用的檢查工具。

## 互動版維護

校園基底為 `shu-campus-tour@5b751da`，劇情來源為 `shu-simulator@fd9d97d`。`src/main.ts` 負責步行、暫停與導覽切換，`src/campus/story.ts` 管理互動，`storyProps.ts` 放置人物和道具，`src/ui/storyUi.ts` 管理對話與動作鍵。勿重複加入靜態電梯。改動後執行 `pnpm typecheck && pnpm test && pnpm build && pnpm story`。預錄影片保留校園版內容，劇情只在步行模式操作。

### 校園路人

`crowdSim.ts` 以每秒 15 步更新個人行程、相遇、回話、短暫受驚與近距離避讓。`crowdNav.ts` 在活動點之間找最短路，透過空間索引查障礙物。`crowdActor.ts` 處理關節和道具，`crowd.ts` 插值位置、按幾何批次繪製，電腦最多顯示 21 人，觸控裝置 13 人。 `crowdLines.ts` 使用既有字典，修改台詞後執行 `pnpm i18n`。

修改校園地形或碰撞後，先 `pnpm build`，再執行 `node scripts/crowd-roads.mjs` 根據正式場景重建 `src/campus/crowdRoads.json`，檢查連通性後重新建置。驗證：`pnpm test && pnpm build && node scripts/crowd-check.mjs`。本機 Chromium 可用 `CHROMIUM_PATH` 指定。瀏覽器測試停用光柵化，只驗證行為、避障、介面及觸控；另需人工檢查真實 WebGL 畫面。若調整人群分布，請同時確認校門、舍我樓木椅與操場的落腳位置。

## 專案概要

- 技術：Three.js＋TypeScript＋Vite，純前端靜態網站，沒有後端、資料庫、Cookie 或追蹤程式；執行時不連任何外部網站。
- 功能：校園模型、第一人稱步行、俯瞰、自動導覽、地標索引、小地圖、四語介面與手機版面。銷售版不提供編輯模式（2026-11-10 移除），所有訪客看到的都是原始碼中的同一份配置。
- 介面與場景文字一律使用**繁體中文**。

## 改動時要遵守的規則

1. **概念模型免責聲明要保留。** 開始畫面、左上角與來源面板都寫著「概念模型／非精密測繪或正式路線指引」。配置、朝向、步道、坡度要盡量正確，但不能宣稱達到測量等級的精度。
2. **不用照片當貼圖。** 照片與影片只用來判讀造型。所有建築、材質、招牌都用程式繪製（`textures.ts`、`appearance.ts`、canvas 文字）。
3. **資料來源與授權聲明要保留。** 來源面板（`src/ui/ui.ts`）的 OpenStreetMap／ODbL 聲明與連結、`public/THIRD-PARTY-NOTICES.txt`、`public/fonts/Sora-OFL.txt` 都是授權條款要求的內容，改版時不能移除。詳見 [docs/資料來源與授權.md](docs/資料來源與授權.md)。
4. **不連外部網站。** 部署設定使用嚴格的內容安全政策（CSP）：只允許載入同網站的檔案，不允許行內樣式與 `eval`。新增功能時不要引用外部 CDN、字型或分析服務，也不要在 HTML 裡寫 `style="…"` 屬性；樣式請寫在 `src/styles/main.css`。
5. **構造物用 `capture()` 分組。** 新增的實體請包在 `world.ts` 的 `capture(id, label, build)` 裡（其他模組透過 `PlazaCtx.capture`），id 用 `obj:xxx`、label 寫中文說明。`build()` 裡加進場景的物件會收進一個以外框中心為原點、名稱為 id 的群組（位置與直接加入場景相同），方便除錯（`scripts/views.mjs` 的 `PROBE=1` 會列出命中物件所屬的群組 id）。要調整位置請直接改原始碼的座標或 `data.ts` 的資料，再重新建置。
6. **看起來能走的地方就要能走，不能走的地方要有東西擋著。** 不要留「隱形牆」。新增鋪面或樓梯時，要同步更新可步行範圍（`geometry.ts` 的 `onPaved`／`onOpenGround`、`data.ts` 的區域與樓梯），再用下面的 `walkmap` 工具檢查。
7. **座標系：** x 向東、z 向南，單位公尺；原點約在北緯 24.9878、東經 121.5430。常用位置：前校門約 (−233, 87)、大禮堂約 (112, −21)、八風舞台約 (85, 5)。前校門一帶的資料經過「校門區右轉」變形（`data.ts` 的 `GATE_TURN`），讓隧道、校門與木柵路的相對角度符合實景；這一帶新增座標時，請沿用 `GATE_UF`、`J_FACE`、`W_FACE` 等局部座標框。
8. **改動的依據要記錄。** 每次依照片或圖資調整配置時，把依據、量測結果與決策寫進 `CHANGELOG.md` 或自己的維護紀錄，方便日後追溯。
9. **跳躍與低矮物件。** 碰撞障礙物（`geometry.ts` 的 `Obstacle`）預設是「跳不過」的高物件（牆、欄杆、樹幹、燈柱）。長椅、花盒、紅龍柱這類低矮物件請加上 `h`（相對當地地面的頂面高度，公尺），玩家才跳得過去；`h` 不高於 0.8 m 的物件可以站上去（`explorer.ts` 的 `PERCH_MAX_H`）。跳躍高度約 1 m，所以頂高 1 m 以上的物件不要標 `h`。頭頂碰撞是對場景裡的網格做向上射線，新增的雨棚、頂板不需要額外設定；實例化網格（樹冠、花叢）不列入頭頂碰撞。
10. **電影式自動導覽。** 鏡頭表在 `src/campus/cinema.ts` 的 `SHOTS`：每個地點有起訖時間、轉場與字幕，並由 `angles` 裡 1～3 個角度組成（每個角度 2～4 個機位與注視點、FOV、速度曲線；除最後一個外都要填 `dur`，同一地點內直切）。`drone()` 產生正上方垂直空拍、`arc()` 產生弧繞機位；`tests/cinema.test.ts` 也檢查每個介紹地點至少 2 個角度、每個角度至少 2.5 秒，以及舍我樓正對字樣、管院拍到噴水池；總長 `CINE_TOTAL` 要和配樂 `src/assets/tour-theme.mp3` 一樣長，換配樂時要一起調整。移動建築、加高樹木或改地形後，請重跑 `pnpm test`（`tests/cinema.test.ts` 檢查機位不鑽進地形、建築與鄰房，但**不檢查樹冠**）與 `node scripts/cinema-check.mjs`，看截圖確認沒有被樹或新物件擋住。導覽中整個 `#ui`、建築標籤、地面箭頭與終點光柱都會隱藏（`body.is-cine`、`world.setGuides(false)`）；新增的一般介面元件放在 `#ui` 裡就會自動隱藏，新增的導引物件請也接到 `setGuides`。字幕只用文字、不加語音；退出導覽一定要回到進入前的模式（`Explorer.snapshot()`／`restore()`）。導覽預設播放預錄影片（`public/tour/`，由 `scripts/record-tour.mjs` 逐格錄製）：**改了鏡頭表、場景外觀、調色或配樂後，要 `pnpm build && pnpm record` 重錄**（沒有獨立顯示卡的電腦約 2.5～3.5 小時），並把兩支影片與 `src/campus/tourVideo.json` 一起 commit。鏡頭表指紋 `TIMELINE_KEY`（`cinema.ts`）和 `tourVideo.json` 不符時，網站會自動改用即時 3D，`tests/tourVideo.test.ts` 也會失敗提醒；只改字幕文字不必重錄（字幕由網頁疊上，也不列入指紋）。影片在打開網站、場景載入完成後由 `src/campus/tourPreload.ts`（`VideoPreloader`，`CinemaTour.preloadVideo()`）在背景整支下載成 Blob，導覽時直接播放本機影片；還沒下載完就開始導覽時中止預先下載、改邊下載邊播放，導覽結束後續傳。播放方式為即時 3D、`?tour=live` 或瀏覽器「節省數據」時不預先下載。**每位訪客都會多下載一支影片（29～49 MB）**，換更大的影片前要先估算伺服器流量。
11. **畫面設定（齒輪）。** 設定存在 localStorage 的 `shucampus.render`（`quality`：`auto`／`720`／`1080`／`1440`／`2160`；`fps`：30／60／120；`music`）。畫質換算在 `src/campus/renderSettings.ts` 的 `presetRatio()`：以 16:9 的像素總量為準，長邊不超過顯示卡的 `maxTextureSize`、`MAX_RENDERBUFFER_SIZE` 與 viewport 上限；只有「自動」會啟用手機掉幀自動降解析度。2K／4K 時陰影貼圖改為 4096，電影濾鏡的多重取樣在高解析度降為 2。幀率上限與螢幕更新率由 `FramePacer` 處理：`FrameLimiter` 在每個 `requestAnimationFrame` 決定要不要畫（累積餘數），螢幕更新率只用沒有算圖的空閒幀間隔估算（顯示卡算不過來時才不會誤判），打開設定面板時會空跑 9 幀探測；主迴圈在 `main.ts` 的 `loop()`，`frame()` 裡不要再呼叫 `requestAnimationFrame`。面板在 `src/ui/settingsPanel.ts`，樣式在 `main.css` 的 `.setp`；`tests/renderSettings.test.ts` 檢查換算、限幀與設定讀寫。
12. **避免閃爍（z-fighting）。** 畫面一律經 `src/campus/depthSplit.ts` 的 `renderSplit()`（或電影濾鏡的 `SplitRenderPass`）分兩段繪製，不要在主迴圈直接呼叫 `renderer.render`。分段只能改善「幾公分距離」的面在遠處互搶；**兩個完全重疊的面（同一平面、同一方向）仍然會閃**，新增物件時：相鄰建築的外牆貼齊同一條線時由 `src/campus/flush.ts` 的 `separateFlush()` 自動把較矮的一棟外推 3 cm（不要手動把兩棟拉成剛好相接）；方塊不要剛好延伸到另一個方塊的外側面（改成伸進去一點，或凸出 1～2 cm）；地面鋪面若與另一片鋪面重疊，其中一片抬高 1.5～2 cm（`groundSheet`／`sidewalk` 的 `lift`）；貼在牆上的招牌、窗框至少離牆 1 cm，或使用 `polygonOffset`。

13. **介面語言（繁中、簡中、英文、日文）。** 介面文字一律用繁中原文寫，外面包 `t('原文')`（`src/i18n/index.ts`）；有變數時寫成 `t('目前 {w}×{h}・{fps} FPS', { w, h, fps })`，譯文必須保留同樣的 `{w}` 等參數與 HTML 標籤。模組載入時就要決定的文字（例如 `LANDMARKS`、導覽字幕 `SHOTS`）：地標直接用 `t()`；**導覽鏡頭表 `cinema.ts` 只能用 `tk()`（只標記、不翻譯）**，由 `cinemaOverlay.ts` 顯示時才 `t()`，這樣鏡頭表指紋 `TIMELINE_KEY` 與預錄影片不會因語言改變。場景裡畫出來的實體招牌、校名字樣不要翻譯。新增或修改文字後執行 `pnpm i18n` 更新 `src/i18n/keys.json`，再把新字串補進 `en.json`、`zh-CN.json`、`ja.json`；`tests/i18n.test.ts` 會檢查三份字典與 `keys.json` 完全一致、參數與 HTML 標籤一致。語言存在 localStorage 的 `shu-campus-lang`，網址 `?lang=` 優先；切換語言是整頁重新載入：`main.ts` 的 `switchLang()` 先把開始狀態、目前的 `Explorer.snapshot()`（導覽中改存進入導覽前的狀態）與設定面板是否打開存進 sessionStorage（`src/i18n/resume.ts`，10 分鐘內有效、只用一次），並移除網址上的 `lang`。字型依 `<html lang>` 在 `main.css` 切換（簡中、日文各有字型順序）。

## 主要程式位置

| 想改的東西 | 檔案 |
| --- | --- |
| 建築位置、高度、外凸、地形高程、步道、路線 | `src/campus/data.ts`（覆寫 `site.ts` 的資料） |
| 由 GIS 資料產生的基礎場地（勿手改） | `src/campus/site.ts`、`src/campus/canopy.ts`，用 `tools/` 的腳本重新產生 |
| 學校廣場的鄰房、樹列、陽傘等 | `src/campus/plazaSurvey.ts` |
| 大禮堂樓梯／平台、廣場鋪面、八風舞台、後校門與警衛室 | `src/campus/audPlaza.ts` |
| 前校門、新聞大樓 J 基座與臨街外牆、長斜坡、校門西側樓梯、世界大樓 W 騎樓、校門前街道設施與公車站 | `src/campus/gateFront.ts` |
| 校門隧道（門洞直段＋直線斜交隧道）內裝與校內出口拱 | `src/campus/tunnel.ts`（軸線資料在 `data.ts` 的 `TUNNEL_AXIS`） |
| 其他所有 3D 構件（建物量體、舍我樓、言論廣場、管院噴水池、操場、圍欄……）與各模組的組裝順序 | `src/campus/world.ts` |
| 樓梯、斜坡、平台的步行高度 | `data.ts` 的 `STAIR_PARTS`、`stairPartAt`、`walkHeight` |
| 移動、跳躍、環顧、俯瞰鏡頭 | `src/campus/explorer.ts`（跳躍高度、重力等常數在檔案開頭） |
| 自動導覽的鏡頭、字幕、時間 | `src/campus/cinema.ts`（`SHOTS` 鏡頭表；總長 `CINE_TOTAL` 要與配樂等長，`tests/cinema.test.ts` 會檢查機位不鑽進地形與建築） |
| 自動導覽的進入／退出、配樂、濾鏡 | `src/campus/cinemaTour.ts`、`src/campus/filmGrade.ts`；畫面層 `src/ui/cinemaOverlay.ts`，樣式在 `main.css` 的 `.cine-*`；配樂檔 `src/assets/tour-theme.mp3`；預錄影片播放在 `cinemaTour.ts` 的影片分支（`source === 'video'`，載入失敗時改即時 3D），影片資訊 `src/campus/tourVideo.json`，預先下載 `src/campus/tourPreload.ts` |
| 畫質、幀率與配樂設定（齒輪） | `src/campus/renderSettings.ts`（像素比換算、限幀、更新率估算、保存）、`src/ui/settingsPanel.ts`（面板）；套用在 `src/main.ts` 的 `resize()`、`applyShadowSize()` 與主迴圈 `loop()` |
| 地標清單與站位 | `src/campus/landmarks.ts` |
| 介面語言與翻譯字典 | `src/i18n/index.ts`（`t`／`tk`／`tName`、語言保存）、`src/i18n/*.json`（字典）、`src/i18n/resume.ts`（切換後還原）、`scripts/i18n-extract.mjs`（`pnpm i18n` 擷取文字）；設定面板語言列在 `src/ui/settingsPanel.ts`，開始畫面語言列在 `src/ui/ui.ts` |
| 介面文字（說明、來源、開始畫面） | `src/ui/ui.ts`；手機相關在 `src/ui/mobile.ts` |
| 啟動失敗（例如不支援 WebGL）時的提示 | `src/main.ts` 結尾的錯誤處理 |
| 網頁標題、描述與社群分享資料 | `index.html`、`game-sharing.json`、`assets/share/`、`scripts/manus-game-sharing/` |

## 場地資料怎麼產生

原始 GIS 資料放在 `tools/geo/`：

| 檔案 | 內容 |
| --- | --- |
| `frame.json` | 座標原點、縮放與正射影像的圖磚範圍 |
| `osm.json` | OpenStreetMap 建物、步道、校地範圍（ODbL） |
| `emap_buildings.json` | 由國土測繪中心電子地圖判讀的鄰近建物 |
| `campus_poly.json` | 校地外框 |
| `canopy.npy`、`canopy_mask.png`、`canopy_meta.json` | 由正射影像判讀的樹冠範圍 |
| `ortho_nlsc_19.jpg` | 國土測繪中心正射影像（**不隨原始碼提供**，需要時用 `tools/fetch_ortho.py` 下載） |

```bash
pip install numpy pillow opencv-python   # 第一次需要
python3 tools/build_site.py              # 產生 src/campus/site.ts（另寫出 tools/geo/site.json）
python3 tools/fetch_ortho.py             # 下載正射影像到 tools/geo/ortho_nlsc_19.jpg（下列兩項需要）
python3 tools/build_site.py --check      # 同上，並輸出疊在航照上的驗證圖 tools/geo/site_check_*.jpg
python3 tools/canopy.py                  # 重新判讀樹冠，產生 src/campus/canopy.ts（需先跑過 build_site.py）
```

`build_site.py`（不加 `--check`）不需要正射影像。在目前的資料下重跑，輸出和 repo 裡的 `site.ts` 相同。只是要微調位置的話，通常改 `data.ts` 或 `plazaSurvey.ts` 就夠了，不必重新產生。

正射影像屬國土測繪中心圖資，適用該中心「國土測繪圖資服務雲」的服務使用條款：只作為對位判讀與內部驗證，不要放進網站或另行散布。`fetch_ortho.py` 同時最多 4 個連線，在台灣的網路下載約需數分鐘。

## 檢查工具（都需要先 `pnpm build`）

| 指令 | 用途 |
| --- | --- |
| `node scripts/views.mjs` | 依預設機位截圖。可用環境變數 `SHOTS_DIR`、`CLEAN=1`（隱藏介面）、`FOV`、`VIEWS_JSON='{"名稱":[[相機x,y,z],[目標x,y,z]]}'` 指定鏡頭 |
| `REGION=x0,z0,x1,z1 PPM=8 OUT=shots/walk node scripts/walkmap.mjs` | 輸出正射俯視圖與格網的步行分類 |
| `python3 tools/walk_overlay.py shots/walk` | 把步行分類疊到俯視圖上：綠＝鋪面、青＝開放地面、紅＝靠近可走區但不能走、黃＝邊界 |
| `SHOTS_DIR=shots/t node scripts/tunnelshots.mjs` | 隧道口步行視角截圖 |
| `pnpm cinema`（`node scripts/cinema-check.mjs`） | 電影導覽端到端檢查：進入、黑邊、濾鏡、齒輪設定（配樂開關、幀率、4K 算圖）、退出回步行／俯瞰原位、片尾自動退出，並逐鏡截圖到 `shots/cine-*.png`。`CINE_SHOTS=0` 只做功能檢查；`CINE_ONLY=gate,tunnel` 只截指定鏡頭；`CINE_FRAMES=0.2,0.8` 指定每鏡截圖的時間比例；`CINE_W`、`CINE_H` 指定畫面大小。找新機位時可在主控台設定 `__campus.cinema.hold = true` 與 `__campus.cinema.scout = { pos: [x, y, z], look: [x, y, z], fov: 45 }` 預覽取景（這支檢查以 `?tour=live` 測即時 3D） |
| `pnpm video-tour`（`node scripts/video-tour-check.mjs`） | 影片模式導覽檢查：打開網站就預先下載影片、下載中開始導覽改邊下載邊播、退出後續傳、再次導覽播放本機影片不再經網路；預設播放影片、3D 不繪製、時間軸跟著影片、字幕、配樂開關、導覽中切換即時 3D 接續、影片載入失敗與伺服器無回應（15 秒）自動改即時 3D、退出還原 |
| `pnpm build && pnpm record`（`node scripts/record-tour.mjs`） | 逐格錄製導覽影片到 `public/tour/` 並更新 `src/campus/tourVideo.json`；`REC_JOBS` 同時開幾個瀏覽器、`REC_ENCODE_ONLY=1` 只重新壓縮、`REC_MANIFEST_ONLY=1` 只更新影片資訊，其他參數見檔案開頭 |
| `pnpm i18n-check`（`node scripts/i18n-check.mjs`） | 四語介面檢查：`?lang=en` 載入、開始畫面與齒輪切換語言、步行與俯瞰切換後回到原位並重新打開設定面板、導覽中切換回到進入導覽前的狀態、手機橫向版面，截圖到 `shots/i18n-*.png` |
| `pnpm deploy-check <網址>` | 部署後檢查（見《部署手冊》第 5 節） |

截圖與測試在沒有顯示卡的環境會使用軟體繪圖，速度很慢：一張截圖可能超過 30 秒，`pnpm smoke`、`pnpm cinema` 各需要十幾分鐘。逾時設定已經放寬，請不要調短。有顯示卡的電腦會快很多。

## 每次改完的檢查順序

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
pnpm mobile
pnpm cinema
pnpm i18n-check
```

## 發布新版本

1. 修改 `package.json` 的 `version`，並在 `CHANGELOG.md` 記錄變更。
2. 跑完上面的檢查。
3. `pnpm release https://正式網址/`，把 `release/site/` 交給學校資訊人員，依《部署手冊》第 7 節更新。
4. 部署後用 `pnpm deploy-check https://正式網址/` 檢查，並開啟 `https://正式網址/version.json` 確認版本。

`version.json` 會記錄原始碼版本：在 git 工作目錄中取自目前的提交；從 `git archive` 產生的原始碼壓縮檔，則取自 `scripts/source-commit.txt`（壓縮時自動填入）。

## 建置腳本的來歷

本專案最初以 Manus 的 Three.js 遊戲範本建立。`scripts/manus-game-sharing/` 是沿用範本的建置腳本：`pnpm build` 透過它執行型別檢查、Vite 建置，並依 `game-sharing.json` 產生網頁的分享資料。它在一般電腦上就能執行，不需要任何外部服務，**請不要刪除**。
