// The valley in three named places, so the HUD can tell a player where they are standing without a
// map. Pure geography: the names are the game's own, cut along the chasm the world generator makes.

import { CHASM_CENTER_X } from './worldgen.js';

export const ZONES = Object.freeze([
  {
    id: 'shelf',
    name: 'Lantern Shelf',
    note: 'the home bank: forge, tower ruin, cave mouths',
    from: -Infinity,
    to: CHASM_CENTER_X - 5,
  },
  {
    id: 'rift',
    name: 'The Rift',
    note: 'the chasm: everything here must reach an anchor',
    from: CHASM_CENTER_X - 5,
    to: CHASM_CENTER_X + 5,
  },
  {
    id: 'reach',
    name: 'Beacon Reach',
    note: 'the far plateau: the beacon and the deep seam',
    from: CHASM_CENTER_X + 5,
    to: Infinity,
  },
]);

/** The zone a world X falls in. */
export function zoneAt(x) {
  return ZONES.find((zone) => x >= zone.from && x < zone.to) ?? ZONES[ZONES.length - 1];
}
