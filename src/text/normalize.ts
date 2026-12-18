// Small rewrites that make Italian notes read naturally aloud.

const YEAR_RANGE = /\b(1\d{3}|20\d{2})\s*[-–]\s*(1\d{3}|20\d{2})\b/g;
const ARROW = /\s*[→⇒]\s*/g;

export function normalizeItalian(text: string): string {
  return text.replace(YEAR_RANGE, "$1, $2").replace(ARROW, ", ");
}
