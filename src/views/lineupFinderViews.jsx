import { useEffect, useMemo, useRef, useState } from "react";
import heroesData from "../data/heroes.json";
import mapsData from "../data/maps.json";
import { COMBAT_STYLES, PLACEMENT_PERKS, simulateLineup } from "../lib/lineupSim";
import { loadLineup, readSave } from "../lib/saveImport";
import { SaveInstructions } from "./saveInstructions";
import SearchWorker from "../lib/lineupSearch.worker.js?worker";
import { logFormatter, sendToSimulator } from "./lineupSimViews";

const SEARCH_SECONDS = 120;
const ALL_MAPS = -1;
const mapName = (number) => `${mapsData.maps[number].name}${number === 6 ? " (Exp Day)" : ""}`;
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
// The last result, kept while moving between pages.
let lastRun = null;

// The most EXP per boss kill the heroes on the map now give, whoever of them attacks.
function onMapNow(profile) {
  const lineup = profile?.lineups.find((entry) => entry.current);
  if (!lineup?.slots.length) return null;
  const { slots, heroLevels } = loadLineup(profile, lineup, 0, heroesById);
  const placed = slots.map((slot) => ({ ...slot, rank: Number(slot.rank) }));
  const results = placed.map((_, attacker) => simulateLineup(placed, heroesById, { ...profile.upgrades, ...lineup.mapPerks }, attacker, heroLevels));
  return results.reduce((best, result) => (result.exp.boss > best.exp.boss ? result : best));
}

