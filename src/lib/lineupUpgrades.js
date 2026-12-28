// Upgrades that change what a lineup does, built from the site's upgrade data.
// How each one combines follows the game's code: chances, skill power, flat EXP and energy add,
// everything else multiplies as (1 + level x amount%).

import research from "../data/research.json";
import tech from "../data/tech.json";
import powerups from "../data/powerups.json";
import tournament from "../data/tournament.json";
import tickets from "../data/tickets.json";
import gems from "../data/gems.json";
import ultimus from "../data/ultimus.json";
import mastery from "../data/mastery.json";
import runes from "../data/runes.json";
import heroAttributes from "../data/hero_attributes.json";
import ascension from "../data/ascension_upgrades.json";

export const UNCAPPED_LEVEL = 999999;

export const UPGRADE_CATEGORIES = [
  { key: "damage", label: "Damage", color: "#ff5c5c" },
  { key: "gold", label: "Gold", color: "#ffd700" },
  { key: "exp", label: "EXP", color: "#19afff" },
  { key: "energy", label: "Energy", color: "#00ff00" },
  { key: "skill", label: "Skill Power", color: "#00c8c8" },
  { key: "hero", label: "Milestone / Synergy", color: "#bf80ff" },
];

// statKey in the data -> [category, the name the simulator uses]
const STATS = {
  damage: ["damage", "damage"], damage2: ["damage", "damage"],
  attack_speed: ["damage", "attSpeed"], attSpeed: ["damage", "attSpeed"],
  crit_chance: ["damage", "critChance"], critChance: ["damage", "critChance"],
  crit_damage: ["damage", "critDmg"], critDmg: ["damage", "critDmg"],
  super_crit_chance: ["damage", "superCritChance"], superCritChance: ["damage", "superCritChance"],
  super_crit_damage: ["damage", "superCritDmg"], superCritDmg: ["damage", "superCritDmg"],
  ultra_crit_chance: ["damage", "ultraCritChance"], ultraCritChance: ["damage", "ultraCritChance"],
  ultra_crit_damage: ["damage", "ultraCritDmg"], ultraCritDmg: ["damage", "ultraCritDmg"],
  divine_crit_chance: ["damage", "critDivineChance"], divine_crit_damage: ["damage", "critDivineDmg"],
  kill_gold: ["gold", "killGold"], killGold: ["gold", "killGold"], killGold2: ["gold", "killGold"],
  boss_gold: ["gold", "bossGold"], bossGold: ["gold", "bossGold"],
  super_gold_chance: ["gold", "goldSuperChance"], superGoldChance: ["gold", "goldSuperChance"],
  super_gold_amount: ["gold", "goldSuperAmount"], superGoldAmt: ["gold", "goldSuperAmount"],
  ultra_gold_chance: ["gold", "goldUltraChance"], ultraGoldChance: ["gold", "goldUltraChance"],
  ultra_gold_amount: ["gold", "goldUltraAmount"], ultraGoldAmt: ["gold", "goldUltraAmount"],
  divine_gold_chance: ["gold", "goldDivineChance"], divine_gold_amount: ["gold", "goldDivineAmount"],
  rank_exp: ["exp", "killExp"], rankExp: ["exp", "killExp"],
  progressive_rank_exp: ["exp", "killExp"], progressiveRankExp: ["exp", "killExp"],
  rank_exp_pct: ["exp", "rankExp"], boss_exp: ["exp", "bossExp"], bossExp: ["exp", "bossExp"],
  super_exp_chance: ["exp", "expSuperChance"], superExpChance: ["exp", "expSuperChance"],
  super_exp_amount: ["exp", "expSuperAmount"], superExpAmt: ["exp", "expSuperAmount"],
  ultra_exp_chance: ["exp", "expUltraChance"], ultra_exp_amount: ["exp", "expUltraAmount"],
  divine_exp_chance: ["exp", "expDivineChance"], divine_exp_amount: ["exp", "expDivineAmount"],
  energy_income: ["energy", "energyIncome"], energyIncome: ["energy", "energyIncome"],
  super_energy_chance: ["energy", "energySuperChance"], superEnergyChance: ["energy", "energySuperChance"],
  super_energy_amount: ["energy", "energySuperAmount"], superEnergyAmt: ["energy", "energySuperAmount"],
  ultra_energy_chance: ["energy", "energyUltraChance"], ultra_energy_amount: ["energy", "energyUltraAmount"],
  divine_energy_chance: ["energy", "energyDivineChance"], divine_energy_amount: ["energy", "energyDivineAmount"],
  spell_duration: ["exp", "spellDuration"], spell_cooldown: ["exp", "spellCooldown"], instant_spell_chance: ["exp", "instantSpell"],
  skill_power: ["skill", "skillPower"], skillPower: ["skill", "skillPower"], skillPower2: ["skill", "skillPower"],
  skill_power_pct: ["skill", "skillPowerPct"],
  synergy_bonus: ["hero", "synergyBonus"], synergyBonus: ["hero", "synergyBonus"],
  milestone_bonus: ["hero", "milestoneBonus"], milestoneBonus: ["hero", "milestoneBonus"], level_milestones: ["hero", "milestoneBonus"],
};

