import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { LibraryItem } from "../../src/model/types";
import { DEFAULT_SETTINGS } from "../../src/speech/voices";
import { _resetForTests, deleteItem, getItem, getSettings, listItems, putItem, putSettings, savePosition } from "../../src/store/db";

const item = (id: string, addedAt: number, o: Partial<LibraryItem> = {}): LibraryItem => ({
  id, kind: "text", title: id, text: "Ciao.", pageCount: 1, sentenceCount: 1, addedAt, ...o,
});

beforeEach(async () => {
  await _resetForTests();
});

describe("db", () => {
  it("round-trips an item with selection and position", async () => {
    const it1 = item("a", 1, { selection: { mode: "sections", indices: [0, 2] }, position: { sentence: 7 } });
    await putItem(it1);
    expect(await getItem("a")).toEqual(it1);
  });
  it("lists items by last opened (or added), newest first", async () => {
    await putItem(item("old", 1));
    await putItem(item("new", 5));
    await putItem(item("opened", 2, { lastOpened: 10 }));
    expect((await listItems()).map((i) => i.id)).toEqual(["opened", "new", "old"]);
  });
  it("deletes an item", async () => {
    await putItem(item("a", 1));
    await deleteItem("a");
    expect(await getItem("a")).toBeUndefined();
  });
  it("falls back to the default settings and stores new ones", async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    await putSettings({ ...DEFAULT_SETTINGS, speed: 1.25 });
    expect((await getSettings()).speed).toBe(1.25);
  });
  it("savePosition stores the position and updates lastOpened", async () => {
    await putItem(item("a", 1));
    const before = Date.now();
    await savePosition("a", { sentence: 3 });
    const got = await getItem("a");
    expect(got?.position).toEqual({ sentence: 3 });
    expect(got?.lastOpened).toBeGreaterThanOrEqual(before);
  });
});
