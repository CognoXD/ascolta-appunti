// Library and settings storage in IndexedDB. File handles are stored as-is (structured clone),
// so the library keeps a link to each PDF rather than a copy.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { LibraryItem, Position, Settings } from "../model/types";
import { DEFAULT_SETTINGS } from "../speech/voices";

interface AscoltaDB extends DBSchema {
  items: { key: string; value: LibraryItem };
  settings: { key: string; value: Settings };
}

let dbPromise: Promise<IDBPDatabase<AscoltaDB>> | null = null;

function db(): Promise<IDBPDatabase<AscoltaDB>> {
  dbPromise ??= openDB<AscoltaDB>("ascolta", 1, {
    upgrade(d) {
      d.createObjectStore("items", { keyPath: "id" });
      d.createObjectStore("settings");
    },
  });
  return dbPromise;
}

const recency = (i: LibraryItem) => i.lastOpened ?? i.addedAt;

export async function listItems(): Promise<LibraryItem[]> {
  return (await (await db()).getAll("items")).sort((a, b) => recency(b) - recency(a));
}

export async function getItem(id: string): Promise<LibraryItem | undefined> {
  return (await db()).get("items", id);
}

export async function putItem(item: LibraryItem): Promise<void> {
  await (await db()).put("items", item);
}

export async function deleteItem(id: string): Promise<void> {
  await (await db()).delete("items", id);
}

export async function getSettings(): Promise<Settings> {
  const stored = await (await db()).get("settings", "settings");
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function putSettings(s: Settings): Promise<void> {
  await (await db()).put("settings", s, "settings");
}

/** Changes some fields of a stored item in one transaction (no read-then-write race). */
export async function updateItem(id: string, patch: Partial<LibraryItem>): Promise<void> {
  const tx = (await db()).transaction("items", "readwrite");
  const item = await tx.store.get(id);
  if (item) await tx.store.put({ ...item, ...patch });
  await tx.done;
}

/** Remembers where listening stopped; also marks the item as the most recently opened. */
export async function savePosition(id: string, pos: Position): Promise<void> {
  const d = await db();
  const tx = d.transaction("items", "readwrite");
  const item = await tx.store.get(id);
  if (item) await tx.store.put({ ...item, position: pos, lastOpened: Date.now() });
  await tx.done;
}

/** Test helper: empties both stores. */
export async function _resetForTests(): Promise<void> {
  const d = await db();
  await d.clear("items");
  await d.clear("settings");
}
