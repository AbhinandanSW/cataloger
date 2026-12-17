import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/common/cn";

type Tone = "default" | "muted" | "faint" | "accent" | "ok" | "warn" | "bad";
type Size = "2xs" | "xs" | "sm" | "base" | "lg";

const TONES: Record<Tone, string> = {
  default: "text-ink",
  muted: "text-muted",
  faint: "text-faint",
  accent: "text-accent",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
};

const SIZES: Record<Size, string> = {
  "2xs": "text-2xs",
  xs: "text-xs",
  sm: "text-sm",
  base: "text-base",
  lg: "text-lg",
};

type TextProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  tone?: Tone;
  size?: Size;
  weight?: "normal" | "medium" | "semibold";
};

/** Body text. Renders a <p> unless `as` says otherwise. */
export function Text({ as: Tag = "p", tone = "default", size = "base", weight = "normal", className, ...rest }: TextProps) {
  const weights = { normal: "font-normal", medium: "font-medium", semibold: "font-semibold" };
  return <Tag className={cn(TONES[tone], SIZES[size], weights[weight], className)} {...rest} />;
}

const HEADING_SIZES = {
  page: "text-[26px]",
  section: "text-xl",
  card: "text-base",
  label: "text-sm",
};

type HeadingProps = HTMLAttributes<HTMLHeadingElement> & {
  level?: 1 | 2 | 3 | 4;
  /** Visual size, independent of the outline level. */
  size?: keyof typeof HEADING_SIZES;
};

export function Heading({ level = 2, size = "section", className, ...rest }: HeadingProps) {
  const Tag = `h${level}` as const;
  return <Tag className={cn(HEADING_SIZES[size], className)} {...rest} />;
}

/** Uppercase small label above a group of fields or stats. */
export function Eyebrow({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("text-2xs font-semibold uppercase tracking-wider text-faint", className)} {...rest} />;
}
