// Reads an export of the game's save (Windows .reg or Mac .plist) in the browser. Nothing is uploaded, and only heroes,
// upgrade levels and lineups are kept: account names, ids and tokens in the file are ignored.

import heroesData from "../data/heroes.json";
import mapsData from "../data/maps.json";

// Upgrade key (see lineupUpgrades) -> field name in the save.
const UPGRADE_FIELDS = {
  "research:Combat:damage_i": "researchDmg1",
  "research:Combat:attack_speed_i": "researchAttSpeed",
  "research:Combat:crit_chance": "researchCritChance",
  "research:Combat:damage_ii": "researchDmg2",
  "research:Combat:super_crit_damage": "researchSuperCritDmg",
  "research:Combat:damage_iii": "researchDmg3",
  "research:Combat:damage_iv": "researchDmg4",
  "research:Combat:damage_v": "researchDmg5",
  "research:Combat:attack_speed_ii": "researchAttSpeed2",
  "research:Combat:damage_vi": "researchDmg6",
  "research:Resources:kill_gold_i": "researchKillGold1",
  "research:Resources:rank_exp": "researchKillExp",
  "research:Resources:kill_gold_ii": "researchKillGold2",
  "research:Resources:boss_exp": "researchBossExp",
  "research:Resources:super_gold_amount": "researchBonusGoldAmt",
  "research:Resources:super_exp_amount": "researchBonusExpAmt",
  "research:Resources:kill_gold_iii": "researchKillGold3",
  "research:Resources:kill_gold_iv": "researchKillGold4",
  "research:Resources:kill_gold_v": "researchKillGold5",
  "research:Resources:kill_gold_vi": "researchKillGold6",
  "research:Resources:rank_exp_pct": "researchKillExpPct",
  "powerups:Combat:damage_i": "prestigeDmg1",
  "powerups:Combat:crit_damage": "prestigeCritDmg",
  "powerups:Combat:super_crit_chance": "prestigeSuperCritChance",
  "powerups:Combat:damage_ii": "prestigeDmg2",
  "powerups:Combat:skill_power_i": "prestigeSkillPower",
  "powerups:Combat:damage_iii": "prestigeDmg3",
  "powerups:Combat:damage_iv": "prestigeDmg4",
  "powerups:Combat:damage_v": "prestigeDmg5",
  "powerups:Combat:damage_vi": "prestigeDmg6",
  "powerups:Combat:skill_power_ii": "prestigeSkillPower2",
  "powerups:Combat:damage_vii": "prestigeDmg7",
  "powerups:Resources:kill_gold_i": "prestigeKillGold1",
  "powerups:Resources:rank_exp": "prestigeKillExp",
  "powerups:Resources:energy_income_i": "prestigeEnergyIncome",
  "powerups:Resources:super_gold_chance": "prestigeBonusGoldChance",
  "powerups:Resources:super_exp_chance": "prestigeBonusExpChance",
  "powerups:Resources:kill_gold_ii": "prestigeKillGold2",
  "powerups:Resources:boss_gold": "prestigeBossGold",
  "powerups:Resources:super_energy_chance": "prestigeBonusEnergyChance",
  "powerups:Resources:kill_gold_iii": "prestigeKillGold3",
  "powerups:Resources:kill_gold_iv": "prestigeKillGold4",
  "powerups:Resources:kill_gold_v": "prestigeKillGold5",
  "powerups:Resources:kill_gold_vi": "prestigeKillGold6",
  "powerups:Resources:energy_income_ii": "prestigeEnergyIncome2",
  "powerups:Resources:rank_exp_pct": "prestigeKillExpPct",
  "powerups:Resources:ultra_gold_chance": "prestigeUltraGoldChance",
  "powerups:Resources:kill_gold_vii": "prestigeKillGold7",
  "powerups:Resources:ultra_energy_chance": "prestigeUltraEnergyChance",
  "tech:Tech:attack_speed": "techAttSpeed",
  "tech:Tech:crit_chance": "techCritChance",
  "tech:Tech:crit_damage": "techCritDmg",
  "tech:Tech:boss_exp": "techBossExp",
  "tech:Tech:boss_gold": "techBossGold",
  "tech:Tech:energy_income_i": "techEnergyIncome",
  "tech:Supreme Tech:energy_income_ii": "supTechEnergyIncome2",
  "tech:Supreme Tech:damage_iii": "supTechDamage3",
  "tech:Supreme Tech:kill_gold_iii": "supTechGold3",
  "tournament:Combat:damage_i": "tournDmg1",
  "tournament:Combat:super_crit_chance": "tournSuperCritChance",
  "tournament:Combat:super_crit_damage": "tournSuperCritDmg",
  "tournament:Combat:damage_ii": "tournDmg2",
  "tournament:Combat:skill_power": "tournSkillPower",
  "tournament:Resources:kill_gold_i": "tournKillGold1",
  "tournament:Resources:rank_exp": "tournKillExp",
  "tournament:Resources:super_gold_chance": "tournBonusGoldChance",
  "tournament:Resources:super_exp_chance": "tournBonusExpChance",
  "tournament:Resources:super_energy_chance": "tournBonusEnergyChance",
  "tournament:Resources:energy_income": "tournEnergyIncome",
  "tournament:Resources:kill_gold_ii": "tournKillGold2",
  "tournament:Resources:super_gold_amount": "tournBonusGoldAmt",
  "tournament:Resources:super_exp_amount": "tournBonusExpAmt",
  "tournament:Resources:super_energy_amount": "tournBonusEnergyAmt",
  "tournament:Resources:ultra_energy_chance": "tournUltraEnergyChance",
  "tickets:Combat:damage_i": "ticketDamage1",
  "tickets:Combat:crit_damage": "ticketCritDamage",
  "tickets:Combat:crit_chance": "ticketCritChance",
  "tickets:Combat:super_crit_damage": "ticketSuperCritDamage",
  "tickets:Combat:super_crit_chance": "ticketSuperCritChance",
  "tickets:Combat:damage_ii": "ticketDamage2",
  "tickets:Combat:damage_iii": "ticketDamage3",
  "tickets:Combat:skill_power": "ticketSkillPower",
  "tickets:Resources:super_gold_amount": "ticketSuperGoldAmount",
  "tickets:Resources:super_gold_chance": "ticketSuperGoldChance",
  "tickets:Resources:energy_income": "ticketEnergyIncome",
  "tickets:Resources:kill_gold_ii": "ticketGold2",
  "tickets:Resources:rank_exp_pct": "ticketRankExp2",
  "tickets:Resources:kill_gold_iii": "ticketGold3",
  "tickets:Resources:ultra_gold_chance": "ticketUltraGoldChance",
  "tickets:Resources:ultra_exp_chance": "ticketUltraExpChance",
  "tickets:Other:kill_gold_i": "ticketGold1",
  "gems:Combat:damage": "gemsDmg",
  "gems:Combat:super_crit_chance": "gemsSuperCritChance",
  "gems:Combat:super_crit_damage": "gemsSuperCritDmg",
  "gems:Combat:skill_power": "gemsSkillPower",
  "gems:Resources:kill_gold": "gemsKillGold",
  "gems:Resources:energy_income": "gemsEnergyIncome",
  "ultimus:Melee Boss:damage_i": "ultimusDmg2",
  "ultimus:Melee Boss:ultra_crit_chance": "ultimusUltraCritChance",
  "ultimus:Melee Boss:ultra_crit_damage": "ultimusUltraCritDamage",
  "ultimus:Mage Boss:energy_income_i": "ultimusEnergyIncome",
  "ultimus:Mage Boss:ultra_energy_chance": "ultimusUltraEnergyChance",
  "ultimus:Mage Boss:ultra_energy_amount": "ultimusUltraEnergyAmount",
  "ultimus:Range Boss:kill_gold_i": "ultimusKillGold",
  "ultimus:Range Boss:rank_exp": "ultimusRankExp",
  "ultimus:Range Boss:ultra_gold_chance": "ultimusUltraGoldChance",
  "ultimus:Range Boss:ultra_gold_amount": "ultimusUltraGoldAmount",
  "ultimus:Range Boss:ultra_exp_chance": "ultimusUltraExpChance",
  "ultimus:Range Boss:ultra_exp_amount": "ultimusUltraExpAmount",
  "ultimus:Range Boss:boss_gold": "ultimusBossGold",
  "ultimus:Supreme Boss:damage_ii": "ultimusDmg",
  "ultimus:Supreme Boss:kill_gold_ii": "ultimusKillGold2",
  "ultimus:Supreme Boss:energy_income_ii": "ultimusEnergyIncome2",
  "ultimus:Supreme Boss:rank_exp_pct": "ultimusRankExpPct",
  "mastery:Combat:damage": "masteryDamage",
  "mastery:Combat:ultra_crit_damage": "masteryUltraCritDmg",
  "mastery:Combat:skill_power": "masterySkillPower",
  "mastery:Resources:kill_gold": "masteryKillGold",
  "mastery:Resources:ultra_gold_amount": "masteryUltraGoldAmount",
  "mastery:Resources:energy_income": "masteryEnergyIncome",
  "mastery:Resources:ultra_energy_amount": "masteryUltraEnergyAmount",
  "mastery:Resources:rank_exp_pct": "masteryRankExpPct",
  "mastery:Bosses:boss_gold": "masteryBossGold",
  "mastery:Bosses:boss_exp": "masteryBossExp",
  "runes:Common:damage_i": "runeDmg1",
  "runes:Common:kill_gold_i": "runeKillGold1",
  "runes:Common:attack_speed": "runeAttSpeed",
  "runes:Common:crit_damage": "runeCritDmg",
  "runes:Uncommon:rank_exp_i": "runeKillExp1",
  "runes:Uncommon:crit_chance": "runeCritChance",
  "runes:Uncommon:super_gold_amount": "runeBonusGoldAmt",
  "runes:Rare:damage_ii": "runeDmg2",
  "runes:Rare:kill_gold_ii": "runeKillGold2",
  "runes:Rare:super_exp_amount": "runeBonusExpAmt",
  "runes:Epic:rank_exp_ii": "runeKillExp2",
  "runes:Epic:super_crit_damage": "runeSuperCritDmg",
  "runes:Legendary:damage_iii": "runeDmg3",
  "runes:Legendary:kill_gold_iii": "runeKillGold3",
  "runes:Legendary:super_crit_chance": "runeSuperCritChance",
  "runes:Legendary:super_energy_amount": "runeBonusEnergyAmt",
  "runes:Mythic:damage_iv": "runeDmg4",
  "runes:Mythic:kill_gold_iv": "runeKillGold4",
  "runes:Mythic:energy_income_i": "runeEnergyIncome",
  "runes:Supreme I:damage_v": "runeDmg5",
  "runes:Supreme I:kill_gold_v": "runeKillGold5",
  "runes:Supreme I:energy_income_ii": "runeEnergyIncome2",
  "runes:Supreme II:ultra_gold_chance": "runeUltraGoldChance",
  "runes:Supreme II:energy_income_iii": "runeEnergyIncome3",
  "runes:Supreme II:ultra_crit_damage": "runeUltraCritDmg",
  "runes:Supreme II:damage_vi": "runeDmg6",
  "runes:Supreme II:kill_gold_vi": "runeKillGold6",
  "runes:Supreme II:ultra_crit_chance": "runeUltraCritChance",
  "runes:Supreme II:ultra_energy_chance": "runeUltraEnergyChance",
  "runes:Supreme II:ultra_exp_chance": "runeUltraExpChance",
  "runes:Supreme II:ultra_gold_amount": "runeUltraGoldAmt",
  "runes:Master I:energy_income_iv": "runeMasterEnergyIncome4",
  "runes:Master I:rank_exp_iii": "runeMasterProgExp3",
  "runes:Master II:rank_exp": "runeMasterRankExpPct",
  "runes:Master II:energy_income_v": "runeMasterEnergyIncome5",
  "research:Combat:synergy_bonus": "researchSynergyBonus",
  "tech:Tech:rank_exp": "techKillExp",
  "tech:Tech:synergy_bonus": "techSynergyBonus",
  "tech:Tech:damage_i": "techDmg1",
  "tech:Tech:damage_ii": "techDmg2",
  "tech:Tech:kill_gold_i": "techKillGold1",
  "tech:Tech:kill_gold_ii": "techKillGold2",
  "tech:Supreme Tech:progressive_rank_exp": "supTechProgressiveExp",
  "tech:Supreme Tech:milestone_bonus": "supTechLevelMilestones",
  "tournament:Resources:progressive_rank_exp": "tournKillExpProgressive",
  "tickets:Resources:progressive_rank_exp": "ticketRankExp1",
  "gems:Combat:damage_progressive": "gemsDmgProgressive",
  "gems:Resources:progressive_rank_exp": "gemsKillExp",
  "gems:Resources:kill_gold_progressive": "gemsGoldProgressive",
  "mastery:Combat:milestone_bonus": "masteryMilestoneBonus",
  "research:Combat:damage_vii": "researchDmg7",
  "research:Combat:divine_crit_chance": "researchDivineCritChance",
  "powerups:Combat:divine_crit_damage": "prestigeDivineCritDmg",
  "powerups:Combat:synergy_bonus": "prestigeSynergyBonus",
  "powerups:Resources:kill_gold_viii": "prestigeKillGold8",
  "tech:Tech:divine_gold_chance": "techDivineGoldChance",
  "tech:Supreme Tech:divine_exp_amount": "supTechDivineExpAmount",
  "tournament:Combat:milestone_bonus": "tournMilestoneBonus",
  "tournament:Resources:divine_exp_chance": "tournDivineExpChance",
  "tickets:Resources:divine_gold_amount": "ticketDivineGoldAmount",
  "gems:Resources:divine_exp_chance": "gemsDivineExpChance",
  "ultimus:Melee Boss:divine_crit_damage": "ultimusDivineCritDmg",
  "ultimus:Mage Boss:divine_energy_amount": "ultimusDivineEnergyAmt",
  "ultimus:Range Boss:divine_gold_amount": "ultimusDivineGoldAmt",
  "ultimus:Supreme Boss:divine_energy_chance": "ultimusDivineEnergyChance",
  "mastery:Resources:divine_energy_chance": "masteryDivineEnergyChance",
  "runes:Supreme I:progressive_rank_exp_i": "runeKillExp3",
  "runes:Supreme II:progressive_rank_exp_ii": "runeKillExp4",
  "runes:Master I:damage_progressive_i": "runeMasterDmg7",
  "runes:Master II:damage_progressive_ii": "runeMasterDmg8",
  "runes:Master I:kill_gold_progressive_i": "runeMasterGold7",
  "runes:Master II:kill_gold_progressive_ii": "runeMasterGold8",
  "runes:Master II:skill_power": "runeMasterSkillPowerPct",
  "tech:Supreme Tech:damage_i_bonus": "supTechDmg1Bonus",
  "tech:Supreme Tech:kill_gold_i_bonus": "supTechGold1Bonus",
  "tech:Supreme Tech:boss_gold_max": "supTechBossGoldMaxLevel",
  "tech:Supreme Tech:rank_exp_bonus": "supTechExp1Bonus",
  "tech:Supreme Tech:crit_damage_max": "supTechCritDmgMaxLevel",
  "tech:Supreme Tech:boss_exp_max": "supTechBossExpMaxLevel",
  "tech:Supreme Tech:damage_ii_bonus": "supTechDmg2Bonus",
  "tech:Supreme Tech:kill_gold_ii_bonus": "supTechGold2Bonus",
};

