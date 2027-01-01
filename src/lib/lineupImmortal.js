// An estimate of the Immortal Boss fight, from the game code:
// - Each hit adds log10(its damage) to the score, x1.1 / 1.25 / 1.5 / 1.6 on a Critical / Super / Ultra / Divine.
//   So the number of hits matters far more than their size.
// - Silver and Gold halve the immune class, Diamond stops it attacking, and Master lets only one class attack, or
//   with no immunity counts skill hits only.
// Not modelled: range and positions, how long the boss takes to get through (Frost, Teleport, Confuse, Stun),
// skill resets from spells, and game speed, which multiplies every hit count equally.

export const IMMORTAL_TYPES = [
  { key: "bronze", label: "Bronze (no immunity)" },
  ...["melee", "mage", "range"].map((cls) => ({ key: `half:${cls}`, label: `Silver / Gold: ${cls} immune (half)` })),
  ...["melee", "mage", "range"].map((cls) => ({ key: `diamond:${cls}`, label: `Diamond: ${cls} immune` })),
  ...["melee", "mage", "range"].map((cls) => ({ key: `master:${cls}`, label: `Master: only ${cls} can attack` })),
  { key: "master:skills", label: "Master: no immunity (skills only)" },
];

// Each hero's skill in the game files: [active seconds, cooldown seconds].
const SKILL_TIMES = { militia: [1, 24], apprentice: [10, 24], scout: [1, 20], viking: [10, 24], druid: [10, 28], hunter: [1, 20], ninja: [10, 20], sorcerer: [3, 32], forester: [10, 20], assassin: [10, 32], witch: [10, 28], archer: [1, 20], peacekeeper: [10, 24], wizard: [10, 28], ranger: [10, 24], samurai: [10, 24], elementalist: [3, 32], arbalest: [1, 28], paladin: [10, 28], battlemage: [10, 28], sniper: [1, 24], gladiator: [10, 24], spelldancer: [10, 28], rogue: [10, 28], berserker: [10, 28], skymage: [1, 32], ballista: [10, 28], chieftan: [3, 28], warlock: [10, 28], crusader: [10, 24], champion: [3, 24], templar: [10, 28], captain: [10, 32], warlord: [10, 24], necromancer: [10, 32], warden: [10, 24], praetorian: [10, 28], sovereign: [10, 28], deadeye: [10, 28], titan: [10, 32], dicemaster: [10, 32], veteran: [10, 32] };
// Skills whose length Skill Duration doesn't change, and the ones it changes by only part.
const FIXED_LENGTH = ["militia", "champion", "skymage", "scout", "hunter", "archer", "arbalest", "sniper"];
const DURATION_SHARE = { chieftan: 0.5, sorcerer: 0.3, elementalist: 0.3 };
// Skills that hit the boss once each time they are used.
const ONE_HIT_SKILLS = ["militia", "scout", "sniper", "chieftan"];
const CRIT_FACTOR = [1, 1.1, 1.25, 1.5, 1.6];
// Extra arrows per attack from the Agility spell, on average.
const AGILITY_SHOTS = 1.5;

// Whether a hero of a class can attack this Immortal. A hero that can't never uses its skill either.
export function canAttackImmortal(type, heroClass) {
  const [kind, cls] = (type ?? "").split(":");
  if (kind === "master" && cls !== "skills") return heroClass === cls;
  return !(kind === "diamond" && heroClass === cls);
}

// What the lineup's skills add for everyone. Copies don't stack these: the strongest counts.
function teamEffects(cast, cooldownSpeed, tripleShot) {
  const best = (id, key) => cast(id)?.[key] ?? 0;
  const times = (value) => `×${Number(value.toFixed(value < 10 ? 2 : 0)).toLocaleString()}`;
  const list = [
    ["druid", (sp, known) => `Damage ${times((1.5 + 0.05 * sp) * (1 + 0.3 * known))}`],
    ["necromancer", (sp) => `Damage and attack speed ${times(1.5 + 0.05 * sp)}`],
    ["witch", (sp, known) => `Curse and its mastery: damage ${times((1.5 + 0.05 * sp) * (1 + 2 * known))}`],
    ["apprentice", (sp, known) => known && `Mastery: damage ${times(1 + known)}`],
    ["sorcerer", (sp, known) => known && `Mastery: damage ${times(1 + 0.2 * known)}`],
    ["elementalist", (sp, known) => known && `Mastery: damage ${times(1 + 0.15 * known)}`],
    ["skymage", (sp, known) => known && `Mastery: damage ${times(1 + 0.3 * known)}`],
    ["battlemage", (sp) => `+${Math.round(1 + sp).toLocaleString()}% crit chance`],
    ["spelldancer", (sp, known) => `Crit damage ${times((1.5 + 0.05 * sp) * (1 + 6 * known))}`],
    ["titan", (sp) => `+${Math.round(5 + 0.2 * sp).toLocaleString()}% super crit chance, super crit damage ${times(1.25 + 0.01 * sp)}`],
    ["wizard", () => tripleShot > 0 && `Triple shot on ${Math.round(tripleShot * 100)}% of attacks`],
    ["warlock", () => `Skill cooldowns run ${times(cooldownSpeed)} faster`],
  ];
  return list.flatMap(([heroId, describe]) => {
    const text = cast(heroId) && describe(best(heroId, "sp"), best(heroId, "mastery"));
    return text ? [{ heroId, text }] : [];
  });
}

