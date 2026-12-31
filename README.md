# Market Regime Lab · 市場狀態實驗室

[一鍵驗證、復原操作與本機效能數據](docs/VERIFICATION_REPORT.md) · Windows 快速檢查 `verify.bat quick` · [參與開發](CONTRIBUTING.md) · [後續規劃](docs/ROADMAP.md)

[![Quality Gate](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/quality.yml)
[![Quality & Security](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/security.yml)
[![Static Pages](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/Lily09-project/market-anomaly-dashboard/actions/workflows/pages.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

用 251 檔臺股標的（含 0050）的歷史行情探索市場狀態、異常事件、回測風險與壓力情境。另提供證交所盤後報價，以及臺股和 8 檔美股的機器學習預測。每個方法都先在已知答案的合成資料上接受檢驗，每個資料檔都在瀏覽器端重新驗證雜湊。

> **研究用途，不構成投資建議。** 網站是每日更新的歷史快照，不是即時報價；所有績效與風險數字都是歷史或模擬結果，不代表未來表現。

**[▶ 開啟線上展示](https://lily09-project.github.io/market-anomaly-dashboard/)**

| 桌面版 | 手機版 |
| --- | --- |
| ![Market Regime Lab 桌面畫面](docs/screenshots/pages-desktop.png) | ![Market Regime Lab 手機畫面](docs/screenshots/pages-mobile.png) |

## 盤勢、自選與策略比較

首頁彙整上漲、下跌與家數差。自選頁支援搜尋與排序，持股圓環顯示所選部位占可估價持股的比例。熱圖可用搜尋定位標的。

個股頁列出 5、20、60、120、252 個交易日的收盤價變化，缺少端點時標示資料不足。策略試算先記下 A 組，再調整 B 組。比較前請核對標的、日期和成本，離開試算頁即清除 A 組。

寬表格超出畫面時可用左右按鈕分段瀏覽。頁尾「我的捷徑與分享」可釘選、排序或移除六筆捷徑，複製本頁網址或查詢摘要。最近瀏覽預設關閉，開啟後只在本機保留最近六筆，關閉即清除。重設只影響這組工具。分享前請檢查網址中的查詢條件。

## 研究紀錄、條件篩選與持股風險

- 在首頁查看最近三次已保存的試算，設定自選標的單日漲跌幅絕對值門檻。提醒在開啟首頁時依最新可用收盤資料檢查，沒有背景推播。自選頁可保存十二組分類、切換群組，或依報酬、年化波動、回撤與市場狀態篩選全站研究標的。
- 個股頁的交易月曆標出異常事件，無交易資料的日期留白。策略試算可保留最近二十次結果，包含參數、成本、資料截止日、報酬與風險指標。歷史結果不會隨資料更新重算。
- 持股頁以當前市值權重與最近 60 個共同交易日報酬計算各檔與組合的相關，以及各檔對組合變異數的貢獻。負貢獻表示抵銷部分波動。資料不足或組合無波動時不估算。

在首頁開啟「首頁與個人設定」，可調整次要區塊的順序與顯示、選擇三種閱讀密度、略過教學或還原版面。更新提示使用本次功能版本與資料時間，標記已讀後會記住上次確認的版本。

設定中心只讀寫本站的本機紀錄。匯出檔含私人資料，請妥善保管。匯入前會列出新增、重複與衝突，可只新增、確認覆寫或取消。清除單項與匯入後會重新載入頁面。

圖表的「放大與對照」可切換橫向閱讀、鎖定資料表兩列，並依顯示精度計算可比較的數值差。按 Esc 或退出按鈕關閉。資料讀取失敗時先用「只重試資料」保留目前頁面，若載入的程式版本已過期，請重新載入整頁。

## 圖表快速對照

在圖表按「放大與對照」，再選「末 20 筆起訖」。可選表格末 20 筆的第一筆與最後一筆，不足時取全表首尾。個股收盤圖採取樣資料，20 筆不等於 20 個交易日。

數值卡並列甲乙兩列。差值為乙減甲，百分比以百分點顯示。可交換甲乙、還原首尾或只看讀數不同的欄位。缺值不補零，Esc 可關閉視窗。

## 想做什麼，從這裡開始

| 想知道 | 打開 |
| --- | --- |
| 最近一天大盤漲跌多少、哪些漲跌最多、查一檔股票 | [首頁](https://lily09-project.github.io/market-anomaly-dashboard/) |
| 一張圖看完當天盤面 | [盤面熱力圖](https://lily09-project.github.io/market-anomaly-dashboard/#/heatmap) |
| 我的股票現在賺多少、一年來怎麼走 | [我的持股](https://lily09-project.github.io/market-anomaly-dashboard/#/holdings)：填股數和成本，切換多組持股，分享畫面前可開啟隱私模式 |
| 如果當時買了，現在值多少 | [如果當時買了](https://lily09-project.github.io/market-anomaly-dashboard/#/bought) |
| 把常看的股票放在一起比 | [我的自選](https://lily09-project.github.io/market-anomaly-dashboard/#/watch) |
| 用殖利率、本益比、成交值找股票 | [全市場](https://lily09-project.github.io/market-anomaly-dashboard/#/market) |
| 一次看完一檔股票 | [個股總覽](https://lily09-project.github.io/market-anomaly-dashboard/#/stock?symbol=2330) |

想看研究方法，走下方的 [3 分鐘 Demo 路線](#3-分鐘-demo-路線)。

## 目錄

- [獨立驗收](#獨立驗收)
- [收藏與比較](#收藏與比較)
- [管理多組持股](#管理多組持股)
- [想做什麼，從這裡開始](#想做什麼從這裡開始)
- [研究問題](#研究問題)
- [3 分鐘 Demo 路線](#3-分鐘-demo-路線)
- [功能](#功能)
- [畫面](#畫面)
- [技術架構](#技術架構)
- [回測判讀](#回測判讀)
- [方法與工程重點](#方法與工程重點)
- [風險預測](#風險預測)
- [正式資料](#正式資料)
- [快速開始](#快速開始)
- [專案結構](#專案結構)
- [測試與品質關卡](#測試與品質關卡)
- [部署](#部署)
- [文件](#文件)
- [限制](#限制)
- [授權與來源](#授權與來源)

## 研究問題

每個問題對應一個頁面：

| 問題 | 頁面 | 方法 |
| --- | --- | --- |
| 市場現在處於哪一種狀態？ | 市場狀態 | 高斯隱藏馬可夫模型（Baum-Welch 估計、Viterbi 解碼） |
| 大漲大跌之後，報酬可以預測嗎？ | 異常事件 | 只用過去資料的事件偵測與累積異常報酬（CAR） |
| 漂亮的回測，是實力還是運氣？ | 誠實回測 | 樣本外 walk-forward、PBO（CSCV）、Deflated Sharpe |
| 風險怎麼隨時間改變？跌下去多久才回來？ | 風險變化 | 滾動波動、相關與 Beta，回撤與復原天數，各市場狀態的表現，站上 60 日均線的比例 |
| 我的股票現在賺多少？ | 我的持股 | 填股數和成本，看現值、賺賠、最近一天的漲跌、各檔占比和過去一年的走勢；最多保存十組，含原有持股。備份及還原以目前選取的組合為單位。資料保存在瀏覽器，估值不含股利與費用 |
| 如果當時買了，現在值多少？ | 如果當時買了 | 單筆或每月定期定額，算到最後一個交易日的價值、中途最多賠多少、和 0050 比，並試算每個買進日的結果分布（不含股利與費用） |
| 自己訂的規則，扣掉成本還剩多少？ | 策略試算 | 均線交叉與動能規則，自訂期間與成本，逐筆交易明細、最多八組具名設定與報告下載 |
| 接下來一段時間，壞情況會虧多少？ | 壓力測試 | 區塊拔靴法 Monte Carlo、VaR／CVaR |

## 3 分鐘 Demo 路線

每個連結都直接開到指定標的與參數，照順序點即可完成導覽。想先看整體，從[台積電的個股總覽](https://lily09-project.github.io/market-anomaly-dashboard/#/stock?symbol=2330)開始。

1. **[市場狀態：0050](https://lily09-project.github.io/market-anomaly-dashboard/#/regimes?symbol=0050)**：開頭四格先給答案（目前狀態、已持續天數、高波動是平穩的幾倍、BIC 建議的狀態數），再看價格線下方對齊的三狀態色帶、轉移矩陣與 1–3 狀態的 BIC 比較。重點：隱藏馬可夫模型以 NumPy 自行實作 Baum-Welch 與 Viterbi，跳空日先排除，不讓它自成一個狀態。
2. **[異常事件：0050 的 2025-04-07](https://lily09-project.github.io/market-anomaly-dashboard/#/events?symbol=0050&date=2025-04-07)**：選定這天的大跌，看它之後的累積異常報酬，再對照全部標的合計的事件研究。重點：偵測只用當時以前的資料，每季重新擬合、只對之後的區塊打分，沒有前視偏誤。
3. **[誠實回測：台積電 40／150 日均線](https://lily09-project.github.io/market-anomaly-dashboard/#/backtest?symbol=2330&cell=40)**：最上方的結論橫幅直接說是否過度擬合，旁邊是 PBO 量表；熱圖以買進持有為中心上色，一眼看出 48 組參數裡有幾組在樣本外贏過它，可切換樣本內對照。重點：回測不只報最好的數字，還量化「從一堆參數裡挑冠軍」有多不可靠。
4. **[壓力測試：0050 模擬 250 天、20,000 條路徑](https://lily09-project.github.io/market-anomaly-dashboard/#/stress?symbol=0050&horizon=250&block=20&paths=20000)**：開頁即開始模擬，進度條跑到一半按「取消」，再按「開始模擬」重跑。重點：區塊拔靴法在 Web Worker 執行，取消會直接終止 worker，畫面不卡；固定種子讓同一組設定每次結果相同。
5. **[標的比較：台積電、0050、聯發科](https://lily09-project.github.io/market-anomaly-dashboard/#/compare?symbol=2330&against=0050&also=2454)**：三檔以共同交易日對齊、起點為 100，拖動「查看交易日」看任一天的數值，再用分享連結把這一天傳給別人。
6. **[資料可信度](https://lily09-project.github.io/market-anomaly-dashboard/#/data)**：看 10 個資料檔的 SHA-256 檢查全部通過，以及資料來源、涵蓋範圍與排除筆數。重點：瀏覽器用 Web Crypto 重新計算雜湊並對照 manifest，內容被截斷或竄改就拒絕顯示。

## 功能

### 臺股分析（251 檔標的，含 0050）

設定檔列出原有的 10 檔（含 0050 ETF）、從 2021 年初前已上市的普通股中以固定種子 42 抽取的 190 檔，以及依 2026-11-27 成交值挑選的 51 檔，共 251 檔。標的須涵蓋原有標的的共同交易日，並通過行情與企業行動檢查；目前正式資料 251 檔全數通過。

- **個股總覽**：一頁看完一檔標的的走勢、目前狀態、報酬與回撤、證交所估值，以及本益比、殖利率、淨值比、成交值在全體上市股票中的位置；下方六個角度各用一句話回答，點進去看完整分析。
- **市場狀態偵測**：目前狀態與重點數字、價格與三狀態色帶、各狀態的年化波動與報酬、以狀態色標示的轉移矩陣；EM 收斂曲線收在「方法」裡。
- **異常事件研究**：正負向衝擊的結論卡並排（顯著者突顯）、可切換方向的事件後累積異常報酬與 95% 區間，以及逐檔的異常日。
- **誠實回測**：結論橫幅與 PBO 量表、樣本外 Sharpe／Deflated Sharpe／樣本內冠軍的樣本外排名、以買進持有為中心的雙色熱圖（樣本外／樣本內切換）、walk-forward 權益曲線與 CSCV 分布；交易成本情境收在「進階」裡。
- **壓力測試**：可調整天數、區塊長度與路徑數的扇形圖、期末報酬分布、VaR／CVaR（95%、99%），可隨時取消。

### 研究工具

- **標的搜尋**：輸入代號或名稱即時過濾（全形數字也可以），每列附最新收盤與漲跌；最近看過的標的排在最前面。
- **圖表讀數**：折線圖上移動滑鼠出現十字線與當天各條線的數值；手機上點一下即顯示並保留，點圖表外收起。
- **我的自選**：最多 20 檔，一頁比較單日與近 20 日漲跌、20 日波動、距高點與目前市場狀態，可排序並帶前 3 檔到標的比較；在各分析頁按「加入自選」即可加入，只記在瀏覽器。
- **我的持股**：填股數和每股成本，看現值、賺賠、最近一天漲跌和各檔占比，最多 30 檔；走勢圖用現在的股數回推過去的價值，沒有歷史價格的標的會列出來、不算進去；可以下載備份檔，換手機後再還原；只記在瀏覽器，不上傳、不出現在網址，存成的圖片只有百分比。
- **如果當時買了**：選一檔標的、一個日期和單筆或每月定期定額，看現在值多少、中途最多賠多少，以及和 0050 比起來如何。不含股利與費用。
- **風險變化**：波動、相關與 Beta 怎麼隨時間改變，跌下去多久才回來。
- **策略試算**：自訂均線交叉或動能規則、期間與成本，看逐筆交易明細並下載報告。
- **標的比較**：兩檔（可再加入第三檔）以共同交易日比較走勢、累積報酬、最大回撤與年化波動，可交換標的、分享指定交易日、下載 CSV。
- **研究快照**：把資料指紋、參數與結果存成 JSON，之後可重新載入並與目前資料比對差異。

### 市場資料

- **證交所盤後快照**：收盤價、成交值、本益比、殖利率、融資融券餘額與當月加權指數，並與 FinMind 收盤價交叉驗證。
- **盤面熱力圖**：成交最多的標的排成一張圖，方塊大小是成交金額、顏色是漲跌幅，可切換股票與 ETF，並附同內容的表格。
- **全市場盤後一覽**：約 1,400 檔上市股票與 ETF，可搜尋、排序，並依殖利率、本益比、淨值比、成交值與漲跌幅篩選（快速條件或自訂上下限，條件要全部符合；沒有公布該數值的標的會排除並列出檔數），條件保留在網址中；有深度分析的標的在名稱旁附近 60 個交易日的迷你走勢線。

### 使用體驗

- 頁首的太陽／月亮按鈕切換深色與淺色，選擇記在瀏覽器；預設是深色。
- 所有頁面狀態（標的、參數、選定日期）都寫在網址中，可直接分享或加入書籤。
- 每張圖都附同內容的資料表，供螢幕閱讀器與想看數字的人使用；手機上的控制項至少 44 px 高，支援鍵盤操作與「減少動態效果」設定，文字放大到 200% 仍能正常排版。
- 「如果當時買了」、個股頁、盤面熱力圖與「我的持股」的結果可以存成一張直式圖片：手機開分享選單，電腦下載。圖片在瀏覽器裡畫，不會上傳。
- 可以加到手機主畫面，做法在頁尾。沒有離線功能，打開時仍需要網路。
- 列印或存成 PDF 時保留深色主題的可讀性。

| 快捷鍵 | 作用 |
| --- | --- |
| `/` | 跳到標的搜尋（總覽、個股、市場狀態、異常事件、誠實回測、壓力測試） |
| `↑` `↓` `Enter` `Esc` | 在搜尋結果中移動、選定、關閉 |
| `?` | 開啟鍵盤快捷鍵說明 |

## 畫面

在頁尾展開「本頁章節」，可以直接跳到目前可見的二級標題。用鍵盤按 Enter 後，焦點會移到該標題。按「回到頁首」可返回主內容開頭。這兩種操作都會保留持股集中度選擇的排名範圍及目前網址。

首頁把漲跌家數、個股搜尋和常用標的集中在同一區。桌機側欄用金色標示目前頁面，手機可從底部導覽切換功能。

版面採「研究期刊 × 交易終端」：預設深色底、象牙白文字，也可切換成淺色紙面；柔金色只用來標示每頁的答案與目前所在頁；頁面標題與結論用系統內建的繁中襯線體（不載入外部字型），重點數字用細體等寬數字，市場狀態以藍、紫、橘三色區分，好壞比較用藍／橘而不用紅／綠。總覽先寫最近一個交易日的加權指數漲跌和漲跌家數，旁邊就能查股票，往下才是跨標的的檢驗結果與閱讀順序；整頁在建置時寫進 HTML，網速慢時程式還沒到就能讀、能點連結，這時打的字和按的按鈕會保留；個股、市場狀態、異常事件、誠實回測與壓力測試共用同一條標的工具列（報價加上標的搜尋框，桌面捲動時固定在頁面上緣），每頁採「結論優先」：先放結論與三、四格重點數字，再放圖表，方法與進階工具收在可展開的區塊；全市場頁是一張可捲動的盤後報價表。桌面與筆電（1024 px 以上）把全部頁面放在固定的左側欄，分成「研究」「個股」「市場」「可信度」四組；平板與手機改用底部分頁列，常用的總覽、個股、我的自選與全市場各占一格，其餘頁面收在「更多」裡，從分頁列上方展開。每個頁面有自己的線條圖示，出現在導覽與頁面標題；圖示以內嵌 SVG 繪製，不載入外部資源。

![標的搜尋：輸入「23」後列出代號 23 開頭的標的與最新報價](docs/screenshots/symbol-search.png)

| 證交所盤後快照 | 全市場盤後一覽 |
| --- | --- |
| ![證交所盤後快照](docs/screenshots/twse-snapshot.png) | ![全市場盤後一覽](docs/screenshots/market.png) |
| **市場狀態** | **異常事件** |
| ![市場狀態畫面](docs/screenshots/regimes.png) | ![異常事件畫面](docs/screenshots/events.png) |
| **誠實回測** | **壓力測試** |
| ![誠實回測畫面](docs/screenshots/backtest.png) | ![壓力測試畫面](docs/screenshots/stress.png) |
| **風險變化** | **策略試算** |
| ![風險變化畫面](docs/screenshots/risk.png) | ![策略試算畫面](docs/screenshots/lab.png) |
| **如果當時買了** | **我的持股** |
| ![如果當時買了畫面](docs/screenshots/bought.png) | ![我的持股畫面，圖中的持股是示範用的假資料](docs/screenshots/holdings.png) |
| **我的自選** | **個股總覽** |
| ![我的自選畫面](docs/screenshots/watch.png) | ![個股總覽畫面](docs/screenshots/stock.png) |
| **條件篩選** | **淺色主題** |
| ![全市場條件篩選畫面](docs/screenshots/filters.png) | ![淺色主題的個股總覽](docs/screenshots/stock-light.png) |

截圖使用正式網站的 FinMind 歷史快照與證交所盤後資料（截至 2026-12-24）。在 `web/` 執行 `npm run screenshots` 會從正式網站重拍；改版尚未上線時，可把正式資料放進 `web/public/data/`、執行 `npm run build` 與 `npm run preview`，再以 `npm run screenshots -- http://localhost:4173/` 對本機建置拍攝。截圖清單在 [`docs/screenshots/shots.json`](docs/screenshots/shots.json)。

## 技術架構

| 層 | 技術 |
| --- | --- |
| 資料與分析 | Python 3.12、NumPy、pandas；HMM、事件研究、回測檢定皆自行實作 |
| 前端 | React 19、TypeScript、Vite、d3-shape；圖表為手寫 SVG，壓力測試在 Web Worker 執行 |
| 測試 | pytest、Vitest + Testing Library、Playwright（桌面淺色／深色、平板、手機）、axe 無障礙檢查 |
| 部署 | GitHub Pages（靜態）、非 root 的 nginx Docker 映像 |
| CI／安全 | GitHub Actions、gitleaks、bandit、Ruff、pip-audit、npm audit、Dependabot |

```mermaid
flowchart LR
  F["FinMind 歷史日行情"] --> P
  T["證交所 OpenAPI 盤後資料"] --> P
  P["Python 管線 run_all.py<br/>嚴格模式抓取"] --> V["驗證與清理<br/>0050 分割還原・排除零成交<br/>單日變動超過 20% 即停止"]
  V --> A["分析<br/>HMM・事件研究・PBO・DSR"]
  A --> E["export_web.py<br/>10 個 JSON + manifest.json<br/>（SHA-256、schema 版本）"]
  E --> G["GitHub Pages 靜態網站"]
  G --> B["瀏覽器 Web Crypto<br/>重算 SHA-256 對照 manifest"]
  subgraph CI["CI 關卡"]
    Q["Quality Gate<br/>pytest 分析覆蓋率 ≥ 90%・匯出可重現<br/>型別・lint・單元覆蓋率 ≥ 85%・體積預算・E2E"]
    S["Quality & Security<br/>gitleaks・bandit・Ruff・pip-audit・npm audit・Docker 檢查"]
    D["Static Pages<br/>部署前以真實資料跑 E2E<br/>部署後比對來源版本、資產雜湊與資料日期"]
  end
  CI -.-> G
```

網站沒有後端：Python 管線在建置時把分析結果匯出成靜態 JSON，前端只負責呈現、互動與在瀏覽器端計算壓力測試。

## 回測判讀

固定均線組合與逐段選參數可在相同測試期間比較。固定組合屬探索性分析。成本情境不會反向改動選參數結果。沒有交易或所有切分的樣本外相對排名都恰在中位數時，PBO 為 `null`，首頁的過擬合比例排除這些標的，其餘兩項統計仍保留。平手只出現在部分切分時，平手切分不列入 PBO，並另列其占比。

## 方法與工程重點

**研究方法**

- **回測先防自欺**：48 組均線參數以 CSCV（資料切 10 塊、取 5 塊當樣本內，共 252 種組合）計算 PBO，再用 Deflated Sharpe 校正多重嘗試；選出的策略另有前視檢查，任何過去的部位若受未來價格影響，建置就直接報錯。
- **事件偵測只看過去**：每 63 個交易日用之前最多 504 天的報酬重新擬合 HMM，只對之後的區塊打分，z 值門檻 5。
- **先在已知答案上驗證**：合成資料內建狀態序列與注入的事件，測試會檢查 HMM 還原率與事件偵測是否找得到它們。
- **價格口徑一致**：依官方公告還原 0050 的 2025-06-18 分割與 2431 的 2026-12-14 減資換股，其餘無法解釋的單日大幅變動會讓建置停止；所有比較都在共同交易日上進行。

**工程品質**

- **資料一路可驗證**：匯出時為每個資料檔記錄 SHA-256 與 schema 版本；瀏覽器載入時重新計算，不符就顯示錯誤而不是畫出錯的數字。部署後的檢查會比對線上 `deployment.json` 與每個 JS／CSS 資產的雜湊，並在資料截止日早於 14 天前時失敗，避免舊資料悄悄留在線上。
- **失敗就停止，不靜默替代**：正式建置以 `--require-api` 執行，來源取不到、分割邊界對不上或出現無法解釋的大幅跳動都會中止發布；合成資料只用於測試與 PR 預覽。限流時依伺服器的 `Retry-After` 重試（上限 30 秒）。
- **瀏覽器與 Python 同一套引擎**：壓力測試的 TypeScript 版本與 Python 參考實作使用同一條 mulberry32 亂數序列與迴圈順序，由匯出的對照案例在測試中鎖定結果一致。
- **可重現**：CI 以合成資料連跑兩次完整管線，`diff -r` 兩份匯出必須完全相同；匯出數值先四捨五入，避免不同平台的浮點末位差異。
- **效能**：HMM 的前向-後向計算已向量化；首次載入的 JavaScript 約 85 KB（gzip，預算上限 200 KB）。首頁連同收盤數字在建置時寫進 HTML，模擬 3G 下約 1.1 秒就能讀、能點連結；程式接手仍要約 1.9 秒，實測見[效能](docs/PERFORMANCE.md)。閒置時才預載其餘分頁（省流量模式或 2G 不預載）。
- **安全**：嚴格的 Content-Security-Policy（無行內腳本、只連自己的網域）、容器以非 root 使用者執行、外部請求只允許 HTTPS 公開位址且不跟隨轉址、發布前檢查不得提交 `.env` 等私密檔案。

## 風險預測

「風險預測」頁估計未來五個交易日的每日波動。台美股分開做樣本外回測，HAR-Ridge 只有在樣本量足夠、多數季度勝過 EWMA、且配對 QLIKE 差值的 95% 區間上界低於 0 時發布。未通過的市場使用 EWMA。另附含交易成本的風險控管回測。

[完整樣本外實驗](docs/forecast-research/report.md)比較隔日報酬、隔日方向、5 日波動與 5 日下跌風險。報告附可重現程式、分市場的資料截止日與模型誤差。

## 正式資料

| 來源 | 內容 | 更新 |
| --- | --- | --- |
| [FinMind](https://finmind.github.io/Pricing/) 公開 API（免 token） | 251 檔臺股標的（含 0050）與 8 檔美股的歷史日行情。美股只進入預測頁 | 台北時間週一至週五 22:30、週二至週六 09:20 |
| [證交所 OpenAPI](https://openapi.twse.com.tw/)（免金鑰） | 最新一個交易日的盤後資料，涵蓋所有上市證券 | 同上 |

- 臺股價格研究使用未再投入現金股息的價格報酬。美股模型使用 FinMind 的還原收盤價。
- FinMind 免費方案不帶 token 每小時最多 300 次，限非商業用途並須標示來源。證交所資料依[政府資料開放授權條款](https://data.gov.tw/license)使用。
- 證交所 OpenAPI 只提供最新資料，所以盤後快照與全市場頁不納入歷史分析；取得失敗時網站會標示「未取得」，不會因此停止發布價格分析。
- 固定種子的合成資料只用於本機研究、方法測試與 PR 預覽。正式 Pages 與 Docker 建置都必須以嚴格模式取得並驗證 FinMind 公開資料；來源失敗即停止，不會以合成資料替代。

## 快速開始

需求：Python 3.12、Node.js 22（Windows、macOS、Linux 皆可；一鍵啟動腳本僅限 Windows）。

### Windows 一鍵啟動

```powershell
.\run_project.bat             # 建立虛擬環境、產生合成資料、跑 Python 測試、建置並開啟網站
.\run_project.bat --validate  # 執行全部 Python、安全與前端品質關卡，不開啟網站
```

### 手動執行

```bash
# 1. Python 環境與資料
python -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.lock.txt   # Windows：.venv\Scripts\python.exe
.venv/bin/python run_all.py --mode sample                      # 合成資料（離線、可重現）
# .venv/bin/python run_all.py --mode api --require-api          # 或抓取正式公開資料（需網路；全量下載與分析需要一段時間）

# 2. 前端
cd web
npm ci
npm run dev        # 開發伺服器 http://localhost:5173
npm run build      # 產生 web/dist
npm run preview    # 預覽建置結果 http://localhost:4173
```

`run_all.py` 會把資料寫到 `web/public/data/`（不納入版本控制）。網站右上角的徽章會標示目前是「測試資料」還是「FinMind 日資料」。

### Docker

```bash
docker build -t market-regime-lab .
docker run --rm -p 8080:8080 market-regime-lab   # http://localhost:8080
```

建置階段會抓取並驗證 FinMind 正式資料（需要網路，來源失敗即建置失敗）；映像內是建置當時的靜態快照，執行時不再連線。詳見[部署指南](docs/deployment.md)。

## 專案結構

```text
market-anomaly-dashboard/
├── run_all.py                # 資料管線入口：抓取 → 清理 → 分析 → 匯出
├── config.yaml               # 標的清單、資料期間、來源設定
├── src/
│   ├── fetch_finmind.py      # FinMind 歷史日行情
│   ├── fetch_twse.py         # 證交所盤後資料
│   ├── preprocess.py         # 清理、分割還原、異常跳動檢查
│   ├── corporate_actions.py  # 官方公告的企業行動
│   ├── request_policy.py     # 請求預算、重試、來源驗證
│   ├── generate_sample_data.py  # 已知答案的合成資料
│   ├── export_web.py         # 匯出網站 JSON 與 manifest
│   └── analytics/            # hmm、events、backtest、risk、stats
├── tests/                    # pytest
├── web/
│   ├── src/
│   │   ├── routes/           # 各頁面
│   │   ├── components/       # 圖表、導覽、標的搜尋等共用元件
│   │   ├── lib/              # 資料載入與驗證、路由、計算
│   │   └── workers/          # 壓力測試 Web Worker
│   ├── e2e/                  # Playwright 端對端測試
│   └── scripts/              # 首頁預先輸出、體積預算、截圖
├── docs/                     # 方法、部署、驗收文件與截圖
├── deploy/nginx.conf         # 容器的 nginx 設定（含安全標頭）
└── .github/workflows/        # Quality Gate、Quality & Security、Static Pages、Windows launcher
```

## 測試與品質關卡

手機版 200% 文字放大檢查可在 web 執行 `npm run e2e -- design-layout.spec.ts --project=mobile --grep "redesigned pages reflow" --workers=1`。一次驗證 17 頁，時限 60 秒。Chromium 手機版對已逐像素比對的 14 頁使用快速無損 PNG，保留裝置解析度並檢查整頁尺寸。首頁、壓力測試、資料頁及新增頁面沿用 Playwright 原生截圖。清單見 `web/e2e/mobileCapture.ts`。

| 指令（目錄） | 內容 |
| --- | --- |
| `python -m pytest`（根目錄） | 分析、資料管線、來源政策、發布邊界；CI 要求分析模組覆蓋率 ≥ 90% |
| `python -m ruff check run_all.py src scripts tests` | 程式正確性檢查 |
| `npm run typecheck` / `npm run lint`（`web/`） | TypeScript 嚴格型別、ESLint |
| `npm test` / `npm run coverage`（`web/`） | Vitest 單元與元件測試；CI 以 `coverage` 要求覆蓋率 ≥ 85% |
| `npm run size`（`web/`） | 首次載入 JS ≤ 200 KB、首屏資料 ≤ 800 KB（皆 gzip） |
| `npm run e2e`（`web/`） | Playwright：4 種裝置組合的使用者流程、無障礙（axe）、版面與安全檢查 |
| `python scripts/verify_release.py` | 相依套件鎖定、私密與產生檔未被提交、CSP 與容器設定 |

每個 PR 都會跑上述關卡；`main` 的部署另外在發布前以真實資料跑一次 E2E。

## 部署

- **GitHub Pages**：推送到 `main`，以及台北時間週一至週五 22:30、週二至週六 09:20 的排程，會以嚴格模式抓取最新資料、建置並部署；部署後自動檢查線上版本、資產雜湊與資料日期。PR 只用合成資料建置預覽，不部署。流程見 [GitHub Pages 說明](docs/GITHUB_PAGES.md)。
- **Docker**：見上方[快速開始](#docker)與[部署指南](docs/deployment.md)。

## 文件

| 文件 | 內容 |
| --- | --- |
| [docs/METHODS.md](docs/METHODS.md) | 每個方法的設定、假設與限制 |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | 功能與品質驗收標準 |
| [docs/deployment.md](docs/deployment.md) | 本機、Docker 與正式資料的部署方式 |
| [docs/GITHUB_PAGES.md](docs/GITHUB_PAGES.md) | Pages 發布流程與資料界線 |
| [DESIGN.md](DESIGN.md) | 視覺設計原則（色彩、排版、元件） |
| [SECURITY.md](SECURITY.md) | 安全政策與漏洞回報方式 |

## 限制

- 臺股研究涵蓋 251 檔標的（含 0050）。原樣本使用固定種子，新增 51 檔依 2026-11-27 成交值選取。兩批皆有存活者偏差。
- 價格報酬未含現金股息。主回測每次換倉扣 0.1%。情境表可另設手續費、滑價與單邊賣出稅，並下載逐段 JSON 報告。
- HMM 狀態用於描述歷史行情。事件研究按交易日分群重抽，相近日期的事件窗仍可能重疊。
- 所有方法的細節與不應該怎麼用，見 [方法說明](docs/METHODS.md#不應該怎麼用)。

## 授權與來源

- 本儲存庫目前沒有附開源授權檔；未經作者同意，請勿重製或再散布程式碼。
- 資料來源：[FinMind](https://finmind.github.io/)（須標示來源、限非商業用途）、[臺灣證券交易所 OpenAPI](https://openapi.twse.com.tw/)（[政府資料開放授權條款](https://data.gov.tw/license)）。
- 設計參考的第三方素材授權見 [THIRD_PARTY_DESIGN_NOTICES.txt](THIRD_PARTY_DESIGN_NOTICES.txt)。

<!-- acceptance-review -->
## 獨立驗收

啟用專案的 Python 虛擬環境並裝好測試依賴後，從專案根目錄執行以下指令。工具會在暫存目錄重建目前的 Git 提交，並把指令、結果與日誌保存到 `reports/verification/`。

```sh
python verify.py recovery
python verify.py stress
python verify.py full
```

驗證畫面操作時，先依快速開始準備資料，再到 `web/` 執行 `npm run build` 和 `npm run e2e -- holdings.spec.ts feature-workflow.spec.ts`。Playwright 會跑桌面亮色、桌面暗色、平板和手機四種設定。

壓力測試會等首頁行情載入完成，再量測 DOM 與記憶體。並行載入和故障恢復均在本機隔離環境執行。

持續壓力測試可執行 `python verify.py stress --seconds 1800` 或 `python verify.py stress --seconds 7200`。完整結果與取樣進度都會保存在驗證報告目錄。

### 歷史壓力測試紀錄

隔離環境對 `3f30081` 的建置執行 30 分鐘連續切頁，共 27,888 次，瀏覽器錯誤 0。模擬資料回應 503 後，重新載入至可用約 117.7 毫秒。重現可在乾淨提交執行 `python verify.py stress --seconds 1800`。

[測試與驗收證據](docs/TESTING.md) · [效能與截圖](docs/PERFORMANCE.md) · [回滾演練](docs/RECOVERY.md) · [版本紀錄](CHANGELOG.md)

## 我的市場首頁與篩選

首頁的「我的市場首頁」提供自選標的和持股入口。「顯示持股摘要」會依首頁行情估算原有組合的市值與成本損益，並列出可估價檔數。重新載入後摘要會收合。

「我的持股」預設顯示市值前三大，可切換最大一檔或前五大。占比條和合計都以全部可估價持股的市值為分母。切換走勢期間可查看最大回撤和年化波動度。波動度以目前股數回推每日市值，取日報酬的樣本標準差乘以 √252，至少需要 20 筆日報酬。這條走勢假設股數固定，未計入實際買賣、現金股利與交易費用。

在全市場盤後一覽設定搜尋、篩選和排序，展開「保存的篩選條件」，輸入名稱即可儲存。這個瀏覽器最多可保留 8 組，套用時會以當期行情重新篩選。

## 收藏與比較

標的比較頁可直接管理「我的自選」，套用前三檔時保留比較期間。回測的進階交易成本情境會列出原設定、自訂成本、買進持有三組每日損失。樣本外至少 20 個交易日才計算。將報酬由低到高排序，取最差 5% 的天數並向上取整。這組報酬中最高值的相反數為本頁 VaR，平均值的相反數為 ES。兩者都會隨情境報告匯出。

清單只在本機瀏覽器儲存識別碼。跨分頁同步，移除後會更新。若瀏覽器封鎖儲存，清單僅在目前頁面有效。過期的項目會從畫面隱藏。

交易成本報告加入標的代碼、買進持有基準、年化天數與下行風險。Beta 比較同標的，不代表對大盤的敏感度。Docker 的 npm 快取只重用下載內容，仍由鎖檔安裝依賴。

## 管理多組持股

分享畫面前可開啟「持股隱私模式」。模式開啟時會同時遮蔽組合名稱、組合選單和編輯區，再次按下可回到原組合。重新載入頁面後需再次開啟此模式。還原備份前，請先核對選取的投資組合。

「我的持股」可新增、重新命名及切換投資組合，包含原有持股最多十組。每次開啟預設顯示原有持股。「持股隱私模式」會收起持股明細、金額和匯出控制，再按一次便可繼續操作。資料儲存在瀏覽器，備份與還原以目前選取的組合為單位。

「策略試算」可保存八組具名設定，包含標的、日期、策略和成本。載入時以當前資料重新試算。需要保留當下數字時可下載 JSON 報告。
