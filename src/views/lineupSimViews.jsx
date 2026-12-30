import { useState } from "react";
import heroesData from "../data/heroes.json";
import mapsData from "../data/maps.json";
import { COMBAT_STYLES, MAX_COPIES, MAX_HEROES, PLACEMENT_PERKS, SKILL_HEROES, perkId, simulateLineup } from "../lib/lineupSim";
import { SaveInstructions } from "./saveInstructions";
import { PRESET_GOALS, allHeroLevels, goalOfName, loadLineup, matchingPreset, presetFor, readSave, refreshLayout, withPreset } from "../lib/saveImport";
import { HERO_UPGRADES, UPGRADES, UPGRADE_CATEGORIES, maxAll, maxLevelOf } from "../lib/lineupUpgrades";

const STORAGE_KEY = "lineupSimulator";
const SAVE_KEY = "lineupSimulatorSave";
const MAX_LAYOUTS = 5;
const DEFAULT_RANK = 5000;
const DEFAULT_MILESTONE_LEVEL = 20000;
const DEFAULT_STYLE = "grandMaster";
const heroes = [...heroesData.heroes].sort((a, b) => a.name.localeCompare(b.name));
const heroesById = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, hero]));
const tierRows = (names) => names.flatMap(([key, chance, amount]) => [[`${key}Chance`, chance, "chance"], [`${key}Amount`, amount, "bonus"]]);
const tierNames = (noun, amount) => [["super", "Super"], ["ultra", "Ultra"], ["divine", "Divine"]]
  .map(([key, label]) => [key, `${label} ${noun} Chance`, `${label} ${noun} ${amount}`]);
const skillRows = (tag, aura) => [
  ["tag", `${tag} tag`, "multiplier"], ["aura", `${aura} aura`, "multiplier"],
];
// [stat key, label, format]. Every row is always listed so no crit level looks missing.
export const STAT_GROUPS = [
  { key: "damage", label: "Damage", color: "#ff5c5c", total: "Damage per second (multiplier)", rows: [
    ["damage", "Damage", "bonus"], ["attSpeed", "Attack Speed", "bonus"], ["perSecond", "Attacks per second", "speed"],
    ...tierRows([["crit", "Crit Chance", "Crit Damage"], ...tierNames("Crit", "Damage")]),
    ["skillPower", "Skill Power", "number"],
  ] },
  { key: "gold", label: "Gold", color: "#ffd700", total: "Gold per kill (multiplier)", boss: "boss gold per kill", skills: skillRows("Hunter", "Rogue"), rows: [["spellChance", "Rags to Riches reset chance", "chance"], ["spellUptime", "Rags to Riches uptime", "chance"], ["spellBoost", "Rags to Riches average boost", "multiplier"], ["bonus", "Kill Gold", "bonus"], ["bossBonus", "Boss Gold", "bonus"], ...tierRows(tierNames("Gold", "Amount"))] },
  { key: "exp", label: "EXP", color: "#19afff", total: "EXP per boss kill", amounts: true, bossOnly: true, skills: skillRows("Archer", "Ballista"), rows: [["shareChance", "Veteran EXP share to heroes in range", "chance"], ["spellChance", "Trainee reset chance", "chance"], ["spellUptime", "Trainee uptime", "chance"], ["spellBoost", "Trainee average boost", "multiplier"], ["flat", "Base EXP", "number"], ["bonus", "EXP", "bonus"], ["bossBonus", "Boss EXP", "bonus"], ...tierRows(tierNames("EXP", "Amount"))] },
  { key: "energy", label: "Energy", color: "#00ff00", total: "Energy income", amounts: true, skills: [["tag", "Arbalest tag", "gain"], ["aura", "Captain aura", "gain"], ["perKill", "Energy per tagged kill", "gain"]], rows: [["flat", "Base Energy", "number"], ["bonus", "Energy Income", "bonus"], ...tierRows(tierNames("Energy", "Amount"))] },
];

