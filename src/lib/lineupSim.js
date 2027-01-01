// Lineup simulator maths, following the game's code:
// - every copy of a hero adds its own milestones and synergies, so copies stack;
// - a synergy needs all of its partners on the map and every member (the hero too) at the required rank;
// - damage, gold, attack speed and "amount" bonuses multiply; chances, flat EXP and energy add;
// - bonus tiers are nested: ultra only rolls if super hit, divine only if ultra hit;
// - a crit level with over 100% chance turns each extra percent into +5% of that level's amount (damage,
//   gold, EXP and energy alike);
// - Milestone / Synergy Bonus (combat styles, placement perks) scale the values of the hero that
//   has them, and each value is then rounded to a whole number. "All heroes" styles scale everyone.
// - a tag or aura from a skill scales with that hero's skill power; copies don't stack, the best one counts.
// - Skill Mastery: Archer's adds to the tag by current wave; Ballista's and Veteran's build up per kill and are
//   taken as fully built up. Veteran's skill adds Super EXP chance and lets other heroes in range gain EXP.
// - maxed upgrades go past what a normal number can hold, so every multiplier and amount here is kept
//   as its base-10 logarithm ("log"). Chances, flat EXP / energy and skill power are plain numbers.
// Partners are assumed to be in range of each other, and tags and auras to be on the killed enemy.

import combatStylesData from "../data/combat_styles.json";
import mapsData from "../data/maps.json";
import { HERO_UPGRADES, upgradeBonuses } from "./lineupUpgrades";
import { maxHits } from "./lineupDamage";
import { canAttackImmortal } from "./lineupImmortal";

export const MAX_HEROES = 10;
export const MAX_COPIES = 3;

export const COMBAT_STYLES = combatStylesData.styles;
const stylesById = Object.fromEntries(COMBAT_STYLES.map((style) => [style.id, style]));

export const PLACEMENT_PERKS = Object.fromEntries(mapsData.placementBonuses.map((bonus) => [bonus.id, bonus]));
// Which placement perks change something here, and what. The rest are listed but have no effect on these stats.
const PERK_STATS = { damage: "damage", attack_speed: "attSpeed", kill_gold: "killGold", rank_exp_pct: "rankExp" };
// Lineups saved before every perk was listed used these names.
const OLD_PERKS = { milestone: "milestone_bonus", synergy: "synergy_bonus", skill: "skill_power_pct" };
export const perkId = (perk) => OLD_PERKS[perk] ?? perk ?? "";

export function styleFor(slot) {
  const style = stylesById[slot.style] ?? stylesById.balanced;
  return slot.rank >= style.rankReq ? style : stylesById.balanced;
}

// Combat style stat names -> the names used by milestones and synergies.
const STYLE_STATS = {
  damage: "damage", attackSpeed: "attSpeed", killGold: "killGold", critDamage: "critDmg", critChance: "critChance",
  superCritChance: "superCritChance", superCritDmg: "superCritDmg", ultraCritChance: "ultraCritChance", ultraCritDmg: "ultraCritDmg",
  superGoldChance: "goldSuperChance", superGoldAmt: "goldSuperAmount", ultraGoldChance: "goldUltraChance",
  superExpChance: "expSuperChance", superExpAmt: "expSuperAmount", ultraExpChance: "expUltraChance", rankExp: "rankExp", bossGold: "bossGold", bossExp: "bossExp",
};

// Each hero's base crit chance (%), from the game's hero files.
const BASE_CRIT_CHANCE = {
  militia: 1,
  apprentice: 1,
  scout: 3,
  viking: 3,
  druid: 1,
  hunter: 3,
  ninja: 8,
  sorcerer: 1,
  forester: 3,
  assassin: 5,
  witch: 5,
  archer: 1,
  peacekeeper: 5,
  wizard: 1,
  ranger: 5,
  samurai: 5,
  elementalist: 1,
  arbalest: 1,
  paladin: 3,
  battlemage: 5,
  sniper: 3,
  gladiator: 1,
  spelldancer: 1,
  rogue: 3,
  berserker: 5,
  skymage: 1,
  ballista: 3,
  chieftan: 5,
  warlock: 3,
  crusader: 1,
  champion: 3,
  templar: 1,
  captain: 1,
  warlord: 3,
  necromancer: 1,
  warden: 5,
  praetorian: 5,
  sovereign: 1,
  deadeye: 5,
  titan: 5,
  dicemaster: 5,
  veteran: 3,
};

// Each hero's base attacks per second, from the game's hero files.
const BASE_ATTACK_SPEED = {
  militia: 1.0,
  apprentice: 0.75,
  scout: 1.0,
  viking: 1.25,
  druid: 0.9,
  hunter: 0.5,
  ninja: 1.75,
  sorcerer: 1.0,
  forester: 1.0,
  assassin: 1.5,
  witch: 1.0,
  archer: 0.6,
  peacekeeper: 0.9,
  wizard: 0.6,
  ranger: 0.5,
  samurai: 1.0,
  elementalist: 0.9,
  arbalest: 0.9,
  paladin: 0.5,
  battlemage: 0.75,
  sniper: 0.5,
  gladiator: 0.7,
  spelldancer: 1.0,
  rogue: 1.3,
  berserker: 1.5,
  skymage: 0.5,
  ballista: 0.65,
  chieftan: 0.8,
  warlock: 0.75,
  crusader: 0.9,
  champion: 1.0,
  templar: 0.6,
  captain: 1.0,
  warlord: 0.9,
  necromancer: 0.9,
  warden: 1.0,
  praetorian: 1.0,
  sovereign: 0.8,
  deadeye: 1.0,
  titan: 0.8,
  dicemaster: 0.7,
  veteran: 0.8,
};
// Attacks per second stop here, plus the ascension Max Attack Speed levels.
const ATTACK_SPEED_CAP = 10;