export function LineupFinderView({ colors, fmt, isMobile, onNavigate }) {
  const [profile, setProfile] = useState(loadProfile);
  const [importError, setImportError] = useState("");
  const [map, setMap] = useState(() => lastRun?.map ?? profile?.lineups[0]?.map ?? 1);
  // Which map's lineup is shown after comparing; null shows the best one.
  const [shown, setShown] = useState(null);
  const [level, setLevel] = useState(lastRun?.level ?? 20000);
  const [leveling, setLeveling] = useState(lastRun?.leveling ?? "");
  const [fresh, setFresh] = useState(lastRun?.fresh ?? false);
  // Blank means the save's rank, or 0 for a hero that has just ascended.
  const [rankInput, setRankInput] = useState(lastRun?.rankInput ?? "");
  const levellingHero = !!leveling && leveling !== "empty";
  const defaultRank = levellingHero && !fresh ? profile?.heroes[leveling]?.rank ?? 0 : 0;
  const heroRank = rankInput === "" ? defaultRank : Math.max(0, Number.parseInt(rankInput, 10) || 0);
  // null: attacker first, then by hero name.
  const [sort, setSort] = useState(null);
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

  useEffect(() => { if (Object.keys(run.bests).length) lastRun = run; }, [run]);
  const current = useMemo(() => onMapNow(profile), [profile]);
  const value = logFormatter(fmt);

  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = await readSave(file);
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      stop();
      lastRun = null;
      setRun({ running: false, seconds: 0, searches: 0, bests: {} });
      setProfile(next);
      setMap(next.lineups[0]?.map ?? 1);
      setImportError("");
    } catch (error) {
      setImportError(error.message);
    }
  };

  const start = () => {
    stop();
    const started = Date.now();
    setRun({ running: true, seconds: 0, searches: 0, bests: {}, map, level, leveling, fresh, rankInput });
    setShown(null);
    const maps = map === ALL_MAPS ? mapsData.maps.map((_, number) => number) : [map];
    const count = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
    workers.current = Array.from({ length: count }, (_, index) => {
      const worker = new SearchWorker();
      const fail = (error) => { stop(); setRun((state) => ({ ...state, error })); };
      worker.onmessage = ({ data }) => (data.error ? fail(data.error) : setRun((state) => ({
        ...state, searches: state.searches + 1,
        bests: !state.bests[data.map] || data.score > state.bests[data.map].score ? { ...state.bests, [data.map]: data } : state.bests,
      })));
      // No message means the browser never got the search started.
      worker.onerror = (event) => fail(event.message || "The search could not start. Refresh the page (Ctrl + F5) and try again, or try an up to date Chrome, Edge or Firefox.");
      worker.postMessage({ profile, upgrades: profile.upgrades, maps, first: index, level, leveling, fresh: levellingHero && fresh, heroRank: levellingHero ? heroRank : undefined });
      return worker;
    });
    timer.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      setRun((state) => ({ ...state, seconds }));
      if (seconds >= SEARCH_SECONDS) stop();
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
    { key: "perk", label: "Spot perk", of: (member) => PLACEMENT_PERKS[member.perk]?.name ?? "-" },
    { key: "hero", label: "Hero", of: heroName },
    { key: "style", label: "Combat style", of: (member) => (member.heroId ? styleNames[member.style] : "-") },
    ...(isMobile ? [] : [
      { key: "sp", label: "SP", of: (member) => member.skillPower ?? "-", number: (member) => member.skillPower ?? -1 },
    ]),
  ];
  // Ties go by hero name, then spot.
  const byHero = (a, b) => heroName(a).localeCompare(heroName(b)) || a.spot - b.spot;
  const sorted = (team) => {
    const column = columns.find((entry) => entry.key === sort?.key);
    if (!column) return [...team].sort((a, b) => (b.spot === best.attackerSpot) - (a.spot === best.attackerSpot) || byHero(a, b));
    const read = column.number ?? column.of;
    return [...team].sort((a, b) => {
      const [first, second] = [read(a), read(b)];
      const order = typeof first === "number" ? first - second : String(first).localeCompare(String(second));
      return order * sort.direction || byHero(a, b);
    });
  };
  const sortBy = (key) => setSort(sort?.key === key ? { key, direction: -sort.direction } : { key, direction: 1 });
  const times = (difference) => (difference >= 0 ? `×${value(difference)} more` : `×${value(-difference)} less`);

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 900, color: colors.accent, letterSpacing: "0.04em", textTransform: "uppercase" }}>Lineup EXP Finder</div>
        <div style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>Finds the lineup from your heroes with the most EXP per boss kill, with or without a hero to level.</div>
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
          {!profile?.maps?.[0]?.expPerks ? (
            <div style={muted}>{profile ? "Re-import your save to use the search." : "Import your save first: the search uses your heroes, upgrades and spot perks."}</div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <label style={muted}>Map{" "}
                  <select value={map} disabled={run.running} onChange={(event) => setMap(Number(event.target.value))} style={input}>
                    <option value={ALL_MAPS}>Compare all maps</option>
                    {mapsData.maps.map((entry, number) => <option key={entry.id} value={number}>{mapName(number)}</option>)}
                  </select>
                </label>
                <label style={muted}>Milestones up to{" "}
                  <select value={level} disabled={run.running} onChange={(event) => setLevel(Number(event.target.value))} style={input}>
                    {LEVELS.map((entry) => <option key={entry} value={entry}>Lv {entry.toLocaleString()}</option>)}
                  </select>
                </label>
                <label style={muted}>Levelling a hero{" "}
                  <select value={leveling} disabled={run.running} onChange={(event) => { setLeveling(event.target.value); setRankInput(""); }} style={input}>
                    <option value="">No, use all 10 spots</option>
                    <option value="empty">Yes, leave a spot free</option>
                    {heroes.filter((hero) => profile.heroes[hero.id]?.rank > 0).map((hero) => <option key={hero.id} value={hero.id}>Yes: {hero.name}</option>)}
                  </select>
                </label>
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
                {run.running
                  ? <button type="button" style={button} onClick={stop}>Stop</button>
                  : <button type="button" style={button} onClick={start}>{best ? "Search again" : "Search"}</button>}
              </div>
              <div style={muted}>Runs in your browser for up to {SEARCH_SECONDS / 60} minutes and keeps your processor busy. Uses your save: heroes, upgrades, spot perks, wave perks and saved attribute presets, with every EXP perk of the map equipped. Spot positions and range aren&apos;t checked, and damage isn&apos;t considered.</div>
              {run.error ? <div role="alert" style={{ fontSize: 12, color: "#ff7070" }}>{run.error}</div> : null}
              {run.running ? (
                <div>
                  <progress max={SEARCH_SECONDS} value={run.seconds} style={{ width: "100%" }} />
                  <div style={muted}>{run.seconds}s · {run.searches} searches finished{best ? "" : " · the first results take about a minute"}</div>
                </div>
              ) : null}
              {ranked.length > 1 ? (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>{["Map", "EXP per boss kill", "Compared with the best"].map((name) => <th key={name} style={{ ...cell, color: colors.muted }}>{name}</th>)}</tr>
                    </thead>
                    <tbody>
                      {ranked.map((entry) => (
                        <tr key={entry.map} style={entry.map === best.map ? { background: `${colors.accent}22` } : {}}>
                          <td style={cell}><button type="button" style={button} onClick={() => setShown(entry.map)}>{mapName(entry.map)}</button></td>
                          <td style={{ ...cell, fontFamily: "monospace" }}>{value(entry.score)}</td>
                          <td style={cell}>{entry === ranked[0] ? "Best" : `×${value(ranked[0].score - entry.score)} less`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={muted}>Per boss kill only: extra Trainer and boss spawns (Barren Desert) aren&apos;t counted. Pick a map to see its lineup.</div>
                </div>
              ) : null}
              {best ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#19afff" }}>
                    {value(best.score)} EXP per boss kill on {mapName(best.map)} at Lv {run.level.toLocaleString()}
                  </div>
                  {best.team.some((member) => member.leveling || !member.heroId) ? (
                    <div style={{ fontSize: 12, fontWeight: 700 }}>
                      {best.team.some((member) => member.leveling) ? heroesById[best.team.find((member) => member.leveling).heroId].name : "The hero in the free spot"}
                      {" "}gets the same EXP as the attacker, {Math.round(best.shareChance ?? 0)}% of the time. Put it within Veteran&apos;s range.
                    </div>
                  ) : null}
                  <div style={muted}>
                    {current ? `Against the heroes on your map now: ${times(best.score - current.exp.boss)} EXP, ${times(best.damage - current.damage.average)} damage. ` : ""}
                    {best.spellUptime !== undefined ? `Trainee up ${Math.round(best.spellUptime)}% of the time. ` : ""}
                    Best of {run.searches} searches.
                  </div>
                  <div style={{ overflowX: "auto" }}>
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
                          <tr key={member.spot} style={member.spot === best.attackerSpot ? { background: `${colors.accent}22` } : {}}>
                            {columns.map((column) => (
                              <td key={column.key} style={column.key === "hero" ? { ...cell, fontWeight: 700 } : cell}>
                                {column.of(member)}
                                {column.key === "hero" ? `${member.spot === best.attackerSpot ? " (attacker)" : ""}${member.leveling ? " (levelling)" : ""}` : ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <button type="button" style={button} onClick={() => { sendToSimulator({ ...best, upgrades: profile.upgrades }); onNavigate("lineupSim"); }}>Open in Lineup Simulator</button>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
    </div>
  );
}
