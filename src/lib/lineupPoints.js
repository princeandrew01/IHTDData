// Suggests how each hero in a lineup should spend its attribute and ascension points. What is being searched for
// comes first; whatever can't improve it goes to damage.

import heroAttributes from "../data/hero_attributes.json";
import ascensionUpgrades from "../data/ascension_upgrades.json";

export const ATTRIBUTES = ["personal", "global"].flatMap((scope) => heroAttributes[scope]
  .map((item) => ({ ...item, key: `attribute:${scope}:${item.id}`, scope })));
export const ASCENSIONS = ascensionUpgrades.map((item) => ({ ...item, key: `ascension:${item.id}` }));

const byKey = Object.fromEntries(ATTRIBUTES.map((item) => [item.key, item]));
const UNLIMITED = 999999;
const DAMAGE = "attribute:personal:damage";
const DAMAGE_ALL = "attribute:global:damage2";
// The attributes without a practical limit that each search wants, the hero's own first.
const GOAL_UNLIMITED = {
  exp: ["attribute:global:progressiveRankExp"],
  gold: ["attribute:personal:killGold", "attribute:global:killGold2"],
};
// The capped attributes each search gains from. Those for another kind of reward are left alone.
export const GOAL_CAPPED = {
  exp: ["rankExp", "superExpChance", "superExpAmt", "bossExp"],
  gold: ["superGoldChance", "superGoldAmt", "ultraGoldChance", "ultraGoldAmt", "bossGold"],
  damage: [],
  skillPower: [],
  waveEnergy: ["energyIncome", "superEnergyChance", "superEnergyAmt"],
  mageEnergy: ["energyIncome", "superEnergyChance", "superEnergyAmt", "powerMageEnergy"],
};
// Damage and skill upgrades, worth having on any hero.
const COMBAT = ["attSpeed", "critChance", "critDmg", "superCritChance", "superCritDmg", "ultraCritChance", "ultraCritDmg", "range", "skillCd", "skillPower", "skillPower2"];
// The ones that only raise the hero's own hits, so are no use on a hero that isn't attacking.
const OWN_HITS = ["attSpeed", "critChance", "critDmg", "superCritChance", "superCritDmg", "ultraCritChance", "ultraCritDmg"];
export const isUseful = (item, goal) => GOAL_CAPPED[goal].includes(item.id) || COMBAT.includes(item.id);
// Ultra boss and training extras the calculator doesn't score: left as the hero has them.
export const KEPT = ["attribute:personal:ultraBossDmg", "attribute:personal:goblinHoarderGold", "attribute:personal:trainingDummyExp"];
// Ascension level counts tried for one purchase, so that bonuses that only show in steps are still found.
const BLOCKS = [1, 2, 5, 12, 30];

// Each level past the halfway and four fifths marks costs more.
const levelCost = (item, level) => {
  let cost = item.baseCost * level;
  if (item.maxLevel >= UNLIMITED) return cost;
  if (level >= Math.round(item.maxLevel * 0.5)) cost = Math.floor(cost * 1.25);
  if (level >= Math.round(item.maxLevel * 0.8)) cost = Math.floor(cost * 1.5);
  return cost;
};
const attributeCost = (item, levels) => {
  if (item.maxLevel >= UNLIMITED) return item.baseCost * levels * (levels + 1) / 2;
  let total = 0;
  for (let level = 1; level <= levels; level += 1) total += levelCost(item, level);
  return total;
};
// Buying level L of an ascension upgrade costs baseCost × (1 + floor(L / 5)).
const ascensionCost = (item, from, to) => {
  let total = 0;
  for (let level = from + 1; level <= to; level += 1) total += item.baseCost * (1 + Math.floor(level / 5));
  return total;
};
const affordable = (item, points, cap) => {
  if (item.maxLevel >= UNLIMITED) return Math.min(cap, Math.floor((Math.sqrt(1 + (8 * points) / item.baseCost) - 1) / 2));
  let level = 0;
  let left = points;
  while (level < cap && left >= levelCost(item, level + 1)) {
    level += 1;
    left -= levelCost(item, level);
  }
  return level;
};
// The highest level an attribute can be bought to: a level needs 20 ranks each (at least 50, at most 5,000), and
// past 250 one ascension for every further 50 levels of Progressive Rank Exp.
const capFor = (item, points) => {
  if (points.highestRank < item.rankReq) return 0;
  if (item.key !== "attribute:global:progressiveRankExp") return item.maxLevel;
  const byRank = points.highestRank >= 5000 ? Infinity : Math.floor(points.highestRank / 20);
  return Math.min(byRank, 250 + 50 * points.ascensionLevel);
};

// The share from 0 to 1 that does best, found in ever finer steps.
function bestShare(start, value, better) {
  let best = start;
  let top = value(start);
  for (const step of [0.25, 0.1, 0.05]) {
    for (const share of [best - step, best + step]) {
      if (share < 0 || share > 1) continue;
      const found = value(share);
      if (better(found, top)) {
        best = share;
        top = found;
      }
    }
  }
  return best;
}

