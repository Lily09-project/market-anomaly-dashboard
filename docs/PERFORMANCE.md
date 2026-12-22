

<!-- acceptance-review -->
# 隔離瀏覽器量測

比較 ea47ef2 和 5a13e29。Chromium 156.0.8078.4 攔截所有請求，以本機兩份 dist 提供內容。舊版與新版單頁首次可用時間分別為 770、453 ms。新版並行開啟 5、10 頁的最慢時間為 1020、2151 ms。單輪含瀏覽器自動化開銷，不能據此推算正式站速度。

首頁與資料頁切換 10 次後再切換 20 次。垃圾回收後監聽器 196 → 196，節點 1975 → 1975，JS 堆積用量 6166800 → 6329928 bytes。短期變化不能排除長期記憶體洩漏。較早的兩小時匯出測試見[原報告](VERIFICATION_REPORT.md)。

[逐頁數據](verification/rollback.json) · [桌面截圖](verification/1440.png) · [手機截圖](verification/390.png) · [回滾方法](RECOVERY.md)