// The heroes whose skills change what a kill is worth.
export const SKILL_HEROES = {
  hunter: { group: "gold", kind: "tag" },
  rogue: { group: "gold", kind: "aura" },
  archer: { group: "exp", kind: "tag" },
  ballista: { group: "exp", kind: "aura" },
  arbalest: { group: "energy", kind: "tag" },
  captain: { group: "energy", kind: "aura" },
};

// Gold and EXP skills multiply the kill. Energy skills add a set amount of energy to it.
const TAG_MULTIPLIER = (skillPower) => 3 + 0.2 * skillPower;
const AURA_MULTIPLIER = (skillPower) => 1.5 + 0.05 * skillPower;
const ENERGY_BASE = { tag: (skillPower) => 1 + skillPower, aura: (skillPower) => 1 + 0.25 * skillPower };

const log = Math.log10;
// log of (10^a + 10^b + ...)
function logSum(values) {
  const top = Math.max(...values);
  if (!Number.isFinite(top)) return top;
  return top + log(values.reduce((sum, value) => sum + 10 ** (value - top), 0));
}

// The Trainee spell. It is assumed to be on auto cast. The instant reset rolls when the active time
// ends, and the cooldown only counts down after that, so it is up for
// duration / (duration + (1 - reset chance) x cooldown) of the time.
const SPELL_DURATION = 15;
const SPELL_COOLDOWN = 180;
const ACCELERATE_COOLDOWN = 240;
const SPELLS = {
  exp: { level: "spellLevel", instant: "instantSpell_exp", chance: ["expSuperChance", "expUltraChance"] },
  gold: { level: "goldSpellLevel", instant: "instantRagsToRiches", chance: ["goldSuperChance", "goldUltraChance"] },
};
function killSpell(total, kind) {
  const names = SPELLS[kind];
  const level = total(names.level);
  if (!level) return null;
  const duration = SPELL_DURATION + total("spellDuration");
  const uptimeFor = (chance, cooldown) => duration / (duration + (1 - Math.min(100, chance) / 100) * cooldown * 10 ** total("spellCooldown"));
  // Accelerate past level 20 adds reset chance to other spells while it is running (also on auto cast).
  const accelerate = total("accelerateLevel");
  const bonus = Math.min(Math.max(accelerate - 20, 0), 5) * 2;
  const bonusUp = bonus ? uptimeFor(total("instantSpell") + total("instantSpell_accelerate"), ACCELERATE_COOLDOWN) : 0;
  const base = total("instantSpell") + total(names.instant);
  // The roll happens with Accelerate's bonus or without it.
  const chance = bonusUp * Math.min(100, base + bonus) + (1 - bonusUp) * Math.min(100, base);
  return {
    chance: Math.round(chance * 10) / 10,
    uptime: uptimeFor(chance, SPELL_COOLDOWN),
    multiplier: log(1 + Math.min(level, 15) * 0.25),
    // Levels past 15 and 20 also add Super and Ultra EXP chance while it runs.
    extra: {
      [names.chance[0]]: Math.min(Math.max(level - 15, 0), 5) * 5,
      [names.chance[1]]: Math.min(Math.max(level - 20, 0), 5) * 2,
    },
  };
}

// Crit levels with the spell mixed in by how often it is up.
function withSpell(spell, tiers, totalFor) {
  const off = tierRange(tiers, totalFor);
  if (!spell) return off;
  const on = tierRange(tiers, (type) => totalFor(type) + (spell.extra[type] ?? 0));
  const always = spell.uptime >= 1;
  return {
    average: always ? on.average + spell.multiplier : logSum([log(1 - spell.uptime) + off.average, log(spell.uptime) + spell.multiplier + on.average]),
    min: always ? on.min + spell.multiplier : off.min,
    max: on.max + spell.multiplier,
    top: on.top + spell.multiplier,
    steps: always ? on.steps : off.steps,
  };
}

// The energy crit average the game applies to energy skills (only the outcomes that crit, never below 1).
function energySkillBonus(steps) {
  const [s, u, d] = steps.map((step) => Math.min(1, Math.max(0, step.total / 100)));
  const [a1, a2, a3] = steps.map((step) => step.multiplier);
  return Math.max(0, logSum([log(s * (1 - u)) + a1, log(s * u * (1 - d)) + a1 + a2, log(s * u * d) + a1 + a2 + a3]));
}

// 1 + skill power energy, or that many percent of your energy income if larger, then the crit average.
function energySkillAmount(base, income, critBonus) {
  return Math.max(0, Math.max(log(base), income + log(base) - 2) + critBonus);
}

// A boss is worth this many normal kills before any Boss Gold / Boss EXP bonus.
const BOSS_BASE = 10;

const SOURCES = ["milestones", "synergies", "style", "upgrades"];

// Which synergy boost a synergy level (1-16) falls under.
const synergyTier = (level) => (level <= 4 ? "synergyTier12" : level <= 8 ? "synergyTier34" : level <= 12 ? "synergyTier56" : level <= 14 ? "synergyTier78" : null);

const roundHalfUp = (value) => Math.sign(value) * Math.round(Math.abs(value));

const emptySources = () => ({ milestones: {}, synergies: {}, style: {}, upgrades: {} });

const ADDITIVE = /Chance$|^skillMasteryLevel$|^goldSpellLevel$|^instantRagsToRiches$|^killExp$|^energyIncome$|^skillPower$|^attSpeedMax$|^synergyReduction$|^instantSpell|^spellLevel$|^spellDuration$|^accelerateLevel$/;