// Supreme Tech entries that change another Tech upgrade instead of giving a stat themselves.
const TECH_BOOSTS = {
  damage_i_bonus: { target: "damage_i", kind: "amount" }, damage_ii_bonus: { target: "damage_ii", kind: "amount" },
  kill_gold_i_bonus: { target: "kill_gold_i", kind: "amount" }, kill_gold_ii_bonus: { target: "kill_gold_ii", kind: "amount" },
  rank_exp_bonus: { target: "rank_exp", kind: "flat" },
  crit_damage_max: { target: "crit_damage", kind: "levels" }, boss_gold_max: { target: "boss_gold", kind: "levels" },
  boss_exp_max: { target: "boss_exp", kind: "levels" },
};

const cap = (level) => Math.min(level ?? UNCAPPED_LEVEL, UNCAPPED_LEVEL);

function fromSheet(file, system, data) {
  return Object.entries(data.groups).flatMap(([group, items]) => items.flatMap((item) => {
    const key = `${file}:${group}:${item.id}`;
    const boost = group === "Supreme Tech" ? TECH_BOOSTS[item.statKey] : null;
    if (boost) {
      const target = data.groups.Tech.find((entry) => entry.statKey === boost.target || entry.id === boost.target);
      if (!target || !STATS[target.statKey]) return [];
      return [{ key, system, name: item.name, category: STATS[target.statKey][0], max: cap(item.maxLevel), scope: "account",
        mode: "boost", per: item.statAmt, boost: boost.kind, target: `${file}:Tech:${target.id}` }];
    }
    // Active Play Bonus upgrades only work while the bonus is running.
    if (!STATS[item.statKey] || item.id.startsWith("apb_")) return [];
    const [category, stat] = STATS[item.statKey];
    const per = item.statAmt;
    let mode = "linear";
    if (/progressive/i.test(item.name) || item.statKey === "progressive_rank_exp") mode = "progressive";
    return [{ key, system, name: item.name, category, stat, per, mode, max: cap(item.maxLevel), scope: "account" }];
  }));
}

// Attribute and ascension levels belong to a single hero. "global" ones also count for every other hero.
const attributeEntries = ["personal", "global"].flatMap((scope) => heroAttributes[scope].flatMap((item) => {
  const known = item.statKey === "attSpeed" ? ["damage", "attSpeed"] : STATS[item.statKey];
  if (!known) return [];
  const [category, stat] = known;
  return [{ key: `attribute:${scope}:${item.id}`, system: scope === "global" ? "Attributes: all heroes" : "Attributes: this hero",
    name: item.name, category, stat, per: item.statAmt, mode: item.statKey === "progressiveRankExp" ? "progressive" : "linear",
    max: cap(item.maxLevel), rankReq: item.rankReq ?? 0, scope }];
}));

