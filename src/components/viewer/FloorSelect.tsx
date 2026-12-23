import { floorDisplayName } from "@/lib/floors";
import type { Floor, Lang } from "@/types/planner";

/** Which floor of a home a viewer shows; nothing while there's only one. */
export function FloorSelect({
  lang,
  floors,
  value,
  onChange,
}: {
  lang: Lang;
  floors: Floor[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (floors.length < 2) return null;
  return (
    <select
      aria-label={lang === "de" ? "Etage" : "Floor"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 max-w-full rounded-full border border-border/60 bg-background/90 px-4 text-base font-medium shadow-md"
    >
      {floors.map((f, i) => (
        <option key={f.id} value={f.id}>
          {floorDisplayName(f, i, lang)}
        </option>
      ))}
    </select>
  );
}
