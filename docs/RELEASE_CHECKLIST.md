# 發布核對

FinMind 收盤資料經日期排序、公司行動與來源驗證後，才進入狀態分析與回測。預測結果須分開檢視樣本外表現與風險。策略持有期取前一日部位，扣除持倉變動費用。

1. 記錄基準提交與來源時點，確認沒有追蹤原始私有資料。
2. 跑完整驗證、跨瀏覽器及兩版回滾，檢視所有略過案例。
3. 核對最新 PR 提交與必要檢查，通過後合併。
4. 等待 Pages smoke，核對部署摘要、GitHub 和本機版本。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)

## 本次功能複驗

- [ ] 首頁持股金額預設收合，展開後核對可估價檔數、成本損益及重新整理後的隱私狀態。
- [ ] 用單一持股與多檔持股核對集中度，確認日報酬筆數不足時顯示資料不足。
- [ ] 保存全市場條件後重新整理，確認可套用、拒絕重名並移除條件。

### 發布核對

- [ ] 以兩檔有報價持股切換最大一檔與前五大，核對排序、占比條及兩檔合計 100%。
- [ ] 外部人工驗收待驗，於正式站重做此項操作，記錄版本和裝置。
- [ ] 在 web 目錄執行 `npm run build`，再執行 `npm run e2e -- small-upgrades.spec.ts`，核對桌機淺色、深色、平板和手機的結果。
- [ ] 合併後核對本機 main、GitHub main 和 Pages 部署來源的完整提交編號，記錄部署工作流程連結。
- [ ] 外部驗收待驗。另於正式站操作上述三項功能，記錄裝置、資料時間、版本與結果。

## 前端改版驗收

- [ ] 在 web 目錄執行 `npm run e2e -- page-guide.spec.ts`。確認鍵盤跳轉、空清單與回到頁首行為，並核對持股集中度選擇的排名範圍仍然相同。

- [ ] 在筆電與手機檢查側欄及底部導覽。確認熱力圖漲跌、個股搜尋與持股隱私模式可正常辨識與操作。
- [ ] 在 web 目錄執行 `npm run e2e -- design-layout.spec.ts` 與 `npm run e2e -- --config=playwright.engines.config.ts`，核對溢出、導覽與資料復原。
- [ ] 外部人工驗收待驗。部署版本核對一致後，再驗證正式資料畫面，執行 `npm run screenshots` 更新 README 圖片。


## 盤勢、自選與策略比較及共用操作驗收

- [ ] 核對漲跌家數差、自選的空結果和排序、持股占比與各期收盤價。確認熱圖焦點與 A、B 組試算及清除。
- [ ] 在 web 目錄執行 `npm run build`、`npm run size`、`npm run lint`、`npm test` 與 `npm run e2e -- round-three.spec.ts page-tools.spec.ts table-pager.spec.ts design-layout.spec.ts`。
- [ ] 驗證寬表格按鈕與鍵盤、200% 文字、深淺色、捷徑排序與重載、關閉紀錄、重設及剪貼簿失效時的手動複製。
- [ ] 確認 PR 檢查與 Pages 部署成功，逐一比對本機 main、GitHub main 及 deployment.json 的 source_sha。
- [ ] 外部人工驗收待驗。另記裝置、瀏覽器版本、資料時間與正式站操作結果。

## 研究紀錄、條件篩選與持股風險

- [ ] 核對提醒門檻、群組切換、無結果篩選、交易月曆與試算紀錄。使用已知權重及無波動資料檢查風險貢獻與相關。
- [ ] 測試首頁排序、密度與隱藏、略過教學、標記更新、備份匯入預覽與取消、衝突覆寫及單項清除。確認沒有寫入其他站的儲存區。
- [ ] 在 web 目錄執行 `npm run build`、`npm run lint`、`npm run size`、`npm test`、`npm run e2e -- personal-labs.spec.ts design-layout.spec.ts transfer-recovery.spec.ts` 及 `npm run e2e -- --config=playwright.engines.config.ts`。
- [ ] 檢查手機與鍵盤、圖表對照、縮放、503 復原及 `npm audit`。僅在隔離本機執行 `node scripts/site-check.mjs stress`。
- [ ] 確認 PR 最新提交檢查通過，核對 Pages 工作流程、本機 main、GitHub main 和 deployment.json 的 source_sha。
- [ ] 外部人工驗收待驗。另記錄正式站裝置、瀏覽器、資料日期及實際操作結果。

## 圖表快速對照

- [ ] 在 web 執行 npm test 與 npm run e2e -- personal-labs.spec.ts，核對「末 20 筆起訖」選取正確。
- [ ] 以鍵盤交換甲乙、還原首尾和切換只看差異，驗證同列、缺值、百分點及不足兩列。
- [ ] 確認窄螢幕卡片無溢出，核對 Pages 與 main 完整提交碼。外部人工驗收待驗。

## 手機文字放大驗收

- [ ] 使用 README 的手機放大測試指令加上 `--repeat-each=3`，核對每次均在 60 秒內通過，保留 17 張整頁 PNG 附件與原有溢出斷言。
- [ ] 變更瀏覽器版本、裝置倍率或快速擷取清單時，比對原生與快速 PNG 的完整尺寸及解碼像素。結果不一致時，從 mobileCapture.ts 的 verified 清單移除該頁並重測。
