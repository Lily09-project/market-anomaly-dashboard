

<!-- acceptance-review -->
# 市場狀態實驗室獨立驗收

在根目錄使用 Python 3.12 專案虛擬環境。Windows 可用 verify.bat，其他系統執行 python verify.py 加上相同參數。驗證器以 Git HEAD 為準。報告存於 reports/verification，保留 summary.json、個別日誌及繁體中文摘要。只接受退出碼 0 且狀態為 passed 的結果。

|編號|指令或檔案|判定|
|---|---|---|
|T01|verify.bat offline|預裝 Python 依賴後離線執行。原版通過，兩個變異均觸發斷言，匯出內容和摘要一致|
|T02|verify.bat full|主站 pytest、依賴稽核、前端建置、覆蓋率與 Chromium 全套均成功|
|T03|verify.bat engines|Firefox 與手機尺寸 WebKit 各完成錯誤頁、版面和 503 復原|
|T04|[回滾](RECOVERY.md)|故障可見，舊版內容與首頁可復原|
|T05|scripts/acceptance.py|根目錄及 docs 的 Markdown 行內相對檔案連結可解析。Actions 外部引用固定至完整提交|

以六種長度、三種成本逐日記帳，交易部位只可使用前一天的決定。刻意改用次日持倉或把費用算成收益時測試必須失敗。 種子 20261222。兩個指定變異均被攔截，未測量整個程式庫的變異分數。

[盤點快照](verification/audit.json)含 288 個 npm 鎖檔路徑、44 個 Python 環境項目和 7 個不同 Actions 引用。盤點涵蓋 114 個程式或測試檔。含百行以上 Python 函式的維護熱點包括 src/export_web.py。行數用於安排審閱，不直接代表缺陷。未驗證所有外部連結、錨點與歷史文件。

範例行情僅用來重現測試。固定股票池仍可能有存活者偏差。成本敏感度測試不涵蓋實盤滑價或多重選模偏差。正式資料由 FinMind 來源檢查把關。

[效能與截圖](PERFORMANCE.md) · [既有驗證結果](VERIFICATION_REPORT.md) · [驗收規格](ACCEPTANCE.md)

[架構](ARCHITECTURE.md) · [方法](METHODS.md) · [模型限制](MODEL_CARD.md) · [資料契約](DATA_CONTRACT.md) · [發布清單](RELEASE_CHECKLIST.md)

## 收藏與比較回歸

在已安裝鎖定依賴的環境中執行 `python verify.py workflows`。工具取目前 HEAD 的乾淨副本，執行快照復原與重用測試、前端檢查、建置及操作流程。報告位於 `reports/verification/`。完整驗證仍使用 `python verify.py full`。

- 快照位元組與權限相同時必須保留修改時間。同長度內容損毀、截斷都必須重建並符合獨立預期雜湊。
- 清單應排除無效與重複項目，保留使用者順序。禁止儲存時仍可操作。跨分頁清除後不得保留舊選擇。
- 瀏覽器重載後應保留兩項選擇。既有品質工作流程透過 pytest、Vitest 和 Playwright 自動收錄這些測試。

## 單項驗證模式

每個模式都先取 HEAD 的乾淨副本，再輸出 `summary.json`、`index.html`、繁體中文摘要與逐項日誌到 `reports/verification/`。

|模式|檢查內容|失敗條件|
|---|---|---|
|`quick`|匯出復原、參考案例、前端傳輸測試|任一測試失敗|
|`correctness`|完整 pytest（涵蓋率至少 90%）與前端全套|任一步失敗|
|`workflows`|收藏、比較與快照流程|任一測試失敗|
|`ui`|型別、lint、單元測試、建置、體積、Chromium 全套|任一步失敗|
|`engines`|Firefox 與手機尺寸 WebKit|任一測試失敗|
|`offline`、`performance`|斷網驗收、匯出重複執行；可加 `--seconds 1800` 或 `7200`|輸出不一致或出錯|
|`recovery`、`rollback`|匯出中斷復原；兩份 dist 的回滾|未能復原|
|`security`|Bandit、pip-audit、npm audit|中高風險程式問題或高風險套件漏洞|
|`full`、`release`|主要檢查一次跑完|任一步失敗|
|`benchmark`|每頁冷載入 3 次取中位數：標題出現、LCP、CLS、選單點擊延遲、DOM、記憶體；另測三種網速。加 `--previous <舊 dist>` 可前後比較|標題 > 1.5 秒、LCP > 2.5 秒、CLS > 0.1、點擊 > 200 毫秒|
|`stress`|同一分頁連續換頁 100、500、1000 次；1 至 50 名同時訪客；資料回應 503 後復原。加 `--seconds` 可延長|頁面錯誤、記憶體或 DOM 持續成長、訪客載入失敗|
|`accessibility`|每頁在 1440 與 320 寬度執行 axe（WCAG 2.2 A/AA），並檢查鍵盤焦點看得見|任何違規|
|`visual`|11 種寬度（320 至 2560）檢查橫向溢出並截圖。加 `--previous` 會列出畫面變動比例|出現橫向捲動|
|`compatibility`|Chromium、Firefox、WebKit；本機若有 Edge、Chrome 也一併檢查|頁面錯誤或溢出|
|`mutation`|逐一植入 `scripts/mutations.json` 的錯誤，確認測試會攔下|任一錯誤沒被攔下|
|`data-quality`|manifest 雜湊、非有限數值與 `scripts/data_rules.py` 的資料規則|任一規則不符|
|`architecture`|Python 與前端的循環匯入、前端分層；列出百行以上函式|循環匯入或分層錯誤|
|`dependencies`|版本釘選、完整性雜湊、未使用套件、Actions 釘選|任一不符|
|`documentation`|必要文件、相對連結、本表是否涵蓋全部模式|缺漏或斷鏈|

`benchmark` 與 `stress` 在本機測量，不含 CDN 與真實網路，也不是 Lighthouse 分數。自動化無障礙檢查不能取代螢幕報讀軟體實測。

## 既有功能收尾驗收

候選版 `1f091b6` 的完整端對端測試共通過 363 項。瀏覽器短測應先等待首頁資料就緒，再記錄回收後仍保留的 DOM 節點。短測、長測及負向案例均沿用原有上限。

開發環境可執行以下驗收指令。隔離環境測試故障與壓力，正式站執行部署後煙霧測試。

```sh
python verify.py stress
python verify.py stress --seconds 1800
python verify.py stress --seconds 7200
```

長測的執行狀態與產物見 [GitHub Actions](https://github.com/Lily09-project/market-anomaly-dashboard/actions/runs/52304393370)。
