# 資料流程

FinMind 收盤資料經日期排序、公司行動與來源驗證後，才進入狀態分析與回測。預測結果須分開檢視樣本外表現與風險。策略持有期取前一日部位，扣除持倉變動費用。

```mermaid
flowchart LR
  source[來源與時間檢查] --> model[分析模組]
  model --> files[JSON 與 manifest]
  files --> verify[瀏覽器摘要與版本核對]
  verify --> pages[頁面與互動]
```

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)
