import { num, type ProceduralGenerator, type ProceduralPart } from "@/lib/procedural/parts";

/** Simple shapes for pets, garden and kids. */

/** Wall-mounted pull-up bar: two small brackets and a horizontal bar
 * between them. */
export const wallBarShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const bracketW = Math.max(1, w * 0.12);
  const barDiam = Math.max(1, Math.min(h, l) * 0.5);

  const parts: ProceduralPart[] = [];
  for (const sx of [-1, 1]) {
    parts.push({
      shape: "box",
      x: sx * (w / 2 - bracketW / 2),
      y: h / 2,
      z: 0,
      sx: bracketW,
      sy: h,
      sz: l,
      colorOffset: -0.2,
    });
  }
  parts.push({
    shape: "box",
    x: 0,
    y: h * 0.85,
    z: 0,
    sx: Math.max(1, w - bracketW * 2),
    sy: barDiam,
    sz: barDiam,
  });
  return parts;
};

/** Cat tree: a base platform, one carpeted vertical post, and one or more
 * perch platforms at different heights (count via `perches`). */
export const catTreeShape: ProceduralGenerator = (dims, params) => {
  const { w, h, l } = dims;
  const baseH = Math.max(1, h * 0.08);
  const postDiam = Math.max(1, Math.min(w, l) * 0.35);
  const perchCount = Math.max(1, Math.round(num(params, "perches", 2)));

  const parts: ProceduralPart[] = [
    { shape: "cylinder", x: 0, y: baseH / 2, z: 0, sx: w, sy: baseH, sz: l, colorOffset: -0.1 },
    {
      shape: "cylinder",
      x: 0,
      y: baseH + (h - baseH) / 2,
      z: 0,
      sx: postDiam,
      sy: h - baseH,
      sz: postDiam,
      colorOffset: 0.05,
    },
  ];
  for (let i = 1; i <= perchCount; i++) {
    const frac = Math.min(0.95, i / (perchCount + 1) + 0.15);
    const y = h * frac;
    const perchDiam = w * (0.6 + i * 0.1);
    parts.push({
      shape: "cylinder",
      x: (i % 2 === 0 ? 1 : -1) * w * 0.1,
      y,
      z: 0,
      sx: perchDiam,
      sy: baseH * 0.6,
      sz: perchDiam,
      colorOffset: -0.05,
    });
  }
  return parts;
};

/** Open wire pet crate: a solid base tray, four corner posts, and a top
 * frame outline -- open sides implied by leaving them absent, same
 * philosophy as `railGate`. */
export const crateShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const trayH = Math.max(1, h * 0.08);
  const postDiam = Math.max(1, Math.min(w, l) * 0.04);
  const frameT = Math.max(0.5, postDiam * 0.7);

  const parts: ProceduralPart[] = [
    { shape: "box", x: 0, y: trayH / 2, z: 0, sx: w, sy: trayH, sz: l, colorOffset: -0.15 },
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        shape: "cylinder",
        x: sx * (w / 2 - postDiam / 2),
        y: h / 2,
        z: sz * (l / 2 - postDiam / 2),
        sx: postDiam,
        sy: h,
        sz: postDiam,
        colorOffset: -0.1,
      });
    }
  }
  for (const sz of [-1, 1]) {
    parts.push({
      shape: "box",
      x: 0,
      y: h - frameT / 2,
      z: sz * (l / 2 - postDiam / 2),
      sx: w,
      sy: frameT,
      sz: frameT,
      colorOffset: 0.1,
    });
  }
  for (const sx of [-1, 1]) {
    parts.push({
      shape: "box",
      x: sx * (w / 2 - postDiam / 2),
      y: h - frameT / 2,
      z: 0,
      sx: postDiam,
      sy: frameT,
      sz: l,
      colorOffset: 0.1,
    });
  }
  return parts;
};

/** A flat floor mat with two shallow bowls -- pet food/water station. */
export const bowlStation: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const matH = Math.max(0.5, h * 0.15);
  const bowlH = Math.max(1, h - matH);
  const bowlDiam = Math.min(w, l) * 0.35;

  const parts: ProceduralPart[] = [
    { shape: "box", x: 0, y: matH / 2, z: 0, sx: w, sy: matH, sz: l, colorOffset: -0.05 },
  ];
  for (const sx of [-1, 1]) {
    parts.push({
      shape: "cylinder",
      x: sx * w * 0.22,
      y: matH + bowlH / 2,
      z: 0,
      sx: bowlDiam,
      sy: bowlH,
      sz: bowlDiam,
      colorOffset: sx > 0 ? 0.15 : -0.15,
    });
  }
  return parts;
};

/** Round fire pit: an outer rim, a darker recessed inner bowl (like
 * `tubShape`'s basin trick), and a small flame cone. */
export const firePitShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const wallThickness = Math.min(w, l) * 0.15;
  const flameH = h * 0.6;

  return [
    { shape: "cylinder", x: 0, y: h / 2, z: 0, sx: w, sy: h, sz: l, colorOffset: -0.1 },
    {
      shape: "cylinder",
      x: 0,
      y: h * 0.55 + (h * 0.45) / 2,
      z: 0,
      sx: Math.max(1, w - wallThickness * 2),
      sy: h * 0.45,
      sz: Math.max(1, l - wallThickness * 2),
      colorOffset: -0.3,
    },
    {
      shape: "cone",
      x: 0,
      y: h + flameH / 2,
      z: 0,
      sx: w * 0.3,
      sy: flameH,
      sz: l * 0.3,
      colorOffset: 0.4,
    },
  ];
};