export const BONUS_GROUPS = {
  gold: [
    { key: "super", label: "Super", chance: "goldSuperChance", amount: "goldSuperAmount", base: 3 },
    { key: "ultra", label: "Ultra", chance: "goldUltraChance", amount: "goldUltraAmount", base: 3 },
    { key: "divine", label: "Divine", chance: "goldDivineChance", amount: "goldDivineAmount", base: 3 },
  ],
  exp: [
    { key: "super", label: "Super", chance: "expSuperChance", amount: "expSuperAmount", base: 3 },
    { key: "ultra", label: "Ultra", chance: "expUltraChance", amount: "expUltraAmount", base: 3 },
    { key: "divine", label: "Divine", chance: "expDivineChance", amount: "expDivineAmount", base: 3 },
  ],
  energy: [
    { key: "super", label: "Super", chance: "energySuperChance", amount: "energySuperAmount", base: 3 },
    { key: "ultra", label: "Ultra", chance: "energyUltraChance", amount: "energyUltraAmount", base: 3 },
    { key: "divine", label: "Divine", chance: "energyDivineChance", amount: "energyDivineAmount", base: 3 },
  ],
  damage: [
    { key: "crit", label: "Crit", chance: "critChance", amount: "critDmg", base: 2 },
    { key: "super", label: "Super", chance: "superCritChance", amount: "superCritDmg", base: 3 },
    { key: "ultra", label: "Ultra", chance: "ultraCritChance", amount: "ultraCritDmg", base: 3 },
    { key: "divine", label: "Divine", chance: "critDivineChance", amount: "critDivineDmg", base: 3 },
  ],
};

function addBonus(totals, type, amount) {
  if (ADDITIVE.test(type)) totals[type] = (totals[type] ?? 0) + amount;
  else totals[type] = (totals[type] ?? 0) + log(Math.max(0, 1 + amount / 100));
}

// "reduction": the ascension Synergy Heroes upgrade lets one partner of a two or three partner synergy be missing.
const SEPARATE_PARTNERS_FROM = 15;

export function activeSynergies(hero, rank, slots, heroesById, reduction = 0) {
  return hero.synergies.filter((synergy) => {
    const required = synergy.rankRequired ?? 0;
    if (rank < required) return false;
    const partners = [synergy.hero1, synergy.hero2, synergy.hero3].filter((id) => id && heroesById[id]);
    const needed = partners.length - (partners.length > 1 && reduction > 0 ? 1 : 0);
    const ready = (id) => slots.filter((slot) => slot.heroId === id && slot.rank >= required).length;
    // Up to tier 14 one hero can fill every slot naming it. From tier 15 each slot takes its own hero, and
    // the hero with the synergy can't also be one of its partners.
    if (synergy.synergyLevel < SEPARATE_PARTNERS_FROM) return partners.filter((id) => ready(id) > 0).length >= needed;
    const filled = [...new Set(partners)].reduce((sum, id) => sum + Math.min(
      partners.filter((partner) => partner === id).length, ready(id) - (id === hero.id ? 1 : 0),
    ), 0);
    return filled >= needed;
  });
}

// Walks the nested tiers: each one only rolls if the one before it hit. "average" is the expected multiplier.
// overflow: extra multiplier per percent of chance above 100.
const OVERFLOW = 0.05;
function tierRange(tiers, totalFor, overflow = OVERFLOW) {
  let reach = 1;
  let hit = 0;
  let min = 0;
  let guaranteed = true;
  const hits = [0];
  const reaches = [1];
  const steps = tiers.map((tier) => {
    const total = totalFor(tier.chance);
    const excess = Math.max(0, total - 100);
    const multiplier = log(tier.base) + totalFor(tier.amount) + log(1 + excess * overflow);
    reach *= Math.min(1, Math.max(0, total / 100));
    hit += multiplier;
    hits.push(hit);
    reaches.push(reach);
    guaranteed = guaranteed && total >= 100;
    if (guaranteed) min = hit;
    return { ...tier, total, multiplier };
  });
  // Each outcome is "got to this level and no further".
  const average = logSum(hits.map((value, i) => log(reaches[i] - (reaches[i + 1] ?? 0)) + value));
  // top: the biggest roll there is a chance of, so levels with no chance at all are left out.
  const top = hits.reduce((best, value, i) => (reaches[i] > 0 ? value : best), 0);
  return { average, min, max: hit, top, steps }; // max: every level lands, up to Divine
}

function addStyleBonus(totals, bonus) {
  const { stat, amount, isPercent } = bonus;
  if (stat === "energyIncome") addBonus(totals, isPercent ? "energyPct" : "energyIncome", amount);
  else if (stat === "skillPower") addBonus(totals, isPercent ? "skillPowerPct" : "skillPower", amount);
  else if (stat === "instantSpell") addBonus(totals, "instantSpell", amount);
  else if (STYLE_STATS[stat]) addBonus(totals, STYLE_STATS[stat], amount);
}

// Product of one bonus stat (synergyBonus or milestoneBonus) over the given styles.
function styleScale(styles, stat, global) {
  return styles.reduce((product, style) => style.bonuses
    .filter((bonus) => bonus.stat === stat && bonus.isGlobal === global)
    .reduce((value, bonus) => value * (1 + bonus.amount / 100), product), 1);
}

function perkLevelOf(slot) {
  const perk = PLACEMENT_PERKS[perkId(slot.perk)];
  return perk ? Math.min(perk.maxLevel, Math.max(0, slot.perkLevel ?? perk.maxLevel)) : 0;
}

function perkScale(slot, kind) {
  if (perkId(slot.perk) !== kind) return 1;
  return 1 + (PLACEMENT_PERKS[kind].statAmt * perkLevelOf(slot)) / 100;
}

// Level objects are never changed in place, so what they give only needs working out once.
const accountCache = new WeakMap();
function accountBonuses(levels) {
  let found = accountCache.get(levels);
  if (!found) accountCache.set(levels, (found = upgradeBonuses(levels)));
  return found;
}
const heroCache = new WeakMap();
function heroBonuses(levels, rank) {
  let byRank = heroCache.get(levels);
  if (!byRank) heroCache.set(levels, (byRank = new Map()));
  let found = byRank.get(rank);
  if (!found) byRank.set(rank, (found = upgradeBonuses(levels, HERO_UPGRADES.filter((upgrade) => rank >= upgrade.rankReq))));
  return found;
}
const NO_LEVELS = {};

