/** Shared look of text inputs, text areas and selects. */
export function fieldClasses({ invalid = false, extra = "" }: { invalid?: boolean; extra?: string } = {}) {
  return [
    "w-full rounded-2xl border bg-white/10 px-4 text-base text-white placeholder:text-white/40 backdrop-blur-md transition outline-none",
    "focus:border-white/70 focus:bg-white/15 focus:ring-4 focus:ring-white/10",
    "disabled:opacity-50",
    invalid ? "border-ember" : "border-white/20 hover:border-white/40",
    extra,
  ].join(" ");
}

export const labelClasses = "text-sm font-medium text-white/90";

export function messageClasses(isError: boolean) {
  return ["text-sm", isError ? "text-[#ffb39a]" : "text-white/60"].join(" ");
}
