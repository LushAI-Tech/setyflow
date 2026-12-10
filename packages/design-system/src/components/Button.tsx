import type { ComponentProps, ReactNode } from "react";

export type ButtonVariant = "primary" | "outline";
export type ButtonSize = "sm" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-white text-ink shadow-[0_10px_40px_-10px_rgba(255,255,255,0.6)] hover:scale-[1.03]",
  outline:
    "border border-white/50 text-white hover:border-white hover:bg-white/10",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-10 px-5 text-sm",
  lg: "h-13 px-7 text-base",
};

type StyleProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Stretch to the width of the container. */
  fullWidth?: boolean;
  /** Icon rendered before the label. */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
};

type ButtonAsLink = StyleProps &
  Omit<ComponentProps<"a">, keyof StyleProps> & { href: string };

type ButtonAsButton = StyleProps &
  Omit<ComponentProps<"button">, keyof StyleProps> & { href?: undefined };

export type ButtonProps = ButtonAsLink | ButtonAsButton;

export function buttonClasses({
  variant = "primary",
  size = "sm",
  fullWidth = false,
  className,
}: Pick<StyleProps, "variant" | "size" | "fullWidth" | "className"> = {}) {
  return [base, variants[variant], sizes[size], fullWidth && "w-full", className]
    .filter(Boolean)
    .join(" ");
}

/**
 * Rounded pill button. Renders an `<a>` when `href` is given, otherwise a
 * native `<button>`. Framework-neutral: works in Next.js and Vite alike.
 */
export function Button({
  variant,
  size,
  fullWidth,
  icon,
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = buttonClasses({ variant, size, fullWidth, className });
  const content = (
    <>
      {icon}
      {children}
    </>
  );

  if (rest.href !== undefined) {
    return (
      <a {...(rest as ButtonAsLink)} className={classes}>
        {content}
      </a>
    );
  }

  const { type = "button", ...buttonProps } = rest as ButtonAsButton;
  return (
    <button type={type} {...buttonProps} className={classes}>
      {content}
    </button>
  );
}
