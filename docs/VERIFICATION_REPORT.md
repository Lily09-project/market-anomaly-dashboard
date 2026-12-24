# 資料傳輸與復原驗證

## 2026-12-22 本機抽驗

基準提交 `ea47ef2`。在 Windows、Python 3.12 的獨立目錄，以相同的 `scripts/export_probe.py` 比對原始與修改後的匯出函式。每種並行度各寫入 32 份約 6 KB 的 JSON，每份都核對內容與 SHA-256。計時只包含序列化、寫檔和產生摘要。以下為單輪實測，受主機負載與快取影響，不能推論整站加速幅度。

|工作執行緒|原版 P95 毫秒|新版 P95 毫秒|原版 Python 峰值位元組|新版 Python 峰值位元組|
|---:|---:|---:|---:|---:|
|1|7.014|4.348|128736|122011|
|5|27.01|20.142|287012|279788|
|10|43.932|34.443|463573|427497|

原版直接寫入目的檔，未經替換步驟，新增的替換失敗測試在原版如預期失敗。新版於同目錄完成暫存檔後才替換目的檔，模擬替換失敗後，舊檔逐位元組保持一致、暫存檔清除、重試成功。這是單檔保護，跨檔一致性仍依賴部署與 manifest 驗證。

## 重現方式

在已安裝依賴的專案根目錄執行 `verify.bat quick`，或用專案虛擬環境的 Python 執行 `python verify.py quick`。驗證器複製目前 HEAD 到暫存目錄，未提交的修改不會納入。需要 Git、Python 3.12、Node.js、npm 與套件下載權限。瀏覽器測試需預先安裝相符的 Playwright Chromium。

|模式|工作|
|---|---|
|quick、recovery|演算法參考案例、寫入失敗、前端傳輸與部署版本邊界|
|performance|本機暫存檔並行寫入與完整性，選用 `--seconds 1800` 或 `--seconds 7200` 延長 10 執行緒階段，延遲取最近約 4096 筆|
|security|套件一致性、Bandit、pip-audit 與 npm audit|
|ui、correctness|資料準備、前端型別、Lint、覆蓋率、建置、體積與 E2E。correctness 另執行完整主站 pytest|
|full、release|以上本機檢查，release 僅供發布前驗證，正式來源及部署狀態另看 Actions|

本機資料流程使用固定範例。正式資料仍由 GitHub Actions 的嚴格 API 流程驗證。

執行紀錄存放於 `reports/verification/`，包括繁體中文 Markdown、HTML、JSON 與各步驟日誌。失敗時回傳非零退出碼。報告可能包含本機路徑，分享前請先檢閱。遇到資料載入錯誤時，先確認連線並重新載入。若仍失敗，核對同次部署的 manifest 和資料摘要，必要時重新部署最後通過驗證的版本。

## 驗證證據與判定

[PR #125 的檢查紀錄](https://github.com/Lily09-project/market-anomaly-dashboard/pull/125/checks) 可核對不同提交的 Linux 和 Windows 檢查。以下彙整本次各輪結果，略過項目不計入通過數。

|範圍|通過標準|本機紀錄|
|---|---|---|
|Python|參考案例符合預期，指定模組覆蓋率至少 90%|198 項、95.78%|
|前端|型別、Lint、Vitest、建置與體積檢查均成功|111 項、96.89% 陳述式覆蓋率|
|Chromium|桌機雙色、平板、手機流程無失敗|177 通過、7 略過|
|資料復原|模擬 503 必須顯示錯誤，服務恢復並按重新載入後須取得成功回應且錯誤消失|四種配置通過|
|相依性|pip check、Bandit、pip-audit、npm audit 均回傳成功|通過|

以四筆手算價格檢查前一期持倉和交易成本，故意讀取未來價格時必須拒絕。容器曾回傳 HTTP 403，修正公開 JSON 的讀取權限後，使用者 101 的容器檢查通過。

首次缺少 Playwright 的 Chromium 1248，安裝後重測成功。PyPI 與 npm 一度無法解析網域，同版 security 模式重跑已通過。 Windows 不執行 POSIX 權限案例。Linux 測試檢查首次建立與再次覆寫的公開檔案均為 0644。實測使用 Node 24.11.1，npm 曾發出引擎版本警告，重現建議使用符合鎖檔要求的 Node 24.15 以上 24.x。

### 兩小時穩定性

從提交 `efb9b1a` 載入匯出函式，以 10 個執行緒寫入各自的暫存檔。必須持續至少 7200 秒，所有內容和摘要完全符合輸入，任何例外即失敗。實測 7200.017 秒、557,536 次寫入，末段 4128 筆 P50 為 33.995 ms，P95 為 59.487 ms，Python 追蹤峰值 4,403,774 bytes。這些數字只涵蓋單檔匯出，未測量整站吞吐量或程序常駐記憶體。後續新增的 POSIX 權限處理另由 Linux CI 驗證。

原始數據包含[舊版短測](verification/before.json)、[新版短測](verification/probe.json)和[長測](verification/long.json)。執行 `verify.bat performance --seconds 7200` 可重跑。報告的 `summary.json` 只有在全部選定步驟結束且成功時才寫入 `passed`。

### 跨瀏覽器補測

先在 web 目錄使用鎖定版本執行 `npm ci` 和 `npx playwright install firefox webkit`，回到專案根目錄執行 `verify.bat engines`。此獨立模式使用桌機 Firefox 與手機尺寸 WebKit，檢查錯誤頁、水平溢位與 503 復原。手機尺寸模擬無法取代真機測試。

本機提交 a10f7e9 的 full 與 engines 模式均通過。Firefox 和 WebKit 各 3 項通過。Chromium 略過項目依裝置條件而定，上一輪為 178 通過、6 略過。

<!-- acceptance-review -->
## 補充複驗

[測試對照](TESTING.md) · [完整產物回滾](RECOVERY.md) · [互動量測](PERFORMANCE.md)

## 第二階段第一輪量測

比較 `0eb9091` 與 `e614321`。這是隔離環境的階段性結果，後續介面變更以各提交的 CI 紀錄為準。單位皆為毫秒。

|相同內容匯出|原 P50|新 P50|原 P95|新 P95|
|---|---:|---:|---:|---:|
|101 次|3.748 | 0.455 | 14.118 | 0.670|

先寫入一次，接著逐次核對 SHA-256 和完整位元組。原版每次替換檔案，新版替換 0 次。此結果僅涵蓋相同快照，不代表外部下載或完整資料管線耗時。可將本版的 `scripts/snapshot_benchmark.py` 放在兩個版本的 scripts 目錄，分別執行 `python -m scripts.snapshot_benchmark`。

|瀏覽器|原版單頁|候選單頁|5 頁最慢|10 頁最慢|503 復原|
|---|---:|---:|---:|---:|---:|
|Chromium|1089 | 1172 | 1779 | 2947 | 566|

兩個本機建置使用同一組基準資料。攔截瀏覽器流量並模擬 manifest 回傳 503，切回原版後確認摘要與頁面標題一致。單次讀值受同機負載影響，不能推論正式站延遲。重現指令為 `node web/scripts/rollback.mjs 舊版dist 候選dist 報告目錄`。

### 產品驗收重點

交易成本報告加入標的代碼、買進持有基準、年化天數與下行風險。Beta 比較同標的，不代表對大盤的敏感度。Docker 的 npm 快取只重用下載內容，仍由鎖檔安裝依賴。
