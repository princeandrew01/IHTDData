// Mission target sizes for a given highest wave.
const f = Math.fround;
const roundHalfUp = (value) => Math.floor(value + 0.5);

function waveMultiplier({ from, per, max }, wave) {
  if (!from || wave < from) return 1;
  return Math.min(f(max), Math.max(1, f(1 + f(f(wave - from) / f(per)))));
}

// A share of the highest wave, shrinking slightly as waves get higher.
function waveShare(share, wave, minWave, dropPer, floor) {
  const used = Math.max(wave, minWave);
  const shrink = Math.max(f(floor), f(1 - f(f(used / dropPer) * f(0.01))));
  return Math.trunc(f(Math.trunc(f(used * f(share))) * shrink));
}

export function dailyTarget(mission, slot, wave) {
  const base = mission.base[slot];
  if (mission.rule === "highestWave") return waveShare(base, wave, 150, 1000, 0.7);
  if (mission.rule === "prestiges") {
    const shrink = Math.max(f(0.66), f(1 - f(f(wave / 1000) * f(0.02))));
    return Math.max(1, roundHalfUp(f(base * shrink)));
  }
  return roundHalfUp(f(base * waveMultiplier(mission, wave)));
}

// For the hero level mission this returns the number to multiply the highest hero level by.
export function weeklyTarget(tier, wave) {
  if (tier.rule === "mapWave") return waveShare(tier.base, wave, 500, 2000, 0.9);
  const data = tier.below7500 && wave < 7500 ? tier.below7500 : tier;
  const value = f(data.base * waveMultiplier(data, wave));
  return tier.rule === "heroLevel" ? Math.round(value * 100) / 100 : roundHalfUp(value);
}
