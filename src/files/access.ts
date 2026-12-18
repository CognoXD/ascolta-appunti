// File System Access API helpers: pick a PDF, check and request read permission, read it back.
type PermissionState = "granted" | "prompt" | "denied";
interface PermissionHandle {
  queryPermission(d: { mode: "read" }): Promise<PermissionState>;
  requestPermission(d: { mode: "read" }): Promise<PermissionState>;
}
interface PickerWindow {
  showOpenFilePicker(o: unknown): Promise<FileSystemFileHandle[]>;
}

export const canPickFiles = (): boolean => typeof window !== "undefined" && "showOpenFilePicker" in window;

/** Opens the system file picker for one PDF. Returns null if the user cancels. */
export async function pickPdf(): Promise<FileSystemFileHandle | null> {
  try {
    const [handle] = await (window as unknown as PickerWindow).showOpenFilePicker({
      id: "ascolta-pdf",
      multiple: false,
      excludeAcceptAllOption: true,
      types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
    });
    return handle ?? null;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return null;
    throw e;
  }
}

export async function checkAccess(handle: FileSystemFileHandle): Promise<PermissionState> {
  return (handle as unknown as PermissionHandle).queryPermission({ mode: "read" });
}

/** Asks the user to allow reading the file again. Must run inside a click handler. */
export async function requestAccess(handle: FileSystemFileHandle): Promise<boolean> {
  try {
    return (await (handle as unknown as PermissionHandle).requestPermission({ mode: "read" })) === "granted";
  } catch {
    return false;
  }
}

export async function readHandle(
  handle: FileSystemFileHandle,
): Promise<{ ok: true; data: ArrayBuffer; name: string } | { ok: false; reason: "missing" | "denied" }> {
  try {
    const file = await handle.getFile();
    return { ok: true, data: await file.arrayBuffer(), name: file.name };
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") return { ok: false, reason: "denied" };
    if (name === "NotFoundError" || name === "NotReadableError") return { ok: false, reason: "missing" };
    throw e;
  }
}

/** Asks the browser not to evict the library and the downloaded voices. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