// The milestones and synergies of the given types that reach a hero, the same ones from several copies
// counted together.
function listEntries(members, target, types) {
  const entries = new Map();
  for (const member of members) {
    for (const [kind, bonuses] of [["milestone", member.milestones], ["synergy", member.synergies]]) {
      for (const bonus of bonuses) {
        if (!types.includes(bonus.type)) continue;
        if (bonus.scope !== "global" && member !== target) continue;
        const level = kind === "milestone" ? bonus.requirement : bonus.synergyLevel;
        const partners = kind === "milestone" ? [] : [bonus.hero1, bonus.hero2, bonus.hero3].filter(Boolean);
        const key = `${member.hero.id}:${kind}:${level}:${bonus.type}:${bonus.value}`;
        const found = entries.get(key);
        if (found) found.count += 1;
        else entries.set(key, { from: member.hero.id, kind, level, tier: bonus.tier, partners, percent: bonus.type === "skillPowerPct", own: bonus.scope !== "global", value: bonus.value, count: 1 });
      }
    }
  }
  // In a set order, so copies with the same sources compare as equal.
  return [...entries].sort(([a], [b]) => a.localeCompare(b)).map(([, entry]) => entry);
}

// The order the other sources are listed in.
const PART_ORDER = ["Upgrade menus", "Map perks", "Attributes", "Ascension", "Spot perks", "Challenges, icons and other account bonuses", "Wave perks", "Spells", "Automation", "Ad boost"];

// What the "upgrades" figure of one stat is made of, as [source, amount], from the running list of additions.
function listParts(added, owner, type) {
  const sums = {};
  for (const entry of added) {
    if (entry.stat !== type || (entry.owner && entry.owner !== owner)) continue;
    sums[entry.label] = (sums[entry.label] ?? 0) + entry.amount;
  }
  return PART_ORDER.filter((label) => sums[label]).map((label) => [label, sums[label]]);
}

// Where one hero's skill power comes from. The entries, the other flat amounts, and what multiplies the flat total.
function listSkillPower(members, team, added, index, total) {
  const target = members[index];
  const flat = (source) => (team[source].skillPower ?? 0) + (target.personal[source].skillPower ?? 0);
  const percent = SOURCES.reduce((sum, source) => sum + (team[source].skillPowerPct ?? 0) + (target.personal[source].skillPowerPct ?? 0), 0);
  const stylePercent = (team.style.skillPowerPct ?? 0) + (target.personal.style.skillPowerPct ?? 0);
  return {
    parts: listParts(added, target, "skillPower"),
    multipliers: [["Combat styles", stylePercent], ...listParts(added, target, "skillPowerPct")]
      .filter(([, amount]) => amount).map(([label, amount]) => [label, 10 ** amount]),
    entries: listEntries(members, target, ["skillPower", "skillPowerPct"]),
    styles: flat("style"),
    flat: SOURCES.reduce((sum, source) => sum + flat(source), 0),
    multiplier: 10 ** percent,
    perk: perkScale(target.slot, "skill_power_pct"),
    total,
  };
}

// slots: [{ heroId, rank, milestones, style, perk, perkLevel }] where milestones is how many the hero has reached.
// levels: account upgrade levels by key (see lineupUpgrades). attacker: index of the slot landing the kill.
// heroLevels: { heroId: attribute and ascension levels by key }, shared by every copy of that hero.
// A Power Mage's energy, in wave incomes, before anything raises it.
const POWER_MAGE_BASE = 50;
// Captain mastery's stack cap, and how many spawns of each kind are counted unless chosen.
const MAGE_STACKS = 30;
export const MAGE_SPAWNS = 2;

