// Runs lineup searches one after another and reports each result until the page stops it.
import { createSearch } from "./lineupSearch";

// maps: the maps to search; "first" staggers workers so they don't all start on the same one.
self.onmessage = ({ data: { maps, first, ...options } }) => {
  const searches = maps.map((map) => createSearch({ ...options, map }));
  for (let turn = first; ; turn += 1) self.postMessage(searches[turn % searches.length].runOnce());
};
