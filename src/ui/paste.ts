// "Incolla testo": a text box whose content is saved in the library.
import { addText } from "../app/addItem";
import { showDialog } from "./dialog";
import { h } from "./dom";

/** Resolves true when a text was saved. */
export async function openPasteDialog(): Promise<boolean> {
  const title = h("input", { type: "text", placeholder: "Se lo lasci vuoto uso la prima riga" });
  const text = h("textarea", { placeholder: "Incolla qui gli appunti…" });
  const error = h("p", { class: "error", role: "alert" });
  const body = h("div", {},
    h("label", { class: "field" }, "Titolo", title),
    h("label", { class: "field" }, "Testo", text),
    error,
  );
  const choice = await showDialog({
    title: "Incolla testo",
    body,
    buttons: [{ id: "cancel", label: "Annulla" }, { id: "save", label: "Salva", primary: true }],
    onChoose: async (id) => {
      if (id !== "save") return true;
      const r = await addText(title.value, text.value);
      if (!r.ok) error.textContent = r.message;
      return r.ok;
    },
  });
  queueMicrotask(() => text.focus());
  return choice === "save";
}
