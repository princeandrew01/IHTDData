import { useEffect, useMemo, useRef, useState } from "react";

import combatStylesData from "../data/combat_styles.json";
import enemyHpData from "../data/enemy_hp.json";
import { ActionBar } from "../components/ActionBar.jsx";
import {
  createDefaultResourceOptimizerRows,
  formatResourceOptimizerInput,
  getResourceOptimizerCurrency,
  getResourceOptimizerLoadoutLevel,
  getResourceOptimizerResource,
  normalizeResourceOptimizerRows,
  optimizeResourceLevels,
  parseResourceOptimizerNumber,
  RESOURCE_OPTIMIZER_CURRENCIES,
} from "../lib/resourceOptimizer";
import { buildGlobalLoadoutStatModel } from "../lib/loadoutStatEngine";
import { LOADOUT_RUNTIME_CHANGED_EVENT } from "../lib/loadoutRuntimeStore";
import { readPlayerLoadoutState } from "../lib/playerLoadout";
import { formatStatPerLevel, readStatsLoadoutState } from "../lib/statsLoadout";
import { useIsNarrowScreen } from "../lib/useIsNarrowScreen";

export function CombatStylesView({ colors, isMobile }) {
  const styles = combatStylesData.styles ?? [];

  function statLabel(key) {
    return key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase()).trim();
  }

  const cols = isMobile ? 2 : 4;

  return (
    <div style={{ padding: "16px 12px" }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 10 }}>
        {styles.map((style) => (
          <div
            key={style.id}
            style={{
              background: colors.panel,
              border: `1px solid ${colors.border}`,
              borderRadius: 10,
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: colors.text }}>{style.name}</div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 10,
                  background: "#0f2640",
                  border: "1px solid #2a5a8a",
                  color: "#7aaacf",
                  whiteSpace: "nowrap",
                }}
              >
                {style.rankReq > 0 ? `Rank ${style.rankReq.toLocaleString()}+` : "Available"}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {style.bonuses.length === 0 ? (
                <span style={{ fontSize: 12, color: colors.muted, fontStyle: "italic" }}>No modifiers</span>
              ) : (
                style.bonuses.map((bonus, index) => (
                  <div key={index} style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ fontWeight: 700, color: (() => {
                      const negatedGoodStats = ["skillCooldown"];
                      return (bonus.amount >= 0) !== negatedGoodStats.includes(bonus.stat) ? colors.positive : "#e05555";
                    })() }}>
                      {bonus.amount >= 0 ? "+" : ""}
                      {bonus.amount}
                      {bonus.isPercent ? "%" : ""}
                    </span>
                    <span style={{ color: colors.text, flex: 1 }}>{statLabel(bonus.stat)}</span>
                    {bonus.isGlobal ? (
                      <span style={{ fontSize: 10, color: colors.muted, background: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 4, padding: "1px 5px", marginLeft: "auto" }}>Global</span>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EnemyHpView({ colors, fmt, getIconUrl, isMobile }) {
  const { enemy_hp_scaling, enemy_hp } = enemyHpData.playerStats;
  const wave_skip = enemyHpData.wave_skip_chance;

  const STORAGE_KEY = "enemyHpInputs";
  const savedInputs = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }, []);

  const [waveInput, setWaveInput] = useState(savedInputs.wave ?? "100");
  const [masteryInput, setMasteryInput] = useState(savedInputs.mastery ?? "0");
  const [ultimusInput, setUltimusInput] = useState(savedInputs.ultimus ?? "0");
  const [researchInput, setResearchInput] = useState(savedInputs.research ?? "0");
  const [techInput, setTechInput] = useState(savedInputs.tech ?? "0");
  const [runesInput, setRunesInput] = useState(savedInputs.runes ?? "0");
  const [tournSkipInput, setTournSkipInput] = useState(savedInputs.tournSkip ?? "0");
  const [runesSkipInput, setRunesSkipInput] = useState(savedInputs.runesSkip ?? "0");
  const [params, setParams] = useState(() => {
    const wave = Math.max(1, parseInt(savedInputs.wave, 10) || 100);
    return {
      wave,
      mastery: parseInt(savedInputs.mastery, 10) || 0,
      ultimus: parseInt(savedInputs.ultimus, 10) || 0,
      research: parseInt(savedInputs.research, 10) || 0,
      tech: parseInt(savedInputs.tech, 10) || 0,
      runes: parseInt(savedInputs.runes, 10) || 0,
      tournSkip: parseInt(savedInputs.tournSkip, 10) || 0,
      runesSkip: parseInt(savedInputs.runesSkip, 10) || 0,
    };
  });

  // Wave perk, player icon and font inputs. Wave perk levels start from the values saved on the map and wave perk pages.
  const extraDefaults = useMemo(() => {
    const read = (key) => {
      try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
    };
    const perk = read("wavePerkEffectLevels");
    const map = read("mapPerkUpgrades");
    return {
      runemaster: "0", stacks: "0", wpRunes: perk.runes || "0", wpRunes2: "0", wpMastery: perk.mastery || "0",
      wpTickets: perk.tickets || "0", wpTournament: perk.tournament || "0", snow: "0",
      mapRunes: map.runes || "0", mapMastery: map.mastery || "0", mapUltimus: map.ultimus || "0",
      icon: false, font: false, ...savedInputs.extra,
    };
  }, [savedInputs]);
  const [extraInput, setExtraInput] = useState(extraDefaults);
  const [extra, setExtra] = useState(extraDefaults);
  const setField = (key) => (value) => setExtraInput((current) => ({ ...current, [key]: value }));
  const runemasterMax = enemy_hp_scaling.sources[2].maxLevel;
  const level = (values, key, max) => Math.min(Math.max(parseInt(values[key], 10) || 0, 0), max);

  function clamp(value, max) {
    return Math.min(Math.max(parseInt(value, 10) || 0, 0), max);
  }

  function apply() {
    const wave = Math.max(1, parseInt(waveInput, 10) || 1);
    const mastery = clamp(masteryInput, enemy_hp_scaling.sources[0].maxLevel);
    const ultimus = clamp(ultimusInput, enemy_hp_scaling.sources[1].maxLevel);
    const research = clamp(researchInput, enemy_hp.sources[0].maxLevel);
    const tech = clamp(techInput, enemy_hp.sources[1].maxLevel);
    const runes = clamp(runesInput, enemy_hp.sources[2].maxLevel);
    const tournSkip = clamp(tournSkipInput, wave_skip.sources[0].maxLevel);
    const runesSkip = clamp(runesSkipInput, wave_skip.sources[1].maxLevel);
    const next = { wave, mastery, ultimus, research, tech, runes, tournSkip, runesSkip };

    setWaveInput(String(wave));
    setMasteryInput(String(mastery));
    setUltimusInput(String(ultimus));
    setResearchInput(String(research));
    setTechInput(String(tech));
    setRunesInput(String(runes));
    setTournSkipInput(String(tournSkip));
    setRunesSkipInput(String(runesSkip));
    setParams(next);
    setExtra(extraInput);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      extra: extraInput,
      wave: String(wave),
      mastery: String(mastery),
      ultimus: String(ultimus),
      research: String(research),
      tech: String(tech),
      runes: String(runes),
      tournSkip: String(tournSkip),
      runesSkip: String(runesSkip),
    }));
  }

  function clear() {
    setWaveInput("100");
    setMasteryInput("0");
    setUltimusInput("0");
    setResearchInput("0");
    setTechInput("0");
    setRunesInput("0");
    setTournSkipInput("0");
    setRunesSkipInput("0");
    setParams({ wave: 100, mastery: 0, ultimus: 0, research: 0, tech: 0, runes: 0, tournSkip: 0, runesSkip: 0 });
    const cleared = Object.fromEntries(Object.entries(extraDefaults).map(([key, value]) => [key, typeof value === "boolean" ? false : "0"]));
    setExtraInput(cleared);
    setExtra(cleared);
    localStorage.removeItem(STORAGE_KEY);
  }

  // Sets every upgrade to its limit. The wave has no fixed limit, so it stays as entered.
  function maxAll() {
    const upgrades = {
      mastery: enemy_hp_scaling.sources[0].maxLevel,
      ultimus: enemy_hp_scaling.sources[1].maxLevel,
      research: enemy_hp.sources[0].maxLevel,
      tech: enemy_hp.sources[1].maxLevel,
      runes: enemy_hp.sources[2].maxLevel,
      tournSkip: wave_skip.sources[0].maxLevel,
      runesSkip: wave_skip.sources[1].maxLevel,
    };
    const wave = Math.max(1, parseInt(waveInput, 10) || 1);
    const nextExtra = {
      ...extraInput,
      runemaster: String(runemasterMax), stacks: "5", wpRunes: "10", wpRunes2: "10", wpMastery: "5", wpTickets: "10",
      wpTournament: "10", snow: "5", mapRunes: "15", mapMastery: "5", mapUltimus: "15", icon: true, font: true,
    };
    const text = Object.fromEntries(Object.entries(upgrades).map(([key, value]) => [key, String(value)]));

    setMasteryInput(text.mastery);
    setUltimusInput(text.ultimus);
    setResearchInput(text.research);
    setTechInput(text.tech);
    setRunesInput(text.runes);
    setTournSkipInput(text.tournSkip);
    setRunesSkipInput(text.runesSkip);
    setExtraInput(nextExtra);
    setExtra(nextExtra);
    setParams({ wave, ...upgrades });
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ wave: String(wave), ...text, extra: nextExtra }));
  }

  function handleKeyDown(event) {
    if (event.key === "Enter") {
      apply();
    }
  }

  const result = useMemo(() => {
    const { startHp, moduloRates, waveRangeScales, enemyMultipliers } = enemyHpData;

    function getWaveRangeScale(wave) {
      for (const entry of waveRangeScales) {
        if (entry.maxWave === null || wave <= entry.maxWave) {
          return entry.scale;
        }
      }
      return 0.3;
    }

    function getBaseRate(wave) {
      if (wave % 10 === 0) {
        return moduloRates.mod10;
      }
      if (wave % 5 === 0) {
        return moduloRates.mod5;
      }
      return moduloRates.default;
    }

    // A skipped wave keeps the previous wave's HP. `skip` is the chance of that, applied to every wave's growth,
    // which gives the typical HP of a run (individual runs vary with luck).
    function simulate(targetWave, scaleMultiplier, skip = 0) {
      const SAFE = Number.MAX_SAFE_INTEGER;
      let hp = startHp;

      for (let wave = 2; wave <= targetWave; wave += 1) {
        const growth = getBaseRate(wave) * getWaveRangeScale(wave) * scaleMultiplier + 1;
        hp = skip > 0 ? (hp + 4) * growth ** (1 - skip) : Math.round((hp + 4) * growth);
        if (hp >= SAFE) {
          let logHp = Math.log10(hp);
          for (let nextWave = wave + 1; nextWave <= targetWave; nextWave += 1) {
            logHp += (1 - skip) * Math.log10(getBaseRate(nextWave) * getWaveRangeScale(nextWave) * scaleMultiplier + 1);
          }
          return { logValue: logHp };
        }
      }

      return BigInt(Math.round(hp));
    }

    // Enemies in a wave, as the game builds it: ten 1st tier, then 2nd and 3rd tier mobs depending on the last digit.
    function waveEnemies(wave) {
      const digit = wave % 10;
      const tier2 = digit === 0 ? 5 : [0, 0, 1, 2, 3, 5, 5, 5, 5, 5][digit];
      const tier3 = digit === 0 ? 4 : Math.max(0, digit - 5);
      return [
        { key: "tier1", label: "Tier 1 mob", mult: enemyMultipliers.normal_evo1, count: 10 },
        { key: "tier2", label: "Tier 2 mob", mult: enemyMultipliers.normal_evo2, count: tier2 },
        { key: "tier3", label: "Tier 3 mob", mult: enemyMultipliers.normal_evo3, count: tier3 },
        { key: "boss", label: "Boss", mult: enemyMultipliers.boss, count: digit === 0 ? 1 : 0 },
      ].filter((enemy) => enemy.count > 0);
    }

    const scaleMultiplier = (1 - params.mastery * 0.005) * (1 - params.ultimus * 0.005)
      * (1 - level(extra, "runemaster", runemasterMax) * 0.005);
    const mapBoost = (1 + level(extra, "mapRunes", 15) * 0.02) * (1 + level(extra, "mapMastery", 5) * 0.05)
      * (1 + level(extra, "mapUltimus", 15) * 0.02);
    const snowLevel = level(extra, "snow", 5);
    const snowPct = snowLevel > 0 ? (3 + snowLevel) * mapBoost : 0;
    const wavePerkEffect = (1 + level(extra, "wpRunes", 10) * 0.02) * (1 + level(extra, "wpRunes2", 10) * 0.02)
      * (1 + level(extra, "wpTournament", 10) * 0.02) * (1 + level(extra, "wpTickets", 10) * 0.02)
      * (1 + level(extra, "wpMastery", 5) * 0.05)
      * (1 + snowPct / 100);
    const wavePerkReduction = 0.05 * wavePerkEffect * level(extra, "stacks", 5);
    const hpMultiplier = (1 - params.research * enemy_hp.sources[0].amtPerLevel)
      * (1 - params.tech * enemy_hp.sources[1].amtPerLevel)
      * (1 - params.runes * enemy_hp.sources[2].amtPerLevel)
      * (1 - wavePerkReduction)
      * (extra.icon ? 0.9 : 1);

    const scalingPct = (1 - scaleMultiplier) * 100;
    const ehpPct = (1 - hpMultiplier) * 100;
    const skipChance = params.tournSkip * wave_skip.sources[0].amtPerLevel + params.runesSkip * wave_skip.sources[1].amtPerLevel
      + (extra.font ? wave_skip.sources[2].amtPerLevel : 0);
    const hp = simulate(params.wave, scaleMultiplier, skipChance / 100);
    const hpNoSkip = simulate(params.wave, scaleMultiplier);

    function scaleHp(rawHp, factor) {
      if (typeof rawHp === "bigint") {
        const PRECISION = 1_000_000_000_000n;
        return (rawHp * BigInt(Math.round(factor * 1e12)) + PRECISION / 2n) / PRECISION;
      }
      return { logValue: rawHp.logValue + Math.log10(factor) };
    }

    function describeWave(rawHp, wave) {
      const enemies = waveEnemies(wave);
      const rows = enemies.map((enemy) => ({
        ...enemy,
        hp: scaleHp(rawHp, enemy.mult * hpMultiplier),
        totalHp: scaleHp(rawHp, enemy.mult * hpMultiplier * enemy.count),
      }));
      const weight = enemies.reduce((sum, enemy) => sum + enemy.mult * enemy.count, 0);
      return {
        rows,
        count: enemies.reduce((sum, enemy) => sum + enemy.count, 0),
        totalHp: scaleHp(rawHp, weight * hpMultiplier),
      };
    }

    // Ultra bosses that take their HP from the wave. Shadow and Alien bosses have their own HP, raised by each kill.
    const ultraBosses = [
      { key: "goblin", label: "Goblin Hoarder", icon: "goldHoarder.png", mult: enemyMultipliers.goldBoss },
      { key: "mage", label: "Power Mage", icon: "energyBoss.png", mult: enemyMultipliers.energyBoss },
      { key: "dummy", label: "Training Dummy", icon: "expBoss.png", mult: enemyMultipliers.expBoss },
      { key: "ultimus", label: "Ultimus (Melee, Mage, Range)", icon: "ultimusBoss.png", mult: enemyMultipliers.ultimusMelee },
      { key: "runemaster", label: "Runemaster", icon: "runeMasterBoss.png", mult: enemyMultipliers.runemasterBoss },
      { key: "supreme", label: "Supreme Ultimus", icon: "supremeBoss.png", mult: enemyMultipliers.ultimusSupreme },
    ].map((boss) => ({ ...boss, hp: scaleHp(hp, boss.mult * hpMultiplier) }));

    return {
      ultraBosses,
      baseHp: hp,
      current: describeWave(hp, params.wave),
      noSkip: describeWave(hpNoSkip, params.wave),
      scalingPct,
      ehpPct,
      wavePerkPct: wavePerkReduction * 100,
      wavePerkEffect,
      snowPct,
      skipChance,
    };
  }, [params, extra, runemasterMax, wave_skip.sources, enemy_hp.sources, enemy_hp_scaling.sources]);

  const smallInput = {
    background: "#0f2640",
    border: `1px solid ${colors.border}`,
    borderRadius: 6,
    color: colors.text,
    padding: "5px 8px",
    fontSize: 13,
    fontFamily: "inherit",
    width: 68,
    textAlign: "center",
    outline: "none",
  };
  const typeColors = { tier1: "#a3e8b0", tier2: "#7dd3fc", tier3: "#c4b5fd", boss: "#f87171" };
  const cellStyle = { padding: "9px 12px", textAlign: "right", borderBottom: `1px solid ${colors.border}`, fontFamily: "monospace" };

  const reductionCards = [
    {
      key: "ehp",
      label: "Enemy HP",
      badge: "Post-Sim",
      badgeColor: colors.accent,
      footer: { label: "Total reduction:", value: `-${result.ehpPct.toFixed(2)}%`, color: result.ehpPct > 0 ? colors.positive : colors.muted },
      sources: [
        { label: "Research", icon: "_energy.png", val: researchInput, set: setResearchInput, max: enemy_hp.sources[0].maxLevel, amtPer: enemy_hp.sources[0].amtPerLevel },
        { label: "Tech", icon: "_techPts_2.png", val: techInput, set: setTechInput, max: enemy_hp.sources[1].maxLevel, amtPer: enemy_hp.sources[1].amtPerLevel },
        { label: "Runes", icon: "_rune_2.png", val: runesInput, set: setRunesInput, max: enemy_hp.sources[2].maxLevel, amtPer: enemy_hp.sources[2].amtPerLevel },
        { label: "\"10% Enemy HP\" player icon", checkbox: "icon" },
      ],
    },
    {
      key: "scaling",
      label: "Enemy Scaling",
      badge: "Per Wave",
      badgeColor: "#60a5fa",
      footer: { label: "Total reduction:", value: `-${result.scalingPct.toFixed(2)}%`, color: result.scalingPct > 0 ? colors.positive : colors.muted },
      sources: [
        { label: "Mastery", icon: "_mastery_2.png", val: masteryInput, set: setMasteryInput, max: enemy_hp_scaling.sources[0].maxLevel, amtPer: enemy_hp_scaling.sources[0].amtPerLevel },
        { label: "Ultimus", icon: "token_red.png", val: ultimusInput, set: setUltimusInput, max: enemy_hp_scaling.sources[1].maxLevel, amtPer: enemy_hp_scaling.sources[1].amtPerLevel },
        { label: "Runemaster", icon: "_rune_2.png", val: extraInput.runemaster, set: setField("runemaster"), max: runemasterMax, amtPer: 0.005 },
      ],
    },
    {
      key: "skip",
      label: "Enemy Skip Chance",
      badge: "Exploration",
      badgeColor: colors.gold,
      footer: { label: "Skip chance:", value: `${result.skipChance.toFixed(2)}%`, color: result.skipChance > 0 ? colors.gold : colors.muted },
      sources: [
        { label: "Tournament", icon: "_tournPts.png", val: tournSkipInput, set: setTournSkipInput, max: wave_skip.sources[0].maxLevel, amtPer: wave_skip.sources[0].amtPerLevel, isChance: true },
        { label: "Runes", icon: "_rune_2.png", val: runesSkipInput, set: setRunesSkipInput, max: wave_skip.sources[1].maxLevel, amtPer: wave_skip.sources[1].amtPerLevel, isChance: true },
        { label: "Font Color 18 (+1%)", checkbox: "font" },
      ],
    },
    {
      key: "wavePerk",
      label: "Enemy HP Wave Perk",
      badge: "Post-Sim",
      badgeColor: colors.accent,
      footer: { label: `Strength ×${result.wavePerkEffect.toFixed(2)}, reduction:`, value: `-${result.wavePerkPct.toFixed(2)}%`, color: result.wavePerkPct > 0 ? colors.positive : colors.muted },
      sources: [
        { label: "Perk Stacks", icon: "_enemyHp.png", val: extraInput.stacks, set: setField("stacks"), max: 5 },
        { label: "Runes I", icon: "_rune_2.png", val: extraInput.wpRunes, set: setField("wpRunes"), max: 10, amtPer: 0.02, isBonus: true },
        { label: "Runes II", icon: "_rune_2.png", val: extraInput.wpRunes2, set: setField("wpRunes2"), max: 10, amtPer: 0.02, isBonus: true },
        { label: "Mastery", icon: "_mastery_2.png", val: extraInput.wpMastery, set: setField("wpMastery"), max: 5, amtPer: 0.05, isBonus: true },
        { label: "Tickets", icon: "_ticket.png", val: extraInput.wpTickets, set: setField("wpTickets"), max: 10, amtPer: 0.02, isBonus: true },
        { label: "Tournament", icon: "_tournPts.png", val: extraInput.wpTournament, set: setField("wpTournament"), max: 10, amtPer: 0.02, isBonus: true },
      ],
    },
    {
      key: "mapPerk",
      label: "Map Perks (Snow Fort)",
      badge: "Map",
      badgeColor: "#c4b5fd",
      footer: { label: "Wave perk strength from map:", value: `+${result.snowPct.toFixed(2)}%`, color: result.snowPct > 0 ? colors.positive : colors.muted },
      sources: [
        { label: "Wave Perk Effect", icon: "_starEmpty_0.png", val: extraInput.snow, set: setField("snow"), max: 5 },
        { heading: "Map perk boosts" },
        { label: "Runes", icon: "_rune_2.png", val: extraInput.mapRunes, set: setField("mapRunes"), max: 15, amtPer: 0.02, isBonus: true },
        { label: "Mastery", icon: "_mastery_2.png", val: extraInput.mapMastery, set: setField("mapMastery"), max: 5, amtPer: 0.05, isBonus: true },
        { label: "Ultimus", icon: "token_red.png", val: extraInput.mapUltimus, set: setField("mapUltimus"), max: 15, amtPer: 0.02, isBonus: true },
      ],
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12 }}>
        <img src={getIconUrl("_bosses.png")} alt="" style={{ width: 32, height: 32, objectFit: "contain" }} />
        <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent, letterSpacing: "0.04em", textTransform: "uppercase" }}>Enemy HP</div>
      </div>

      <ActionBar onApply={apply} onMax={maxAll} onClear={clear} />

      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Wave</span>
          <input type="number" min={1} value={waveInput} onChange={(event) => setWaveInput(event.target.value)} onKeyDown={handleKeyDown} style={{ ...smallInput, width: 110, fontSize: 14, padding: "7px 10px" }} />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(280px, 1fr))", gap: 10, marginBottom: 16 }}>
        {reductionCards.map((card) => (
          <div key={card.key} style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: colors.text }}>{card.label}</span>
              <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: `${card.badgeColor}22`, border: `1px solid ${card.badgeColor}55`, color: card.badgeColor }}>{card.badge}</span>
            </div>
            {card.sources.map((source) => {
              if (source.heading) {
                return <div key={source.heading} style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em", margin: "10px 0 7px" }}>{source.heading}</div>;
              }
              if (source.checkbox) {
                return (
                  <label key={source.label} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: colors.muted, marginBottom: 7, cursor: "pointer" }}>
                    <input type="checkbox" checked={Boolean(extraInput[source.checkbox])} onChange={(event) => setField(source.checkbox)(event.target.checked)} />
                    {source.label}
                  </label>
                );
              }
              const over = source.max !== undefined && (parseInt(source.val, 10) || 0) > source.max;
              return (
                <div key={source.label} style={{ marginBottom: 7 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {source.icon ? <img src={getIconUrl(source.icon)} alt="" style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0 }} /> : null}
                    <span style={{ fontSize: 12, color: colors.muted, minWidth: 80 }}>{source.label}</span>
                    <input type="number" min={0} max={source.max} value={source.val} onChange={(event) => source.set(event.target.value)} onKeyDown={handleKeyDown} style={{ ...smallInput, border: `1px solid ${over ? "#e05555" : colors.border}`, color: over ? "#e05555" : colors.text }} />
                    {source.max ? <span style={{ fontSize: 11, color: colors.muted }}>/ {source.max}</span> : null}
                    <span style={{ fontSize: 11, color: source.isChance ? colors.gold : colors.positive, marginLeft: "auto" }}>
                      {source.amtPer ? `${source.isChance ? "" : source.isBonus ? "+" : "-"}${((parseInt(source.val, 10) || 0) * source.amtPer * (source.isChance ? 1 : 100)).toFixed(1)}%` : null}
                    </span>
                  </div>
                  {over ? <div style={{ fontSize: 11, color: "#e05555", marginTop: 3, paddingLeft: 26 }}>Max is {source.max}</div> : null}
                </div>
              );
            })}
            <div style={{ borderTop: `1px solid ${colors.border}44`, marginTop: 6, paddingTop: 6 }}>
              <span style={{ fontSize: 13, color: colors.muted }}>{card.footer.label} </span>
              <span style={{ fontSize: 14, fontWeight: 700, color: card.footer.color }}>{card.footer.value}</span>
            </div>
          </div>
        ))}
      </div>


      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 12, alignItems: "start" }}>
      <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 10, overflowX: "auto" }}>
        <div style={{ padding: "12px 14px", fontWeight: 800, fontSize: 15, color: colors.accent }}>Wave {params.wave}</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr>
              {["Enemy", "Count", "HP Each", "HP Total"].map((label, index) => (
                <th key={label} style={{ ...cellStyle, textAlign: index === 0 ? "left" : "right", color: colors.muted, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: "inherit" }}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.current.rows.map((row) => (
              <tr key={row.key}>
                <td style={{ ...cellStyle, textAlign: "left", color: typeColors[row.key], fontWeight: 700, fontFamily: "inherit" }}>{row.label}</td>
                <td style={{ ...cellStyle, color: colors.text }}>{row.count}</td>
                <td style={{ ...cellStyle, color: colors.text }}>{fmt(row.hp)}</td>
                <td style={{ ...cellStyle, color: colors.text }}>{fmt(row.totalHp)}</td>
              </tr>
            ))}
            <tr style={{ background: colors.header }}>
              <td style={{ ...cellStyle, textAlign: "left", color: colors.gold, fontWeight: 800, fontFamily: "inherit" }}>Whole wave</td>
              <td style={{ ...cellStyle, color: colors.gold, fontWeight: 800 }}>{result.current.count}</td>
              <td style={cellStyle} />
              <td style={{ ...cellStyle, color: colors.gold, fontWeight: 800 }}>{fmt(result.current.totalHp)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 10, overflowX: "auto" }}>
        <div style={{ padding: "12px 14px", fontWeight: 800, fontSize: 15, color: colors.accent }}>Ultra Bosses at Wave {params.wave}</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr>
              <th style={{ ...cellStyle, textAlign: "left", color: colors.muted, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: "inherit" }}>Boss</th>
              <th style={{ ...cellStyle, textAlign: "right", color: colors.muted, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: "inherit" }}>HP Each</th>
            </tr>
          </thead>
          <tbody>
            {result.ultraBosses.map((boss) => (
              <tr key={boss.key}>
                <td style={{ ...cellStyle, textAlign: "left", color: colors.text, fontWeight: 700, fontFamily: "inherit" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <img src={getIconUrl(boss.icon)} alt="" style={{ width: 24, height: 24, objectFit: "contain" }} />
                    {boss.label}
                  </span>
                </td>
                <td style={{ ...cellStyle, color: colors.text }}>{fmt(boss.hp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
        {result.skipChance > 0 ? (
          <div style={{ padding: "10px 14px", fontSize: 13, color: colors.muted }}>
            Includes your {result.skipChance.toFixed(1)}% skip chance, so this is a typical run and luck will move it up or down. With no skipped waves the total would be <span style={{ color: colors.gold, fontFamily: "monospace", fontWeight: 700 }}>{fmt(result.noSkip.totalHp)}</span>.
          </div>
        ) : null}
    </div>
  );
}

const RESOURCE_OPTIMIZER_STORAGE_KEY = "ihtddata.resourceOptimizer.state.v1";
const RESOURCE_OPTIMIZER_DEFAULT_BUDGET_INPUT = "10,000";

function readResourceOptimizerState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESOURCE_OPTIMIZER_STORAGE_KEY) ?? "{}");
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    // Ignore invalid storage payloads and fall back to defaults.
  }

  return {};
}

function ResourceButton({ label, icon, selected, colors, getIconUrl, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: selected ? `${colors.accent}22` : colors.panel,
        border: `1px solid ${selected ? colors.accent : colors.border}`,
        borderRadius: 12,
        color: colors.text,
        cursor: "pointer",
        display: "grid",
        gap: 8,
        justifyItems: "center",
        padding: "14px 12px",
      }}
    >
      <div style={{ width: 54, height: 54, borderRadius: 12, background: "rgba(8,17,29,0.72)", border: `1px solid ${colors.border}`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {icon ? <img src={getIconUrl(icon)} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} /> : null}
      </div>
      <div style={{ fontSize: 13, fontWeight: 800, color: selected ? colors.accent : colors.text }}>{label}</div>
    </button>
  );
}

function SyncToggle({ checked, onChange, colors, activeLabel = "Pull Upgrade Loadout", inactiveLabel = "Don't pull Upgrade Loadout" }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        background: colors.panel,
        border: `1px solid ${checked ? colors.accent : colors.border}`,
        borderRadius: 999,
        color: colors.text,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontFamily: "inherit",
        fontSize: 13,
        fontWeight: 800,
        padding: "8px 12px 8px 8px",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 38,
          height: 22,
          borderRadius: 999,
          background: checked ? colors.accent : "#0f2640",
          border: `1px solid ${checked ? colors.accent : colors.border}`,
          position: "relative",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: checked ? 18 : 2,
            width: 16,
            height: 16,
            borderRadius: "50%",
            background: checked ? "#08111d" : colors.text,
          }}
        />
      </span>
      {checked ? activeLabel : inactiveLabel}
    </button>
  );
}

