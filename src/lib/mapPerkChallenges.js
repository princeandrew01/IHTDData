import { useState } from "react";

// The two challenges that each raise every map perk by 10%. Saved with the same keys as the All Maps page.
export function useMapPerkChallenges() {
  const [wave35k, setWave35k] = useState(() => localStorage.getItem("mapPerkWave35k") === "true");
  const [allIcons, setAllIcons] = useState(() => localStorage.getItem("mapPerkAllIcons") === "true");
  const toggle = (set, key) => (value) => { set(value); localStorage.setItem(key, String(value)); };
  const options = [
    { key: "wave35k", label: "Wave 35k+ on all 7 Maps", checked: wave35k, set: toggle(setWave35k, "mapPerkWave35k") },
    { key: "allIcons", label: "All Leaderboard Icons", checked: allIcons, set: toggle(setAllIcons, "mapPerkAllIcons") },
  ];
  return {
    options,
    multiplier: (wave35k ? 1.1 : 1) * (allIcons ? 1.1 : 1),
    setAll: (value) => options.forEach((option) => option.set(value)),
  };
}
