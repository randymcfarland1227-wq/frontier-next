"use client";

import { useMemo } from "react";
import { usePriorityPins } from "../../lib/priorityPins";
import { useSiteLists } from "../../lib/siteLists";
import { makeShipCover, projectListPins, type ShipCover } from "../../lib/shipCover";

/** Is a Ship Items member already in one of Randy's own lists (lib/shipCover.ts)? Every site's titles come from the live pools. */
export function useShipCover(): ShipCover {
  const { lanes } = usePriorityPins();
  const { snapshots } = useSiteLists();
  const held = [...projectListPins()].sort().join("|");
  return useMemo(() => makeShipCover(lanes, snapshots, new Set(held ? held.split("|") : [])), [lanes, snapshots, held]);
}
