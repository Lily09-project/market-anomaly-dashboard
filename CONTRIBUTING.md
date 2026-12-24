# 參與開發

1. 使用 Python 3.12 與 Node.js 22 以上，依 [README](README.md) 安裝鎖定的套件。
2. 從 `main` 開分支，一個分支只處理一件事。
3. 修改計算公式時，補上可以手算或由另一套實作算出的對照案例，並在 `scripts/mutations.json` 加入對應的錯誤。
4. 新增頁面時，同步更新 `web/scripts/site-routes.json` 與 `web/e2e/quality.spec.ts` 的頁面清單。
5. 提交前執行 `verify.bat quick`；動到畫面再執行 `verify.bat ui` 與 `verify.bat accessibility`。模式說明見[測試指引](docs/TESTING.md)。
6. 開 Pull Request，全部檢查通過後才合併。

請勿提交金鑰、權杖、個人資料或 `reports/verification/` 內的報告。資料不足時在畫面上標示限制，不補假資料。安全問題請依 [SECURITY.md](SECURITY.md) 回報。
