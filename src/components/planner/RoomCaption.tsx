import type { RoomLayout } from "@/types/planner";

interface RoomCaptionProps {
  room: RoomLayout;
  /** Pixels per centimetre: the text keeps its size on the screen at every zoom. */
  scale: number;
  /** The part of the room the name sits in (an L- or T-shaped hallway's largest rectangle). */
  middle: { x: number; y: number; width: number; height: number };
  name: boolean;
  dimensions: boolean;
  polygon: boolean;
}

/**
 * A room's name and measurements on the home overview, drawn over its furniture. A halo in the page's
 * colour keeps them readable on any floor. What doesn't fit the room at this zoom is left out.
 */
export function RoomCaption({ room, scale, middle, name, dimensions, polygon }: RoomCaptionProps) {
  const px = 1 / scale;
  const wide = room.width * scale;
  const tall = room.length * scale;
  const size = (n: number) => `${Math.round(n)} cm`;
  const measured = dimensions && !polygon && wide >= 130 && tall >= 100;
  const cx = middle.x + middle.width / 2;
  const cy = middle.y + middle.height / 2;
  const fits = (text: string, letter: number) => text.length * letter < middle.width * scale - 8;

  const text = {
    textAnchor: "middle" as const,
    dominantBaseline: "central" as const,
    className: "plan-caption",
    strokeWidth: 3.5 * px,
  };
  // The measuring lines run this far inside the wall.
  const inset = 15 * px;
  const tick = 3.5 * px;
  const [w, l] = [room.width, room.length];
  return (
    <>
      {measured && (
        <>
          <path
            d={`M${inset} ${inset}H${w - inset}M${inset} ${inset}V${l - inset}`}
            className="stroke-foreground/60"
            strokeWidth={px}
            fill="none"
          />
          {[
            [inset, inset],
            [w - inset, inset],
            [inset, l - inset],
          ].map(([x, y]) => (
            <path
              key={`${x}-${y}`}
              d={`M${x - tick} ${y + tick}L${x + tick} ${y - tick}`}
              className="stroke-foreground"
              strokeWidth={1.5 * px}
            />
          ))}
          <text {...text} x={w / 2} y={inset} fontSize={11 * px}>
            {size(w)}
          </text>
          <text
            {...text}
            x={inset}
            y={l / 2}
            fontSize={11 * px}
            transform={`rotate(-90 ${inset} ${l / 2})`}
          >
            {size(l)}
          </text>
        </>
      )}
      {name && fits(room.name, 7.4) && (
        <text {...text} x={cx} y={cy} fontSize={13 * px} fontWeight={600}>
          {room.name}
        </text>
      )}
      {name && polygon && fits(`${size(w)} × ${size(l)}`, 6) && (
        <text {...text} x={cx} y={cy + 16 * px} fontSize={11 * px}>
          {Math.round(w)} × {Math.round(l)} cm
        </text>
      )}
    </>
  );
}
