import { describe, expect, it } from "vitest";
import { checkAccess, readHandle } from "../../src/files/access";

const handle = (o: Record<string, unknown>) => o as unknown as FileSystemFileHandle;
const failing = (name: string) => handle({ getFile: async () => { throw new DOMException("x", name); } });

describe("readHandle", () => {
  it("reports a missing file", async () => {
    expect(await readHandle(failing("NotFoundError"))).toEqual({ ok: false, reason: "missing" });
  });
  it("reports a denied permission", async () => {
    expect(await readHandle(failing("NotAllowedError"))).toEqual({ ok: false, reason: "denied" });
  });
  it("reads the file bytes and name", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "appunti.pdf", { type: "application/pdf" });
    const r = await readHandle(handle({ getFile: async () => file }));
    expect(r.ok && r.name).toBe("appunti.pdf");
    expect(r.ok && new Uint8Array(r.data)).toEqual(new Uint8Array([1, 2, 3]));
  });
});

describe("checkAccess", () => {
  it.each(["granted", "prompt", "denied"] as const)("maps queryPermission %s", async (state) => {
    let asked: unknown;
    const h = handle({ queryPermission: async (d: unknown) => ((asked = d), state) });
    expect(await checkAccess(h)).toBe(state);
    expect(asked).toEqual({ mode: "read" });
  });
});
