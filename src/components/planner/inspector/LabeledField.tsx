import type { ReactNode } from "react";
import { Ruler } from "lucide-react";
import { Input } from "@/components/ui/input";

interface MeasureFieldProps {
  label: string;
  value: string;
  onChange: (typed: string) => void;
  /** Enter applies what's typed in all the fields. */
  onEnter?: () => void;
  icon?: ReactNode;
  unit?: string;
  disabled?: boolean;
  className?: string;
}

/** A measure as it's typed, with its icon and unit. Applied by a button or Enter, not on every key. */
export function MeasureField({
  label,
  value,
  onChange,
  onEnter,
  icon = <Ruler className="h-3.5 w-3.5" />,
  unit = "cm",
  disabled,
  className = "",
}: MeasureFieldProps) {
  return (
    <div
      className={`relative flex items-center rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring focus-within:border-primary transition-all ${className}`}
    >
      <span className="pl-2 text-muted-foreground">{icon}</span>
      <Input
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !onEnter) return;
          e.preventDefault();
          onEnter();
          e.currentTarget.blur();
        }}
        className="border-0 focus-visible:ring-0 focus-visible:ring-offset-0 pl-1.5 pr-7 h-8 text-xs w-full bg-transparent disabled:opacity-70"
      />
      <span className="absolute right-2 text-xs font-medium text-muted-foreground select-none">
        {unit}
      </span>
    </div>
  );
}

/** The same with its name above it. */
export function LabeledField(props: MeasureFieldProps) {
  return (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{props.label}</span>
      <MeasureField {...props} />
    </div>
  );
}
