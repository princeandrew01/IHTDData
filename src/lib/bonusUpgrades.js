// Upgrades that multiply synergy and milestone amounts, shared by both pages.
// Every source multiplies with the others and the result is rounded once at the end, as the game does.
import { useEffect, useState } from "react";
import mapsData from "../data/maps.json";
import researchData from "../data/research.json";
import powerupsData from "../data/powerups.json";
import techData from "../data/tech.json";
import tournamentData from "../data/tournament.json";
import masteryData from "../data/mastery.json";

const STORAGE_KEY = "bonusUpgrades";

function findById(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id && node.statAmt !== undefined) return node;
  for (const child of Object.values(node)) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

// A levelled upgrade that adds `statAmt` % per level.
function upgrade(key, label, data, id, group, extra = {}) {
  const item = findById(data, id) ?? {};
  return { key, label, group, pct: item.statAmt ?? 0, max: item.maxLevel ?? 0, ...extra };
}

const perks = mapsData.maps.flatMap((map) => map.perks);
function mapPerk(key, map, perkEnum, extra = {}) {
  const perk = perks.find((item) => item.perkEnum === perkEnum);
  return { key, label: perk.name, group: "Map Perks", map, base: perk.baseAmt, pct: perk.statAmt, max: perk.maxLevel, ...extra };
}

export const LEVELS = {
  synergy: [
    upgrade("researchSynergy", "Research: Synergy Bonus", researchData, "synergy_bonus", "Upgrades"),
    upgrade("prestigeSynergy", "Prestige: Synergy Bonus", powerupsData, "synergy_bonus", "Upgrades"),
    upgrade("techSynergy", "Tech: Synergy Bonus", techData, "synergy_bonus", "Upgrades"),
    upgrade("mastery12", "Mastery: Tier I-II Synergy", masteryData, "tier_1_2_synergy", "Upgrades", { indexes: [1, 4] }),
    upgrade("mastery34", "Mastery: Tier III-IV Synergy", masteryData, "tier_3_4_synergy", "Upgrades", { indexes: [5, 8] }),
    { key: "ascSynergy", label: "Ascension: Synergy Bonus", group: "This Hero", pct: 5, max: 5 },
    upgrade("placeSynergy", "Placement spot: Synergy Bonus", mapsData.placementBonuses, "synergy_bonus", "This Hero"),
  ],
  milestone: [
    upgrade("tournMilestone", "Tournament: Milestone Bonus", tournamentData, "milestone_bonus", "Upgrades"),
    upgrade("techMilestone", "Tech: Milestone Bonus", techData, "milestone_bonus", "Upgrades"),
    upgrade("masteryMilestone", "Mastery: Milestone Bonus", masteryData, "milestone_bonus", "Upgrades"),
    { key: "ascMilestone", label: "Ascension: Milestone Bonus", group: "This Hero", pct: 10, max: 5 },
    upgrade("placeMilestone", "Placement spot: Milestone Bonus", mapsData.placementBonuses, "milestone_bonus", "This Hero"),
  ],
};

export const MAPS = {
  synergy: [
    { key: "island", label: "Island Hideout" },
    { key: "snow", label: "Snow Fort" },
    { key: "astral", label: "Astral Battleground (Synergy Day)" },
  ],
  milestone: [
    { key: "desert", label: "Barren Desert" },
    { key: "astral", label: "Astral Battleground (Synergy Day)" },
  ],
};

export const MAP_PERKS = {
  synergy: [
    mapPerk("perk12", "island", 1, { indexes: [1, 4] }),
    mapPerk("perk34", "island", 2, { indexes: [5, 8] }),
    mapPerk("perk56", "snow", 9, { indexes: [9, 12] }),
    mapPerk("perk78", "snow", 10, { indexes: [13, 14] }),
  ],
  milestone: [mapPerk("perkMilestone", "desert", 23)],
};
export const ASTRAL_GROUP = mapPerk("astralSynergyGroup", "astral", 54);

export const PERK_STRENGTH = [
  { key: "perkRunes", label: "Runes: Map Perks", pct: 2, max: 15 },
  { key: "perkMastery", label: "Mastery: Map Perks", pct: 5, max: 5 },
  { key: "perkUltimus", label: "Ultimus: Map Perks", pct: 2, max: 15 },
];

