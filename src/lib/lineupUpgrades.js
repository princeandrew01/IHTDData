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
const spellEntry = (id, name, stat, per, max, system = "Trainee spell", category = "exp") => ({ key: `spell:${id}`, system, name, category, stat, per, mode: "linear", max, scope: "account" });
const spellEntries = [
  spellEntry("goldLevel", "Rags to Riches spell level", "goldSpellLevel", 1, 25, "Rags to Riches spell", "gold"),
  spellEntry("expLevel", "Trainee spell level", "spellLevel", 1, 25),
  spellEntry("accelerateLevel", "Accelerate spell level", "accelerateLevel", 1, 25),
  spellEntry("challenge", "Spell Levels challenge (+3s)", "spellDuration", 3, 1),
  spellEntry("mapInstant", "Snow Fort / Sunny Farm perk (% chance)", "instantSpell", 1, 18),
];

// Synergy boosts the game applies to certain synergy levels: two Mastery upgrades, two name style
// challenges and the synergy perks of Island Hideout and Snow Fort (entered as the percent they give).
// "noMax": a map perk only counts on its own map, so Max leaves it alone.
const synergyEntry = (id, name, stat, per, max, noMax = false) =>
  ({ key: `synergy:${id}`, system: "Synergy boosts", name, category: "hero", stat, per, mode: "linear", max, noMax, scope: "account" });
const synergyEntries = [
  synergyEntry("mastery12", "Mastery: Tier 1+2 Synergy", "synergyTier12", 40, 10),
  synergyEntry("mastery34", "Mastery: Tier 3+4 Synergy", "synergyTier34", 15, 10),
  synergyEntry("colorChallenge", "Name color challenge (+5% all)", "synergyBonus", 5, 1),
  synergyEntry("styleChallenge", "Name style challenge (+25% Tier 1+2)", "synergyTier12", 25, 1),
  synergyEntry("map12", "Island Hideout perk: Tier 1+2 (%)", "synergyTier12", 1, 999, true),
  synergyEntry("map34", "Island Hideout perk: Tier 3+4 (%)", "synergyTier34", 1, 999, true),
  synergyEntry("map56", "Snow Fort perk: Tier 5+6 (%)", "synergyTier56", 1, 999, true),
  synergyEntry("map78", "Snow Fort perk: Tier 7+8 (%)", "synergyTier78", 1, 999, true),
];

// Skill Mastery: the level belongs to a hero, the rest raise what every mastery gives.
const masteryEntry = (id, name, per, max, stat = "masteryPower", noMax = false) =>
  ({ key: `mastery:${id}`, system: "Skill Mastery", name, category: "exp", stat, per, mode: "linear", max, noMax, scope: "account" });
const masteryEntries = [
  masteryEntry("prestige", "Power Up: Mastery Skill Power", 1, 10),
  masteryEntry("ultimus", "Ultimus: Mastery Skill Power", 5, 10),
  masteryEntry("rune", "Rune: Mastery Skill Power", 1, 10),
  masteryEntry("challenge", "All-mastery challenge (+10%)", 10, 1),
  masteryEntry("map", "Map perk: Mastery Skill Power (%)", 1, 999, "masteryPower", true),
  masteryEntry("wave", "Current wave (for Archer's mastery)", 1, UNCAPPED_LEVEL, "wave", true),
];

// What the map itself does, set by loading a lineup or by the Lineup EXP Finder. Never filled by Max.
const mapEntry = (id, name, stat, per = 1) =>
  ({ key: `map:${id}`, system: "Map perks", name, category: "exp", stat, per, mode: "linear", max: 999, noMax: true, scope: "account" });