function buildResourceOptimizerRowsFromLoadout(resource, currentRows, levelsByTab) {
  if (!resource) {
    return [];
  }

  return resource.tiers.map((tier, index) => {
    const currentRow = currentRows[index] ?? { enabled: true, level: 0, levelInput: "0" };
    const loadoutLevel = getResourceOptimizerLoadoutLevel(levelsByTab, tier);

    return {
      ...currentRow,
      level: loadoutLevel,
      levelInput: formatResourceOptimizerInput(loadoutLevel),
    };
  });
}

export function ResourceOptimizerView({ colors, fmt, getIconUrl, isMobile }) {
  const isCompactLayout = useIsNarrowScreen(1180);
  const savedState = useMemo(() => readResourceOptimizerState(), []);
  const [selectedCurrencyId, setSelectedCurrencyId] = useState(savedState.selectedCurrencyId ?? RESOURCE_OPTIMIZER_CURRENCIES[0]?.id ?? "energy");
  const activeCurrency = useMemo(
    () => getResourceOptimizerCurrency(selectedCurrencyId),
    [selectedCurrencyId]
  );
  const [selectedResourceId, setSelectedResourceId] = useState(
    savedState.selectedResourceId ?? activeCurrency?.resources[0]?.id ?? RESOURCE_OPTIMIZER_CURRENCIES[0]?.resources[0]?.id ?? "gold"
  );
  const activeResource = useMemo(
    () => getResourceOptimizerResource(selectedCurrencyId, selectedResourceId),
    [selectedCurrencyId, selectedResourceId]
  );
  const [budgetInput, setBudgetInput] = useState(savedState.budgetInput ?? RESOURCE_OPTIMIZER_DEFAULT_BUDGET_INPUT);
  const [useStatsLoadoutLevels, setUseStatsLoadoutLevels] = useState(Boolean(savedState.useStatsLoadoutLevels));
  const [rowsBySelection, setRowsBySelection] = useState(() => savedState.rowsBySelection ?? {});
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const resultsRef = useRef(null);
  const [statsLoadoutLevelsByTab, setStatsLoadoutLevelsByTab] = useState(
    () => readStatsLoadoutState(localStorage).levelsByTab
  );

  const selectionKey = `${selectedCurrencyId}:${activeResource?.id ?? selectedResourceId}`;
  const separateRows = useMemo(() => {
    if (!activeResource) {
      return [];
    }

    return normalizeResourceOptimizerRows(rowsBySelection[selectionKey], activeResource);
  }, [activeResource, rowsBySelection, selectionKey]);
  const activeRows = separateRows;

  useEffect(() => {
    if (!activeCurrency) {
      return;
    }

    if (!activeCurrency.resources.some((resource) => resource.id === selectedResourceId)) {
      setSelectedResourceId(activeCurrency.resources[0]?.id ?? "gold");
      setResult(null);
    }
  }, [activeCurrency, selectedResourceId]);

  useEffect(() => {
    function syncStatsLoadoutLevels() {
      setStatsLoadoutLevelsByTab(readStatsLoadoutState(localStorage).levelsByTab);
      if (useStatsLoadoutLevels) {
        setResult(null);
        setErrorMessage(null);
      }
    }

    syncStatsLoadoutLevels();
    window.addEventListener(LOADOUT_RUNTIME_CHANGED_EVENT, syncStatsLoadoutLevels);

    return () => window.removeEventListener(LOADOUT_RUNTIME_CHANGED_EVENT, syncStatsLoadoutLevels);
  }, [useStatsLoadoutLevels]);

  useEffect(() => {
    if (!useStatsLoadoutLevels || !activeResource) {
      return;
    }

    setRowsBySelection((current) => ({
      ...current,
      [selectionKey]: buildResourceOptimizerRowsFromLoadout(
        activeResource,
        normalizeResourceOptimizerRows(current[selectionKey], activeResource),
        statsLoadoutLevelsByTab
      ),
    }));
    setResult(null);
    setErrorMessage(null);
  }, [activeResource, selectionKey, statsLoadoutLevelsByTab, useStatsLoadoutLevels]);

  useEffect(() => {
    if (!activeResource || rowsBySelection[selectionKey]) {
      return;
    }

    setRowsBySelection((current) => ({
      ...current,
      [selectionKey]: createDefaultResourceOptimizerRows(activeResource),
    }));
  }, [activeResource, rowsBySelection, selectionKey]);

  useEffect(() => {
    localStorage.setItem(RESOURCE_OPTIMIZER_STORAGE_KEY, JSON.stringify({
      selectedCurrencyId,
      selectedResourceId,
      budgetInput,
      useStatsLoadoutLevels,
      rowsBySelection,
    }));
  }, [budgetInput, rowsBySelection, selectedCurrencyId, selectedResourceId, useStatsLoadoutLevels]);

  useEffect(() => {
    if (!result || !resultsRef.current) {
      return;
    }

    resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  function updateRows(updater) {
    setRowsBySelection((current) => ({
      ...current,
      [selectionKey]: updater(normalizeResourceOptimizerRows(current[selectionKey], activeResource)),
    }));
    setResult(null);
    setErrorMessage(null);
  }

  function handleCurrencyChange(currencyId) {
    setSelectedCurrencyId(currencyId);
    setResult(null);
    setErrorMessage(null);
  }

  function handleResourceChange(resourceId) {
    setSelectedResourceId(resourceId);
    setResult(null);
    setErrorMessage(null);
  }

  function handleOptimize(event) {
    event.preventDefault();

    if (!activeResource) {
      setErrorMessage("Select a currency and resource before optimizing.");
      setResult(null);
      return;
    }

    const budget = parseResourceOptimizerNumber(budgetInput);
    const normalized = normalizeResourceOptimizerRows(activeRows, activeResource);
    const enabledCount = normalized.filter((row) => row.enabled).length;

    if (enabledCount === 0) {
      setErrorMessage("Enable at least one tier to optimize.");
      setResult(null);
      return;
    }

    const optimization = optimizeResourceLevels(activeResource, normalized, budget);
    setResult(optimization);
    setErrorMessage(null);
    setRowsBySelection((current) => ({
      ...current,
      [selectionKey]: normalized,
    }));
  }

  function handleReset() {
    setBudgetInput(RESOURCE_OPTIMIZER_DEFAULT_BUDGET_INPUT);
    const nextStatsLoadoutLevelsByTab = readStatsLoadoutState(localStorage).levelsByTab;
    setStatsLoadoutLevelsByTab(nextStatsLoadoutLevelsByTab);
    setRowsBySelection((current) => {
      if (!activeResource) {
        return current;
      }

      return {
        ...current,
        [selectionKey]: useStatsLoadoutLevels
          ? buildResourceOptimizerRowsFromLoadout(activeResource, [], nextStatsLoadoutLevelsByTab)
          : createDefaultResourceOptimizerRows(activeResource),
      };
    });
    setResult(null);
    setErrorMessage(null);
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div style={{ background: `linear-gradient(180deg, ${colors.header} 0%, ${colors.panel} 100%)`, border: `1px solid ${colors.border}`, borderRadius: 14, padding: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent }}>Resource Optimizer</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={handleReset}
              style={{
                background: colors.panel,
                border: `1px solid ${colors.border}`,
                borderRadius: 999,
                color: colors.text,
                cursor: "pointer",
                fontFamily: "inherit",
                fontSize: 13,
                fontWeight: 800,
                padding: "9px 14px",
                whiteSpace: "nowrap",
              }}
            >
              Reset
            </button>
            <SyncToggle
              checked={useStatsLoadoutLevels}
              onChange={(value) => {
                setUseStatsLoadoutLevels(value);
                setResult(null);
                setErrorMessage(null);
              }}
              colors={colors}
            />
          </div>
        </div>
      </div>

      <form onSubmit={handleOptimize} style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: isMobile || isCompactLayout ? "1fr" : "minmax(0, 1.3fr) minmax(320px, 0.7fr)", gap: 18, alignItems: "start" }}>
          <div style={{ display: "grid", gap: 18 }}>
            <div style={{ display: "grid", gap: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: colors.text }}>Step 1: Select Currency</div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(5, minmax(0, 1fr))", gap: 10 }}>
                {RESOURCE_OPTIMIZER_CURRENCIES.map((currency) => (
                  <ResourceButton
                    key={currency.id}
                    label={currency.label}
                    icon={currency.icon}
                    selected={currency.id === selectedCurrencyId}
                    colors={colors}
                    getIconUrl={getIconUrl}
                    onClick={() => handleCurrencyChange(currency.id)}
                  />
                ))}
              </div>
            </div>

            {activeCurrency ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: colors.text }}>Step 2: Select Resource</div>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : `repeat(${Math.max(2, activeCurrency.resources.length)}, minmax(0, 1fr))`, gap: 10 }}>
                  {activeCurrency.resources.map((resource) => (
                    <ResourceButton
                      key={resource.id}
                      label={resource.label}
                      icon={resource.icon}
                      selected={resource.id === activeResource?.id}
                      colors={colors}
                      getIconUrl={getIconUrl}
                      onClick={() => handleResourceChange(resource.id)}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {activeResource ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: colors.text }}>Step 3: Configure Tiers</div>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                  {activeResource.tiers.map((tier, index) => {
                    const row = activeRows[index];
                    const nextLevel = row.level + 1;
                    const nextCost = nextLevel <= tier.maxLevel ? tier.costFunction(nextLevel) : null;

                    return (
                      <div key={tier.id} style={{ background: row.enabled ? colors.panel : `${colors.panel}99`, border: `1px solid ${row.enabled ? colors.border : `${colors.border}66`}`, borderRadius: 12, padding: 14, display: "grid", gap: 10, opacity: row.enabled ? 1 : 0.7 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 900, color: colors.text }}>{tier.label}</div>
                            <div style={{ fontSize: 12, color: colors.positive }}>{formatStatPerLevel(tier.benefitValue, tier.statKey)} / level</div>
                          </div>
                          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: colors.text, cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={row.enabled}
                              onChange={() => updateRows((currentRows) => currentRows.map((entry, rowIndex) => rowIndex === index ? { ...entry, enabled: !entry.enabled } : entry))}
                            />
                            Enabled
                          </label>
                        </div>
                        <div style={{ display: "grid", gap: 4 }}>
                          <div style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Current Level</div>
                          <input
                            type="text"
                            value={row.levelInput}
                            onChange={(event) => updateRows((currentRows) => currentRows.map((entry, rowIndex) => rowIndex === index ? { ...entry, levelInput: event.target.value, level: Math.min(tier.maxLevel, Math.floor(parseResourceOptimizerNumber(event.target.value))) } : entry))}
                            onBlur={() => updateRows((currentRows) => currentRows.map((entry, rowIndex) => rowIndex === index ? { ...entry, levelInput: formatResourceOptimizerInput(entry.level) } : entry))}
                            style={{ background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 8, color: colors.text, fontSize: 14, fontWeight: 700, padding: "8px 10px", fontFamily: "inherit" }}
                          />
                        </div>
                        <div style={{ display: "grid", gap: 4, fontSize: 12, color: colors.muted }}>
                          <div>Next cost: <span style={{ color: colors.gold, fontWeight: 800 }}>{nextCost != null ? fmt(nextCost) : "Maxed"}</span></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 12, padding: 14, display: "grid", gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: colors.text }}>Budget</div>
              <div style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Available Budget</div>
              <input
                type="text"
                value={budgetInput}
                onChange={(event) => {
                  setBudgetInput(event.target.value);
                  setResult(null);
                  setErrorMessage(null);
                }}
                placeholder="e.g. 10,000, 1.5e30, 5M"
                style={{ background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 8, color: colors.text, fontSize: 14, fontWeight: 700, padding: "10px 12px", fontFamily: "inherit" }}
              />
              <div style={{ fontSize: 12, color: colors.muted }}>Supports commas, K/M/B/T suffixes, and scientific notation.</div>
              <button type="submit" style={{ justifySelf: "start", background: colors.accent, border: "none", borderRadius: 10, color: "#08111d", cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 900, padding: "10px 16px" }}>
                Optimize Resources
              </button>
            </div>

            {errorMessage ? (
              <div style={{ background: "rgba(224,85,85,0.16)", border: "1px solid rgba(224,85,85,0.45)", borderRadius: 10, color: "#ffb4b4", padding: "10px 12px", fontSize: 13, fontWeight: 700 }}>
                {errorMessage}
              </div>
            ) : null}

            {result ? (
              <div ref={resultsRef} style={{ display: "grid", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                  <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 12, padding: 14 }}>
                    <div style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Budget Spent</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: colors.accent }}>{fmt(result.budgetSpent)}</div>
                  </div>
                  <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 12, padding: 14 }}>
                    <div style={{ fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Remaining</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: colors.positive }}>{fmt(result.budgetRemaining)}</div>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 10 }}>
                  {result.rows.map((row, index) => {
                    const tier = activeResource.tiers[index];
                    if (!row.enabled) {
                      return null;
                    }

                    return (
                      <div
                        key={tier.id}
                        style={{
                          background: `linear-gradient(180deg, ${colors.panel} 0%, ${colors.header} 100%)`,
                          border: `1px solid ${colors.border}`,
                          borderRadius: 14,
                          padding: 14,
                          display: "grid",
                          gap: 12,
                          boxShadow: "0 8px 20px rgba(0,0,0,0.16)",
                        }}
                      >
                        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 12, alignItems: "center" }}>
                          <div style={{ display: "grid", gap: 8, minWidth: 0, justifyItems: "start", textAlign: "left" }}>
                            <div style={{ fontSize: 15, fontWeight: 900, color: colors.text }}>{tier.label}</div>
                            <div style={{ fontSize: 12, color: colors.positive, fontWeight: 800 }}>{formatStatPerLevel(tier.benefitValue, tier.statKey)} / level</div>
                          </div>
                          <div style={{ display: "grid", gap: 6, justifyItems: "center", textAlign: "center" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                              <div style={{ color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 11, fontWeight: 800 }}>Current</div>
                              <div style={{ color: colors.text, fontWeight: 800, fontSize: 14 }}>{row.currentLevel.toLocaleString("en-US")}</div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                              <div style={{ color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 11, fontWeight: 800 }}>Optimal</div>
                              <div style={{ color: colors.accent, fontWeight: 900, fontSize: 14 }}>{row.optimalLevel.toLocaleString("en-US")}</div>
                            </div>
                          </div>
                          <div style={{ display: "flex", justifyContent: isMobile ? "flex-start" : "flex-end" }}>
                            <div
                              style={{
                                background: row.buyAmount > 0 ? `${colors.positive}18` : `${colors.border}22`,
                                border: `1px solid ${row.buyAmount > 0 ? `${colors.positive}55` : colors.border}`,
                                borderRadius: 999,
                                color: row.buyAmount > 0 ? colors.positive : colors.muted,
                                fontSize: 12,
                                fontWeight: 900,
                                letterSpacing: "0.04em",
                                padding: "6px 10px",
                                textTransform: "uppercase",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {row.buyAmount > 0 ? `Buy +${row.buyAmount.toLocaleString("en-US")}` : "No Purchase"}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}

/* ────────────────────────────────────────────────────────
   Rune Calculator
   ──────────────────────────────────────────────────────── */

const RUNE_CALC_STORAGE_KEY = "ihtddata.runeCalc.v2";

const RUNE_CALC_SCALING_RUNES = [
  { id: "damage_i", name: "Damage I", rarity: "Common", stat: "damage", perLevel: 5, icon: "_dps.png" },
  { id: "kill_gold_i", name: "Kill Gold I", rarity: "Common", stat: "kill_gold", perLevel: 5, icon: "_coin.png" },
  { id: "prestige_power_i", name: "Prestige Power I", rarity: "Uncommon", stat: "prestige_power", perLevel: 10, icon: "_planet.png" },
  { id: "damage_ii", name: "Damage II", rarity: "Rare", stat: "damage", perLevel: 15, icon: "_dps.png" },
  { id: "kill_gold_ii", name: "Kill Gold II", rarity: "Rare", stat: "kill_gold", perLevel: 15, icon: "_coin.png" },
  { id: "prestige_power_ii", name: "Prestige Power II", rarity: "Epic", stat: "prestige_power", perLevel: 25, icon: "_planet.png" },
  { id: "damage_iii", name: "Damage III", rarity: "Legendary", stat: "damage", perLevel: 50, icon: "_dps.png" },
  { id: "kill_gold_iii", name: "Kill Gold III", rarity: "Legendary", stat: "kill_gold", perLevel: 50, icon: "_coin.png" },
  { id: "damage_iv", name: "Damage IV", rarity: "Mythic", stat: "damage", perLevel: 100, icon: "_dps.png" },
  { id: "kill_gold_iv", name: "Kill Gold IV", rarity: "Mythic", stat: "kill_gold", perLevel: 100, icon: "_coin.png" },
];

const RUNE_CALC_STAT_ORDER = ["damage", "kill_gold", "prestige_power"];

const RARITY_BADGE_COLORS = {
  Common: "#aaaaaa",
  Uncommon: "#55ff55",
  Rare: "#5588ff",
  Epic: "#cc55ff",
  Legendary: "#ffaa00",
  Mythic: "#ff5555",
};

const STAT_LABEL = { damage: "DMG", kill_gold: "GOLD", prestige_power: "PP" };
const STAT_COLOR = { damage: "#f87171", kill_gold: "#facc15", prestige_power: "#c084fc" };
const STAT_NAMES = { damage: "Damage", kill_gold: "Kill Gold", prestige_power: "Prestige Power" };

function formatRuneAmount(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return "-";
  }

  return numeric.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(numeric) ? 0 : 1,
    maximumFractionDigits: 2,
  });
}

function buildLevelInputSnapshot(levels) {
  const result = {};
  for (const rune of RUNE_CALC_SCALING_RUNES) {
    result[rune.id] = String(levels?.[rune.id] ?? 0);
  }
  return result;
}

function computeRuneScenario(levels) {
  const runeResults = RUNE_CALC_SCALING_RUNES.map((rune) => {
    const level = Number(levels[rune.id] ?? 0);
    return { ...rune, level, currentTotal: level * rune.perLevel };
  });
  const totalRunes = runeResults.reduce((sum, r) => sum + r.level, 0);
  const statGroups = {};
  for (const statKey of RUNE_CALC_STAT_ORDER) {
    const relevant = runeResults.filter((r) => r.stat === statKey);
    const product = relevant.every((r) => r.currentTotal > 0)
      ? { logValue: relevant.reduce((sum, r) => sum + Math.log10(r.currentTotal), 0) }
      : 0;
    statGroups[statKey] = {
      rows: relevant,
      product,
      totalLevels: relevant.reduce((sum, r) => sum + r.level, 0),
    };
  }
  return { runeResults, totalRunes, statGroups };
}

function readRuneCalcState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RUNE_CALC_STORAGE_KEY) ?? "{}");
    if (parsed && typeof parsed === "object") return parsed;
  } catch { /* ignore */ }
  return {};
}