export const pointsBudget = (points) => ({
  attributes: points.unspent + ATTRIBUTES.reduce((sum, item) => sum + attributeCost(item, points.levels[item.key] ?? 0), 0),
  ascension: (points.ascensionLevel * (points.ascensionLevel + 1)) / 2,
});

// One hero's attribute levels. wanted(key): whether the search gains from it. goalShare: how much of what is left
// after the capped upgrades goes to the search's unlimited ones. split: the hero's own share against the all
// heroes one, for each pair.
function attributeLevels(points, goal, { wanted, skipped = () => false, goalShare, goalSplit, damageSplit }) {
  const levels = {};
  let left = pointsBudget(points).attributes;
  const buy = (key, count) => {
    const item = byKey[key];
    const level = affordable(item, left, Math.min(count, capFor(item, points)));
    if (level > 0) levels[key] = level;
    left -= attributeCost(item, level);
  };
  for (const key of KEPT) if (!skipped(byKey[key])) buy(key, points.levels[key] ?? 0);
  // Capped upgrades cost little, so the useful ones are bought first, those the search wants before the rest.
  const capped = ATTRIBUTES.filter((item) => item.maxLevel < UNLIMITED && !KEPT.includes(item.key) && !skipped(item));
  for (const item of [...capped.filter((item) => wanted(item.key)), ...capped.filter((item) => !wanted(item.key) && isUseful(item, goal))]) buy(item.key, item.maxLevel);

  const [own, all] = GOAL_UNLIMITED[goal] ?? [];
  if (own && !all) buy(own, UNLIMITED);
  else if (own) {
    const pool = left * goalShare;
    const before = left;
    left = pool * goalSplit;
    buy(own, UNLIMITED);
    const spare = left;
    left = pool * (1 - goalSplit) + spare;
    buy(all, UNLIMITED);
    left += before - pool;
  }
  const pool = left;
  left = pool * damageSplit;
  buy(DAMAGE, UNLIMITED);
  left += pool * (1 - damageSplit);
  buy(DAMAGE_ALL, UNLIMITED);
  return levels;
}

const DEFAULTS = { wanted: () => false, goalShare: 0.5, goalSplit: 0, damageSplit: 0.5 };
// A good build before the lineup is known, for the search to compare heroes with.
export const standardAttributes = (points, goal, goalShare = DEFAULTS.goalShare) =>
  attributeLevels(points, goal, { ...DEFAULTS, goalShare, damageSplit: goal === "damage" ? 0 : 0.5 });

// The same for ascension points, so that heroes aren't judged by how theirs happen to be spent today: the
// bonuses every lineup wants, then what the search is after.
const STANDARD_ASCENSION = {
  exp: ["killExpPct"],
  gold: ["killGoldProgressive", "killGoldMultiplicative"],
  damage: ["dmgMultiplicative", "dmgProgressive"],
  skillPower: [],
  waveEnergy: ["energyIncomePct", "dmgProgressive"],
  mageEnergy: ["energyIncomePct", "dmgProgressive"],
};
export function standardAscension(points, goal) {
  const levels = {};
  let left = pointsBudget(points).ascension;
  for (const id of ["synergyHeroesRequired", "milestoneBonus", "synergyBonus", ...STANDARD_ASCENSION[goal]]) {
    const item = ASCENSIONS.find((entry) => entry.id === id);
    let level = 0;
    while (level < item.maxLevel && ascensionCost(item, level, level + 1) <= left) {
      left -= ascensionCost(item, level, level + 1);
      level += 1;
    }
    if (level) levels[item.key] = level;
  }
  return levels;
}