const ASCENSION_STATS = {
  dmgMultiplicative: ["damage", "damage"], killGoldMultiplicative: ["gold", "killGold"],
  dmgProgressive: ["damage", "damage"], killGoldProgressive: ["gold", "killGold"],
  killExpPct: ["exp", "rankExp"], energyIncomePct: ["energy", "energyPct"],
  attSpeedMax: ["damage", "attSpeedMax"],
  milestoneBonus: ["hero", "milestoneBonus"], synergyBonus: ["hero", "synergyBonus"],
  synergyHeroesRequired: ["hero", "synergyReduction"],
};

const ascensionEntries = ascension.flatMap((item) => {
  if (!ASCENSION_STATS[item.id]) return [];
  const [category, stat] = ASCENSION_STATS[item.id];
  return [{ key: `ascension:${item.id}`, system: item.allHeroes ? "Ascension: all heroes" : "Ascension: this hero",
    name: item.name, category, stat, per: item.statAmt, mode: item.kind, max: item.maxLevel, rankReq: 0, scope: item.allHeroes ? "global" : "personal" }];
});

// What the Trainee (EXP) spell needs that isn't one of the upgrades above.
const spellEntry = (id, name, stat, per, max) => ({ key: `spell:${id}`, system: "Trainee spell", name, category: "exp", stat, per, mode: "linear", max, scope: "account" });
const spellEntries = [
  spellEntry("expLevel", "Trainee spell level", "spellLevel", 1, 25),
  spellEntry("accelerateLevel", "Accelerate spell level", "accelerateLevel", 1, 25),
  spellEntry("challenge", "Spell Levels challenge (+3s)", "spellDuration", 3, 1),
  spellEntry("mapInstant", "Snow Fort / Sunny Farm perk (% chance)", "instantSpell", 1, 18),
];

// Bought once for the whole account.
export const UPGRADES = [
  ...fromSheet("research", "Research", research),
  ...fromSheet("powerups", "PowerUps", powerups),
  ...fromSheet("tech", "Tech", tech),
  ...fromSheet("tournament", "Tournament", tournament),
  ...fromSheet("tickets", "Tickets", tickets),
  ...fromSheet("gems", "Gems", gems),
  ...fromSheet("ultimus", "Ultimus", ultimus),
  ...fromSheet("mastery", "Mastery", mastery),
  ...fromSheet("runes", "Runes", runes),
  ...spellEntries,
];

// Bought separately on each hero.
export const HERO_UPGRADES = [...attributeEntries, ...ascensionEntries];

const triangle = (level) => (level * (level + 1)) / 2;

// The highest level of an upgrade, including Supreme Tech entries that raise it.
export function maxLevelOf(upgrade, levels) {
  return UPGRADES.filter((entry) => entry.boost === "levels" && entry.target === upgrade.key)
    .reduce((max, entry) => max + entry.per * (levels[entry.key] ?? 0), upgrade.max);
}

export function maxAll(upgrades, levels) {
  const next = { ...levels };
  // Level raisers first, so the upgrades they raise reach the new top.
  for (const upgrade of upgrades.filter((entry) => entry.boost === "levels")) next[upgrade.key] = upgrade.max;
  for (const upgrade of upgrades.filter((entry) => entry.boost !== "levels")) next[upgrade.key] = maxLevelOf(upgrade, next);
  return next;
}

// What the entered levels give, as { scope, stat, amount }. "amount" is a percent for bonuses that multiply.
export function upgradeBonuses(levels, upgrades = UPGRADES) {
  return upgrades.flatMap((upgrade) => {
    // Not held to the maximum: imported saves are the game's own numbers, some above our listed limits.
    const level = levels[upgrade.key] ?? 0;
    if (!level || upgrade.mode === "boost") return [];
    let per = upgrade.per;
    for (const entry of UPGRADES) {
      if (entry.mode !== "boost" || entry.target !== upgrade.key) continue;
      if (entry.boost === "amount") per *= 1 + 0.1 * (levels[entry.key] ?? 0);
      if (entry.boost === "flat") per += entry.per * (levels[entry.key] ?? 0);
    }
    let amount = per * level;
    if (upgrade.mode === "progressive") amount = per * triangle(level);
    if (upgrade.mode === "multiplicative") amount = (per ** level - 1) * 100;
    return [{ scope: upgrade.scope, stat: upgrade.stat, amount }];
  });
}
