// Runs lineup searches one after another and reports each result until the page stops it.
import { createSearch } from "./lineupSearch";

// maps: the maps to search; "first" staggers workers so they don't all start on the same one.
// A failure is sent back as { error } so the page can say what went wrong.
self.onmessage = ({ data: { maps, first, seeds, ...options } }) => {
  try {
    const searches = maps.map((map) => createSearch({ ...options, map, first, seed: seeds?.[map] }));
    for (let turn = first; ; turn += 1) self.postMessage(searches[turn % searches.length].runOnce());
  } catch (error) {
    self.postMessage({ error: `${error?.name ?? "Error"}: ${error?.message ?? error}` });
  }
};
