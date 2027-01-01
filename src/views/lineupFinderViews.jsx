import { useEffect, useRef, useState } from "react";
import { IMMORTAL_TYPES } from "../lib/lineupImmortal";
import heroesData from "../data/heroes.json";
import mapsData from "../data/maps.json";
import { UPGRADES } from "../lib/lineupUpgrades";
import { COMBAT_STYLES, MAGE_SPAWNS, PLACEMENT_PERKS, simulateLineup } from "../lib/lineupSim";
import { TARGETS, boostLevels } from "../lib/lineupSearch";
import { ASCENSIONS, ATTRIBUTES } from "../lib/lineupPoints";
import { DEFAULT_STACKS } from "../lib/lineupDamage";
import { mapPerkNames } from "../lib/saveImport";
import { readSave } from "../lib/saveImport";
import { SaveInstructions } from "./saveInstructions";
import SearchWorker from "../lib/lineupSearch.worker.js?worker";
import { STAT_GROUPS, logFormatter, sendToSimulator, statFormats } from "./lineupSimViews";

const SEARCH_SECONDS = 120;
const ALL_MAPS = -1;
// What a finder page looks for. goal: the simulator's result group.
const FINDERS = {
  exp: { title: "EXP Finder", noun: "EXP", measure: "EXP per boss kill", day: "Exp Day", levelling: true,
    about: "Finds the lineup from your heroes with the most EXP per boss kill, with or without a hero to level." },
  gold: { title: "Gold Finder", noun: "gold", measure: "boss gold multiplier", day: "Gold Day", levelling: false,
    about: "Finds the lineup from your heroes with the biggest gold multiplier on a boss kill, with every tag, aura and fully stacked mastery." },
  skillPower: { title: "Skill Power Finder", noun: "skill power", measure: "skill power", day: "Skill Day", levelling: false,
    about: "Finds the lineup that gives one hero the most Skill Power. Pick the hero and how many copies must be on the field; their copies are highlighted." },
  damage: { title: "Damage Finder", noun: "damage", measure: "biggest single hit", day: "Damage Day", levelling: false,
    about: "Finds the lineup from your heroes with the biggest single hit: every skill, aura and enemy debuff active, landing the highest crit. The highlighted hero is the one hitting." },
  immortal: { title: "Immortal Finder", noun: "damage", measure: "damage score per second", day: "Damage Day", levelling: false,
    about: "Experimental estimate. Finds the lineup from your heroes that builds the most Immortal Boss damage score for the immunity you pick. Every hit scores by the size of its damage number, so hit counts matter most: lightning strikes, attack speed and extra arrows." },
  waveEnergy: { title: "Wave Energy Finder", noun: "energy", measure: "max energy from one wave", day: "Energy Day", levelling: false,
    about: "Finds the lineup from your heroes with the biggest energy drop from one wave: the payout with every crit level landing, plus one kill with the Arbalest's tag and the Captain's aura." },
  mageEnergy: { title: "Power Mage Finder", noun: "energy", measure: "energy from your Power Mage spawns", day: "Energy Day", levelling: false,
    about: "Finds the lineup from your heroes that gets the most energy from your Power Mage spawns, counting Captain's skill and its mastery building up with each kill." },
};
// Workers to run, from the processor's thread count.
const CPU_MODES = {
  low: { label: "Low", workers: () => 1 },
  normal: { label: "Normal", workers: (cores) => Math.max(1, Math.min(4, Math.floor(cores / 4))) },
  high: { label: "High", workers: (cores) => Math.max(1, Math.min(8, cores - 1)) },
};
// A search ends early once this many in a row found nothing better, on every map searched.
const SETTLED_AFTER = { one: 6, all: 2 };
const mapName = (number, finder) => `${mapsData.maps[number].name}${number === 6 ? ` (${finder.day})` : ""}`;
const heroes = [...heroesData.heroes].sort((a, b) => a.name.localeCompare(b.name));
const heroesById = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, hero]));
const styleNames = Object.fromEntries(COMBAT_STYLES.map((style) => [style.id, style.name]));
const LEVELS = [...new Set(heroesData.heroes.flatMap((hero) => hero.milestones.map((milestone) => milestone.requirement)))].sort((a, b) => a - b);

// The save imported here or in the simulator.
const SAVE_KEY = "lineupSimulatorSave";
function loadProfile() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}
// The last result of each finder, kept while moving between pages.
const lastRuns = {};