const mapEntries = [
  mapEntry("rankExp", "Rank EXP (%)", "rankExp"),
  mapEntry("superExpChance", "Super EXP chance (%)", "expSuperChance"),
  mapEntry("superExpAmount", "Super EXP amount (%)", "expSuperAmount"),
  mapEntry("ultraExpChance", "Ultra EXP chance (%)", "expUltraChance"),
  mapEntry("ultraExpAmount", "Ultra EXP amount (%)", "expUltraAmount"),
  mapEntry("milestoneBonus", "Milestone bonus (%)", "milestoneBonus"),
  mapEntry("skillPower", "Skill Power (%)", "skillPowerPct"),
  mapEntry("spellCooldown", "Spell cooldown reduction (%)", "spellCooldown", -1),
  mapEntry("wavePerkEffect", "Wave perk effect (%)", "wavePerkEffect"),
  mapEntry("expPenalty", "Map Rank EXP penalty (%)", "rankExp", -1),
  { ...mapEntry("energyIncome", "Energy Income", "energyIncome"), category: "energy" },
  { ...mapEntry("superEnergyChance", "Super Energy chance (%)", "energySuperChance"), category: "energy" },
  { ...mapEntry("superEnergyAmount", "Super Energy amount (%)", "energySuperAmount"), category: "energy" },
  { ...mapEntry("ultraEnergyChance", "Ultra Energy chance (%)", "energyUltraChance"), category: "energy" },
  { ...mapEntry("ultraEnergyAmount", "Ultra Energy amount (%)", "energyUltraAmount"), category: "energy" },
  { ...mapEntry("killGold", "Kill Gold (%)", "killGold"), category: "gold" },
  { ...mapEntry("superGoldChance", "Super Gold chance (%)", "goldSuperChance"), category: "gold" },
  { ...mapEntry("superGoldAmount", "Super Gold amount (%)", "goldSuperAmount"), category: "gold" },
  { ...mapEntry("ultraGoldChance", "Ultra Gold chance (%)", "goldUltraChance"), category: "gold" },
  { ...mapEntry("ultraGoldAmount", "Ultra Gold amount (%)", "goldUltraAmount"), category: "gold" },
  { ...mapEntry("goldPenalty", "Map Kill Gold penalty (%)", "killGold", -1), category: "gold" },
  { ...mapEntry("damage", "Damage (%)", "damage"), category: "damage" },
  { ...mapEntry("attSpeed", "Attack Speed (%)", "attSpeed"), category: "damage" },
  { ...mapEntry("superCritChance", "Super Crit chance (%)", "superCritChance"), category: "damage" },
  { ...mapEntry("superCritDmg", "Super Crit damage (%)", "superCritDmg"), category: "damage" },
  { ...mapEntry("ultraCritChance", "Ultra Crit chance (%)", "ultraCritChance"), category: "damage" },
  { ...mapEntry("ultraCritDmg", "Ultra Crit damage (%)", "ultraCritDmg"), category: "damage" },
  { ...mapEntry("damagePenalty", "Map damage penalty (%)", "damage", -1), category: "damage" },
];

// Wave perks picked in the current run, and what raises their effect.
const waveEntry = (id, name, stat, per, max, noMax = false) =>
  ({ key: `wave:${id}`, system: "Wave perks", name, category: "exp", stat, per, mode: "linear", max, noMax, scope: "account" });
const waveEntries = [
  { ...waveEntry("energyIncome", "Energy Income perks picked", "waveEnergyIncome", 1, 999, true), category: "energy" },
  { ...waveEntry("mageEnergy", "Power Mage Energy perks picked", "waveMageEnergy", 1, 999, true), category: "energy" },
  waveEntry("killExp", "Kill EXP perks picked", "waveKillExp", 1, 999, true),
  { ...waveEntry("killGold", "Kill Gold perks picked", "waveKillGold", 1, 999, true), category: "gold" },
  waveEntry("spellCd", "Spell Cooldown perks picked", "waveSpellCd", 1, 20, true),
  waveEntry("rune", "Rune: Wave Perk Effect", "wavePerkEffect", 2, 10),
  waveEntry("runeMaster", "Rune Master: Wave Perk Effect", "wavePerkEffect", 2, 999, true),
  waveEntry("tournament", "Tournament: Wave Perk Effect", "wavePerkEffect", 2, 25),
  waveEntry("ticket", "Ticket: Wave Perk Effect", "wavePerkEffect", 2, 25),
  waveEntry("mastery", "Mastery: Wave Perks", "wavePerkEffect", 5, 10),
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
  ...synergyEntries,
  ...masteryEntries,
  ...mapEntries,
  ...waveEntries,
];

// Bought separately on each hero.
// A hero's Skill Mastery level. Only Archer's, Ballista's and Veteran's change these figures.
const heroMasteryEntry = { key: "mastery:level", system: "Skill Mastery", name: "Mastery level (tag, aura and share heroes)",
  category: "exp", stat: "skillMasteryLevel", per: 1, mode: "linear", max: 10, rankReq: 0, scope: "personal" };

export const HERO_UPGRADES = [...attributeEntries, ...ascensionEntries, heroMasteryEntry];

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
  for (const upgrade of upgrades.filter((entry) => entry.boost !== "levels" && !entry.noMax)) next[upgrade.key] = maxLevelOf(upgrade, next);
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
