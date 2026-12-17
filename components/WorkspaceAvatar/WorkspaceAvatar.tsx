import styles from "./WorkspaceAvatar.module.css";

/** "Northwind Home" -> "NH", "acme" -> "AC". */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** A calm colour picked from the name, so each workspace keeps its own. */
const PALETTE = ["#2f7d63", "#3b6ea8", "#8a5cb8", "#b5603b", "#a8853a", "#38828c", "#b0466a", "#5a6f3a"];
function colourOf(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Square avatar for a workspace: two initials on its own colour. */
export function WorkspaceAvatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      className={styles.avatar}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: colourOf(name) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