// explain: also give a function that lists where a slot's skill power comes from.
export function simulateLineup(slots, heroesById, levels = {}, attacker = 0, heroLevels = {}, explain = false) {
  const team = emptySources();
  const members = slots
    .filter((slot) => heroesById[slot.heroId])
    .map((slot) => ({ slot, hero: heroesById[slot.heroId], style: styleFor(slot), personal: emptySources() }));
  if (!members.length) return null;
  const placed = members.map((member) => member.slot);
  const styles = members.map((member) => member.style);
  // Account upgrades apply once. Attributes and ascension belong to a hero; the "all heroes" ones reach
  // the whole team, once for every copy on the map.
  const account = accountBonuses(levels);
  const accountScale = (stat) => account.filter((bonus) => bonus.stat === stat)
    .reduce((product, bonus) => product * (1 + bonus.amount / 100), 1);
  // Where each "upgrades" figure comes from, kept only when it is to be listed. owner: the hero it is only for.
  const added = explain ? [] : null;
  const tally = (label, stat, amount, owner = null) => {
    if (added && amount) added.push({ label, stat, amount, owner });
  };
  const inUnits = (stat, amount) => (ADDITIVE.test(stat) ? amount : log(Math.max(0, 1 + amount / 100)));
  const only = (all, test) => Object.fromEntries(Object.entries(all).filter(([key]) => test(key)));
  const isScale = (stat) => stat === "milestoneBonus" || stat === "synergyBonus" || stat.startsWith("synergyTier") || stat === "masteryPower" || stat === "wave"
    || stat.startsWith("wave");
  for (const bonus of account) {
    if (!isScale(bonus.stat)) addBonus(team.upgrades, bonus.stat, bonus.amount);
  }
  if (added) {
    for (const [label, test] of [["Map perks", (key) => key.startsWith("map:")], ["Upgrade menus", (key) => !key.startsWith("map:")]]) {
      for (const bonus of upgradeBonuses(only(levels, test))) {
        if (!isScale(bonus.stat)) tally(label, bonus.stat, inUnits(bonus.stat, bonus.amount));
      }
    }
  }
  for (const member of members) {
    member.bought = heroBonuses(heroLevels[member.slot.heroId] ?? NO_LEVELS, member.slot.rank);
    for (const bonus of member.bought) {
      if (!isScale(bonus.stat)) addBonus((bonus.scope === "global" ? team : member.personal).upgrades, bonus.stat, bonus.amount);
    }
    const perk = perkId(member.slot.perk);
    if (PERK_STATS[perk]) {
      addBonus(member.personal.upgrades, PERK_STATS[perk], PLACEMENT_PERKS[perk].statAmt * perkLevelOf(member.slot));
      tally("Spot perks", PERK_STATS[perk], inUnits(PERK_STATS[perk], PLACEMENT_PERKS[perk].statAmt * perkLevelOf(member.slot)), member);
    }
    if (added) {
      const own = heroLevels[member.slot.heroId] ?? NO_LEVELS;
      const bought = HERO_UPGRADES.filter((upgrade) => member.slot.rank >= upgrade.rankReq);
      for (const [label, test] of [["Ascension", (key) => key.startsWith("ascension:")], ["Attributes", (key) => !key.startsWith("ascension:")]]) {
        for (const bonus of upgradeBonuses(only(own, test), bought)) {
          if (!isScale(bonus.stat)) tally(label, bonus.stat, inUnits(bonus.stat, bonus.amount), bonus.scope === "global" ? null : member);
        }
      }
    }
  }
  const teamMilestoneScale = styleScale(styles, "milestoneBonus", true) * accountScale("milestoneBonus");
  const teamSynergyScale = styleScale(styles, "synergyBonus", true) * accountScale("synergyBonus");

  for (const member of members) {
    const ownScale = (stat) => member.bought.filter((bonus) => bonus.stat === stat)
      .reduce((product, bonus) => product * (1 + bonus.amount / 100), 1);
    member.milestoneScale = teamMilestoneScale * styleScale([member.style], "milestoneBonus", false) * perkScale(member.slot, "milestone_bonus") * ownScale("milestoneBonus");
    member.synergyScale = teamSynergyScale * styleScale([member.style], "synergyBonus", false) * perkScale(member.slot, "synergy_bonus") * ownScale("synergyBonus");
    member.synergies = activeSynergies(member.hero, member.slot.rank, placed, heroesById, member.personal.upgrades.synergyReduction)
      .map((synergy) => ({ ...synergy, value: roundHalfUp(synergy.amount * member.synergyScale * accountScale(synergyTier(synergy.synergyLevel))) }));
    const milestones = member.hero.milestones.slice(0, member.slot.milestones)
      .map((milestone) => ({ ...milestone, value: roundHalfUp(milestone.amount * member.milestoneScale) }));
    member.milestones = milestones;
    for (const [source, bonuses] of [["milestones", milestones], ["synergies", member.synergies]]) {
      for (const bonus of bonuses) addBonus((bonus.scope === "global" ? team : member.personal)[source], bonus.type, bonus.value);
    }
    for (const bonus of member.style.bonuses) addStyleBonus((bonus.isGlobal ? team : member.personal).style, bonus);
  }

  const teamTotal = (type) => SOURCES.reduce((sum, source) => sum + (team[source][type] ?? 0), 0);
  // Chance and amount of every tier in a group, as the stats list shows them.
  const tierStats = (range) => Object.fromEntries(range.steps.flatMap((step) => [
    [`${step.key}Chance`, step.total],
    [`${step.key}Amount`, step.multiplier - log(step.base)],
  ]));

  // Wave perks: each pick adds its percent, raised by wave perk effect.
  const waveEffect = accountScale("wavePerkEffect");
  const waveKillExp = log(1 + 0.01 * waveEffect * (levels["wave:killExp"] ?? 0));
  if (waveKillExp) team.upgrades.rankExp = (team.upgrades.rankExp ?? 0) + waveKillExp;
  const waveKillGold = log(1 + 0.15 * waveEffect * (levels["wave:killGold"] ?? 0));
  if (waveKillGold) team.upgrades.killGold = (team.upgrades.killGold ?? 0) + waveKillGold;
  const waveEnergyIncome = Math.round(waveEffect * (levels["wave:energyIncome"] ?? 0));
  if (waveEnergyIncome) team.upgrades.energyIncome = (team.upgrades.energyIncome ?? 0) + waveEnergyIncome;
  tally("Wave perks", "rankExp", waveKillExp);
  tally("Wave perks", "killGold", waveKillGold);
  tally("Wave perks", "energyIncome", waveEnergyIncome);
  // Automation and ad boosts for one kind of income, when the levels carry them.
  const boost = levels["boost:group"];
  const adAmount = (levels["boost:ad"] ?? 1) * (levels["boost:ad"] ? 1 + (levels["map:adBonus"] ?? 0) / 100 : 1);
  const add = (stat, amount, label) => {
    team.upgrades[stat] = (team.upgrades[stat] ?? 0) + amount;
    tally(label, stat, amount);
  };
  if (boost && boost !== "skillPower") {
    const auto = log(levels["boost:auto"] ?? 1);
    const crit = boost === "damage";
    add(crit ? "superCritChance" : `${boost}SuperChance`, levels["boost:autoSuperChance"] ?? 0, "Automation");
    add(crit ? "superCritDmg" : `${boost}SuperAmount`, log(levels["boost:autoSuperAmount"] ?? 1), "Automation");
    add(crit ? "ultraCritChance" : `${boost}UltraChance`, levels["boost:adUltraChance"] ?? 0, "Ad boost");
    add(crit ? "ultraCritDmg" : `${boost}UltraAmount`, log(levels["boost:adUltraAmount"] ?? 1), "Ad boost");
    // Gold automation raises the wave's base gold and then the kill again.
    if (boost === "gold") { add("killGold", 2 * auto, "Automation"); add("killGold", log(adAmount), "Ad boost"); }
    if (boost === "exp") { add("rankExp", auto, "Automation"); add("rankExp", log(adAmount), "Ad boost"); }
    if (boost === "energy") add("energyPct", auto, "Automation");
  }
  // Damage: the automation, ad, spells, wave perks and one-off multipliers.
  if (boost === "damage") {
    const spellDamage = levels["damage:spell"] ?? 0;
    add("damage", spellDamage, "Spells");
    add("damage", (levels["damage:account"] ?? 0) - spellDamage, "Challenges, icons and other account bonuses");
    add("damage", log(levels["boost:auto"] ?? 1), "Automation");
    add("damage", log(adAmount), "Ad boost");
    add("damage", log(1 + 0.15 * waveEffect * (levels["wave:damage"] ?? 0)), "Wave perks");
    for (const stat of ["attSpeed", "critChance", "superCritChance", "ultraCritChance", "critDmg", "superCritDmg", "ultraCritDmg"]) add(stat, levels[`damage:${stat}`] ?? 0, "Spells");
    add("critDmg", log(1 + 0.15 * waveEffect * (levels["wave:critDmg"] ?? 0)), "Wave perks");
    add("critChance", 5 * waveEffect * (levels["wave:critChance"] ?? 0), "Wave perks");
  }
  // The energy ad multiplies what is paid out, not the income that skills scale with.
  const energyAd = boost === "energy" ? log(adAmount) : 0;
  const waveSpellCd = 1 - 0.05 * waveEffect * (levels["wave:spellCd"] ?? 0);
  if (waveSpellCd < 1) team.upgrades.spellCooldown = (team.upgrades.spellCooldown ?? 0) + log(Math.max(0.01, waveSpellCd));
  for (const [stat, amount, label] of [
    ["skillPower", levels["account:skillPower"], "Challenges, icons and other account bonuses"],
    ["skillPower", Math.round(waveEffect * (levels["wave:skillPower"] ?? 0)), "Wave perks"],
    ["skillPower", levels["spell:skillPowerFlat"], "Spells"],
    ["skillPowerPct", levels["spell:skillPowerPct"], "Spells"],
  ]) if (amount) add(stat, amount, label);
  const spell = killSpell(teamTotal, "exp");
  const goldSpell = killSpell(teamTotal, "gold");
  const skillPowers = members.map((member) => {
    const total = (type) => SOURCES.reduce((sum, source) => sum + (team[source][type] ?? 0) + (member.personal[source][type] ?? 0), 0);
    return Math.round(total("skillPower") * 10 ** total("skillPowerPct") * perkScale(member.slot, "skill_power_pct"));
  });
  // Skill Mastery: each hero's own level, scaled by the account's mastery power.
  const masteryPower = styleScale(styles, "masteryPower", true) * accountScale("masteryPower");
  const masteryOf = (member) => (member.personal.upgrades.skillMasteryLevel ?? 0) * masteryPower;
  const wave = levels["mastery:wave"] ?? 0;
  // Veteran's skill: the copy with the most skill power counts.
  let veteran = null;
  members.forEach((member, index) => {
    if (member.hero.id !== "veteran") return;
    const mastery = 0.005 * masteryOf(member) * 100;
    veteran = {
      chance: Math.max(veteran?.chance ?? 0, 5 + Math.round(0.2 * skillPowers[index])),
      share: Math.max(veteran?.share ?? 0, Math.min(100, 5 + Math.round(0.5 * skillPowers[index]))),
      mastery: Math.max(veteran?.mastery ?? 0, mastery),
    };
  });

  // Sovereign's skill: Super Gold chance and amount for kills in range, and its mastery raises Ultra Gold
  // amount. Masteries count as fully stacked. The strongest copy counts.
  let sovereign = null;
  members.forEach((member, index) => {
    if (member.hero.id !== "sovereign") return;
    sovereign = {
      chance: Math.max(sovereign?.chance ?? 0, Math.round(5 + 0.2 * skillPowers[index])),
      amount: Math.max(sovereign?.amount ?? 0, 1.25 + 0.01 * skillPowers[index]),
      mastery: Math.max(sovereign?.mastery ?? 0, 0.1 * masteryOf(member) * 200),
    };
  });

  const heroes = members.map((member, index) => {
    const baseCrit = BASE_CRIT_CHANCE[member.hero.id] ?? 0;
    // A hero gets every "all heroes" bonus plus its own. Multipliers come back as logs.
    const totalFor = (type) => SOURCES.reduce(
      (sum, source) => sum + (team[source][type] ?? 0) + (member.personal[source][type] ?? 0),
      type === "critChance" ? baseCrit : 0,
    );
    const hit = tierRange(BONUS_GROUPS.damage, totalFor);
    const goldTotal = !sovereign ? totalFor : (type) => totalFor(type)
      + (type === "goldSuperChance" ? sovereign.chance : 0) + (type === "goldSuperAmount" ? log(sovereign.amount) : 0)
      + (type === "goldUltraAmount" ? log(1 + sovereign.mastery) : 0);
    const gold = withSpell(goldSpell, BONUS_GROUPS.gold, goldTotal);
    const expTotal = !veteran ? totalFor : (type) => totalFor(type)
      + (type === "expSuperChance" ? veteran.chance : 0) + (type === "expSuperAmount" ? log(1 + veteran.mastery) : 0);
    const exp = withSpell(spell, BONUS_GROUPS.exp, expTotal);
    const skillPower = skillPowers[index];
    // A kill gives (1 + flat EXP) x EXP% before crits.
    const baseExp = log(1 + totalFor("killExp")) + totalFor("rankExp");
    const bossExp = log(BOSS_BASE) + totalFor("bossExp");
    const bossGold = log(BOSS_BASE) + totalFor("bossGold");
    const killGold = totalFor("killGold");
    // Damage per second only gains from attack speed up to the cap.
    const baseSpeed = BASE_ATTACK_SPEED[member.hero.id] ?? 1;
    const perSecond = Math.min(baseSpeed * 10 ** totalFor("attSpeed"), ATTACK_SPEED_CAP + totalFor("attSpeedMax"));
    const dps = totalFor("damage") + log(perSecond / baseSpeed);
    // For the Immortal Boss: attack rate and what shortens or lengthens the hero's skill.
    const ownAndShared = (...types) => [
      ...[...member.milestones, ...member.synergies].filter((bonus) => bonus.scope !== "global"),
      ...(member.style.bonuses ?? []).filter((bonus) => !bonus.isGlobal),
      ...members.flatMap((other) => [...other.milestones, ...other.synergies].filter((bonus) => bonus.scope === "global")),
    ].filter((bonus) => types.includes(bonus.type) || types.includes(bonus.statKey));
    const immortal = boost !== "damage" ? undefined : {
      perSecond,
      sp: skillPower,
      mastery: masteryOf(member),
      cd: ownAndShared("skillCd", "skillCooldown").reduce((left, bonus) => left * Math.max(0.05, 1 - Math.abs(bonus.amount) / 100), 1),
      duration: ownAndShared("skillDuration").reduce((sum, bonus) => sum + bonus.amount, 0),
      instant: ownAndShared("instantSkillChance").reduce((sum, bonus) => sum + bonus.amount, 0),
    };
    return {
      immortal,
      heroId: member.hero.id,
      skillPower,
      damage: {
        average: hit.average + dps,
        min: hit.min + dps,
        max: hit.max + dps,
        damage: totalFor("damage"),
        attSpeed: totalFor("attSpeed"),
        perSecond,
        ...tierStats(hit),
        skillPower,
      },
      gold: {
        average: gold.average + killGold, min: gold.min + killGold, max: gold.max + killGold,
        bonus: killGold, bossBonus: totalFor("bossGold"),
        boss: gold.average + killGold + bossGold, bossMin: gold.min + killGold + bossGold, bossMax: gold.max + killGold + bossGold,
        ...tierStats(gold),
        ...(goldSpell ? { spellChance: goldSpell.chance, spellUptime: goldSpell.uptime * 100, spellBoost: logSum([log(1 - goldSpell.uptime), log(goldSpell.uptime) + goldSpell.multiplier]) } : {}),
      },
      exp: {
        average: exp.average + baseExp, min: exp.min + baseExp, max: exp.max + baseExp,
        flat: totalFor("killExp"), bonus: totalFor("rankExp"), bossBonus: totalFor("bossExp"),
        boss: exp.average + baseExp + bossExp, bossMin: exp.min + baseExp + bossExp, bossMax: exp.max + baseExp + bossExp,
        ...tierStats(exp),
        ...(veteran ? { shareChance: veteran.share } : {}),
        ...(spell ? { spellChance: spell.chance, spellUptime: spell.uptime * 100, spellBoost: logSum([log(1 - spell.uptime), log(spell.uptime) + spell.multiplier]) } : {}),
      },
    };
  });

  if (boost === "damage") {
    const hits = maxHits(members.map((member, index) => ({
      id: member.hero.id,
      active: !levels["immortal:type"] || canAttackImmortal(levels["immortal:type"], member.hero.class),
      skillPower: skillPowers[index],
      mastery: masteryOf(member),
      baseDamage: member.hero.baseStats.damage,
      range: member.hero.baseStats.range,
      baseSpeed: BASE_ATTACK_SPEED[member.hero.id] ?? 1,
      total: (type) => SOURCES.reduce((sum, source) => sum + (team[source][type] ?? 0) + (member.personal[source][type] ?? 0),
        type === "critChance" ? BASE_CRIT_CHANCE[member.hero.id] ?? 0 : 0),
    })), levels, (total) => tierRange(BONUS_GROUPS.damage, total).top);
    heroes.forEach((hero, index) => {
      hero.damage.hit = hits[index].top;
      hero.immortal.logDmg = hits[index].base;
      hero.immortal.steps = tierRange(BONUS_GROUPS.damage, hits[index].total).steps
        .map((step) => ({ p: Math.min(1, Math.max(0, step.total / 100)), m: step.multiplier }));
    });
  }

  const energy = tierRange(BONUS_GROUPS.energy, teamTotal);
  const attackerStats = heroes[attacker] ?? heroes[0];
  const baseEnergy = log(1 + teamTotal("energyIncome")) + teamTotal("energyPct");
  const result = {
    skillPowers: heroes.map((hero) => hero.skillPower),
    heroes,
    ...(explain ? {
      explain: {
        skillPower: (index) => listSkillPower(members, team, added, index, skillPowers[index]),
      },
    } : {}),
    damage: { ...attackerStats.damage },
    gold: { ...attackerStats.gold },
    exp: { ...attackerStats.exp },
    energy: {
      average: energy.average + baseEnergy, min: energy.min + baseEnergy, max: energy.max + baseEnergy,
      flat: teamTotal("energyIncome"), bonus: teamTotal("energyPct"), ...tierStats(energy),
    },
  };

  // Best skill power among the copies of each tag / aura hero.
  const bestSkillPower = (heroId) => heroes.filter((hero) => hero.heroId === heroId)
    .reduce((best, hero) => (best === null || hero.skillPower > best ? hero.skillPower : best), null);
  const critBonus = energySkillBonus(energy.steps);
  // What each Skill Mastery adds to its hero's tag or aura.
  const bestMastery = (heroId) => members.filter((member) => member.hero.id === heroId).reduce((best, member) => Math.max(best, masteryOf(member)), 0);
  for (const [heroId, { group, kind }] of Object.entries(SKILL_HEROES)) {
    const skillPower = bestSkillPower(heroId);
    if (skillPower === null) continue;
    if (group === "energy") result.energy[kind] = energySkillAmount(ENERGY_BASE[kind](skillPower), baseEnergy, critBonus);
    else {
      const base = (kind === "tag" ? TAG_MULTIPLIER : AURA_MULTIPLIER)(skillPower);
      if (heroId === "archer") result[group][kind] = log(base + 0.0002 * bestMastery(heroId) * wave);
      else if (heroId === "ballista") result[group][kind] = log(base) + log(1 + 0.002 * bestMastery(heroId) * 100);
      else if (heroId === "hunter") result[group][kind] = log(base) + log(1 + 0.1 * bestMastery(heroId));
      else if (heroId === "rogue") result[group][kind] = log(base) + log(1 + 0.02 * bestMastery(heroId) * 200);
      else result[group][kind] = log(base);
    }
  }
  for (const group of ["gold", "exp"]) {
    const { tag, aura, average, min, max } = result[group];
    const skills = (tag ?? 0) + (aura ?? 0);
    if (tag !== undefined || aura !== undefined) result[group].boosted = average + skills;
    // The smallest and biggest a kill can be with the lineup's tags and auras on it.
    result[group].min = min + skills;
    result[group].max = max + skills;
    for (const key of ["boss", "bossMin", "bossMax"]) result[group][key] += skills;
  }
  const { tag, aura } = result.energy;
  if (tag !== undefined || aura !== undefined) result.energy.perKill = logSum([tag, aura].filter((value) => value !== undefined));

  // The biggest energy one wave can give: its payout with every crit level that can land, the income each
  // Arbalest's tag adds to it (Arbalest mastery), and one kill that is tagged and inside the Captain's aura.
  const arbalests = members.filter((member) => member.hero.id === "arbalest").length;
  const tagMastery = arbalests * Math.round(5 * bestMastery("arbalest"));
  result.energy.waveDrop = energyAd + logSum([baseEnergy + energy.top, ...(tagMastery ? [log(tagMastery) + energy.top] : []),
    ...(result.energy.perKill === undefined ? [] : [result.energy.perKill])]);

  // The energy from a batch of Power Mage spawns, all killed by the attacker inside the Captain's aura during one
  // use of its skill. The game pays Power Mages with the average crit, not a roll.
  const goldenChance = Math.min(1, ((levels["mage:golden"] ?? 0) + (levels["map:mageGolden"] ?? 0)) / 100);
  const attackerHero = (slots[attacker] ?? slots[0])?.heroId;
  const killerRank = heroLevels[attackerHero]?.["attribute:personal:powerMageEnergy"] ?? 0;
  const mage = baseEnergy + energy.average + log(POWER_MAGE_BASE) + log(levels["mage:mult"] ?? 1) + log(1 + 0.1 * killerRank)
    + teamTotal("powerMageEnergy") + log(1 + 0.15 * waveEffect * (levels["wave:mageEnergy"] ?? 0));
  const perSpawn = (levels["mage:spawns"] ?? 3) + (levels["map:mageSpawns"] ?? 0) + Math.round(3 * waveEffect * (levels["wave:mageSpawns"] ?? 0));
  const manual = perSpawn * (levels["mage:manualSpawns"] ?? MAGE_SPAWNS);
  const perAutoSpawn = levels["mage:autoCount"] ?? 0;
  const automated = perAutoSpawn * (levels["mage:autoSpawns"] ?? MAGE_SPAWNS);
  const autoGoldenChance = Math.min(1, 0.5 * goldenChance + (levels["mage:autoGolden"] ?? 0) / 100);
  // Captain mastery: each Mage killed adds a stack for the ones after it, up to the cap.
  const stackSize = 0.08 * bestMastery("captain");
  const payout = (stacks, extra) => {
    const paid = mage + extra + log(1 + stackSize * stacks);
    return energyAd + (aura === undefined ? paid : logSum([paid, aura]));
  };
  // Spawns are killed in turn: manual, automation, manual, automation.
  const order = [];
  for (let spawn = 0; spawn * perSpawn < manual || spawn * perAutoSpawn < automated; spawn += 1) {
    if (spawn * perSpawn < manual) order.push(...Array(perSpawn).fill(false));
    if (spawn * perAutoSpawn < automated) order.push(...Array(perAutoSpawn).fill(true));
  }
  const kills = order.map((auto, index) => ({
    auto, stacks: Math.min(index, MAGE_STACKS), extra: auto ? log(levels["boost:mageAuto"] ?? 1) : 0,
  }));
  // Golden Mages pay ten times. Minimum: none golden. Average: at the golden chance. Maximum: all golden.
  const goldenBoost = { min: 0, average: log(1 + 9 * goldenChance), max: 1 };
  const autoGoldenBoost = { ...goldenBoost, average: log(1 + 9 * autoGoldenChance) };
  const sum = (list) => (list.length ? logSum(list) : undefined);
  const batch = (wanted) => Object.fromEntries(Object.keys(goldenBoost)
    .map((key) => [key, sum(kills.filter(wanted).map((kill) => payout(kill.stacks, kill.extra + (kill.auto ? autoGoldenBoost : goldenBoost)[key])))]));
  // One Mage, normal and golden, to check against the game.
  const single = (stacks, extra = 0) => ({ normal: payout(stacks, extra), golden: payout(stacks, extra + goldenBoost.max) });
  const autoExtra = log(levels["boost:mageAuto"] ?? 1);
  const total = batch(() => true);
  result.energy.mageDrop = total.average ?? 0;
  result.energy.mage = {
    // Every Mage in the order killed, only worked out for the lineup being shown.
    ...(explain ? { list: kills.map((kill) => ({ auto: kill.auto, ...batch((other) => other === kill) })) } : {}),
    perSpawn, perAutoSpawn, goldenChance: 100 * goldenChance, autoGoldenChance: 100 * autoGoldenChance, stacking: stackSize > 0,
    manualCount: manual, autoCount: automated,
    manual: batch((kill) => !kill.auto), auto: batch((kill) => kill.auto), total,
    one: { manual: single(0), auto: single(0, autoExtra) }, full: single(MAGE_STACKS),
  };
  return result;
}
