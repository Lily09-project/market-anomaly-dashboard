import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { RowComparison } from "./RowComparison";

afterEach(cleanup);

test("compare displayed values, percentage points and missing data", () => {
  render(<RowComparison headers={["列", "值", "機率", "缺值", "單位"]}
    rows={[["甲", "1,002.1", "10.5%", "—", "3"], ["乙", "999.9", "11%", "0", "3%"]]} />);
  expect(screen.getByText("差 -2.2")).toBeTruthy();
  expect(screen.getByText("差 +0.5 個百分點")).toBeTruthy();
  expect(screen.getByText("資料不足")).toBeTruthy();
  expect(screen.getByText("不同")).toBeTruthy();
  fireEvent.click(screen.getByText("交換甲乙"));
  expect(screen.getByText("差 +2.2")).toBeTruthy();
  expect(screen.getByText("差 -0.5 個百分點")).toBeTruthy();
});

test("skip placeholders and empty data", () => {
  const view = render(<RowComparison headers={[]} rows={[]} />);
  expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  view.rerender(<RowComparison headers={[]} rows={[["無資料"]]} />);
  expect(screen.queryAllByRole("combobox")).toHaveLength(0);
});

test("shortcut follows the table order, not calendar arithmetic", () => {
  const rows = Array.from({ length: 30 }, (_, n) => [String(n), String(n)]);
  render(<RowComparison rows={rows} headers={["列", "值"]} />);
  fireEvent.click(screen.getByText("末 20 筆起訖"));
  expect(screen.getAllByRole("combobox").map(el => (el as HTMLSelectElement).value)).toEqual(["10","29"]);
});
