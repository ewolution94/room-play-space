import { useState } from "react";
import { OPENING_GEOMETRY, defaultOpeningWidth } from "@/lib/openings";
import type { ItemLayer, ItemShape, Opening, OpeningKind } from "@/types/planner";

/** What's typed into the sidebar's two forms: a custom item, and a new door or window. */
export function useNewThings() {
  const [nName, setNName] = useState("");
  const [nW, setNW] = useState(80);
  const [nL, setNL] = useState(40);
  const [nColor, setNColor] = useState("#5cbdb9");
  const [nLayer, setNLayer] = useState<ItemLayer>("main");
  const [nShape, setNShape] = useState<ItemShape>("rect");

  const [oKind, setOKind] = useState<OpeningKind>("door");
  // Terrace doors only.
  const [oLeaves, setOLeaves] = useState<1 | 2>(1);
  const [oWall, setOWall] = useState<Opening["wall"]>("top");
  const [oPos, setOPos] = useState(50);
  const [oWidth, setOWidth] = useState(defaultOpeningWidth("door"));
  // Roof windows only.
  const [oSlopeLength, setOSlopeLength] = useState(OPENING_GEOMETRY["roof-window"].height);

  return {
    nName,
    setNName,
    nW,
    setNW,
    nL,
    setNL,
    nColor,
    setNColor,
    nLayer,
    setNLayer,
    nShape,
    setNShape,
    oKind,
    setOKind,
    oLeaves,
    setOLeaves,
    oWall,
    setOWall,
    oPos,
    setOPos,
    oWidth,
    setOWidth,
    oSlopeLength,
    setOSlopeLength,
  };
}
