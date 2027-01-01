// Runs lineup searches one after another and reports each result until the page stops it.
import { createSearch } from "./lineupSearch";

// maps: the maps to search. Each worker starts on map "first" and moves on by "step" (the number of workers),
// so that between them they reach every map before doubling up.
// A failure is sent back as { error } so the page can say what went wrong.
self.onmessage = ({ data: { maps, first, step = 1, seeds, ...options } }) => {
  try {
    const searches = maps.map((map) => createSearch({ ...options, map, first, seed: seeds?.[map] }));
    for (let turn = first; ; turn += step) self.postMessage(searches[turn % searches.length].runOnce());
  } catch (error) {
    self.postMessage({ error: `${error?.name ?? "Error"}: ${error?.message ?? error}` });
  }
};