Object.assign(UPGRADE_FIELDS, {
  "research:Combat:spell_duration": "researchSpellDuration",
  "tech:Tech:spell_duration": "techSpellDuration",
  "tech:Tech:spell_cooldown": "techSpellCd",
  "runes:Epic:spell_duration": "runeSpellDuration",
  "tournament:Combat:spell_duration": "tournSpellDuration",
  "powerups:Combat:spell_cooldown": "prestigeSpellCd",
  "tickets:Combat:instant_spell_chance": "ticketInstantSpellCdChance",
  "mastery:Combat:instant_spell_chance": "masteryInstantSpellCd",
  "spell:expLevel": "spellKillExp",
  "spell:goldLevel": "spellKillGold",
  "spell:accelerateLevel": "spellHeroSkillCd",
  "spell:challenge": "chalSpellLevels",
  "synergy:mastery12": "masterySynergy12Bonus",
  "mastery:prestige": "prestigeMasteryPower",
  "wave:killExp": "wavePerkKillExp",
  "wave:killGold": "wavePerkKillGold",
  "wave:energyIncome": "wavePerkEnergyIncome",
  "wave:mageEnergy": "wavePerkProducerEnergy",
  "wave:spellCd": "wavePerkSpellCd",
  "wave:rune": "runeWavePerkEffect",
  "wave:runeMaster": "runeMasterWavePerkEffect2",
  "wave:tournament": "tournWavePerkEffect",
  "wave:ticket": "ticketWavePerkEffect",
  "wave:mastery": "masteryWavePerksBonus",
  "mastery:ultimus": "ultimusMasterySkillPower",
  "mastery:rune": "runeMasterMasterySkillPower",
  "synergy:mastery34": "masterySynergy34Bonus",
});

