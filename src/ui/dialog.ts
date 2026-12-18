// Modal dialogs built on <dialog>. Resolves with the id of the button pressed, or null on Esc.
import { h } from "./dom";

export interface DialogButton { id: string; label: string; primary?: boolean; }
export interface DialogOptions {
  title: string;
  message?: string;
  body?: Node;
  buttons: DialogButton[];
  /** Called when a button is pressed; return false to keep the dialog open (e.g. invalid input). */
  onChoose?: (id: string) => boolean | Promise<boolean>;
}

export function showDialog(opts: DialogOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = h("dialog", { class: "dialog", "aria-labelledby": "dialog-title" });
    const close = (id: string | null) => {
      dialog.close();
      dialog.remove();
      resolve(id);
    };
    const buttons = opts.buttons.map((b) =>
      h("button", {
        class: b.primary ? "btn" : "btn2",
        onclick: async () => {
          if (opts.onChoose && !(await opts.onChoose(b.id))) return;
          close(b.id);
        },
      }, b.label),
    );
    dialog.append(
      h("h2", { id: "dialog-title" }, opts.title),
      opts.message ? h("p", {}, opts.message) : "",
      opts.body ?? "",
      h("div", { class: "dialog-buttons" }, ...buttons),
    );
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      close(null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const showMessage = (title: string, message: string) =>
  showDialog({ title, message, buttons: [{ id: "ok", label: "OK", primary: true }] });
