// The biggest single hit each hero in a lineup can land, following the game's code: every skill in the
// lineup is active, auras reach everyone, every debuff is on the same enemy and the hit rolls its highest crit.
// As in lineupSim, multipliers are base-10 logarithms ("log") and chances are plain numbers.

const log = Math.log10;
// Kills a hero's skill is assumed to have stacked for the masteries the game doesn't cap.
export const DEFAULT_STACKS = 100;
// Seconds a skill stays up: 10 plus the Skill Power spell's extra.
const SKILL_SECONDS = 15;
// Attacks per second stop here (plus ascension levels); speed past it becomes damage instead.
const SPEED_CAP = 10;

// members: [{ id, rank, total(stat), skillPower, mastery (level x mastery power), baseDamage, range,
// baseSpeed }]. levels: account levels. crit(total): the best roll. Returns one log hit per member.
export function maxHits(members, levels, crit) {
  const stacks = levels["damage:stacks"] ?? DEFAULT_STACKS;
  // Copies of a hero don't stack an aura or debuff: the one with the most skill power counts.
  // A hero marked as not active can't attack, so it never uses its skill.
  const active = members.filter((member) => member.active !== false);
  const best = (id, value) => active.filter((member) => member.id === id).reduce((top, member) => Math.max(top, value(member)), -Infinity);
  const has = (id) => active.some((member) => member.id === id);
  const power = (id) => best(id, (member) => member.skillPower);
  const mastery = (id) => best(id, (member) => member.mastery);

  // What reaches every hero: chances add, multipliers are logs.
  const aura = {};
  const add = (stat, amount) => { aura[stat] = (aura[stat] ?? 0) + amount; };
  const times = (stat, factor) => add(stat, log(factor));
  // What is on the enemy.
  let debuff = 0;
  if (has("druid")) times("damage", (1.5 + 0.05 * power("druid")) * (1 + 0.02 * mastery("druid") * SKILL_SECONDS));
  if (has("necromancer")) {
    const roll = 1.5 + 0.05 * power("necromancer");
    const known = mastery("necromancer");
    times("damage", roll);
    times("attSpeed", roll);
    if (known > 0) {
      times("critDmg", 1.05 + 0.25 * known);
      times("superCritDmg", 1.03 + 0.15 * known);
      times("ultraCritDmg", 1.01 + 0.05 * known);
    }
  }
  if (has("wizard")) times("attSpeed", 1.5 + 0.05 * power("wizard"));
  if (has("battlemage")) {
    add("critChance", 1 + power("battlemage"));
    add("ultraCritChance", 40 * mastery("battlemage"));
  }
  if (has("spelldancer")) times("critDmg", (1.5 + 0.05 * power("spelldancer")) * (1 + 6 * mastery("spelldancer")));
  if (has("titan")) {
    add("superCritChance", 5 + 0.2 * power("titan"));
    times("superCritDmg", 1.25 + 0.01 * power("titan"));
    add("ultraCritChance", 2 * mastery("titan"));
    times("ultraCritDmg", 1 + 0.5 * mastery("titan"));
  }
  if (has("witch")) debuff += log((1.5 + 0.05 * power("witch")) * (1 + 2 * mastery("witch")));
  if (has("apprentice")) debuff += log(1 + mastery("apprentice"));
  if (has("sorcerer")) debuff += log(1 + 0.2 * mastery("sorcerer"));
  if (has("elementalist")) debuff += log(1 + 0.15 * mastery("elementalist"));
  if (has("skymage")) debuff += log(1 + 0.3 * mastery("skymage")); // one teleport

  return members.map((member) => {
    const { id, skillPower: sp, mastery: known } = member;
    const own = {};
    const self = (stat, amount) => { own[stat] = (own[stat] ?? 0) + amount; };
    const boost = (stat, factor) => self(stat, log(factor));
    let skill = 1; // multiplies the hit
    let speed = 1;
    if (id === "militia") skill = 3 + 0.3 * sp;
    else if (id === "viking") { skill = 1 + 0.01 * known * 500; speed = 2 + 0.1 * sp; }
    else if (id === "ninja") skill = (5 + 0.5 * sp) * (1 + 0.25 * known);
    else if (id === "assassin") { skill = 1 + 0.5 * known * stacks; speed = 1 + 0.05 * known * stacks; }
    else if (id === "peacekeeper") skill = (1 + (0.05 + 0.005 * sp) * 99) * (1 + 0.25 * known * stacks);
    else if (id === "gladiator") {
      skill = 1 + stacks * (0.4 + 0.04 * sp);
      boost("superCritDmg", 1 + 0.35 * known * stacks);
    } else if (id === "chieftan") skill = (2.5 + 0.25 * sp) * (1 + 1.5 * known);
    else if (id === "champion") skill = 1 + 0.1 * sp;
    else if (id === "warlord") {
      skill = 2 + 0.1 * sp;
      speed = 1.5 + 0.05 * sp;
      self("superCritChance", 5 * known);
      boost("superCritDmg", 1 + known);
    } else if (id === "scout") skill = 7.5 + 0.75 * sp;
    else if (id === "ranger") {
      skill = 2.5 + 0.25 * sp;
      boost("ultraCritDmg", 1 + 5 * known);
    } else if (id === "sniper") skill = 5 + 0.5 * sp;
    else if (id === "warden") {
      // Its mastery grows with the distance to the enemy, taken as its range with the skill on.
      skill = (1.5 + 0.05 * sp) * (1 + 0.3 * known * member.range * 1.25);
      speed = 2 + 0.1 * sp;
    } else if (id === "praetorian") {
      self("superCritChance", 10 + sp);
      boost("superCritDmg", 1.5 + 0.05 * sp);
      self("ultraCritChance", 3 * known);
      boost("ultraCritDmg", 1 + 1.5 * known);
    } else if (id === "deadeye") {
      skill = 2.5 + 0.15 * sp;
      speed = 1.75 + 0.1 * sp;
      self("ultraCritChance", 3 + 0.3 * sp);
      boost("superCritDmg", 1 + 0.5 * known);
    } else if (id === "dicemaster") {
      self("critChance", 15 + 2 * sp);
      self("superCritChance", 10 + sp);
      self("ultraCritChance", 5 + 0.5 * sp);
    }
    const total = (stat) => member.total(stat) + (aura[stat] ?? 0) + (own[stat] ?? 0);
    const attacks = member.baseSpeed * speed * 10 ** total("attSpeed");
    const overflow = log(1 + 0.1 * Math.max(0, attacks - SPEED_CAP - member.total("attSpeedMax")));
    // A hero's listed damage over 10 is what it gets from each point of level damage.
    // top: the biggest hit; base: a hit without the hero's own skill or a crit; total: the stats behind it.
    const base = (levels["damage:base"] ?? 0) + log(member.baseDamage / 10) + total("damage") + overflow + debuff;
    return { top: base + log(skill) + crit(total), base, total };
  });
}