// Map perks that change these figures: the calculator entry, the perk's number, its level in the save and
// its value at level 0 and per level. Map numbers are 0-based.
const MAP_PERKS = {
  0: [
    { key: "synergy:map12", perk: 1, level: "map1Perks_synergy12", base: 25, per: 5 },
    { key: "synergy:map34", perk: 2, level: "map1Perks_synergy34", base: 20, per: 5 },
    { key: "map:skillPower", perk: 4, level: "map1Perks_skillPowerPct", base: 3, per: 1 },
    { key: "mastery:map", perk: 7, level: "map1Perks_masterySkillPower", base: 3, per: 1 },
  ],
  1: [
    { key: "map:adBonus", perk: 12, level: "map2Perks_adBonus", base: 5, per: 1 },
    { key: "synergy:map56", perk: 9, level: "map2Perks_synergy56", base: 15, per: 3 },
    { key: "synergy:map78", perk: 10, level: "map2Perks_synergy78", base: 10, per: 2 },
    { key: "mastery:map", perk: 15, level: "map2Perks_masterySkillPower", base: 10, per: 2 },
    { key: "map:wavePerkEffect", perk: 13, level: "map2Perks_wavePerkEffect", base: 3, per: 1 },
    { key: "spell:mapInstant", perk: 11, level: "map2Perks_instantSpellChance", base: 1, per: 1 },
  ],
  2: [
    { key: "map:rankExp", perk: 17, level: "map3Perks_rankExpPct", base: 25, per: 1 },
    { key: "map:superExpChance", perk: 19, level: "map3Perks_superExpChance", base: 5, per: 1 },
    { key: "map:superExpAmount", perk: 20, level: "map3Perks_superExpAmount", base: 25, per: 5 },
    { key: "map:milestoneBonus", perk: 23, level: "map3Perks_milestoneBonus", base: 5, per: 1 },
  ],
  4: [
    { key: "map:damage", perk: 32, level: "map5Perks_damage", base: 75, per: 10 },
    { key: "map:attSpeed", perk: 34, level: "map5Perks_attSpeed", base: 15, per: 2 },
    { key: "map:superCritChance", perk: 36, level: "map5Perks_superCritChance", base: 15, per: 3 },
    { key: "map:superCritDmg", perk: 37, level: "map5Perks_superCritDmg", base: 75, per: 15 },
    { key: "map:killGold", perk: 33, level: "map5Perks_gold", base: 50, per: 10 },
    { key: "map:superGoldChance", perk: 38, level: "map5Perks_superGoldChance", base: 15, per: 3 },
    { key: "map:superGoldAmount", perk: 39, level: "map5Perks_superGoldAmount", base: 75, per: 15 },
  ],
  5: [{ key: "map:energyIncome", perk: 40, level: "map6Perks_energyIncome", base: 5, per: 1 },
    { key: "map:superEnergyChance", perk: 41, level: "map6Perks_superEnergyChance", base: 5, per: 1 },
    { key: "map:superEnergyAmount", perk: 42, level: "map6Perks_superEnergyAmount", base: 10, per: 5 },
    { key: "map:mageGolden", perk: 46, level: "map6Perks_powerMageGoldenChance", base: 2, per: 1 },
    { key: "map:mageSpawns", perk: 44, level: "map6Perks_powerMageSpawns", base: 1, per: 1 },
    { key: "map:spellCooldown", perk: 43, level: "map6Perks_spellCooldown", base: 15, per: 1 },
    { key: "spell:mapInstant", perk: 47, level: "map6Perks_instantSpellChance", base: 2, per: 1 }],
};
const MAP_PERK_KEYS = [...new Set([...Object.values(MAP_PERKS).flat().map((entry) => entry.key),
  "map:ultraExpChance", "map:ultraExpAmount", "map:expPenalty",
  "map:ultraGoldChance", "map:ultraGoldAmount", "map:goldPenalty",
  "map:ultraEnergyChance", "map:ultraEnergyAmount",
  "map:ultraCritChance", "map:ultraCritDmg", "map:damagePenalty"])];