// What a result counts on besides the heroes: map perks, automation and the ad.
function Counted({ best, goal, profile, finder, colors }) {
  const names = mapPerkNames(best.map);
  const perks = (best.usedPerks ?? []).map((key) => {
    const name = names.find((perk) => perk.key === key)?.name ?? UPGRADES.find((upgrade) => upgrade.key === key)?.name ?? key;
    return [name, `+${best.mapPerks[key]}${key === "map:energyIncome" ? "" : "%"}`];
  });
  const boosts = profile.boosts?.[TARGETS[goal].boost];
  const mageAuto = goal === "mageEnergy" ? boosts?.levels["boost:mageAuto"] : undefined;
  const sections = [
    [names.length ? "Map perks to equip" : `${finder.day} bonuses`, perks.length ? perks : [["None change this figure", ""]]],
    ["Automation and ad (at their most)", [...(boosts?.rows ?? []), ...(mageAuto ? [["Automation Power Mages", `×${mageAuto.toFixed(2)}`]] : [])]],
  ];
  const cell = { padding: "6px 10px", borderBottom: `1px solid ${colors.border}`, fontSize: 14 };
  return (
    <div style={{ flex: "1 1 300px", minWidth: 0 }}>
      {sections.map(([title, rows]) => (
        <table key={title} style={{ width: "100%", borderCollapse: "collapse", marginBottom: 14 }}>
          <thead><tr><th colSpan={2} style={{ ...cell, textAlign: "left", color: colors.accent }}>{title}</th></tr></thead>
          <tbody>
            {rows.map(([name, figure]) => (
              <tr key={name}>
                <td style={cell}>{name}</td>
                <td style={{ ...cell, textAlign: "right", fontWeight: 700 }}>{figure}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

const nameOf = (id) => heroesById[id]?.name ?? id;
const rounded = (value) => (Math.round(value * 100) / 100).toLocaleString();

// A source's name inside a sentence.
const lower = (label) => label[0].toLowerCase() + label.slice(1);

// Milestones and synergies giving one stat, then the totals.
// running: add a column that carries the skill power down the table. totals are then [label, amount, total so far].
function SourceTable({ entries, totals, unit, running, colors, getIconUrl }) {
  const cell = { padding: "6px 10px", borderBottom: `1px solid ${colors.border}`, fontSize: 14, textAlign: "left" };
  const number = { ...cell, textAlign: "right" };
  const amount = (value, entry) => `+${value.toLocaleString()}${entry.percent ? "%" : unit}`;
  const sorted = [...entries].sort((a, b) => nameOf(a.from).localeCompare(nameOf(b.from)) || a.kind.localeCompare(b.kind) || a.level - b.level);
  const after = [];
  if (running) sorted.reduce((sum, entry) => { after.push(sum + (entry.percent ? 0 : entry.value * entry.count)); return after[after.length - 1]; }, 0);
  const headings = ["Hero", "Source", "Each", "Copies", "Total", ...(running ? ["Running total"] : [])];
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>{headings.map((label, i) => <th key={label} style={{ ...(i > 1 ? number : cell), color: colors.muted }}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {sorted.map((entry, row) => (
            <tr key={`${entry.from}:${entry.kind}:${entry.level}:${entry.percent}:${entry.value}`}>
              <td style={{ ...cell, fontWeight: 700 }}>
                <img src={getIconUrl(heroesById[entry.from].heroIcon)} alt="" style={{ width: 24, height: 24, objectFit: "contain", verticalAlign: "middle", marginRight: 8 }} />
                {nameOf(entry.from)}
              </td>
              <td style={cell}>
                {entry.kind === "milestone" ? `Milestone Lv ${entry.level.toLocaleString()}` : `Synergy Tier ${entry.tier} (${entry.partners.map(nameOf).join(" + ")})`}
                {entry.own ? " · own only" : ""}
              </td>
              <td style={number}>{amount(entry.value, entry)}</td>
              <td style={number}>{entry.count}</td>
              <td style={{ ...number, fontWeight: 700 }}>{amount(entry.value * entry.count, entry)}</td>
              {running ? <td style={number}>{Math.round(after[row]).toLocaleString()}</td> : null}
            </tr>
          ))}
          {totals.map(([label, figure, total]) => (
            <tr key={label}>
              <td colSpan={4} style={{ ...cell, fontWeight: 700 }}>{label}</td>
              <td style={{ ...number, fontWeight: 700 }}>{figure}</td>
              {running ? <td style={{ ...number, fontWeight: 700 }}>{total === undefined ? "" : Math.round(total).toLocaleString()}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The steps from the flat amounts to the skill power: everything added, then multiplied, with spells last as the
// game's hero panel leaves them out and only the skill shows them.
function skillTotals(sources) {
  const spells = "Spells";
  let running = sources.entries.reduce((sum, entry) => sum + (entry.percent ? 0 : entry.value * entry.count), 0);
  const rows = [];
  const add = (label, value) => {
    running += value;
    rows.push([label, `+${rounded(value)}`, running]);
  };
  if (sources.styles) add("Combat styles", sources.styles);
  for (const [label, value] of sources.parts) if (label !== spells) add(label, value);
  rows.push(["Flat total", running.toLocaleString(), running]);
  const times = (label, value) => {
    running *= value;
    rows.push([label, `×${value.toFixed(4).replace(/0{1,2}$/, "")}`, running]);
  };
  const flat = running;
  const multiplier = (name) => sources.multipliers.find(([label]) => label === name)?.[1] ?? 1;
  for (const [label, value] of sources.multipliers) if (label !== spells && label !== "Map perks") times(`Multiplier: ${lower(label)}`, value);
  if (sources.perk !== 1) times("Multiplier: spot perk", sources.perk);
  times("Multiplier: map perks", multiplier("Map perks"));
  rows.push(["Without spells (what the hero shows)", "", running]);
  const spellFlat = sources.parts.find(([label]) => label === spells)?.[1] ?? 0;
  const before = running / flat;
  running = (flat + spellFlat) * before * multiplier(spells);
  rows.push(["Spells (added to the flat total, then multiplied)", `+${spellFlat}, ×${multiplier(spells).toFixed(2)}`, running]);
  rows.push(["With spells (what the skill uses)", "", sources.total]);
  return rows;
}

// Where the chosen hero's skill power comes from, milestone by milestone and synergy by synergy.
function SkillSources({ best, colors, getIconUrl }) {
  return best.breakdown.map((sources, index) => (
    <div key={index}>
      <div style={{ fontSize: 14, fontWeight: 800, color: colors.accent, margin: "12px 0 4px" }}>
        Where {nameOf(best.target)}&apos;s skill power comes from
        {best.breakdown.length > 1 ? ` (${sources.copies} ${sources.copies > 1 ? "copies" : "copy"} with ${sources.total.toLocaleString()})` : sources.copies > 1 ? " (each copy)" : ""}
      </div>
      <SourceTable entries={sources.entries} totals={skillTotals(sources)} unit="" running colors={colors} getIconUrl={getIconUrl} />
    </div>
  ));
}

// The Power Mage list and the stats beside it: same box, rows and header, so they line up.
const PAIRED_HEIGHT = 480;
const pairedCell = (colors) => ({ height: 32, padding: "0 10px", borderBottom: `1px solid ${colors.border}`, fontSize: 13, textAlign: "left" });
const pairedBox = (colors) => ({ height: PAIRED_HEIGHT, maxHeight: "70vh", overflow: "auto", border: `1px solid ${colors.border}`, borderRadius: 8 });

// Every Mage the chosen spawns bring, in the order killed, and what they add up to.
function MageSpawns({ mage, value, colors }) {
  const cell = pairedCell(colors);
  const stuck = { ...cell, position: "sticky", background: colors.header, fontWeight: 900 };
  const figure = { ...cell, fontFamily: "monospace" };
  const keys = ["min", "average", "max"];
  return (
    <div>
      <div style={pairedBox(colors)}>
        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", minWidth: 440 }}>
          <colgroup>{["12%", "22%", "22%", "22%", "22%"].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
          <thead>
            <tr>{["Mage", "Type", "Minimum", "Estimated", "Maximum"].map((name) => <th key={name} style={{ ...stuck, top: 0 }}>{name}</th>)}</tr>
          </thead>
          <tbody>
            {mage.list.map((entry, index) => (
              <tr key={index}>
                <td style={cell}>{index + 1}</td>
                <td style={cell}>{entry.auto ? "Automation" : "Manual"}</td>
                {keys.map((key) => <td key={key} style={figure}>{value(entry[key])}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ ...stuck, bottom: 0 }} colSpan={2}>Total ({mage.list.length} Mages)</td>
              {keys.map((key) => <td key={key} style={{ ...stuck, bottom: 0, fontFamily: "monospace" }}>{value(mage.total[key])}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      <div style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
        Spawns are killed in turn: manual, automation, manual, automation. Each kill adds a Captain stack, up to 30, so later Mages pay more. Minimum: not golden. Estimated: allowing for the golden chance. Maximum: golden. All Mages must die during one use of Captain&apos;s skill.
      </div>
    </div>
  );
}

// One hero's suggested points: every upgrade bought.
function HeroBuild({ entry, colors }) {
  const cell = { padding: "3px 10px", borderBottom: `1px solid ${colors.border}`, fontSize: 13 };
  const bought = ATTRIBUTES.filter((item) => entry.levels[item.key]);
  const figure = (item) => (item.maxLevel < 999999 && entry.levels[item.key] === item.maxLevel ? `Max (${item.maxLevel})` : entry.levels[item.key].toLocaleString());
  const attributes = (scope) => bought.filter((item) => item.scope === scope).map((item) => [item.name, figure(item)]);
  const ascension = ASCENSIONS.filter((item) => entry.levels[item.key])
    .map((item) => [`${item.name}${item.allHeroes ? " (all heroes)" : ""}`, entry.levels[item.key].toLocaleString()]);
  const sections = [
    ["Personal attributes", attributes("personal")],
    ["Global attributes", attributes("global")],
    ["Ascension points", ascension],
  ].filter(([, list]) => list.length);
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      {sections.map(([title, list]) => (
        <tbody key={title}>
          <tr><th colSpan={2} style={{ ...cell, textAlign: "left", color: colors.muted, fontSize: 12 }}>{title}</th></tr>
          {list.map(([name, value]) => (
            <tr key={name}>
              <td style={cell}>{name}</td>
              <td style={{ ...cell, textAlign: "right", fontWeight: 700 }}>{value}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

function HeroHeading({ heroId, best, getIconUrl }) {
  return (
    <>
      <img src={getIconUrl(heroesById[heroId].heroIcon)} alt="" style={{ width: 28, height: 28, objectFit: "contain", verticalAlign: "middle", marginRight: 8 }} />
      {nameOf(heroId)}{heroId === best.attackerId && !best.target ? " (attacker)" : ""}
    </>
  );
}

// Every upgrade for one hero, opened from the lineup table.
function BuildPopup({ entry, best, colors, getIconUrl, onClose }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={`Points for ${nameOf(entry.heroId)}`} onClick={(event) => event.stopPropagation()} style={{ background: colors.header, border: `1px solid ${colors.border}`, borderRadius: 10, width: "100%", maxWidth: 420, maxHeight: "85vh", overflow: "auto", paddingBottom: 8 }}>
        <div style={{ position: "sticky", top: 0, background: colors.header, display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, borderBottom: `1px solid ${colors.border}` }}>
          <div style={{ fontWeight: 900, fontSize: 16 }}><HeroHeading heroId={entry.heroId} best={best} getIconUrl={getIconUrl} /></div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: colors.text, fontSize: 18, cursor: "pointer" }}>✕</button>
        </div>
        <HeroBuild entry={entry} colors={colors} />
      </div>
    </div>
  );
}

// The attribute and ascension points to set on each hero.
function SuggestedPoints({ best, colors, getIconUrl }) {
  if (!best.suggested?.length) return null;
  const order = [...best.suggested].sort((a, b) => (b.heroId === best.attackerId) - (a.heroId === best.attackerId) || nameOf(a.heroId).localeCompare(nameOf(b.heroId)));
  return (
    <details style={{ margin: "12px 0" }}>
      <summary style={{ fontSize: 14, fontWeight: 800, color: colors.accent, marginBottom: 6, cursor: "pointer" }}>Points to set on each hero</summary>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: 12, alignItems: "start" }}>
        {order.map((entry) => (
          <div key={entry.heroId} style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: "8px 0", background: entry.heroId === best.attackerId && !best.target ? `${colors.accent}11` : undefined }}>
            <div style={{ padding: "0 10px 6px", fontWeight: 800, fontSize: 14 }}>
              <HeroHeading heroId={entry.heroId} best={best} getIconUrl={getIconUrl} />
            </div>
            <HeroBuild entry={entry} colors={colors} />
          </div>
        ))}
      </div>
      <div style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
        Click a hero in the lineup above to see theirs on its own. What the finder is looking for is bought first and what is left goes to damage, so upgrades for other rewards are left out. Supports put theirs into Damage II, which the attacker gets too, and skip upgrades that only raise their own hits. Copies of a hero share one set of points. The attacker's ultra boss, goblin and training dummy attributes stay as you have them. Suggestions, not guaranteed to be the very best. Changing points in game needs a reset: 50 gems for attributes, 500 for ascension points.
      </div>
    </details>
  );
}

// The Immortal Boss score at a glance.
function ImmortalSummary({ immortal, colors }) {
  return (
    <div style={{ fontSize: 12, display: "grid", gap: 4 }}>
      <div>
        {Math.round(immortal.hits).toLocaleString()} hits per second, {Math.round(immortal.total / Math.max(1, immortal.hits)).toLocaleString()} per hit.
        A 2 minute fight at normal game speed is about {Math.round(immortal.total * 120).toLocaleString()}; faster game speed raises it in proportion.
      </div>
      <div style={{ color: colors.muted }}>Assumes the Agility spell is on and the boss stays in range. Frost, Teleport, Confuse, Stun and spell resets are not counted.</div>
    </div>
  );
}

// Where the score comes from: each hero (copies added together) and what their skills give the team.
function ImmortalBreakdown({ immortal, colors, getIconUrl }) {
  const byHero = {};
  for (const row of immortal.rows) {
    const entry = (byHero[row.heroId] ??= { copies: 0, points: 0, hits: 0, attacks: 0, skillHits: 0 });
    entry.copies += 1;
    for (const key of ["points", "hits", "attacks", "skillHits"]) entry[key] += row[key];
  }
  const shares = Object.entries(byHero).sort((a, b) => b[1].points - a[1].points);
  const cell = { padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${colors.border}`, fontSize: 12 };
  const icon = (id) => <img src={getIconUrl(heroesById[id].heroIcon)} alt="" style={{ width: 24, height: 24, objectFit: "contain", verticalAlign: "middle", marginRight: 6 }} />;
  const round = (number) => Math.round(number).toLocaleString();
  return (
    <div style={{ margin: "12px 0" }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: colors.accent, marginBottom: 6 }}>Where the score comes from</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>{["Hero", "Copies", "Attacks per second", "Skill hits per second", "Score per hit", "Score per second", "Share"].map((name) => <th key={name} style={{ ...cell, color: colors.muted }}>{name}</th>)}</tr>
          </thead>
          <tbody>
            {shares.map(([id, entry]) => (
              <tr key={id}>
                <td style={{ ...cell, fontWeight: 700 }}>{icon(id)}{heroesById[id].name}</td>
                <td style={cell}>{entry.copies}</td>
                <td style={cell}>{round(entry.attacks)}</td>
                <td style={cell}>{entry.skillHits ? round(entry.skillHits) : "-"}</td>
                <td style={cell}>{entry.hits ? round(entry.points / entry.hits) : "-"}</td>
                <td style={cell}>{round(entry.points)}</td>
                <td style={cell}>{immortal.total ? Math.round((100 * entry.points) / immortal.total) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {immortal.effects.length ? (
        <>
          <div style={{ fontSize: 13, fontWeight: 800, margin: "12px 0 4px" }}>What their skills give the team</div>
          <table style={{ borderCollapse: "collapse" }}>
            <tbody>
              {immortal.effects.map((effect) => (
                <tr key={effect.heroId}>
                  <td style={{ ...cell, fontWeight: 700 }}>{icon(effect.heroId)}{heroesById[effect.heroId].name}</td>
                  <td style={cell}>{effect.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
            These don&apos;t stack between copies: the strongest counts. Synergy and milestone bonuses from each copy are separate and do add up. A big damage multiplier only adds a few points per hit, because a hit scores by the size of its damage number.
          </div>
        </>
      ) : null}
    </div>
  );
}

// The other finders: their own stat only, listed as the Simulator's stats list shows it.
function StatList({ best, goal, value, colors, paired }) {
  const { times, amount, format } = statFormats(value);
  const group = STAT_GROUPS.find((entry) => entry.key === TARGETS[goal].stats);
  const result = best.stats;
  const written = group.amounts ? amount : times;
  const cell = paired ? pairedCell(colors) : { padding: "6px 10px", borderBottom: `1px solid ${colors.border}`, fontSize: 14, textAlign: "left" };
  const strong = { ...cell, fontWeight: 800, color: group.color };
  const noun = group.total.toLowerCase().replace("exp", "EXP");
  const rows = [
    ...(goal === "damage" ? [["hit", "Biggest single hit", times(result.hit), strong]] : []),
    ["total", group.total, written(group.bossOnly ? result.boss : result.boosted ?? result.average), strong],
    ...[...(group.skills ?? []), ...group.rows].map(([key, label, type]) => [key, label, result[key] === undefined ? undefined : format[type](result[key]), cell]),
    ...[
      [group.bossOnly ? "bossMin" : "min", `Minimum ${noun}`], [group.bossOnly ? "bossMax" : "max", `Maximum ${noun}`],
      ...(group.boss ? [["bossMin", `Minimum ${group.boss}`], ["boss", `Average ${group.boss}`], ["bossMax", `Maximum ${group.boss}`]] : []),
    ].map(([key, label]) => [`end:${label}`, label, result[key] === undefined ? undefined : written(result[key]), strong]),
  ].filter(([, , figure]) => figure !== undefined);
  const table = (
    <table style={{ width: "100%", maxWidth: paired ? undefined : 560, borderCollapse: paired ? "separate" : "collapse", borderSpacing: 0, marginTop: paired ? 0 : 12 }}>
      <thead>
        <tr><th colSpan={2} style={{ ...cell, color: group.color, fontWeight: 900, ...(paired ? { position: "sticky", top: 0, background: colors.header } : {}) }}>{group.label} stats</th></tr>
      </thead>
      <tbody>
        {rows.map(([key, label, figure, style]) => (
          <tr key={key}>
            <td style={style}>{label}</td>
            <td style={{ ...style, textAlign: "right", fontFamily: "monospace" }}>{figure}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return paired ? <div style={pairedBox(colors)}>{table}</div> : table;
}

const optionsKey = (goal) => `lineupFinderOptions:${goal}`;
function loadOptions(goal) {
  try {
    return JSON.parse(localStorage.getItem(optionsKey(goal))) ?? {};
  } catch {
    return {};
  }
}

export function LineupFinderView({ goal = "exp", colors, getIconUrl, fmt, isMobile, onNavigate }) {
  const finder = FINDERS[goal];
  const lastRun = lastRuns[goal];
  const [cpu, setCpu] = useState(() => (CPU_MODES[localStorage.getItem("lineupFinderCpu")] ? localStorage.getItem("lineupFinderCpu") : "normal"));
  const [profile, setProfile] = useState(loadProfile);
  const [importError, setImportError] = useState("");
  // What was chosen last time, kept through imports and page reloads.
  const [options] = useState(() => lastRun ?? loadOptions(goal));
  const [map, setMap] = useState(() => options.map ?? profile?.lineups[0]?.map ?? 1);
  // Which map's lineup is shown after comparing; null shows the best one.
  const [shown, setShown] = useState(null);
  const [level, setLevel] = useState(options.level ?? 20000);
  const [leveling, setLeveling] = useState(options.leveling ?? "");
  const [fresh, setFresh] = useState(options.fresh ?? false);
  const [stacks, setStacks] = useState(options.stacks ?? DEFAULT_STACKS);
  const [hero, setHero] = useState(options.hero ?? "archer");
  const [copies, setCopies] = useState(options.copies ?? 1);
  // The hero that must do the damage; "" picks the best.
  const [dps, setDps] = useState(options.dps ?? "");
  const [immortalType, setImmortalType] = useState(options.immortalType ?? "bronze");
  // Heroes the Immortal lineup must have, each with how many copies.
  const [musts, setMusts] = useState(options.musts ?? Array.from({ length: 3 }, () => ({ hero: "", copies: 1 })));
  const setMust = (index, change) => setMusts((now) => now.map((entry, i) => (i === index ? { ...entry, ...change } : entry)));
  // How much of the spare attribute points goes to kill gold rather than damage.
  const [goldShare, setGoldShare] = useState(options.goldShare ?? 1);
  const [spawns, setSpawns] = useState(options.spawns ?? { manual: MAGE_SPAWNS, auto: MAGE_SPAWNS });
  // Blank means the save's rank, or 0 for a hero that has just ascended.
  const [rankInput, setRankInput] = useState(options.rankInput ?? "");
  const levellingHero = finder.levelling && !!leveling && leveling !== "empty";
  const defaultRank = levellingHero && !fresh ? profile?.heroes[leveling]?.rank ?? 0 : 0;
  const heroRank = rankInput === "" ? defaultRank : Math.max(0, Number.parseInt(rankInput, 10) || 0);
  // null: attacker first, then by hero name.
  const [sort, setSort] = useState(null);
  // The hero whose suggested points are open.
  const [popup, setPopup] = useState("");
  const [run, setRun] = useState(() => (lastRun ? { ...lastRun, running: false } : { running: false, seconds: 0, searches: 0, bests: {} }));
  const workers = useRef([]);
  const timer = useRef(null);

  const stop = () => {
    workers.current.forEach((worker) => worker.terminate());
    workers.current = [];
    clearInterval(timer.current);
    setRun((state) => ({ ...state, running: false }));
  };
  // Stop the workers if the page is left mid search.
  useEffect(() => () => {
    workers.current.forEach((worker) => worker.terminate());
    clearInterval(timer.current);
  }, []);

  useEffect(() => { if (Object.keys(run.bests).length) lastRuns[goal] = run; }, [run, goal]);
  // Stop once it has stopped finding anything better, to spare the processor.
  useEffect(() => {
    if (!run.running || !run.maps) return;
    const needed = run.maps.length > 1 ? SETTLED_AFTER.all : SETTLED_AFTER.one;
    const settled = run.maps.every((number) => (run.since[number] ?? 0) >= needed);
    // Out of time, but not before every map has had a search.
    const timedOut = run.seconds >= SEARCH_SECONDS && run.maps.every((number) => run.since[number] !== undefined);
    if (settled || timedOut) stop();
  }, [run]);
  const value = logFormatter(fmt);

  useEffect(() => {
    localStorage.setItem(optionsKey(goal), JSON.stringify({ map, level, leveling, fresh, rankInput, stacks, hero, copies, dps, spawns, goldShare, immortalType, musts }));
  }, [goal, map, level, leveling, fresh, rankInput, stacks, hero, copies, dps, spawns, goldShare, immortalType, musts]);
  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = await readSave(file);
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      stop();
      delete lastRuns[goal];
      setRun({ running: false, seconds: 0, searches: 0, bests: {} });
      setProfile(next);
      setImportError("");
    } catch (error) {
      setImportError(error.message);
    }
  };

  const start = () => {
    stop();
    const started = Date.now();
    setShown(null);
    const maps = map === ALL_MAPS ? mapsData.maps.map((_, number) => number) : [map];
    // Searching again with the same choices keeps what was found and builds on it. (A new save clears it.)
    const chosen = { map, level, leveling, fresh, rankInput, stacks, hero, copies, dps, spawns, goldShare, immortalType, musts };
    const required = {};
    for (const must of musts) {
      if (profile.heroes[must.hero]?.rank > 0) required[must.hero] = Math.max(required[must.hero] ?? 0, must.copies);
    }
    const same = Object.entries(chosen).every(([key, choice]) => JSON.stringify(run[key]) === JSON.stringify(choice));
    const kept = same ? run.bests : {};
    setRun({ running: true, seconds: 0, searches: same ? run.searches : 0, bests: kept, since: {}, maps, ...chosen });
    const count = CPU_MODES[cpu].workers(navigator.hardwareConcurrency || 4);
    workers.current = Array.from({ length: count }, (_, index) => {
      const worker = new SearchWorker();
      const fail = (error) => { stop(); setRun((state) => ({ ...state, error })); };
      worker.onmessage = ({ data }) => (data.error ? fail(data.error) : setRun((state) => {
        const better = !state.bests[data.map] || data.score > state.bests[data.map].score + 1e-6;
        return {
          ...state, searches: state.searches + 1,
          since: { ...state.since, [data.map]: better ? 0 : (state.since[data.map] ?? 0) + 1 },
          bests: better ? { ...state.bests, [data.map]: data } : state.bests,
        };
      }));
      // No message means the browser never got the search started.
      worker.onerror = (event) => fail(event.message || "The search could not start. Refresh the page (Ctrl + F5) and try again, or try an up to date Chrome, Edge or Firefox.");
      worker.postMessage({ seeds: kept, profile, upgrades: profile.upgrades, maps, first: index, step: count, level, goal, leveling: finder.levelling ? leveling : "", fresh: levellingHero && fresh, heroRank: levellingHero ? heroRank : undefined, stacks: goal === "damage" || goal === "immortal" ? stacks : undefined, hero, copies, dps: goal === "damage" && profile.heroes[dps]?.rank > 0 ? dps : "", spawns: goal === "mageEnergy" ? spawns : undefined, goalShare: goal === "gold" ? goldShare : undefined, immortalType: goal === "immortal" ? immortalType : undefined, required: goal === "immortal" ? required : undefined });
      return worker;
    });
    timer.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      setRun((state) => ({ ...state, seconds }));
    }, 500);
  };

  const panel = { background: colors.header, border: `1px solid ${colors.border}`, borderRadius: 8 };
  const input = { background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, padding: "6px 8px", fontSize: 13, fontFamily: "inherit", outline: "none" };
  const button = { background: colors.accent + "22", border: `1px solid ${colors.accent}66`, borderRadius: 6, color: colors.accent, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700 };
  const muted = { fontSize: 12, color: colors.muted };
  const cell = { padding: "6px 10px", textAlign: "left", borderBottom: `1px solid ${colors.border}`, fontSize: 12 };
  const ranked = Object.values(run.bests).sort((a, b) => b.score - a.score);
  const best = run.bests[shown] ?? ranked[0] ?? null;
  const heroName = (member) => (member.heroId ? heroesById[member.heroId].name : "Leave free");
  const columns = [
    { key: "hero", label: "Hero", of: heroName },
    { key: "perk", label: "Spot perk", of:  (member) => PLACEMENT_PERKS[member.perk]?.name ?? "-" },
    { key: "style", label: "Combat style", of: (member) => (member.heroId ? styleNames[member.style] : "-") },
    ...(isMobile ? [] : [
      { key: "sp", label: "SP", of: (member) => member.skillPower ?? "-", number: (member) => member.skillPower ?? -1 },
    ]),
  ];
  // Ties go by hero name, then spot.
  const byHero = (a, b) => heroName(a).localeCompare(heroName(b)) || a.spot - b.spot;
  // The rows picked out: the attacker, or every copy of the hero whose skill power was searched for.
  // Against the Immortal every hero attacks, so none is picked out.
  const marked = (member) => goal !== "immortal" && (best.target ? member.heroId === best.target : member.spot === best.attackerSpot);
  const sorted = (team) => {
    const column = columns.find((entry) => entry.key === sort?.key);
    if (!column) return [...team].sort((a, b) => marked(b) - marked(a) || byHero(a, b));
    const read = column.number ?? column.of;
    return [...team].sort((a, b) => {
      const [first, second] = [read(a), read(b)];
      const order = typeof first === "number" ? first - second : String(first).localeCompare(String(second));
      return order * sort.direction || byHero(a, b);
    });
  };
  const popupEntry = best?.suggested?.find((entry) => entry.heroId === popup);
  const sortBy = (key) => setSort(sort?.key === key ? { key, direction: -sort.direction } : { key, direction: 1 });

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent, letterSpacing: "0.04em", textTransform: "uppercase" }}>{finder.title}</div>
        <div style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>{finder.about}</div>
      </div>
      <SaveInstructions colors={colors} panel={panel} open={!profile} />
      <div style={{ ...panel, padding: 10, marginBottom: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ ...button, display: "inline-block" }}>
          {profile ? "Re-import save" : "Import my save"}
          <input type="file" accept=".reg,.plist" onChange={importFile} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
        </label>
        <span style={muted}>Your save stays in this browser.</span>
        {importError ? <span role="alert" style={{ fontSize: 12, color: "#ff7070" }}>{importError}</span> : null}
      </div>
        <div style={{ ...panel, padding: 12, display: "grid", gap: 10 }}>
          {!profile?.boosts?.exp?.rows || !profile?.maps?.[0]?.[TARGETS[goal].perks] ? (
            <div style={muted}>{profile ? "Re-import your save to use the search." : "Import your save first: the search uses your heroes, upgrades and spot perks."}</div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <label style={muted}>Map{" "}
                  <select value={map} disabled={run.running} onChange={(event) => setMap(Number(event.target.value))} style={input}>
                    <option value={ALL_MAPS}>Compare all maps</option>
                    {mapsData.maps.map((entry, number) => <option key={entry.id} value={number}>{mapName(number, finder)}</option>)}
                  </select>
                </label>
                <label style={muted}>Milestones up to{" "}
                  <select value={level} disabled={run.running} onChange={(event) => setLevel(Number(event.target.value))} style={input}>
                    {LEVELS.map((entry) => <option key={entry} value={entry}>Lv {entry.toLocaleString()}</option>)}
                  </select>
                </label>
                <label style={muted}>CPU use{" "}
                  <select value={cpu} disabled={run.running} onChange={(event) => { setCpu(event.target.value); localStorage.setItem("lineupFinderCpu", event.target.value); }} style={input}>
                    {Object.entries(CPU_MODES).map(([key, mode]) => <option key={key} value={key}>{mode.label}</option>)}
                  </select>
                </label>
                {finder.levelling ? <label style={muted}>Levelling a hero{" "}
                  <select value={leveling} disabled={run.running} onChange={(event) => { setLeveling(event.target.value); setRankInput(""); }} style={input}>
                    <option value="">No, use all 10 spots</option>
                    <option value="empty">Yes, leave a spot free</option>
                    {heroes.filter((hero) => profile.heroes[hero.id]?.rank > 0).map((hero) => <option key={hero.id} value={hero.id}>Yes: {hero.name}</option>)}
                  </select>
                </label> : null}
                {levellingHero ? (
                  <>
                    <label style={muted}>Its rank now{" "}
                      <input type="number" min={0} value={rankInput === "" ? defaultRank : rankInput} disabled={run.running} onChange={(event) => setRankInput(event.target.value)} style={{ ...input, width: 90 }} />
                    </label>
                    <label style={muted} title="No attributes or Skill Mastery">
                      <input type="checkbox" checked={fresh} disabled={run.running} onChange={(event) => { setFresh(event.target.checked); setRankInput(""); }} />{" "}
                      Just ascended
                    </label>
                  </>
                ) : null}
                {goal === "gold" ? (
                  <label style={muted} title="Share of the spare attribute points put into damage. The rest goes into Kill Gold.">Spare points into damage (%){" "}
                    <input type="number" min={0} max={100} step={5} value={Math.round((1 - goldShare) * 100)} disabled={run.running} onChange={(event) => setGoldShare(1 - Math.min(100, Math.max(0, Number.parseInt(event.target.value, 10) || 0)) / 100)} style={{ ...input, width: 70 }} />
                  </label>
                ) : null}
                {goal === "immortal" ? (
                  <label style={muted}>Immortal{" "}
                    <select value={immortalType} disabled={run.running} onChange={(event) => setImmortalType(event.target.value)} style={input}>
                      {IMMORTAL_TYPES.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}
                    </select>
                  </label>
                ) : null}
                {goal === "immortal" ? musts.map((must, index) => (
                  <label key={index} style={muted}>{index ? "And" : "Must include"}{" "}
                    <select value={profile.heroes[must.hero]?.rank > 0 ? must.hero : ""} disabled={run.running} onChange={(event) => setMust(index, { hero: event.target.value })} style={input}>
                      <option value="">Any hero</option>
                      {heroes.filter((entry) => profile.heroes[entry.id]?.rank > 0).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </select>{" "}
                    <select aria-label="Copies" value={must.copies} disabled={run.running || !must.hero} onChange={(event) => setMust(index, { copies: Number(event.target.value) })} style={input}>
                      {[1, 2, 3].map((number) => <option key={number} value={number}>×{number}</option>)}
                    </select>
                  </label>
                )) : null}
                {goal === "skillPower" ? (
                  <>
                    <label style={muted}>Hero{" "}
                      <select value={hero} disabled={run.running} onChange={(event) => setHero(event.target.value)} style={input}>
                        {heroes.filter((entry) => profile.heroes[entry.id]?.rank > 0).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                      </select>
                    </label>
                    <label style={muted}>Copies on the field{" "}
                      <select value={copies} disabled={run.running} onChange={(event) => setCopies(Number(event.target.value))} style={input}>
                        {[1, 2, 3].map((number) => <option key={number} value={number}>{number}</option>)}
                      </select>
                    </label>
                  </>
                ) : null}
                {goal === "damage" ? (
                  <label style={muted}>Damage dealer{" "}
                    <select value={profile.heroes[dps]?.rank > 0 ? dps : ""} disabled={run.running} onChange={(event) => setDps(event.target.value)} style={input}>
                      <option value="">Best hero</option>
                      {heroes.filter((entry) => profile.heroes[entry.id]?.rank > 0).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </select>
                  </label>
                ) : null}
                {goal === "damage" ? (
                  <label style={muted} title="Kills stacked during a skill, for Gladiator, Peacekeeper and Assassin masteries">Kills stacked{" "}
                    <input type="number" min={0} value={stacks} disabled={run.running} onChange={(event) => setStacks(Math.max(0, Number.parseInt(event.target.value, 10) || 0))} style={{ ...input, width: 90 }} />
                  </label>
                ) : null}
                {goal === "mageEnergy" ? [["manual", "Manual spawns"], ["auto", "Automation spawns"]].map(([kind, label]) => (
                  <label key={kind} style={muted}>{label}{" "}
                    <select value={spawns[kind]} disabled={run.running} onChange={(event) => setSpawns((now) => ({ ...now, [kind]: Number(event.target.value) }))} style={input}>
                      {[0, 1, 2].map((number) => <option key={number} value={number}>{number}</option>)}
                    </select>
                  </label>
                )) : null}
                {run.running
                  ? <button type="button" style={button} onClick={stop}>Stop</button>
                  : <button type="button" style={button} onClick={start} disabled={goal === "mageEnergy" && !spawns.manual && !spawns.auto}>{best ? "Search again" : "Search"}</button>}
              </div>
              <div style={muted}>Runs in your browser for up to {SEARCH_SECONDS / 60} minutes, ending sooner once it stops finding anything better. Comparing all maps carries on until every map has been searched. Low CPU use is slower. Uses your save: heroes, upgrades, spot perks, wave perks and attribute and ascension points, with every {finder.noun} perk of the map equipped. Spot positions and range aren&apos;t checked{goal === "damage" || goal === "immortal" ? "" : ", and damage isn’t considered"}.</div>
              {run.error ? <div role="alert" style={{ fontSize: 12, color: "#ff7070" }}>{run.error}</div> : null}
              {run.running ? (
                <div>
                  <progress max={SEARCH_SECONDS} value={run.seconds} style={{ width: "100%" }} />
                  <div style={muted}>{run.seconds}s · {run.searches} searches finished{best ? "" : " · the first results can take a minute"}</div>
                </div>
              ) : null}
              {ranked.length > 1 ? (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>{["Map", finder.measure[0].toUpperCase() + finder.measure.slice(1), "Compared with the best"].map((name) => <th key={name} style={{ ...cell, color: colors.muted }}>{name}</th>)}</tr>
                    </thead>
                    <tbody>
                      {ranked.map((entry) => (
                        <tr key={entry.map} style={entry.map === best.map ? { background: `${colors.accent}22` } : {}}>
                          <td style={cell}><button type="button" style={button} onClick={() => setShown(entry.map)}>{mapName(entry.map, finder)}</button></td>
                          <td style={{ ...cell, fontFamily: "monospace" }}>{goal === "immortal" ? Math.round(entry.immortal.total).toLocaleString() : value(entry.score)}</td>
                          <td style={cell}>{entry === ranked[0] ? "Best" : `×${value(ranked[0].score - entry.score)} less`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={muted}>Per boss kill only: extra spawns and Crusader&apos;s gold per hit aren&apos;t counted. Pick a map to see its lineup.</div>
                </div>
              ) : null}
              {best ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#19afff" }}>
                    {goal === "gold" ? "×" : ""}{goal === "immortal" ? Math.round(best.immortal.total).toLocaleString() : value(best.score)} {finder.measure}{goal === "immortal" ? `, ${IMMORTAL_TYPES.find((entry) => entry.key === run.immortalType).label},` : ""}{goal === "skillPower" ? ` ${run.copies > 1 ? `across ${run.copies} copies of` : "on"} ${heroesById[run.hero].name},` : ""}{goal === "damage" && heroesById[run.dps] ? ` from ${heroesById[run.dps].name}` : ""} on {mapName(best.map, finder)} at Lv {run.level.toLocaleString()}
                  </div>
                  {goal === "exp" && best.team.some((member) => member.leveling || !member.heroId) ? (
                    <div style={{ fontSize: 12, fontWeight: 700 }}>
                      {best.team.some((member) => member.leveling) ? heroesById[best.team.find((member) => member.leveling).heroId].name : "The hero in the free spot"}
                      {" "}gets the same EXP as the attacker, {Math.round(best.shareChance ?? 0)}% of the time. Put it within Veteran&apos;s range.
                    </div>
                  ) : null}
                  <div style={muted}>
                    {best.spellUptime !== undefined ? `${goal === "exp" ? "Trainee" : "Rags to Riches"} up ${Math.round(best.spellUptime)}% of the time. ` : ""}
                    Best of {run.searches} searches.
                  </div>
                  {best.immortal ? <ImmortalSummary immortal={best.immortal} colors={colors} /> : null}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
                  <div style={{ flex: "2 1 460px", minWidth: 0, overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          {columns.map((column) => (
                            <th key={column.key} aria-sort={sort?.key === column.key ? (sort.direction > 0 ? "ascending" : "descending") : "none"} style={{ ...cell, color: colors.muted }}>
                              <button type="button" onClick={() => sortBy(column.key)} style={{ background: "none", border: "none", padding: 0, color: "inherit", font: "inherit", cursor: "pointer" }}>
                                {column.label} {sort?.key === column.key ? (sort.direction > 0 ? "▲" : "▼") : "↕"}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sorted(best.team).map((member) => (
                          <tr key={member.spot} style={marked(member) ? { background: `${colors.accent}22` } : {}}>
                            {columns.map((column) => (
                              <td key={column.key} style={column.key === "hero" ? { ...cell, fontWeight: 700 } : cell}>
                                {column.key === "hero" && member.heroId ? (
                                  <img src={getIconUrl(heroesById[member.heroId].heroIcon)} alt="" style={{ width: 32, height: 32, objectFit: "contain", verticalAlign: "middle", marginRight: 8 }} />
                                ) : null}
                                {column.key === "hero" && best.suggested?.some((entry) => entry.heroId === member.heroId) ? (
                                  <button type="button" title="Show the points to set" onClick={() => setPopup(member.heroId)} style={{ background: "none", border: "none", padding: 0, color: "inherit", font: "inherit", cursor: "pointer", textDecoration: "underline dotted" }}>{column.of(member)}</button>
                                ) : column.of(member)}
                                {column.key === "hero" ? `${!best.target && marked(member) ? " (attacker)" : ""}${member.leveling ? " (levelling)" : ""}` : ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                    <Counted best={best} goal={goal} profile={profile} finder={finder} colors={colors} />
                  </div>
                  <div>
                    {best.breakdown ? <SkillSources best={best} colors={colors} getIconUrl={getIconUrl} /> : null}
                    {goal === "mageEnergy" && profile.upgrades["mage:autoCount"] === undefined ? <div role="alert" style={{ fontSize: 12, color: "#ff7070" }}>Import your save again to count your Power Mage spawn upgrades.</div> : null}
                    {/* The Power Mage list and the energy stats sit side by side, in equal columns. */}
                    {goal === "mageEnergy" && best.stats?.mage ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 480px), 1fr))", gap: 16, alignItems: "start", margin: "12px 0" }}>
                        <MageSpawns mage={best.stats.mage} value={value} colors={colors} />
                        <StatList best={best} goal={goal} value={value} colors={colors} paired />
                      </div>
                    ) : best.stats && goal !== "immortal" ? <StatList best={best} goal={goal} value={value} colors={colors} /> : null}
                    <SuggestedPoints best={best} colors={colors} getIconUrl={getIconUrl} />
                    {best.immortal ? <ImmortalBreakdown immortal={best.immortal} colors={colors} getIconUrl={getIconUrl} /> : null}
                    <button type="button" style={button} onClick={() => { sendToSimulator({ ...best, goal: TARGETS[goal].perks === "energyPerks" ? "energy" : goal === "immortal" ? "damage" : goal, upgrades: profile.upgrades }); onNavigate("lineupSim"); }}>Open in Simulator</button>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      {popupEntry ? <BuildPopup entry={popupEntry} best={best} colors={colors} getIconUrl={getIconUrl} onClose={() => setPopup("")} /> : null}
    </div>
  );
}
