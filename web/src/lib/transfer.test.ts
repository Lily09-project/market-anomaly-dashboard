import { expect, it } from "vitest";
import { createLoader, DATA_SCHEMA_VERSION, sha256Hex } from "./data";

it("rejects malformed UTF-8 even with a matching hash and retries after interruption", async () => {
  const broken = new Uint8Array([34, 255, 34]);
  const digest = await sha256Hex(broken.buffer);
  let attempts = 0;
  const loader = createLoader("./", async (url) => {
    if (url.endsWith("manifest.json")) {
      return Response.json({ schema_version: DATA_SCHEMA_VERSION, files: { "overview.json": digest } });
    }
    if (++attempts === 1) {
      return new Response(new ReadableStream({ start(c) { c.error(new Error("disconnect")); } }));
    }
    return new Response(broken);
  });
  await expect(loader.load("overview.json")).rejects.toThrow("網路連線中斷");
  await expect(loader.load("overview.json")).rejects.toThrow(/JSON/);
  expect(loader.verifiedFiles()).toEqual([]);
  expect(attempts).toBe(2);
});
