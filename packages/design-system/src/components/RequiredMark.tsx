/**
 * The asterisk after a required field's label. Hidden from screen readers:
 * the field itself says it's required (`required` on an input, or "(required)"
 * in a group's legend).
 */
export function RequiredMark() {
  return (
    <span className="ml-0.5 text-[#ffb39a]" aria-hidden="true">
      *
    </span>
  );
}
