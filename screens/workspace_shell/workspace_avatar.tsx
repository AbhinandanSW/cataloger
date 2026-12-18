/** "Northwind Home" → "NH", "acme" → "AC". */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** A calm colour picked from the name, so each workspace keeps its own. */
const PALETTE = ["#2f7d63", "#3b6ea8", "#8a5cb8", "#b5603b", "#a8853a", "#38828c", "#b0466a", "#5a6f3a"];

function colour_of(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

/** A square avatar for a workspace: two initials on its own colour. */
export function WorkspaceAvatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-[9px] font-semibold tracking-[0.02em] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: colour_of(name) }}
    >
      {initials(name)}
    </span>
  );
}