// A saved layout puts the attacker first and the rest by name, so each one remembers who attacks. The
// lineup being edited is only reordered when it is saved, so cards don't jump around while editing.
const byName = (a, b) => (heroesById[a.heroId]?.name ?? "").localeCompare(heroesById[b.heroId]?.name ?? "");
const withAttacker = (slots, index) => (slots[index] ? [slots[index], ...slots.filter((_, i) => i !== index).sort(byName)] : slots);
// By name, with the given hero moved to the front if it is there.
// Copies of one hero can stand on different spots, so the attacker is matched on spot perk and style too.
const sortedFor = (slots, attacker) => {
  const sorted = [...slots].sort(byName);
  const exact = sorted.findIndex((slot) => slot.heroId === attacker?.heroId && slot.perk === attacker.perk && slot.style === attacker.style);
  return withAttacker(sorted, Math.max(0, exact >= 0 ? exact : sorted.findIndex((slot) => slot.heroId === attacker?.heroId)));
};

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.slots)) {
      const { pinned, ...rest } = saved;
      // A lineup pinned before layouts existed becomes the first saved layout.
      const layouts = saved.layouts ?? (pinned ? [{ name: "Layout 1", slots: pinned }] : []);
      return { ...rest, upgrades: rest.upgrades ?? {}, heroLevels: rest.heroLevels ?? {}, layouts };
    }
  } catch {
    // fall through to an empty lineup
  }
  return { slots: [], upgrades: {}, heroLevels: {}, layouts: [] };
}

function loadProfile() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

// The simulator returns multipliers and amounts as base-10 logs, so they never overflow.
export const logFormatter = (fmt) => (logValue) => {
  if (logValue >= 15) return `${(10 ** (logValue - Math.floor(logValue))).toFixed(2)}e${Math.floor(logValue)}`;
  const number = 10 ** logValue;
  if (number < 1000) return number.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return number < 1e6 ? Math.round(number).toLocaleString() : fmt(Math.round(number));
};

// How each kind of stat is written. value: a multiplier or amount given as its base-10 log.
export function statFormats(value) {
  const times = (logValue) => `×${value(logValue)}`;
  const amount = (logValue) => value(logValue);
  const plain = (number) => (number < 1e6 ? number.toLocaleString(undefined, { maximumFractionDigits: 1 }) : value(Math.log10(number)));
  const format = {
    bonus: (logValue) => {
      if (logValue >= 13) return `+${value(logValue + 2)}%`;
      const percent = (10 ** logValue - 1) * 100;
      return `${percent < -0.05 ? "-" : "+"}${plain(Math.abs(Math.round(percent * 10) / 10))}%`;
    },
    chance: (number) => `${plain(number)}%`,
    speed: (number) => number.toLocaleString(undefined, { maximumFractionDigits: 2 }),
    number: (number) => `+${plain(number)}`,
    gain: (logValue) => `+${value(logValue)}`,
    multiplier: times,
  };
  return { times, amount, format };
}

// Puts a lineup found by the Lineup EXP Finder into the simulator, ready for when it is opened.
export function sendToSimulator(found) {
  const state = loadSaved();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    ...state, loaded: "", goal: found.goal ?? state.goal, slots: sortedFor(found.slots, found.slots[found.attackerIndex]), attacker: 0,
    heroLevels: { ...state.heroLevels, ...found.heroLevels }, upgrades: { ...found.upgrades, ...found.mapPerks },
  }));
}

// The highest hero level on the map when the save was made.
const savedLevel = (profile) => Math.max(0, ...(profile?.lineups[0]?.slots ?? []).map((slot) => slot.level));

function newSlot(heroId, record, level = DEFAULT_MILESTONE_LEVEL) {
  const milestones = heroesById[heroId].milestones.filter((milestone) => milestone.requirement <= level).length;
  return { heroId, rank: String(record?.rank ?? DEFAULT_RANK), milestones, style: record?.style ?? DEFAULT_STYLE, perk: "" };
}

function toLineup(slots) {
  return slots.map((slot) => ({ ...slot, rank: Number.parseInt(slot.rank, 10) || 0 }));
}

// One box per upgrade, listed under the system it comes from. Entries above the hero's rank are locked.
function UpgradeInputs({ upgrades, levels, onChange, rank, colors, input }) {
  const systems = [...new Set(upgrades.map((upgrade) => upgrade.system))];
  return systems.map((system) => (
    <div key={system}>
      <div style={{ fontSize: 11, fontWeight: 800, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{system}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "4px 16px" }}>
        {upgrades.filter((upgrade) => upgrade.system === system).map((upgrade) => {
          const max = maxLevelOf(upgrade, levels);
          const locked = rank !== undefined && rank < upgrade.rankReq;
          return (
            <label key={upgrade.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, opacity: locked ? 0.45 : 1 }}>
              <span style={{ flex: 1 }}>{upgrade.name}</span>
              <input type="number" min={0} max={max} disabled={locked} value={locked ? "" : levels[upgrade.key] ?? ""} placeholder="0"
                onChange={(event) => onChange({ ...levels, [upgrade.key]: Math.min(Math.max(max, levels[upgrade.key] ?? 0), Math.max(0, Math.floor(Number(event.target.value)) || 0)) })}
                style={{ ...input, width: 84, padding: "3px 6px" }} />
              <span style={{ width: 62, color: colors.muted }}>{locked ? `rank ${upgrade.rankReq.toLocaleString()}` : `/ ${max.toLocaleString()}`}</span>
            </label>
          );
        })}
      </div>
    </div>
  ));
}

