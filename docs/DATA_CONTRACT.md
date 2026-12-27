# 發布資料契約

FinMind 收盤資料經日期排序、公司行動與來源驗證後，才進入狀態分析與回測。預測結果須分開檢視樣本外表現與風險。策略持有期取前一日部位，扣除持倉變動費用。

資料目錄的 manifest.json 必須同時包含 schema_version 和 files。讀取每份 JSON 前先核對原始位元組的 SHA-256。版本不符、摘要不同或無效 UTF-8 皆須拒絕。

summary.json 只放首頁用到的最新數字，全部取自 overview.json 與 regimes.json。日期、標的順序與最新收盤必須和 overview.json 一致，由 `scripts/data_rules.py` 檢查。`market.leaders` 是當天漲最多、跌最多、成交最多各 5 檔，全部取自 twse_market.json，沒有公布收盤或漲跌的證券不列入。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)
