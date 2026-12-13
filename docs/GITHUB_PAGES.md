# GitHub Pages

[開啟 Market Regime Lab](https://lily09-project.github.io/market-anomaly-dashboard/)

## 發布流程

`.github/workflows/pages.yml`：

1. 安裝鎖定的 Python 與前端依賴。
2. PR 只用固定種子資料建置預覽，不會部署到正式網站。
3. main、排程與手動正式建置執行 `python run_all.py --mode api --require-api`，取得並驗證免註冊的 FinMind 歷史行情。
4. 真實資料 E2E 通過後才建置並上傳 `web/dist/`。
5. 部署後 smoke test 驗證網站、資料 manifest 與 FinMind provenance；API 或來源驗證失敗即停止，不回退到合成資料。

## 自動更新

將 PR 合併至預設分支 `main`，在 GitHub 的 Settings → Pages 確認發布來源選 GitHub Actions。台北時間週一至週五 22:30 及週二至週六 09:20 會抓取台股、美股最後已完成的日行情。後一時段涵蓋台灣週六早上的美股週五收盤。GitHub Actions 的 Static Pages 頁面可手動執行或查看失敗日誌。

發布前會檢查兩市場資料日期、是否倒退、美股名單完整性與正式資料 E2E。失敗的執行會保留上一版網站。個股遇停牌或缺少連續收盤時，不會預測該標的。各市場截止日顯示於風險預測頁。休市附近允許使用最後一個已發布的當地交易日。

## 資料與執行界線

- 正式頁面使用經驗證的臺股歷史日行情快照，不是即時報價。
- 資料在建置時從 FinMind 公開 API 取得；瀏覽器執行期間不呼叫第三方服務。
- 每個資料檔以 manifest 的 SHA-256 驗證；provenance 標示 FinMind 來源及非合成狀態。
- 合成資料只供離線方法測試與 PR 預覽，不能作為正式發布資料。
- 固定品牌配色、支援鍵盤操作，圖表提供等價資料表。
- FinMind 免費方案限非商業用途，需標示來源；使用限制以[官方方案說明](https://finmind.github.io/Pricing/)為準。
