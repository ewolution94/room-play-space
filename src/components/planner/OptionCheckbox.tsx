import type { ReactNode } from "react";

/** One line of a floating options panel: a checkbox and its words. */
export function OptionCheckbox({
  checked,
  onChange,
  disabled,
  className = "",
  children,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`flex items-center gap-2 cursor-pointer font-medium ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 cursor-pointer rounded accent-primary text-primary focus:ring-primary"
      />
      {children}
    </label>
  );
}