export const CHECKS = {
  synergy: [
    { key: "fontColor19", label: "Challenge: Immortal Boss 2.147b damage (font colour 19)", mult: 1.05, note: "+5%" },
    { key: "fontStyle2", label: "Challenge: Wave 45k with 0 synergies (Airstrike Condensed)", mult: 1.25, note: "+25% tiers I-II", indexes: [1, 4] },
  ],
  milestone: [],
};

export const PERK_CHECKS = [
  { key: "perkWave35k", label: "Challenge: Wave 35k+ on all 7 maps", mult: 1.1, note: "+10%" },
  { key: "perkAllIcons", label: "Challenge: Unlock all leaderboard icons", mult: 1.1, note: "+10%" },
];

// Combat style of the hero who owns the bonus.
export const OWN_STYLES = {
  synergy: [{ key: "synergizer", label: "Synergizer", mult: 1.1 }, { key: "terminator", label: "Terminator", mult: 1.15 }],
  milestone: [{ key: "annihilator", label: "Annihilator", mult: 1.25 }],
};

// Styles that boost everyone, once for each hero using them.
export const GLOBAL_STYLES = {
  synergy: [
    { key: "styleCommander", label: "Commander", mult: 1.04 },
    { key: "styleTycoon", label: "Tycoon", mult: 1.05 },
    { key: "styleMagnate", label: "Business Magnate", mult: 1.08 },
    { key: "styleGrandMaster", label: "Grand Master", mult: 1.1 },
  ],
  milestone: [{ key: "styleGrandMaster", label: "Grand Master", mult: 1.1 }],
};

export const MAX_FIELD_HEROES = 10;

export function useBonusInputs() {
  const [inputs, setInputs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs));
  }, [inputs]);
  return [inputs, setInputs];
}

const levelOf = (inputs, item) => Math.min(Math.max(0, parseInt(inputs[item.key], 10) || 0), item.max);
const inRange = (item, index) => !item.indexes || (index >= item.indexes[0] && index <= item.indexes[1]);

function perkStrength(inputs) {
  const fromLevels = PERK_STRENGTH.reduce((total, item) => total * (1 + (levelOf(inputs, item) * item.pct) / 100), 1);
  return PERK_CHECKS.reduce((total, item) => (inputs[item.key] ? total * item.mult : total), fromLevels);
}

// Same rounding as the game: half goes up.
const roundHalfUp = (value) => (value % 1 < 0.5 ? Math.floor(value) : Math.ceil(value));

export function bonusMultiplier(kind, inputs, index) {
  let total = 1;
  for (const item of LEVELS[kind]) {
    if (inRange(item, index)) total *= 1 + (levelOf(inputs, item) * item.pct) / 100;
  }
  for (const item of CHECKS[kind]) {
    if (inputs[item.key] && inRange(item, index)) total *= item.mult;
  }
  const map = inputs[`${kind}Map`];
  for (const perk of MAP_PERKS[kind]) {
    if (perk.map === map && inputs[`${perk.key}On`] && inRange(perk, index)) {
      total *= 1 + roundHalfUp((perk.base + perk.pct * levelOf(inputs, perk)) * perkStrength(inputs)) / 100;
    }
  }
  if (map === "astral") {
    total *= 1 + 0.03 * perkStrength(inputs) * (1 + (levelOf(inputs, ASTRAL_GROUP) * ASTRAL_GROUP.pct) / 100);
  }
  const own = OWN_STYLES[kind].find((style) => style.key === inputs[`${kind}Style`]);
  if (own) total *= own.mult;
  for (const style of GLOBAL_STYLES[kind]) {
    total *= style.mult ** levelOf(inputs, { key: style.key, max: MAX_FIELD_HEROES });
  }
  return total;
}

export function boostedDescription(description, amount, multiplier) {
  const value = roundHalfUp(Math.abs(amount) * multiplier);
  return description.replace(/\d[\d,]*(\.\d+)?/, value.toLocaleString());
}
