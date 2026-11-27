import { Icon, type IconName } from "./Icon";

export type PillTone = "purple" | "pink" | "green" | "amber" | "blue" | "gray" | "red" | "dark-red" | "gold";

const TONE_CLASSES: Record<PillTone, string> = {
  purple: "bg-primary-bg text-primary",
  pink: "bg-accent-bg text-text-secondary",
  green: "bg-success-bg text-success",
  amber: "bg-warning-bg text-warning-text",
  blue: "bg-info-bg text-info",
  gray: "bg-gray-pill-bg text-text-secondary",
  red: "bg-error-bg text-error",
  "dark-red": "bg-danger-strong text-on-ink",
  gold: "bg-gold-bg text-primary",
};

export function StatusPill({ label, tone = "purple", icon }: { label: string; tone?: PillTone; icon?: IconName }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {icon && <Icon name={icon} size={12} strokeWidth={2.5} />}
      {label}
    </span>
  );
}
