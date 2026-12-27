import type { LucideIcon } from "lucide-react";

export function icon(
  title: string,
  I: LucideIcon,
  action: () => void,
  active = false,
  disabled = false,
) {
  return (
    <button
      title={title}
      aria-label={title}
      className={active ? "active" : ""}
      disabled={disabled}
      onClick={action}
    >
      <I size={18} />
    </button>
  );
}