const MAP_DAMAGE_PENALTY = { 5: 50 };
const ASTRAL_DAMAGE_DAY = { "map:damage": 100, "map:superCritChance": 10, "map:superCritDmg": 50, "map:ultraCritChance": 5, "map:ultraCritDmg": 25 };
// Rank EXP some maps take away, in percent.
const MAP_EXP_PENALTY = { 3: 35, 4: 50 };
const ASTRAL = 6;
// Astral Battleground changes daily; only Exp, Gold and Energy Day are worked out, as percents before the map's
// own bonus.
const MAP_GOLD_PENALTY = { 2: 35 };
const ASTRAL_ENERGY_DAY = { "map:energyIncome": 10, "map:superEnergyChance": 5, "map:superEnergyAmount": 25, "map:ultraEnergyChance": 2, "map:ultraEnergyAmount": 10 };
const ASTRAL_GOLD_DAY = { "map:killGold": 100, "map:superGoldChance": 10, "map:superGoldAmount": 50, "map:ultraGoldChance": 5, "map:ultraGoldAmount": 25 };
const ASTRAL_EXP_DAY = { "map:rankExp": 25, "map:superExpChance": 5, "map:superExpAmount": 25, "map:ultraExpChance": 2, "map:ultraExpAmount": 10 };
const ASTRAL_SKILL_DAY = { "map:skillPower": 5 };
// The perk that raises each day's bonuses.
const ASTRAL_GROUPS = new Map([[ASTRAL_DAMAGE_DAY, "map7Perks_dmgGroup1"], [ASTRAL_GOLD_DAY, "map7Perks_goldGroup2"],
  [ASTRAL_EXP_DAY, "map7Perks_expGroup3"], [ASTRAL_ENERGY_DAY, "map7Perks_energyGroup4"], [ASTRAL_SKILL_DAY, "map7Perks_skillGroup6"]]);

// Every map perk entry for a map, zero where it doesn't apply. The perk upgrades and two challenges raise them.
// all: every perk of the map that changes EXP, equipped or not (no map has more of those than perk slots).
function mapPerks(save, map, all = false, day = ASTRAL_EXP_DAY) {
  const bonus = (1 + 0.02 * (save.ultimusMapPerks ?? 0)) * (1 + 0.02 * (save.runeMapPerks ?? 0)) * (1 + 0.05 * (save.masteryMapPerks ?? 0))
    * (save.chalWave35kAllMaps ? 1.1 : 1) * (save.chal_lbIcons_unlockAll ? 1.1 : 1);
  const values = Object.fromEntries(MAP_PERK_KEYS.map((key) => [key, 0]));
  for (const entry of MAP_PERKS[map] ?? []) {
    const level = save[entry.level] ?? 0;
    // A level below zero means the perk isn't unlocked.
    if (level >= 0 && (all || save[`map${map + 1}Perks_equipped`]?.includes(entry.perk))) values[entry.key] = Math.round((entry.base + entry.per * level) * bonus);
  }
  values["map:expPenalty"] = MAP_EXP_PENALTY[map] ?? 0;
  values["map:goldPenalty"] = MAP_GOLD_PENALTY[map] ?? 0;
  values["map:damagePenalty"] = MAP_DAMAGE_PENALTY[map] ?? 0;
  if (map === ASTRAL) {
    const astral = (save.bgChal_astralMap_wave50k ? 1.15 : 1) * (1 + 0.02 * (save.runeMasterAstralMapPerks ?? 0))
      * bonus * (1 + 0.1 * (save[ASTRAL_GROUPS.get(day)] ?? 0));
    for (const [key, base] of Object.entries(day)) values[key] = Math.round(base * astral);
  }
  return values;
}

const WORKSHOP = "workshopLevelIdle";
// Each automation at the highest level the workshop lets it climb to. per: what a level of the workshop's
// amount upgrade is worth. superScale: how much a level of its Super tier adds to the amount.
const AUTOMATIONS = {
  gold: { name: "Gold", per: 5, superScale: 10 },
  exp: { name: "Exp", per: 1, superScale: 0.5 },
  energy: { name: "Energy", per: 1, superScale: 0.5 },
  damage: { name: "Damage", per: 10, superScale: 15 },
};
const times = (value) => `×${Number(value.toFixed(2)).toLocaleString()}`;

