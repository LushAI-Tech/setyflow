import type { ComponentProps, JSX } from "react";

export type StorePlatform = "ios" | "android";

const stores: Record<
  StorePlatform,
  { eyebrow: string; name: string; Icon: () => JSX.Element }
> = {
  ios: { eyebrow: "Download on the", name: "App Store", Icon: AppleIcon },
  android: { eyebrow: "Get it on", name: "Google Play", Icon: GooglePlayIcon },
};

export type StoreBadgeProps = {
  platform: StorePlatform;
  /** Store URL. Leave empty until the app is published. */
  href?: string;
  className?: string;
} & Omit<ComponentProps<"a">, "href" | "className" | "children">;

/**
 * App store download badge. Without `href` it renders as a placeholder
 * anchor (no navigation) so the link can be dropped in later.
 */
export function StoreBadge({ platform, href, className, ...rest }: StoreBadgeProps) {
  const { eyebrow, name, Icon } = stores[platform];

  return (
    <a
      href={href}
      aria-label={`${eyebrow} ${name}`}
      aria-disabled={href ? undefined : true}
      className={[
        "inline-flex h-14 items-center gap-3 rounded-2xl border border-white/25 bg-black/35 pr-5 pl-4 text-white backdrop-blur-md transition hover:border-white/60 hover:bg-black/50",
        href ? "" : "cursor-default",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      <Icon />
      <span className="flex flex-col leading-none">
        <span className="text-[10px] tracking-wide text-white/75 uppercase">
          {eyebrow}
        </span>
        <span className="mt-1 text-lg font-semibold tracking-tight">{name}</span>
      </span>
    </a>
  );
}

function AppleIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

function GooglePlayIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <path d="M3.6 2.2 13.5 12l-9.9 9.8a1.6 1.6 0 0 1-.6-1.3V3.5c0-.5.2-1 .6-1.3Z" fill="#00d7fe" />
      <path d="M3.6 2.2c.5-.3 1.1-.3 1.7 0l11.5 6.5-3.3 3.3L3.6 2.2Z" fill="#00f076" />
      <path d="M3.6 21.8 13.5 12l3.3 3.3-11.5 6.5c-.6.3-1.2.3-1.7 0Z" fill="#ff3a44" />
      <path d="m16.8 8.7 3.4 1.9c1.1.6 1.1 2.2 0 2.8l-3.4 1.9-3.3-3.3 3.3-3.3Z" fill="#ffd500" />
    </svg>
  );
}
