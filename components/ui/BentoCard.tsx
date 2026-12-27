import type { CSSProperties, ReactNode } from "react";

export function BentoCard({
  children,
  variant = "solid",
  cyan = false,
  className = "",
  style,
  as: Tag = "section",
}: {
  children: ReactNode;
  variant?: "solid" | "dashed" | "dotted";
  cyan?: boolean;
  className?: string;
  style?: CSSProperties;
  as?: "section" | "article" | "div";
}) {
  const variantClass =
    variant === "dashed" ? " bento-card--dashed" : variant === "dotted" ? " bento-card--dotted" : "";
  return (
    <Tag
      className={`bento-card${variantClass}${cyan ? " bento-card--cyan" : ""} ${className}`.trim()}
      style={style}
    >
      {children}
    </Tag>
  );
}