// The automation and ad that go with what a finder looks for, at the most the save allows. levels feed the
// calculator; rows list what was counted, as [name, figure]. The ad's amount also depends on the map's ad bonus perk.
function boostsFor(save, group) {
  const level = (field) => Number(plain(save[field])) || 0;
  const { name, per, superScale } = AUTOMATIONS[group];
  const levels = {};
  const rows = [];
  if (save[`functionUnlockedIdle${name}`]) {
    const top = level(`${WORKSHOP}${name}Max`);
    const amount = 1 + 0.01 * top * level(`${WORKSHOP}${name}Amount`) * per;
    const tier = Math.floor(top / 3);
    const chance = tier * level(`${WORKSHOP}${name}Super`);
    const superAmount = 1 + 0.01 * chance * superScale;
    Object.assign(levels, { "boost:auto": amount, "boost:autoSuperChance": chance, "boost:autoSuperAmount": superAmount });
    rows.push([`${name === "Exp" ? "EXP" : name} automation (level ${top})`, group === "gold" ? `${times(amount)}, applied twice: ${times(amount ** 2)}` : times(amount)],
      ["Automation Super chance", `+${chance}%`], ["Automation Super amount", times(superAmount)]);
  }
  if (save.functionUnlockedClaimAd || save.iapSkipAds) {
    // Ads start at x2.
    const ad = 2 * (1 + 0.05 * level("runeAdReward")) * (1 + 0.01 * level("runeMasterActivePlayBonusReward")) * (1 + 0.05 * level("prestigeVideoAdBonus"))
      * (1 + 0.1 * level("gemsAdBonusAmt")) * (save.lbIconGems11 ? 1.1 : 1) * (save.functionUnlockedClaimAd ? 1 + 0.02 * level("workshopLevelClaimAdsReward") : 1);
    const [upgrade, amountField] = { gold: ["prestigeVideoAdUltraGold", "Amount"], exp: ["ultimusVideoAdUltraExp", "Amount"],
      energy: ["ultimusVideoAdUltraEnergy", "Amount"], damage: ["prestigeVideoAdUltraCrit", "Damage"] }[group];
    const ultraChance = level(`${upgrade}Chance`);
    const ultraAmount = 1 + 0.05 * level(`${upgrade}${amountField}`);
    Object.assign(levels, { "boost:ad": ad, "boost:adUltraChance": ultraChance, "boost:adUltraAmount": ultraAmount });
    rows.push([`${name === "Exp" ? "EXP" : name} ad`, times(ad)], ["Ad Ultra chance", `+${ultraChance}%`], ["Ad Ultra amount", times(ultraAmount)]);
  }
  // Power Mages the automation spawns pay more.
  if (group === "energy" && save.functionUnlockedProducers && level("workshopLevelProducerBonus")) {
    levels["boost:mageAuto"] = 1 + 0.08 * level("workshopLevelProducerBonus");
  }
  return { levels, rows };
}

// One-off multipliers on all hero damage (challenges, icons and backgrounds), from the game's code.
const DAMAGE_FLAGS = {
  chalHeroLevel1: 1.25,
  chalHeroLevel2: 2,
  chalHeroLevel3: 3,
  chalMeleeKills: 1.25,
  chalBattlepassLevel2: 2,
  chalDailyTasksCompleted: 2.5,
  chalHighestKillcount: 3.5,
  chalBattlepassLevel75: 4,
  chalWaveOnlyCommonHeroes: 5,
  chalWavePerksDamage15: 6,
  chal_kills_allMaps_10m: 3.5,
  chal_kills_100m_singleHero: 3.5,
  lbIconGold2: 1.1,
  lbIconGold4: 1.2,
  lbIconGold6: 1.3,
  lbIconGold8: 1.4,
  lbIconGold10: 1.5,
  lbIconGold12: 1.75,
  lbIconGold14: 2,
  lbIconGold16: 2.25,
  lbIconEnergy1: 1.1,
  lbIconEnergy3: 1.2,
  lbIconEnergy5: 1.3,
  lbIconEnergy7: 1.4,
  lbIconEnergy9: 1.5,
  lbIconEnergy11: 1.75,
  lbIconEnergy13: 2,
  lbIconEnergy15: 2.25,
  lbIconGems1: 1.25,
  lbIconTourney1: 1.25,
  lbIconTourney3: 1.5,
  lbIconTourney5: 1.75,
  lbIconTourney7: 2,
  lbIconTourney8: 3.5,
  lbIconTokensSupreme1: 1.25,
  lbIconTokensSupreme5: 1.5,
  lbIconMastery1: 2,
  bgChalTimePlayed: 1.05,
  bgChalHighestWaveMap5a: 1.35,
  bgChalHighestWaveMap2b: 1.75,
  bgChalPrestige2: 1.25,
  bgChalKillBosses: 1.15,
  bgChalHighestHeroRank3: 1.5,
  bgChalHighestHeroRank6: 2.25,
  bgChalAllHeroRanks1: 1.25,
  bgChalAllHeroRanks3: 1.75,
  bgChalAchievementStars4: 2.5,
  bgChal_allMeleeHeroes_10mKills: 3.5,
};
const DAMAGE_FONTS = [["fontColorChallengeCompleted", 4, 2], ["fontColorChallengeCompleted", 6, 2], ["fontStyleChallengeCompleted", 1, 2], ["fontStyleChallengeCompleted", 3, 2], ["fontStyleChallengeCompleted", 13, 3.5]];

// A number the game saves as { mantissa, exponent }, as its base-10 logarithm.
const bigLog = (value) => {
  const found = plain(value);
  if (found && typeof found === "object") return Math.log10(found.mantissa) + found.exponent;
  return Math.log10(Number(found) || 0);
};

