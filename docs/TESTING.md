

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