export function RuneCalcView({ colors, fmt, getIconUrl, isMobile }) {
  const isCompact = useIsNarrowScreen(900);
  const savedState = useMemo(() => readRuneCalcState(), []);

  const [useLoadout, setUseLoadout] = useState(Boolean(savedState.useLoadout));
  const [manualLevelInputs, setManualLevelInputs] = useState(() => buildLevelInputSnapshot(savedState.levels));

  const [statsLoadoutState, setStatsLoadoutState] = useState(() => readStatsLoadoutState(localStorage));
  const [playerLoadoutState, setPlayerLoadoutState] = useState(() => readPlayerLoadoutState(localStorage));

  useEffect(() => {
    function sync() {
      const nextStatsLoadoutState = readStatsLoadoutState(localStorage);
      const nextPlayerLoadoutState = readPlayerLoadoutState(localStorage);
      setStatsLoadoutState(nextStatsLoadoutState);
      setPlayerLoadoutState(nextPlayerLoadoutState);
    }
    window.addEventListener(LOADOUT_RUNTIME_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(LOADOUT_RUNTIME_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const loadoutLevels = useMemo(() => statsLoadoutState.levelsByTab?.runes ?? {}, [statsLoadoutState]);
  const loadoutLevelInputs = useMemo(() => buildLevelInputSnapshot(loadoutLevels), [loadoutLevels]);
  const displayLevelInputs = useMemo(() => (useLoadout ? loadoutLevelInputs : manualLevelInputs), [useLoadout, loadoutLevelInputs, manualLevelInputs]);
  const loadoutRarityBonus = useMemo(() => {
    const totals = buildGlobalLoadoutStatModel({ statsLoadoutState, playerLoadoutState }).totals ?? {};
    return Math.max(0, Number(totals.runeRarityChance ?? 0));
  }, [playerLoadoutState, statsLoadoutState]);

  useEffect(() => {
    localStorage.setItem(RUNE_CALC_STORAGE_KEY, JSON.stringify({
      useLoadout,
      levels: manualLevelInputs,
    }));
  }, [manualLevelInputs, useLoadout]);

  function resetLevels() {
    if (useLoadout) {
      setStatsLoadoutState(readStatsLoadoutState(localStorage));
      setPlayerLoadoutState(readPlayerLoadoutState(localStorage));
    } else {
      const next = {};
      for (const rune of RUNE_CALC_SCALING_RUNES) next[rune.id] = "0";
      setManualLevelInputs(next);
    }
  }

  function setLevel(id, value) {
    setManualLevelInputs((prev) => ({ ...prev, [id]: value }));
  }

  const currentLevels = useMemo(() => {
    const result = {};
    for (const rune of RUNE_CALC_SCALING_RUNES) {
      result[rune.id] = Math.max(0, Number(displayLevelInputs[rune.id]) || 0);
    }
    return result;
  }, [displayLevelInputs]);
  const currentScenario = useMemo(() => computeRuneScenario(currentLevels), [currentLevels]);
  const summaryRows = useMemo(() => RUNE_CALC_STAT_ORDER.map((statKey) => {
    const group = currentScenario.statGroups[statKey];
    return {
      statKey,
      label: STAT_NAMES[statKey],
      shortLabel: STAT_LABEL[statKey],
      tiers: group.rows.map((row) => row.name).join(" x "),
      tierTotals: group.rows.map((row) => (row.currentTotal > 0 ? fmt(row.currentTotal) : "0")).join(" x "),
      totalLevels: group.totalLevels,
      product: group.product,
    };
  }), [currentScenario, fmt]);

  const smallInput = {
    background: "#0f2640",
    border: `1px solid ${colors.border}`,
    borderRadius: 6,
    color: colors.text,
    padding: "5px 8px",
    fontSize: 13,
    fontFamily: "inherit",
    width: 100,
    textAlign: "center",
    outline: "none",
  };
  const tableCell = {
    padding: "8px 10px",
    borderBottom: `1px solid ${colors.border}33`,
    fontSize: 12,
  };
  const tableHeader = {
    ...tableCell,
    color: colors.muted,
    fontWeight: 700,
    fontSize: 11,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    background: colors.header,
  };

  return (
    <div>
      <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12 }}>
        <img src={getIconUrl("_rune_2.png")} alt="" style={{ width: 32, height: 32, objectFit: "contain" }} />
        <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent, letterSpacing: "0.04em", textTransform: "uppercase" }}>Rune Calculator</div>
      </div>

      <ActionBar onClear={resetLevels} />

      <div style={{ display: "grid", gridTemplateColumns: isCompact ? "1fr" : "auto 1fr", alignItems: "end", gap: 12, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <SyncToggle
            checked={useLoadout}
            onChange={setUseLoadout}
            colors={colors}
            activeLabel="Pull Shared Loadouts"
            inactiveLabel="Use Manual Values"
          />
        </div>
      </div>

      <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "12px 14px", borderBottom: `1px solid ${colors.border}`, background: colors.header }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: colors.text, marginBottom: 4 }}>Rune Calculator Sheet</div>
          <div style={{ color: colors.muted, fontSize: 12, lineHeight: 1.5 }}>
            {useLoadout
              ? `Current levels are pulled from the shared Upgrades Loadout. Shared Rune Rarity Bonus: ${formatRuneAmount(loadoutRarityBonus)}% for reference only.`
              : "Manual mode is active. Enter the current rune levels directly in the sheet below."}
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isCompact ? 760 : 0 }}>
            <thead>
              <tr>
                <th style={{ ...tableHeader, textAlign: "left" }}>Rarity</th>
                <th style={{ ...tableHeader, textAlign: "left" }}>Rune</th>
                <th style={{ ...tableHeader, textAlign: "left" }}>Stat</th>
                <th style={{ ...tableHeader, textAlign: "right" }}>Per Level</th>
                <th style={{ ...tableHeader, textAlign: "right" }}>Current Level</th>
                <th style={{ ...tableHeader, textAlign: "right" }}>Current Total</th>
              </tr>
            </thead>
            <tbody>
              {currentScenario.runeResults.map((row, index) => {
                const badgeColor = RARITY_BADGE_COLORS[row.rarity];
                return (
                  <tr key={row.id} style={{ background: index % 2 === 0 ? "transparent" : `${colors.bg}88` }}>
                    <td style={tableCell}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: `${badgeColor}22`,
                          border: `1px solid ${badgeColor}55`,
                          color: badgeColor,
                          fontWeight: 700,
                          fontSize: 10,
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                        }}
                      >
                        {row.rarity}
                      </span>
                    </td>
                    <td style={tableCell}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, color: colors.text, fontWeight: 600 }}>
                        <img src={getIconUrl(row.icon)} alt="" style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0 }} />
                        {row.name}
                      </div>
                    </td>
                    <td style={{ ...tableCell, color: STAT_COLOR[row.stat], fontWeight: 700 }}>{STAT_LABEL[row.stat]}</td>
                    <td style={{ ...tableCell, textAlign: "right", color: colors.muted, fontFamily: "monospace" }}>{formatRuneAmount(row.perLevel)}</td>
                    <td style={{ ...tableCell, textAlign: "right" }}>
                      <input
                        type="number"
                        min={0}
                        value={displayLevelInputs[row.id]}
                        onChange={(e) => setLevel(row.id, e.target.value)}
                        disabled={useLoadout}
                        style={{ ...smallInput, width: 96, opacity: useLoadout ? 0.6 : 1 }}
                      />
                    </td>
                    <td style={{ ...tableCell, textAlign: "right", color: colors.accent, fontWeight: 700, fontFamily: "monospace" }}>{fmt(row.currentTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} style={{ ...tableCell, borderBottom: "none", color: colors.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>Sheet Total</td>
                <td style={{ ...tableCell, borderBottom: "none", textAlign: "right", color: colors.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>Runes</td>
                <td style={{ ...tableCell, borderBottom: "none", textAlign: "right", color: colors.accent, fontWeight: 800, fontFamily: "monospace" }}>{fmt(currentScenario.totalRunes)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "12px 14px", borderBottom: `1px solid ${colors.border}`, background: colors.header }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: colors.text, marginBottom: 4 }}>Current Summary</div>
          <div style={{ color: colors.muted, fontSize: 12 }}>Spreadsheet-style rollup of the active rune totals into the three current multipliers.</div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isCompact ? 760 : 0 }}>
            <thead>
              <tr>
                <th style={{ ...tableHeader, textAlign: "left" }}>Stat</th>
                <th style={{ ...tableHeader, textAlign: "left" }}>Rune Tiers</th>
                <th style={{ ...tableHeader, textAlign: "left" }}>Current Totals</th>
                <th style={{ ...tableHeader, textAlign: "right" }}>Levels Used</th>
                <th style={{ ...tableHeader, textAlign: "right" }}>Product</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((row, index) => (
                <tr key={row.statKey} style={{ background: index % 2 === 0 ? "transparent" : `${colors.bg}88` }}>
                  <td style={{ ...tableCell, color: STAT_COLOR[row.statKey], fontWeight: 800 }}>{row.shortLabel}</td>
                  <td style={{ ...tableCell, color: colors.text }}>{row.tiers}</td>
                  <td style={{ ...tableCell, color: colors.muted, fontFamily: "monospace" }}>{row.tierTotals}</td>
                  <td style={{ ...tableCell, textAlign: "right", color: colors.text, fontFamily: "monospace" }}>{fmt(row.totalLevels)}</td>
                  <td style={{ ...tableCell, textAlign: "right", color: STAT_COLOR[row.statKey], fontWeight: 800, fontFamily: "monospace" }}>{fmt(row.product)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}