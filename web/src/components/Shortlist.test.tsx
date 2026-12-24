import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Shortlist } from "./Shortlist";

const view = <Shortlist storage="test:list" title="追蹤" options={new Map([["A", "甲"], ["B", "乙"], ["C", "丙"]])}
  current={["A", "B", "C", "A"]} limit={2} action="前往" destination={ids => "#/" + ids.join("/")} />;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem("test:list");
});

it("ignores stale and duplicate choices, keeps order and syncs other tabs", () => {
  localStorage.setItem("test:list", JSON.stringify([null, "invalid", "B", "B"]));
  render(view);
  fireEvent.click(screen.getByText("加入 甲"));
  expect(screen.getByText("前往").getAttribute("href")).toBe("#/B/A");
  expect((screen.getByText("加入 丙") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("移除 乙"));
  expect(localStorage.getItem("test:list")).toBe('["A"]');
  localStorage.clear();
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: null })); });
  expect(screen.getByText("加入 甲")).toBeTruthy();
});

it("keeps working when data is corrupt or storage is blocked", () => {
  localStorage.setItem("test:list", "{");
  render(view);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  fireEvent.click(screen.getByText("加入 乙"));
  expect(screen.getByText(/瀏覽器無法儲存/)).toBeTruthy();
  expect(screen.getByLabelText("移除 乙")).toBeTruthy();
});