// Returns the damage score per second of game time, the hits behind it and each hero's share.
export function immortalScore(result, slots, heroesById, type) {
  const [kind, cls] = type.split(":");
  const skillsOnly = kind === "master" && cls === "skills";
  const classOf = (id) => heroesById[id].class;
  const canAttack = (id) => canAttackImmortal(type, classOf(id));
  // The strongest copy of a hero that can attack, or null.
  const caster = (id) => (canAttack(id)
    ? slots.reduce((top, slot, index) => (slot.heroId === id && !(top?.sp >= result.heroes[index].immortal.sp) ? result.heroes[index].immortal : top), null)
    : null);
  const warlock = caster("warlock");
  // Warlock's skill speeds up cooldowns while it is on, and its mastery can reset them.
  let cooldownSpeed = 1;
  if (warlock) {
    const boost = 0.5 + 0.05 * warlock.sp;
    const [active, cooldown] = SKILL_TIMES.warlock;
    const length = active + warlock.duration;
    cooldownSpeed = 1 + boost * (length / (length + (cooldown * warlock.cd) / (1 + boost)));
  }
  const warlockReset = 3 * (warlock?.mastery ?? 0);
  const tripleShot = Math.min(1, (5 * (caster("wizard")?.mastery ?? 0)) / 100);

  let total = 0;
  let hits = 0;
  const rows = [];
  slots.forEach((slot, index) => {
    const id = slot.heroId;
    if (!canAttack(id)) return;
    const hero = result.heroes[index].immortal;
    // The average score of one hit, over every crit outcome.
    const worth = (extra) => {
      let reach = 1;
      let bonus = 0;
      const reaches = [1];
      const bonuses = [0];
      for (const step of hero.steps) {
        reach *= step.p;
        bonus += step.m;
        reaches.push(reach);
        bonuses.push(bonus);
      }
      return reaches.reduce((sum, value, tier) => sum + (value - (reaches[tier + 1] ?? 0)) * CRIT_FACTOR[tier] * Math.max(0, hero.logDmg + extra + bonuses[tier]), 0);
    };
    let [active, cooldown] = SKILL_TIMES[id] ?? [10, 28];
    if (!FIXED_LENGTH.includes(id)) active += hero.duration * (DURATION_SHARE[id] ?? 1);
    const reset = Math.min(100, hero.instant + warlockReset + (id === "sniper" ? 5 * hero.mastery : 0)) / 100;
    const cycle = active + ((1 - reset) * cooldown * hero.cd) / cooldownSpeed + 1 / hero.perSecond;

    const attacks = skillsOnly ? 0 : hero.perSecond * (1 + 2 * tripleShot + AGILITY_SHOTS);
    let skillHits = 0;
    let extra = 0;
    if (id === "champion") {
      skillHits = (8 + 0.5 * hero.sp) / cycle;
      extra = Math.log10(1 + 0.1 * hero.sp);
    } else if (id === "samurai" || id === "forester") skillHits = active / cycle;
    else if (ONE_HIT_SKILLS.includes(id)) skillHits = 1 / cycle;

    const points = (kind === "half" && classOf(id) === cls ? 0.5 : 1) * (attacks * worth(0) + skillHits * worth(extra));
    total += points;
    hits += attacks + skillHits;
    rows.push({ heroId: id, points, hits: attacks + skillHits, attacks, skillHits });
  });
  return { total, hits, rows, effects: teamEffects(caster, cooldownSpeed, tripleShot) };
}