// What the Damage finder needs on top of the automation and ad: the level damage of the best levelled hero in
// the save, everything that multiplies all hero damage once, the hero spells and the wave perks.
function damageFor(save) {
  const level = (field) => Number(plain(save[field])) || 0;
  let top = { damage: 0, level: 0 };
  for (const [key, list] of Object.entries(save)) {
    if (!/HeroData(Active)?$|^listHeroDataPrefabs$/.test(key) || !Array.isArray(list)) continue;
    for (const hero of parseAll(list)) {
      const damage = bigLog(hero.levelDps_big);
      if (damage > top.damage) top = { damage, level: Number(plain(hero.level)) || 0 };
    }
  }
  const flags = Object.entries(DAMAGE_FLAGS).reduce((sum, [field, value]) => sum + (save[field] ? Math.log10(value) : 0), 0)
    + DAMAGE_FONTS.reduce((sum, [field, index, value]) => sum + (save[field]?.[index] ? Math.log10(value) : 0), 0);
  const banked = ["bpDamage", "communityEventDamageBonus", "taskMasterPermDmg"].reduce((sum, field) => sum + Math.max(0, bigLog(save[field]) || 0), 0);
  const other = Math.log10((1 + 0.25 * level("giftcodeDamage")) * (1 + 0.1 * level("adsWatched") / 5) * (save.iapDamage ? 2 : 1));
  // Spells: each effect unlocks at level 1, 16 and 21 and rises for up to 15, 5 and 5 levels.
  const spell = (field) => { const at = level(field); return [Math.min(at, 15), Math.min(Math.max(at - 15, 0), 5), Math.min(Math.max(at - 20, 0), 5)]; };
  const dmg = spell("spellHeroDmg");
  const speed = spell("spellHeroAttSpeed");
  const chance = spell("spellHeroCritChance");
  const crit = spell("spellHeroCritDmg");
  const skillPower = spell("spellHeroSkillPower");
  const levels = {
    "damage:base": top.damage,
    "damage:account": flags + banked + other + Math.log10(1 + 0.25 * dmg[0]),
    "damage:spell": Math.log10(1 + 0.25 * dmg[0]),
    "damage:attSpeed": Math.log10(1 + 0.2 * speed[0]),
    "damage:critChance": 10 * chance[0], "damage:superCritChance": 5 * chance[1], "damage:ultraCritChance": 2 * chance[2],
    "damage:critDmg": Math.log10(1 + 0.25 * crit[0]), "damage:superCritDmg": Math.log10(1 + 0.15 * crit[1]), "damage:ultraCritDmg": Math.log10(1 + 0.1 * crit[2]),
    "spell:skillPowerFlat": skillPower[0],
    "spell:skillPowerPct": Math.log10(1 + 0.02 * skillPower[2]),
    "wave:damage": level("wavePerkDamage"), "wave:critDmg": level("wavePerkCritDmg"), "wave:critChance": level("wavePerkCritChance"),
  };
  const rows = [
    [`Hero level damage (your best hero, Lv ${top.level.toLocaleString()})`, top.damage > 0 ? `1e${Math.floor(top.damage)}` : "Not found"],
    ["Damage, attack speed, crit and skill power spells", "Your levels"],
    ["Wave perks: damage, crit damage, crit chance picks", `${levels["wave:damage"]}, ${levels["wave:critDmg"]}, ${levels["wave:critChance"]}`],
  ];
  return { levels, rows };
}

// The game's names for the map perks worked out here.
export const mapPerkNames = (map) => (MAP_PERKS[map] ?? []).map((entry) => ({
  key: entry.key, name: mapsData.maps[map].perks.find((perk) => perk.perkEnum === entry.perk)?.name ?? entry.key,
}));

// The placement perk on each of a map's ten spots.
function mapSpots(save, map) {
  return Array.from({ length: 10 }, (_, spot) => {
    const perk = PERKS[save[`map${map + 1}Slots_equipped`]?.[spot]];
    return { perk: perk?.[0] ?? "", perkLevel: perk ? save[`map${map + 1}Slots_${perk[1]}`] : undefined };
  });
}

const ATTRIBUTE_FIELDS = {
  rankDamage: "personal:damage", rankAttSpeed: "personal:attSpeed", rankCritChance: "personal:critChance",
  rankCritDmg: "personal:critDmg", rankSkillPower: "personal:skillPower", rankSkillPower2: "personal:skillPower2",
  rankKillGold: "personal:killGold", rankKillExp: "personal:rankExp", rankSuperCritChance: "personal:superCritChance",
  rankSuperCritDmg: "personal:superCritDmg", rankSuperGoldChance: "personal:superGoldChance",
  rankSuperGoldAmount: "personal:superGoldAmt", rankUltraCritChance: "personal:ultraCritChance",
  rankUltraCritDmg: "personal:ultraCritDmg", rankUltraGoldChance: "personal:ultraGoldChance",
  rankUltraGoldAmount: "personal:ultraGoldAmt", rankBossGold: "personal:bossGold", rankBossExp: "personal:bossExp",
  rankDamage2: "global:damage2", rankKillGold2: "global:killGold2", rankKillExp2: "global:progressiveRankExp",
  rankEnergyIncome: "global:energyIncome", rankProducerEnergy: "personal:powerMageEnergy", rankSuperExpChance: "global:superExpChance",
  rankSuperExpAmount: "global:superExpAmt", rankSuperEnergyChance: "global:superEnergyChance",
  rankSuperEnergyAmount: "global:superEnergyAmt",
};

const ASCENSION_FIELDS = {
  ascDamageMult: "dmgMultiplicative", ascGoldMult: "killGoldMultiplicative", ascDamageProg: "dmgProgressive",
  ascGoldProg: "killGoldProgressive", ascRankExpPct: "killExpPct", ascEnergyIncome: "energyIncomePct",
  ascAttSpeedMax: "attSpeedMax", ascMilestoneBonus: "milestoneBonus", ascSynergyBonus: "synergyBonus",
  ascSynergyHeroReduction: "synergyHeroesRequired",
};

// The game's numbering for combat styles and placement perks.
const STYLE_NAMES = ["balanced", "attacker", "longshot", "skiller", "goldFarmer", "crowdControl", "expFarmer", "heavyHitter", "balanced",
  "kingSlayer", "magus", "synergizer", "goldProducer", "expProducer", "economist", "legionnaire", "archmage", "goldFactory", "capitalist",
  "commander", "terminator", "tycoon", "expFactory", "grandArcanist", "industrialist", "commerceBaron", "annihilator", "businessMagnate", "grandMaster"];
// [perk id on the site, name of its level in the save]
const PERKS = [null, ["damage", "damage"], ["attack_speed", "attSpeed"], ["range", "range"], ["kill_gold", "gold"],
  ["rank_exp_pct", "rankExpPct"], ["skill_power_pct", "skillPowerPct"], ["skill_cooldown", "instantSkillChance"],
  ["synergy_bonus", "synergyBonus"], ["milestone_bonus", "milestoneBonus"], ["mastery_2x_exp_chance", "mastery2xExpChance"]];

const idByNumber = Object.fromEntries(heroesData.heroes.map((hero) => [hero.heroId, hero.id]));

// The save wraps protected numbers as { currentCryptoKey, hiddenValue, fakeValue }; fakeValue is the plain one.
function plain(value) {
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    if ("currentCryptoKey" in value) return value.fakeValue;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, plain(entry)]));
  }
  return value;
}

const parseAll = (list) => (list ?? []).filter(Boolean).map((entry) => plain(JSON.parse(entry)));

// The packed save text (base64 of gzipped JSON) from a Windows registry export or a Mac preferences file.
function packedSave(text) {
  if (text.startsWith("bplist")) throw new Error("This is a binary .plist. Export it as XML with the defaults export command.");
  // Windows stores the text as bytes, listed in hex.
  const reg = text.replace(/\\\r?\n\s*/g, "").match(/^"NewUserData_h\d+"=hex:([0-9a-f,]+)/im);
  if (reg) return reg[1].split(",").map((hex) => String.fromCharCode(parseInt(hex, 16))).join("").replace(/\0+$/, "");
  const plist = text.match(/<key>NewUserData<\/key>\s*<(string|data)>([\s\S]*?)<\/\1>/);
  if (!plist) throw new Error("No game save found in this file.");
  const value = plist[2].replace(/\s+/g, "");
  return plist[1] === "data" ? atob(value).replace(/\0+$/, "") : value;
}

