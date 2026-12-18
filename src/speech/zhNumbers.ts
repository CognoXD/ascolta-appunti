// Digits to Chinese number words, as Piper's Chinese front end does before g2p.
const DIGITS = "零一二三四五六七八九";

function upTo9999(x: number): string {
  let out = "";
  let pendingZero = false;
  for (const [unit, name] of [[1000, "千"], [100, "百"], [10, "十"], [1, ""]] as const) {
    const d = Math.floor(x / unit) % 10;
    if (d) {
      if (pendingZero) out += "零";
      out += DIGITS[d] + name;
      pendingZero = false;
    } else if (out) pendingZero = true;
  }
  return out;
}

function integer(n: number): string {
  if (n === 0) return "零";
  const hi = Math.floor(n / 10000);
  const lo = n % 10000;
  const s = (hi ? upTo9999(hi) + "万" + (lo && lo < 1000 ? "零" : "") : "") + (lo ? upTo9999(lo) : "");
  return s.replace(/^一十/, "十");
}

/** "123" → "一百二十三", "3.14" → "三点一四". Integers above 99,999,999 are read digit by digit. */
export function zhNumber(digits: string): string {
  const [whole, frac] = digits.split(".");
  const head = whole.length > 8 ? [...whole].map((d) => DIGITS[+d]).join("") : integer(Number(whole));
  return head + (frac ? "点" + [...frac].map((d) => DIGITS[+d]).join("") : "");
}