// heroIds: the lineup's heroes, the attacker included. score(heroLevels) returns [the figure searched for, the
// attacker's damage]. Returns the suggested levels for every hero with points.
export function suggestPoints({ goal, heroIds, attackerId, points, heroLevels, score, goalShare = DEFAULTS.goalShare }) {
  const levels = Object.fromEntries(heroIds.map((id) => [id, { ...heroLevels[id] }]));
  const mastery = (id) => (levels[id]["mastery:level"] === undefined ? {} : { "mastery:level": levels[id]["mastery:level"] });
  const better = (a, b) => a[0] > b[0] + 1e-9 || (a[0] > b[0] - 1e-9 && a[1] > b[1] + 1e-9);
  // Other heroes' own stats don't reach the attacker, so they are done first.
  const order = [...heroIds.filter((id) => id !== attackerId), ...(heroIds.includes(attackerId) ? [attackerId] : [])].filter((id) => points[id]);

  // The capped attributes cost a small part of anyone's points; only a hero short of them needs to know which
  // ones the search gains from.
  const cappedCost = ATTRIBUTES.filter((item) => item.maxLevel < UNLIMITED).reduce((sum, item) => sum + attributeCost(item, item.maxLevel), 0);
  {
    for (const id of order) {
      const held = points[id];
      const ascension = Object.fromEntries(Object.entries(levels[id]).filter(([key]) => key.startsWith("ascension:")));
      const trial = (next) => score({ ...levels, [id]: next });
      const [own, all] = GOAL_UNLIMITED[goal] ?? [];

      // Which attributes the search gains from on this hero.
      const base = trial({ ...ascension, ...mastery(id) });
      const wantedKeys = new Set(pointsBudget(held).attributes > cappedCost * 2 ? [] : ATTRIBUTES.filter((item) => item.maxLevel < UNLIMITED
        && trial({ ...ascension, ...mastery(id), [item.key]: item.maxLevel })[0] > base[0] + 1e-9).map((item) => item.key));
      // A hero's own hits and rewards don't reach the attacker, so the others skip those upgrades unless a test
      // shows a gain from one.
      const gains = (item) => {
        const tried = trial({ ...ascension, ...mastery(id), [item.key]: item.maxLevel });
        return tried[0] > base[0] + 1e-9 || tried[1] > base[1] + 1e-9;
      };
      const skipped = new Set(id === attackerId ? [] : ATTRIBUTES.filter((item) => item.scope === "personal" && item.maxLevel < UNLIMITED
        && (GOAL_CAPPED[goal].includes(item.id) || OWN_HITS.includes(item.id) || KEPT.includes(item.key)) && !gains(item)).map((item) => item.key));
      const build = (goalSplit, damageSplit) => ({
        ...ascension, ...mastery(id),
        ...attributeLevels(held, goal, { wanted: (key) => wantedKeys.has(key), skipped: (item) => skipped.has(item.key), goalShare, goalSplit, damageSplit }),
      });
      // The attacker's split between its own stats and everyone's is tried out. Other heroes put their spare damage
      // points into the all heroes one, since their own damage never reaches the attacker.
      const attacking = id === attackerId;
      let goalSplit = 0;
      let damageSplit = goal === "damage" || !attacking ? 0 : 0.5;
      if (attacking && own && all) goalSplit = bestShare(0.5, (share) => trial(build(share, damageSplit)), better);
      if (attacking) damageSplit = bestShare(0.5, (share) => trial(build(goalSplit, share)), better);
      levels[id] = build(goalSplit, damageSplit);
      const chosen = Object.fromEntries(Object.entries(levels[id]).filter(([key]) => !key.startsWith("ascension:")));
      if (!held.ascensionLevel) continue;

      // Ascension: buy whatever gains most per point, one block of levels at a time.
      const spent = {};
      let left = pointsBudget(held).ascension;
      // Only upgrades that change something for this hero are tried.
      const without = trial(chosen);
      const useful = ASCENSIONS.filter((item) => {
        const most = trial({ ...chosen, [item.key]: item.maxLevel });
        return Math.abs(most[0] - without[0]) > 1e-9 || Math.abs(most[1] - without[1]) > 1e-9;
      });
      for (;;) {
        const now = trial({ ...chosen, ...spent });
        let pick = null;
        for (const item of useful) {
          const from = spent[item.key] ?? 0;
          for (const block of BLOCKS) {
            const to = Math.min(item.maxLevel, from + block);
            const cost = ascensionCost(item, from, to);
            if (to === from || cost > left) break;
            const result = trial({ ...chosen, ...spent, [item.key]: to });
            const gain = [(result[0] - now[0]) / cost, (result[1] - now[1]) / cost];
            // Gains on the figure searched for beat any gain in damage.
            const worth = gain[0] > 1e-9 ? [1, gain[0]] : gain[1] > 1e-9 && result[0] > now[0] - 1e-9 ? [0, gain[1]] : null;
            if (worth && (!pick || worth[0] > pick.worth[0] || (worth[0] === pick.worth[0] && worth[1] > pick.worth[1]))) pick = { item, to, cost, worth };
          }
        }
        if (!pick) break;
        spent[pick.item.key] = pick.to;
        left -= pick.cost;
      }
      // Points nothing scored can use go to the upgrades the calculator doesn't score.
      for (const item of ASCENSIONS.filter((entry) => entry.id === "heroLevelFreeChance" || entry.id === "skillCdMin")) {
        let level = spent[item.key] ?? 0;
        while (level < item.maxLevel && ascensionCost(item, level, level + 1) <= left) {
          left -= ascensionCost(item, level, level + 1);
          level += 1;
        }
        if (level) spent[item.key] = level;
      }
      // Buying step by step can miss a combination; the ascension points the hero started with are kept if they
      // do better. The attributes stay as suggested either way.
      const bought = { ...chosen, ...spent };
      const started = { ...chosen, ...ascension };
      levels[id] = better(trial(started), trial(bought)) ? started : bought;
    }
  }
  return levels;
}