async function decodeSave(buffer) {
  const bytes = new Uint8Array(buffer);
  const encoded = packedSave(new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8").decode(buffer));
  const packed = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

// Every attribute and ascension upgrade's name in the save, for working out a hero's points.
const POINT_FIELDS = {
  ...ATTRIBUTE_FIELDS, rankRange: "personal:range", rankSkillCooldown: "personal:skillCd", rankTrainerExp: "personal:trainingDummyExp",
  rankHoarderGold: "personal:goblinHoarderGold", rankUltraBossDmg: "personal:ultraBossDmg",
};
const heroPoints = (data) => ({
  unspent: data.attributePoints_new ?? 0,
  levels: Object.fromEntries(Object.entries(POINT_FIELDS).map(([field, key]) => [`attribute:${key}`, data[field] ?? 0]).filter(([, level]) => level > 0)),
  ascensionLevel: data.ascensionLevel ?? 0,
  highestRank: Math.max(data.rank ?? 0, data.highestRankBeforeAscension ?? 0),
});

function heroRecord(data) {
  // Index 0 is what the hero is using now, 1-3 are the saved attribute presets.
  const attributes = [0, 1, 2, 3].map((preset) => Object.fromEntries(Object.entries(ATTRIBUTE_FIELDS)
    .map(([field, key]) => [`attribute:${key}`, data[preset ? `${field}_p${preset}` : field] ?? 0])
    .filter(([, level]) => level > 0)));
  const ascension = Object.fromEntries(Object.entries(ASCENSION_FIELDS)
    .map(([field, key]) => [`ascension:${key}`, data[field] ?? 0])
    .filter(([, level]) => level > 0));
  if (data.skillMasteryLevel > 0) ascension["mastery:level"] = data.skillMasteryLevel;
  const presetNames = [1, 2, 3].map((preset) => data[`presetName_p${preset}`] || `Preset ${preset}`);
  return { rank: data.rank, style: STYLE_NAMES[data.combatStyle] ?? "balanced", attributes, ascension, presetNames, points: heroPoints(data) };
}

// entries: placed heroes; map: 0-based map number, which picks the placement perks.
function lineupSlots(save, entries, map) {
  return entries.flatMap((entry) => {
    const heroId = idByNumber[entry.heroId];
    if (!heroId) return [];
    const perk = PERKS[save[`map${map + 1}Slots_equipped`]?.[entry.placementNum]];
    return [{ heroId, level: entry.level, style: STYLE_NAMES[entry.combatStyle] ?? "balanced", preset: entry.activeAttributePreset ?? 0,
      perk: perk?.[0] ?? "", perkLevel: perk ? save[`map${map + 1}Slots_${perk[1]}`] : undefined }];
  });
}

// What the account's own upgrades do for Power Mages, whatever the lineup.
function powerMageAccount(save) {
  const level = (field) => Number(plain(save[field])) || 0;
  return {
    "mage:mult": (1 + 0.05 * level("prestigeProducerEnergy")) * (1 + 0.1 * level("tournProducerEnergy")) * (1 + 0.1 * level("ultimusProducerEnergy"))
      * (save.lbIconTech6 ? 1.15 : 1) * (save.lbIconTickets4 ? 1.1 : 1) * (save.bgChalKillProducers ? 1.5 : 1),
    // Power Mages one spawn brings, before the map perk and wave perk picks.
    "mage:spawns": 3 + level("tournProducerSpawns") + level("runeProducerSpawns") + level("ultimusProducerSpawns") + (save.lbIconTourney4 ? 2 : 0),
    "wave:mageSpawns": level("wavePerkProducerSpawns"),
    // The automation has its own count, and adds its own golden chance to half of the manual one.
    "mage:autoCount": save.functionUnlockedProducers ? level("workshopLevelProducerSpawns") : 0,
    "mage:autoGolden": level("workshopLevelProducerGoldenChance"),
    "mage:golden": level("prestigeGoldenProducerChance") + level("ticketGoldenProducer") + level("ultimusProducerGoldenChance") + level("supTechGoldenProducerChance"),
  };
}

export function profileFromSave(save) {
  // Hero records are listed in the game's hero number order.
  const heroes = Object.fromEntries(parseAll(save.listHeroDataPrefabs).map((data, index) => [idByNumber[index], heroRecord(data)]).filter(([id]) => id));
  const upgrades = Object.fromEntries(Object.entries(UPGRADE_FIELDS)
    .map(([key, field]) => [key, Math.floor(Number(save[field]) || 0)])
    .filter(([, level]) => level > 0));
  if (save.fontColorChallengeCompleted?.[19]) upgrades["synergy:colorChallenge"] = 1;
  if (save.fontStyleChallengeCompleted?.[2]) upgrades["synergy:styleChallenge"] = 1;
  if (save.bgChal_allMastery_10) upgrades["mastery:challenge"] = 1;
  upgrades["mastery:wave"] = Math.floor(Number(plain(save.onWaveNum)) || 0);
  const lineups = [{ id: "current", map: save.onMapNum ?? 0, name: "Heroes on the map now", current: true, mapPerks: mapPerks(save, save.onMapNum ?? 0),
    slots: lineupSlots(save, parseAll(save.listHeroDataActive), save.onMapNum ?? 0) }];
  mapsData.maps.forEach((_, map) => {
    for (let number = 1; number <= 9; number += 1) {
      const slots = lineupSlots(save, parseAll(save[`map${map}Preset${number}HeroData`]), map);
      if (slots.length) lineups.push({ id: `${map}-${number}`, map, name: save[`map${map}PresetNames`]?.[number - 1] || `Preset ${number}`, mapPerks: mapPerks(save, map), slots });
    }
  });
  // ownedPerks: levels of the spot perks a finder may equip on the attacker's spot, equipped now or not.
  const maps = mapsData.maps.map((_, map) => ({ spots: mapSpots(save, map), ownedPerks: Object.fromEntries(PERKS.filter(Boolean)
    .map(([perk, field]) => [perk, Number(plain(save[`map${map + 1}Slots_${field}`])) || 0])), mapPerks: mapPerks(save, map), expPerks: mapPerks(save, map, true), goldPerks: mapPerks(save, map, true, ASTRAL_GOLD_DAY), energyPerks: mapPerks(save, map, true, ASTRAL_ENERGY_DAY), damagePerks: mapPerks(save, map, true, ASTRAL_DAMAGE_DAY), skillPerks: mapPerks(save, map, true, ASTRAL_SKILL_DAY) }));
  Object.assign(upgrades, powerMageAccount(save));
  // Flat Skill Power from challenges, an icon, a background and a name colour, and the wave perk.
  upgrades["account:skillPower"] = (save.chalMageKills ? 3 : 0) + (save.chalSkillKills ? 1 : 0) + (save.lbIconGems5 ? 3 : 0)
    + (save.bgChal_totalRanks_100k ? 8 : 0) + (save.fontColorChallengeCompleted?.[9] ? 10 : 0);
  upgrades["wave:skillPower"] = Math.floor(Number(plain(save.wavePerkSkillPower)) || 0);
  const boosts = Object.fromEntries(Object.keys(AUTOMATIONS).map((group) => [group, boostsFor(save, group)]));
  const damage = damageFor(save);
  Object.assign(boosts.damage.levels, damage.levels);
  boosts.damage.rows.unshift(...damage.rows);
  const spellKeys = ["spell:skillPowerFlat", "spell:skillPowerPct"];
  boosts.skillPower = {
    levels: Object.fromEntries(spellKeys.map((key) => [key, damage.levels[key]])),
    rows: [["Skill Power spell", `+${damage.levels["spell:skillPowerFlat"]}, ×${Number((10 ** damage.levels["spell:skillPowerPct"]).toFixed(2))}`],
      ["Account bonuses (challenges, icons)", `+${upgrades["account:skillPower"]}`],
      ["Wave perks: skill power picks", `${upgrades["wave:skillPower"]}`]],
  };
  return { heroes, upgrades, lineups, maps, boosts, mapSlots: 5 };
}

export async function readSave(file) {
  return profileFromSave(await decodeSave(await file.arrayBuffer()));
}

// What a set of attribute presets is for. name: how players label presets and layouts; stat: the attributes
// that serve it, for heroes with no preset named after it.
export const PRESET_GOALS = {
  gold: { label: "Gold", name: /gold/i, stat: /gold/i },
  exp: { label: "EXP", name: /exp/i, stat: /exp/i },
  energy: { label: "Energy", name: /energy/i, stat: /energy/i },
  damage: { label: "Damage", name: /dps|damage/i, stat: /damage|crit/i },
};

export const goalOfName = (name) => Object.keys(PRESET_GOALS).find((key) => PRESET_GOALS[key].name.test(name ?? "")) ?? "";

// The preset (1-3, or 0 for what is in use) that best serves a goal: one named after it, else the one with the
// most points in it. fallback is kept when nothing is better, or when there is no goal.
export function presetFor(record, goal, fallback = 0) {
  const wanted = PRESET_GOALS[goal];
  if (!record || !wanted) return fallback;
  const named = [1, 2, 3].filter((preset) => wanted.name.test(record.presetNames[preset - 1]));
  if (named.length) {
    // "DPS" itself wins over "WeeklyDPS" and the like.
    return named.find((preset) => wanted.name.exec(record.presetNames[preset - 1])[0].length === record.presetNames[preset - 1].length) ?? named[0];
  }
  const points = (preset) => Object.entries(record.attributes[preset]).reduce((sum, [key, level]) => sum + (wanted.stat.test(key) ? level : 0), 0);
  return [1, 2, 3].reduce((best, preset) => (points(preset) > points(best) ? preset : best), fallback);
}

// A hero's levels with one preset's attributes swapped in; ascension and mastery stay as they were.
export function withPreset(record, levels, preset) {
  const kept = Object.entries(levels ?? {}).filter(([key]) => !key.startsWith("attribute:"));
  return { ...record.ascension, ...Object.fromEntries(kept), ...record.attributes[preset] };
}

// Which preset a hero's attributes are: the one preferred if it matches, else any that does, else null.
export function matchingPreset(record, levels, preferred) {
  const same = (preset) => {
    const attributes = Object.entries(levels ?? {}).filter(([key, level]) => key.startsWith("attribute:") && level > 0);
    const saved = record.attributes[preset];
    return attributes.length === Object.keys(saved).length && attributes.every(([key, level]) => saved[key] === level);
  };
  return [preferred, 1, 2, 3, 0].find((preset) => preset !== undefined && record.attributes[preset] && same(preset)) ?? null;
}

// Turns an imported lineup into simulator slots and hero levels. level: overrides each hero's saved level.
export function loadLineup(profile, lineup, level, heroesById, goal = "") {
  const heroLevels = {};
  const presets = {};
  const slots = lineup.slots.map((slot) => {
    const record = profile.heroes[slot.heroId];
    // Copies share one set of attributes; the first copy's preset decides it.
    const preset = (presets[slot.heroId] ??= presetFor(record, goal, slot.preset));
    heroLevels[slot.heroId] ??= { ...record?.attributes[preset], ...record?.ascension };
    const reached = heroesById[slot.heroId].milestones.filter((milestone) => milestone.requirement <= (level || slot.level)).length;
    return { heroId: slot.heroId, rank: String(record?.rank ?? 0), milestones: reached, style: slot.style, perk: slot.perk, perkLevel: slot.perkLevel, preset };
  });
  return { slots, heroLevels };
}

// Every hero's own levels as the save has them in use now, so heroes outside a lineup are filled in too.
export function allHeroLevels(profile, goal = "") {
  return Object.fromEntries(Object.entries(profile.heroes).map(([heroId, record]) => [heroId, { ...record.attributes[presetFor(record, goal)], ...record.ascension }]));
}

// Brings a saved layout's ranks, attributes and ascension up to date. Its heroes, milestones, styles and
// perks are left as they were saved. Layouts from before presets were recorded keep their attributes.
export function refreshLayout(profile, layout) {
  const heroLevels = {};
  for (const slot of layout.slots) {
    const record = profile.heroes[slot.heroId];
    if (!record || heroLevels[slot.heroId]) continue;
    const saved = Object.entries(layout.heroLevels?.[slot.heroId] ?? {}).filter(([key]) => key.startsWith("attribute:"));
    const attributes = slot.preset === undefined && saved.length ? Object.fromEntries(saved) : record.attributes[slot.preset ?? 0];
    heroLevels[slot.heroId] = { ...attributes, ...record.ascension };
  }
  const slots = layout.slots.map((slot) => (profile.heroes[slot.heroId] ? { ...slot, rank: String(profile.heroes[slot.heroId].rank) } : slot));
  const lineup = profile.lineups.find((entry) => entry.id === layout.source);
  return { ...layout, slots, heroLevels: { ...layout.heroLevels, ...heroLevels }, mapPerks: lineup?.mapPerks ?? layout.mapPerks };
}