/** Hammock: two end uprights (each with a small crossbar accent) and a
 * shallow bed slung between them at mid-height. */
export const hammockShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const postDiam = Math.max(1, Math.min(w, h) * 0.08);
  const bedH = h * 0.4;

  const parts: ProceduralPart[] = [];
  for (const sz of [-1, 1]) {
    parts.push({
      shape: "cylinder",
      x: 0,
      y: h / 2,
      z: sz * (l / 2 - postDiam / 2),
      sx: postDiam,
      sy: h,
      sz: postDiam,
      colorOffset: -0.15,
    });
    parts.push({
      shape: "box",
      x: 0,
      y: h * 0.92,
      z: sz * (l / 2 - postDiam / 2),
      sx: w * 0.5,
      sy: postDiam * 0.6,
      sz: postDiam,
      colorOffset: -0.05,
    });
  }
  parts.push({
    shape: "box",
    x: 0,
    y: bedH,
    z: 0,
    sx: w,
    sy: Math.max(1, h * 0.08),
    sz: l * 0.7,
    colorOffset: 0.1,
  });
  return parts;
};

/** Crib: a mattress slab, four tall corner posts, and vertical slatted
 * side rails (like `railGate`'s spindle technique). Spindle count via
 * `spindleCount`. */
export const cribShape: ProceduralGenerator = (dims, params) => {
  const { w, h, l } = dims;
  const mattressH = Math.max(1, h * 0.15);
  const postDiam = Math.max(1, Math.min(w, l) * 0.06);
  const spindleCount = Math.max(2, Math.round(num(params, "spindleCount", 6)));
  const spindleDiam = Math.max(0.5, postDiam * 0.35);

  const parts: ProceduralPart[] = [
    {
      shape: "box",
      x: 0,
      y: Math.min(h * 0.95, mattressH * 1.5),
      z: 0,
      sx: w * 0.94,
      sy: mattressH,
      sz: l * 0.94,
      colorOffset: 0.1,
    },
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        shape: "cylinder",
        x: sx * (w / 2 - postDiam / 2),
        y: h / 2,
        z: sz * (l / 2 - postDiam / 2),
        sx: postDiam,
        sy: h,
        sz: postDiam,
        colorOffset: -0.1,
      });
    }
  }
  for (const sz of [-1, 1]) {
    for (let i = 1; i <= spindleCount; i++) {
      const frac = i / (spindleCount + 1);
      parts.push({
        shape: "cylinder",
        x: (frac - 0.5) * Math.max(1, w - postDiam * 2),
        y: h * 0.6,
        z: sz * (l / 2 - postDiam / 2),
        sx: spindleDiam,
        sy: h * 0.8,
        sz: spindleDiam,
        colorOffset: -0.05,
      });
    }
  }
  return parts;
};

/** High chair: a seat box with a backrest panel on four tall thin legs,
 * plus a small forward tray. */
export const highChairShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const seatH = h * 0.55;
  const seatT = Math.max(1, h * 0.08);
  const legDiam = Math.max(1, Math.min(w, l) * 0.08);
  const backH = Math.max(1, h - seatH);

  const parts: ProceduralPart[] = [
    { shape: "box", x: 0, y: seatH, z: 0, sx: w * 0.85, sy: seatT, sz: l * 0.85 },
    {
      shape: "box",
      x: 0,
      y: seatH + backH / 2,
      z: -l * 0.38,
      sx: w * 0.8,
      sy: backH,
      sz: Math.max(1, l * 0.1),
      colorOffset: -0.05,
    },
    {
      shape: "box",
      x: 0,
      y: seatH + seatT,
      z: l * 0.3,
      sx: w * 0.75,
      sy: Math.max(1, h * 0.03),
      sz: l * 0.25,
      colorOffset: 0.15,
    },
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        shape: "cylinder",
        x: sx * (w / 2 - legDiam),
        y: seatH / 2,
        z: sz * (l / 2 - legDiam),
        sx: legDiam,
        sy: seatH,
        sz: legDiam,
        colorOffset: -0.15,
      });
    }
  }
  return parts;
};

/** Bean bag chair: a large squashed sphere body with a smaller fold
 * accent near the top. */
export const beanBagShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  return [
    { shape: "sphere", x: 0, y: h * 0.42, z: 0, sx: w, sy: h * 0.85, sz: l },
    {
      shape: "sphere",
      x: 0,
      y: h * 0.72,
      z: 0,
      sx: w * 0.5,
      sy: h * 0.35,
      sz: l * 0.5,
      colorOffset: -0.08,
    },
  ];
};

/** Low padded base with a thick cushion slab on top -- futon/daybed
 * silhouette. */
export const paddedBaseShape: ProceduralGenerator = (dims) => {
  const { w, h, l } = dims;
  const baseH = h * 0.35;
  const cushionH = Math.max(1, h - baseH);

  return [
    {
      shape: "box",
      x: 0,
      y: baseH / 2,
      z: 0,
      sx: w * 0.96,
      sy: baseH,
      sz: l * 0.96,
      colorOffset: -0.15,
    },
    {
      shape: "box",
      x: 0,
      y: baseH + cushionH / 2,
      z: 0,
      sx: w,
      sy: cushionH,
      sz: l,
      colorOffset: 0.12,
    },
  ];
};