// A collapsible block of upgrades with its own Max and Clear buttons.
function UpgradePanel({ title, color, upgrades, levels, onChange, note, rank, colors, input, button }) {
  const unlocked = upgrades.filter((upgrade) => rank === undefined || rank >= upgrade.rankReq);
  const cleared = () => Object.fromEntries(Object.entries(levels).filter(([key]) => !upgrades.some((upgrade) => upgrade.key === key)));
  const set = unlocked.filter((upgrade) => levels[upgrade.key]).length;
  return (
    <details style={{ border: `1px solid ${color}66`, borderRadius: 8 }}>
      <summary style={{ cursor: "pointer", padding: "8px 12px", fontSize: 13, fontWeight: 800, color }}>
        {title} <span style={{ color: colors.muted, fontWeight: 400 }}>· {set} of {unlocked.length} set</span>
      </summary>
      <div style={{ padding: "0 12px 12px", display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" style={button} onClick={() => onChange(maxAll(unlocked, levels))}>Max</button>
          <button type="button" style={button} onClick={() => onChange(cleared())}>Clear</button>
          {note ? <span style={{ fontSize: 11, color: colors.muted }}>{note}</span> : null}
        </div>
        <UpgradeInputs upgrades={upgrades} levels={levels} onChange={onChange} rank={rank} colors={colors} input={input} />
      </div>
    </details>
  );
}

export function LineupSimulatorView({ colors, getIconUrl, fmt, isMobile }) {
  const [state, setState] = useState(loadSaved);
  const [showUpgrades, setShowUpgrades] = useState(false);
  const { slots, upgrades, layouts } = state;
  const heroLevels = state.heroLevels ?? {};
  const attacker = slots[state.attacker] ? state.attacker : 0;
  const hidden = state.hidden ?? [];
  const shownGroups = STAT_GROUPS.filter((group) => !hidden.includes(group.key));
  const toggleGroup = (key) => save({ hidden: hidden.includes(key) ? hidden.filter((entry) => entry !== key) : [...hidden, key] });

  const [profile, setProfile] = useState(loadProfile);
  const [presetLevel, setPresetLevel] = useState(() => String(loadSaved().level || savedLevel(loadProfile()) || DEFAULT_MILESTONE_LEVEL));
  const loaded = state.loaded ?? "";
  const [importError, setImportError] = useState("");

  function save(patch) {
    const next = { ...state, ...patch };
    setState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  const copies = (heroId) => slots.filter((slot) => slot.heroId === heroId).length;
  const updateSlot = (index, patch) => save({ slots: slots.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)) });
  // Loading from the save also sets the account upgrades to what it has.
  const loadFromSave = (source, id, level) => {
    const lineup = source.lineups.find((entry) => entry.id === id);
    if (!lineup) return;
    // A lineup named for something (Gold, Exp...) uses the presets for it, whatever the heroes are set to.
    const goal = goalOfName(lineup.current ? "" : lineup.name) || (state.goal ?? "");
    const next = loadLineup(source, lineup, lineup.current ? 0 : level, heroesById, goal);
    save({ goal, loaded: id, level: level || state.level, slots: sortedFor(next.slots, slots[attacker]), attacker: 0, heroLevels: { ...heroLevels, ...allHeroLevels(source, goal), ...next.heroLevels }, layouts: layouts.map((layout) => refreshLayout(source, layout)), upgrades: { ...source.upgrades, ...lineup.mapPerks } });
  };
  // Importing over a lineup brings ranks, attributes, ascension and upgrades up to date, and leaves what was
  // chosen alone: heroes, milestones, styles, perks, presets, attacker and map perks.
  const refreshFromSave = (source) => {
    const refreshed = refreshLayout(source, { slots, heroLevels });
    const mapChoices = Object.fromEntries(Object.entries(upgrades).filter(([key]) => key.startsWith("map:")));
    save({
      slots: refreshed.slots,
      heroLevels: { ...heroLevels, ...allHeroLevels(source, state.goal ?? ""), ...refreshed.heroLevels },
      layouts: layouts.map((layout) => refreshLayout(source, layout)),
      upgrades: { ...source.upgrades, ...mapChoices },
    });
  };
  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = await readSave(file);
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      setProfile(next);
      setImportError("");
      if (slots.length) refreshFromSave(next);
      else {
        setPresetLevel(String(state.level || savedLevel(next) || DEFAULT_MILESTONE_LEVEL));
        loadFromSave(next, "current", 0);
      }
    } catch (error) {
      setImportError(error.message);
    }
  };
  const forgetSave = () => {
    localStorage.removeItem(SAVE_KEY);
    setProfile(null);
    save({ loaded: "" });
  };

  const addSlot = (slot) => {
    if (slots.length >= MAX_HEROES) return;
    const record = profile?.heroes[slot.heroId];
    // The first copy of a hero takes the preset for what the lineup is for; more copies share it.
    if (!record || copies(slot.heroId)) {
      save({ slots: [...slots, { ...slot, preset: slot.preset ?? slots.find((entry) => entry.heroId === slot.heroId)?.preset }] });
      return;
    }
    const preset = presetFor(record, state.goal, matchingPreset(record, heroLevels[slot.heroId]) ?? 0);
    save({ slots: [...slots, { ...slot, preset }], heroLevels: { ...heroLevels, [slot.heroId]: withPreset(record, heroLevels[slot.heroId], preset) } });
  };
  // Attribute presets are per hero, so every copy changes with it.
  const usePreset = (heroId, preset) => save({
    slots: slots.map((slot) => (slot.heroId === heroId ? { ...slot, preset } : slot)),
    heroLevels: { ...heroLevels, [heroId]: withPreset(profile.heroes[heroId], heroLevels[heroId], preset) },
  });
  const useGoal = (goal) => {
    const nextLevels = { ...heroLevels };
    const chosen = {};
    for (const [heroId, record] of Object.entries(profile.heroes)) {
      const saved = profile.lineups.find((entry) => entry.id === loaded)?.slots.find((slot) => slot.heroId === heroId);
      chosen[heroId] = presetFor(record, goal, saved?.preset ?? 0);
      nextLevels[heroId] = withPreset(record, heroLevels[heroId], chosen[heroId]);
    }
    save({ goal, heroLevels: nextLevels, slots: slots.map((slot) => ({ ...slot, preset: chosen[slot.heroId] ?? slot.preset })) });
  };

  // Saved layouts have their attacker first.
  const simulate = (lineup, own = heroLevels, index = 0, mapPerks) => simulateLineup(toLineup(lineup), heroesById,
    { ...upgrades, ...mapPerks }, index, own);
  const result = simulate(slots, heroLevels, attacker);

  // Max all also fills in every hero in the lineup, as far as each one's rank allows.
  const maxEverything = () => {
    const nextHeroes = { ...heroLevels };
    for (const slot of toLineup(slots)) {
      nextHeroes[slot.heroId] = maxAll(HERO_UPGRADES.filter((upgrade) => slot.rank >= upgrade.rankReq), nextHeroes[slot.heroId] ?? {});
    }
    save({ upgrades: maxAll(UPGRADES, upgrades), heroLevels: nextHeroes });
  };
  const compared = layouts.map((layout) => ({ ...layout, result: simulate(layout.slots, layout.heroLevels, 0, layout.mapPerks) }));
  const columns = [{ name: "Current", result }, ...compared].filter((column) => column.result);

  // The levels of the heroes now in the lineup, kept with a saved layout.
  // What a layout remembers besides its heroes: their levels, the map perks and which save preset it came from.
  const mapKeys = Object.keys(profile?.maps?.[0]?.mapPerks ?? {});
  const layoutExtras = () => ({ heroLevels: currentLevels(), mapPerks: Object.fromEntries(mapKeys.map((key) => [key, upgrades[key] ?? 0])), source: loaded || undefined });
  const currentLevels = () => Object.fromEntries(slots.map((slot) => [slot.heroId, heroLevels[slot.heroId] ?? {}]));
  const saveLayout = () => {
    let number = 1;
    while (layouts.some((layout) => layout.name === `Layout ${number}`)) number += 1;
    const loadedName = profile?.lineups.find((entry) => entry.id === loaded)?.name;
    const name = loadedName && !layouts.some((layout) => layout.name === loadedName) ? loadedName : `Layout ${number}`;
    const ordered = withAttacker(slots, attacker);
    save({ slots: ordered, attacker: 0, layouts: [...layouts, { name, slots: ordered, ...layoutExtras() }] });
  };
  const updateLayout = (index, patch) => save({ layouts: layouts.map((layout, i) => (i === index ? { ...layout, ...patch } : layout)) });
  const overwriteLayout = (index) => {
    const ordered = withAttacker(slots, attacker);
    save({ slots: ordered, attacker: 0, layouts: layouts.map((layout, i) => (i === index ? { ...layout, slots: ordered, ...layoutExtras() } : layout)) });
  };

  const value = logFormatter(fmt);
  const { times, amount, format } = statFormats(value);
  const panel = { background: colors.header, border: `1px solid ${colors.border}`, borderRadius: 8 };
  const input = { background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, padding: "6px 8px", fontSize: 13, fontFamily: "inherit", outline: "none" };
  const button = { background: colors.accent + "22", border: `1px solid ${colors.accent}66`, borderRadius: 6, color: colors.accent, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700 };
  const cell = { padding: "8px 12px", textAlign: "right", borderBottom: `1px solid ${colors.border}` };
  const head = { ...cell, color: colors.muted, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase" };
  const heading = { fontSize: 13, fontWeight: 800, color: colors.accent, letterSpacing: "0.08em", textTransform: "uppercase", margin: "20px 0 10px" };

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent, letterSpacing: "0.04em", textTransform: "uppercase" }}>Simulator</div>
        <div style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>Compare what your heroes' milestones, synergies, combat styles and placement perks give you. Up to {MAX_HEROES} heroes, {MAX_COPIES} copies of each.</div>
      </div>

      <SaveInstructions colors={colors} panel={panel} open={!profile} />
      <div style={{ ...panel, padding: 10, marginBottom: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ ...button, display: "inline-block" }}>
          {profile ? "Re-import save" : "Import my save"}
          <input type="file" accept=".reg,.plist" onChange={importFile} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
        </label>
        {profile ? (
          <>
            <select aria-label="Load a lineup from my save" value={loaded} onChange={(event) => loadFromSave(profile, event.target.value, Number(presetLevel))} style={{ ...input, minWidth: 220 }}>
              <option value="">Load from my save…</option>
              <option value="current">Heroes on the map now ({mapsData.maps[profile.lineups[0].map]?.name})</option>
              {mapsData.maps.map((map, number) => (
                <optgroup key={map.name} label={map.name}>
                  {profile.lineups.filter((entry) => !entry.current && entry.map === number).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </optgroup>
              ))}
            </select>
            <label style={{ fontSize: 12, color: colors.muted }}>Hero level for presets{" "}
              <input type="number" min={1} value={presetLevel} onChange={(event) => { setPresetLevel(event.target.value); if (loaded && loaded !== "current") loadFromSave(profile, loaded, Number(event.target.value)); else save({ level: Number(event.target.value) || undefined }); }} style={{ ...input, width: 90 }} />
            </label>
            <label style={{ fontSize: 12, color: colors.muted }}>Attribute presets{" "}
              <select value={state.goal ?? ""} onChange={(event) => useGoal(event.target.value)} style={input}>
                <option value="">As saved</option>
                {Object.entries(PRESET_GOALS).map(([key, goal]) => <option key={key} value={key}>{goal.label}</option>)}
              </select>
            </label>
            <button type="button" style={{ ...button, marginLeft: "auto" }} onClick={forgetSave}>Forget save</button>
          </>
        ) : (
          <span style={{ fontSize: 12, color: colors.muted }}>Fills in your upgrades, hero ranks, attributes, ascension and map presets. Takes a Windows .reg or Mac .plist export, read here in your browser and not uploaded.</span>
        )}
        {importError ? <div role="alert" style={{ width: "100%", fontSize: 12, color: "#ff7070" }}>{importError}</div> : null}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <select
          aria-label="Add a hero"
          value=""
          disabled={slots.length >= MAX_HEROES}
          onChange={(event) => addSlot(newSlot(event.target.value, profile?.heroes[event.target.value], (profile && Number(presetLevel)) || undefined))}
          style={{ ...input, minWidth: 200 }}
        >
          <option value="">{slots.length >= MAX_HEROES ? "Lineup full" : "+ Add hero…"}</option>
          {heroes.map((hero) => <option key={hero.id} value={hero.id} disabled={copies(hero.id) >= MAX_COPIES}>{hero.name}</option>)}
        </select>
        <button type="button" style={button} disabled={!slots.length || layouts.length >= MAX_LAYOUTS} onClick={saveLayout}>Save layout ({layouts.length}/{MAX_LAYOUTS})</button>
        <button type="button" style={{ ...button, marginLeft: "auto" }} disabled={!slots.length} onClick={() => save({ slots: [], attacker: 0 })}>Clear heroes</button>
      </div>

      {layouts.length ? (
        <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
          {layouts.map((layout, index) => (
            <div key={index} style={{ ...panel, padding: "8px 10px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input type="text" aria-label={`Name of layout ${index + 1}`} value={layout.name} maxLength={30} onChange={(event) => updateLayout(index, { name: event.target.value })} style={{ ...input, width: 160 }} />
              <span style={{ flex: 1, minWidth: 140, fontSize: 12, color: colors.muted }}>{layout.slots.map((slot, i) => `${heroesById[slot.heroId]?.name}${i === 0 ? " (attacker)" : ""}`).join(", ")}</span>
              <button type="button" style={button} onClick={() => save({ slots: layout.slots, attacker: 0, heroLevels: { ...heroLevels, ...layout.heroLevels },
                ...(layout.mapPerks ? { upgrades: { ...upgrades, ...layout.mapPerks } } : {}) })}>Load</button>
              <button type="button" style={button} title="Replace this layout with the current heroes" disabled={!slots.length} onClick={() => overwriteLayout(index)}>Overwrite</button>
              <button type="button" style={button} aria-label={`Delete ${layout.name}`} onClick={() => save({ layouts: layouts.filter((_, i) => i !== index) })}>✕</button>
            </div>
          ))}
        </div>
      ) : null}

      {slots.length ? (
        <div style={{ ...panel, padding: "8px 10px", marginBottom: 8, fontSize: 14 }}>
          <strong>Map perks counted:</strong>{" "}
          {UPGRADES.filter((upgrade) => upgrade.key.startsWith("map:") && upgrades[upgrade.key]).map((upgrade) => `${upgrade.name}: ${upgrades[upgrade.key]}`).join(" · ")
            || "none. Load a lineup from your save, or set them under Account upgrades."}
        </div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, 1fr)", gap: 8 }}>
        {slots.map((slot, index) => {
          const hero = heroesById[slot.heroId];
          if (!hero) return null;
          const rank = Number.parseInt(slot.rank, 10) || 0;
          const style = COMBAT_STYLES.find((entry) => entry.id === slot.style);
          const perk = PLACEMENT_PERKS[perkId(slot.perk)];
          const skill = SKILL_HEROES[slot.heroId];
          const skillGroup = skill ? STAT_GROUPS.find((group) => group.key === skill.group) : null;
          const record = profile?.heroes[slot.heroId];
          const preset = record ? matchingPreset(record, heroLevels[slot.heroId], slot.preset || undefined) : null;
          return (
            <div key={`${slot.heroId}-${slots.slice(0, index).filter((entry) => entry.heroId === slot.heroId).length}`} style={{ ...panel, padding: 10, display: "grid", gap: 8, ...(skill ? { border: `2px solid ${skillGroup.color}`, background: `${skillGroup.color}14` } : {}) }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <img src={getIconUrl(hero.heroIcon)} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} />
                <strong style={{ flex: 1, minWidth: 90, fontSize: 14 }}>
                  {hero.name}
                  {index === attacker ? <span style={{ marginLeft: 8, fontSize: 11, color: colors.accent, textTransform: "uppercase", letterSpacing: "0.06em" }}>Attacker</span> : null}
                  {skill ? <span style={{ marginLeft: 8, fontSize: 11, color: skillGroup.color, textTransform: "uppercase", letterSpacing: "0.06em" }}>{skillGroup.label} {skill.kind}</span> : null}
                </strong>
                {result ? <span style={{ fontSize: 12, color: colors.muted }}>SP {result.skillPowers[index]}</span> : null}
                <label style={{ fontSize: 12, color: colors.muted }}>Rank{" "}
                  <input type="number" min={0} value={slot.rank} onChange={(event) => updateSlot(index, { rank: event.target.value })} style={{ ...input, width: 76 }} />
                </label>
                <select aria-label={`${hero.name} milestone`} value={slot.milestones} onChange={(event) => updateSlot(index, { milestones: Number(event.target.value) })} style={input}>
                  <option value={0}>No milestone</option>
                  {hero.milestones.map((milestone, i) => <option key={milestone.milestone} value={i + 1}>Lv {milestone.requirement.toLocaleString()}</option>)}
                </select>
                <button type="button" title="Add another copy" aria-label={`Copy ${hero.name}`} style={button} disabled={slots.length >= MAX_HEROES || copies(hero.id) >= MAX_COPIES} onClick={() => addSlot({ ...slot })}>Copy</button>
                <button type="button" title="Remove" aria-label={`Remove ${hero.name}`} style={button} onClick={() => save({ slots: slots.filter((_, i) => i !== index), attacker: index === attacker ? 0 : attacker - (index < attacker ? 1 : 0) })}>✕</button>
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <select aria-label={`${hero.name} combat style`} value={slot.style ?? "balanced"} onChange={(event) => updateSlot(index, { style: event.target.value })} style={{ ...input, flex: 1, minWidth: 140 }}>
                  {COMBAT_STYLES.map((entry) => <option key={entry.id} value={entry.id} disabled={rank < entry.rankReq}>{entry.name}{entry.rankReq > 0 ? ` (rank ${entry.rankReq.toLocaleString()})` : ""}</option>)}
                </select>
                <select aria-label={`${hero.name} placement perk`} value={perkId(slot.perk)} onChange={(event) => updateSlot(index, { perk: event.target.value, perkLevel: undefined })} style={input}>
                  <option value="">No placement perk</option>
                  {Object.entries(PLACEMENT_PERKS).map(([key, entry]) => <option key={key} value={key}>{entry.name}</option>)}
                </select>
                {record ? (
                  <select aria-label={`${hero.name} attribute preset`} value={preset ?? "custom"} onChange={(event) => usePreset(slot.heroId, Number(event.target.value))} style={input}>
                    {preset === null ? <option value="custom" disabled>Attributes: custom</option> : null}
                    {preset === 0 ? <option value={0}>Attributes: in use now</option> : null}
                    {record.presetNames.map((name, i) => <option key={i} value={i + 1}>Attributes: {name}</option>)}
                  </select>
                ) : null}
                {perk ? (
                  <label style={{ fontSize: 12, color: colors.muted }}>Lv{" "}
                    <input type="number" min={1} max={perk.maxLevel} value={slot.perkLevel ?? perk.maxLevel} onChange={(event) => updateSlot(index, { perkLevel: event.target.value === "" ? "" : Math.min(perk.maxLevel, Math.max(0, Number(event.target.value))) })} style={{ ...input, width: 60 }} />
                    {" "}+{perk.statAmt * (Number(slot.perkLevel ?? perk.maxLevel) || 0)}%
                  </label>
                ) : null}
              </div>
              {style && rank < style.rankReq ? <div style={{ fontSize: 11, color: "#ff7070" }}>{style.name} needs rank {style.rankReq.toLocaleString()}, so it is not applied.</div> : null}
              <UpgradePanel title="Attributes, ascension & mastery" color={colors.accent} upgrades={HERO_UPGRADES} rank={rank}
                levels={heroLevels[slot.heroId] ?? {}} onChange={(next) => save({ heroLevels: { ...heroLevels, [slot.heroId]: next } })}
                note={copies(slot.heroId) > 1 ? "Shared by every copy of this hero." : null} colors={colors} input={input} button={button} />
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 12 }}>
        <button type="button" aria-expanded={showUpgrades} style={button} onClick={() => setShowUpgrades((open) => !open)}>{showUpgrades ? "▼" : "▶"} Account upgrades (optional)</button>
        {showUpgrades ? (
          <div style={{ ...panel, padding: 12, marginTop: 8, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" style={button} onClick={maxEverything}>Max all</button>
              <button type="button" style={button} onClick={() => save({ upgrades: {}, heroLevels: {} })}>Clear all</button>
              <span style={{ fontSize: 12, color: colors.muted }}>Max all includes each hero's attributes and ascension. No limit means 999,999.</span>
            </div>
            {UPGRADE_CATEGORIES.filter((category) => !hidden.includes(category.key)).map((category) => (
              <UpgradePanel key={category.key} title={category.label} color={category.color} upgrades={UPGRADES.filter((upgrade) => upgrade.category === category.key)} levels={upgrades} onChange={(next) => save({ upgrades: next })} colors={colors} input={input} button={button} />
            ))}
          </div>
        ) : null}
      </div>

      {columns.length ? (
        <>
          {slots.length ? (
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 16, fontSize: 12, fontWeight: 800, color: colors.muted, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Attacking hero
              <select value={attacker} onChange={(event) => save({ attacker: Number(event.target.value) })} style={{ ...input, minWidth: 200 }}>
                {slots.map((slot, index) => <option key={index} value={index}>{heroesById[slot.heroId]?.name}{copies(slot.heroId) > 1 ? ` (#${slots.slice(0, index + 1).filter((entry) => entry.heroId === slot.heroId).length})` : ""}</option>)}
              </select>
            </label>
          ) : null}
          <div role="group" aria-label="Choose what to compare" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 16 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: colors.muted, letterSpacing: "0.08em", textTransform: "uppercase" }}>Compare</span>
            {STAT_GROUPS.map((group) => {
              const on = !hidden.includes(group.key);
              return (
                <button key={group.key} type="button" aria-pressed={on} onClick={() => toggleGroup(group.key)} style={{ ...button, color: on ? group.color : colors.muted, borderColor: on ? group.color : colors.border, background: on ? `${group.color}22` : "transparent" }}>
                  {on ? "✓ " : ""}{group.label}
                </button>
              );
            })}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile || compared.length > 1 || shownGroups.length < 2 ? "1fr" : "repeat(2, 1fr)", gap: 8, marginTop: 8, alignItems: "start" }}>
            {shownGroups.map((group) => (
              <div key={group.key} style={{ ...panel, overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: colors.panel }}>
                      <th style={{ ...head, textAlign: "left", color: group.color, fontSize: 13 }}>{group.label}</th>
                      {compared.length ? columns.map((column, i) => <th key={i} style={head}>{column.name}</th>) : <th style={head} />}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ ...cell, textAlign: "left", fontWeight: 800, color: group.color }}>{group.total}</td>
                      {columns.map((column, i) => <td key={i} style={{ ...cell, fontFamily: "monospace", fontWeight: 800, color: group.color }}>{(group.amounts ? amount : times)(group.bossOnly ? column.result[group.key].boss : column.result[group.key].boosted ?? column.result[group.key].average)}</td>)}
                    </tr>
                    {group.skills?.filter(([key]) => columns.some((column) => column.result[group.key][key] !== undefined)).map(([key, label, type]) => (
                      <tr key={key} style={{ background: `${group.color}14` }}>
                        <td style={{ ...cell, textAlign: "left", fontWeight: 700 }}>{label}</td>
                        {columns.map((column, i) => <td key={i} style={{ ...cell, fontFamily: "monospace", fontWeight: 700 }}>{column.result[group.key][key] !== undefined ? format[type](column.result[group.key][key]) : "-"}</td>)}
                      </tr>
                    ))}
                    {group.rows.map(([key, label, type]) => (
                      <tr key={key}>
                        <td style={{ ...cell, textAlign: "left" }}>{label}</td>
                        {columns.map((column, i) => <td key={i} style={{ ...cell, fontFamily: "monospace" }}>{column.result[group.key][key] !== undefined ? format[type](column.result[group.key][key]) : "-"}</td>)}
                      </tr>
                    ))}
                    {[
                      [group.bossOnly ? "bossMin" : "min", `Minimum ${group.total.toLowerCase().replace("exp", "EXP")}`], [group.bossOnly ? "bossMax" : "max", `Maximum ${group.total.toLowerCase().replace("exp", "EXP")}`],
                      ...(group.boss ? [["bossMin", `Minimum ${group.boss}`], ["boss", `Average ${group.boss}`], ["bossMax", `Maximum ${group.boss}`]] : []),
                    ].map(([key, label]) => (
                      <tr key={key} style={{ background: colors.panel }}>
                        <td style={{ ...cell, textAlign: "left", fontWeight: 800, color: group.color }}>{label}</td>
                        {columns.map((column, i) => (
                          <td key={i} style={{ ...cell, fontFamily: "monospace", fontWeight: 800, color: group.color }}>
                            {(group.amounts ? amount : times)(column.result[group.key][key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: colors.muted, marginTop: 10, lineHeight: 1.6 }}>
            Figures are for the attacking hero; energy is the whole team's. EXP and energy are amounts, and EXP is for boss kills. The Trainee spell (and Accelerate, if you set its level) is assumed to be on auto cast; below a 100% reset chance its boost is averaged over the time it is up. Gold and damage are multipliers on the base value. A boss counts as 10 normal kills before Boss Gold or Boss EXP bonuses. Minimum has no crits, maximum has every crit level landing up to Divine. Each crit level only rolls if the one before it hit. Tags and auras are assumed to be on the killed enemy and don't stack between copies. Attribute and ascension levels are set per hero; the "all heroes" ones count for the whole team, once per copy. Attacks per second stop at 10 plus Max Attack Speed. Achievements, cosmetics, events, wave and map perks, skill masteries and timed bonuses are not included.
          </div>
        </>
      ) : (
        <div style={{ ...panel, padding: 20, marginTop: 12, color: colors.muted, fontSize: 13 }}>Add a hero to start.</div>
      )}
    </div>
  );
}
