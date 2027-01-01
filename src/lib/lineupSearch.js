// Looks for the lineup with the most expected EXP or gold per boss kill on a map: heroes (up to three of each),
// combat styles, attribute presets, which spot each stands on and which one attacks.
// It tries random changes, keeping worse ones less and less often (simulated annealing), then tries every
// single change from the best it found. Each run starts somewhere new, so more runs search more widely.

import { immortalScore } from "./lineupImmortal";
import heroesData from "../data/heroes.json";
import { COMBAT_STYLES, MAX_COPIES, simulateLineup } from "./lineupSim";
import { mapPerkNames } from "./saveImport";
import { standardAscension, standardAttributes, suggestPoints } from "./lineupPoints";

// What can be searched for: the figure to make as big as possible and which of the map's perks serve it.
export const TARGETS = {
  exp: { stats: "exp", boost: "exp", value: (result) => result.exp.boss, perks: "expPerks", uptime: (result) => result.exp.spellUptime },
  gold: { stats: "gold", boost: "gold", value: (result) => result.gold.boss, perks: "goldPerks", uptime: (result) => result.gold.spellUptime },
  // The combined skill power of the chosen number of copies of one hero, the best ones if there are more.
  skillPower: { boost: "skillPower", perks: "skillPerks", uptime: () => undefined,
    value: (result, slots, { hero, copies: wanted }) => {
      const powers = result.skillPowers.filter((_, i) => slots[i].heroId === hero).sort((a, b) => b - a);
      return powers.length < wanted ? -Infinity : Math.log10(Math.max(1, powers.slice(0, wanted).reduce((sum, power) => sum + power, 0)));
    } },
  damage: { stats: "damage", boost: "damage", value: (result) => result.damage.hit, perks: "damagePerks", uptime: () => undefined },
  immortal: { stats: "damage", boost: "damage", perks: "damagePerks", uptime: () => undefined,
    value: (result, slots, { immortalType }) => {
      const { total } = immortalScore(result, slots, heroesById, immortalType);
      return total > 0 ? Math.log10(total) : -30;
    } },
  waveEnergy: { stats: "energy", boost: "energy", value: (result) => result.energy.waveDrop, perks: "energyPerks", uptime: () => undefined },
  mageEnergy: { stats: "energy", boost: "energy", value: (result) => result.energy.mageDrop, perks: "energyPerks", uptime: () => undefined },
};

const heroesById = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, hero]));
// One search: a first pass changing one thing at a time, then shakes that change several spots at once. Heroes
// that only pay off together are rarely reached one change at a time.
const STEPS = 8000;
const SHAKES = 40;
const SHAKE_SPOTS = 5;
const SHAKE_STEPS = 800;
const SPOT_COUNT = 10;
const MAX_SAME_PERK = 3;
// The spot perk that pays off on whoever gets the kill, so it is worth putting under the attacker.
const ATTACKER_PERKS = { gold: "kill_gold", exp: "rank_exp_pct", damage: "damage", skillPower: "skill_power_pct" };

// The levels that switch on a target's automation and ad.
export const boostLevels = (profile, goal) => {
  const { boost } = TARGETS[goal];
  const found = profile.boosts?.[boost];
  return found ? { ...found.levels, "boost:group": boost } : {};
};

// options: profile (from the save), upgrades (account levels), map (0-based), level (milestone level),
// leveling: "" none, "empty" keep a spot free, or the id of a hero being levelled (no milestones).
// heroRank: the levelled hero's rank now, if not the save's. fresh: it has just ascended, so it has no
// attributes or Skill Mastery. dps: for damage, the id of the hero that must land the hit, "" for any.
// spawns: for Power Mages, { manual, auto } spawns to add up.
// goalShare: for gold, how much of the points left after the capped upgrades goes to kill gold rather than damage.
export function createSearch({ profile, upgrades, map, level, leveling, fresh, heroRank, stacks, hero, copies: wantedCopies = 1, dps, spawns, goalShare, immortalType = "bronze", required = {}, first = 0, seed, goal = "exp" }, random = Math.random) {
  const { spots } = profile.maps[map];
  const target = TARGETS[goal];
  // The Immortal Boss takes the same attribute and ascension builds as damage.
  const pointsGoal = goal === "immortal" ? "damage" : goal;
  const mapPerks = profile.maps[map][target.perks];
  // Map perks that take up a slot, as opposed to Astral's daily bonuses and the penalties.
  const mapNames = mapPerkNames(map).map((perk) => perk.key);
  const accountLevels = { ...upgrades, ...mapPerks, ...boostLevels(profile, goal), ...(stacks === undefined ? {} : { "damage:stacks": stacks }),
    ...(goal === "immortal" ? { "immortal:type": immortalType } : {}),
    ...(spawns ? { "mage:manualSpawns": spawns.manual, "mage:autoSpawns": spawns.auto } : {}) };
  const attackerPerk = ATTACKER_PERKS[goal];
  const attackerPerkLevel = profile.maps[map].ownedPerks?.[attackerPerk] ?? 0;
  const reset = (id) => !!fresh && id === leveling;
  const given = (id) => heroRank !== undefined && id === leveling;
  const rank = (id) => (given(id) ? heroRank : profile.heroes[id]?.rank ?? 0);
  const ids = heroesData.heroes.map((hero) => hero.id).filter((id) => profile.heroes[id]?.rank > 0 || given(id));
  const milestones = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, hero.milestones.filter((entry) => entry.requirement <= level).length]));
  const styles = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, COMBAT_STYLES.filter((style) => rank(hero.id) >= style.rankReq).map((style) => style.id)]));
  // Attribute presets that differ from each other; 0 is what the hero uses now.
  // With the save's points known, every hero gets a suggested build in place of its presets.
  const points = Object.fromEntries(ids.filter((id) => profile.heroes[id]?.points && !reset(id)).map((id) => [id, profile.heroes[id].points]));
  const presets = Object.fromEntries(heroesData.heroes.map((hero) => {
    if (reset(hero.id) || points[hero.id]) return [hero.id, [0]];
    const seen = new Set();
    return [hero.id, [0, 1, 2, 3].filter((preset) => {
      const key = JSON.stringify(profile.heroes[hero.id]?.attributes[preset] ?? {});
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })];
  }));
  const cache = {};
  // Searches take turns judging heroes by a standard ascension build and by how theirs are spent now: each finds
  // lineups the other misses. Either way the winner then gets its own points suggested.
  let asSaved = false;
  let runs = first;
  const levelsFor = (id, preset) => (cache[`${asSaved}:${id}:${preset}`] ??= reset(id)
    ? { ...profile.heroes[id]?.ascension, "mastery:level": 0 }
    : points[id] ? {
      ...standardAttributes(points[id], pointsGoal, goalShare),
      ...(asSaved ? profile.heroes[id].ascension : {
        ...standardAscension(points[id], pointsGoal),
        ...(profile.heroes[id].ascension?.["mastery:level"] === undefined ? {} : { "mastery:level": profile.heroes[id].ascension["mastery:level"] }),
      }),
    }
      : { ...profile.heroes[id]?.attributes[preset], ...profile.heroes[id]?.ascension });

  if (!ids.length) throw new Error("This save has no ranked heroes to build a lineup from.");

  const forced = goal === "damage" ? dps || "" : "";
  if (forced && !ids.includes(forced)) throw new Error("This save doesn't have that hero ranked.");

  const pick = (list) => list[Math.floor(random() * list.length)];
  const randomSpot = () => Math.floor(random() * SPOT_COUNT);
  const styleSeed = (id) => (styles[id].includes("grandMaster") ? "grandMaster" : pick(styles[id]));
  // A team is one entry per spot: a hero, an empty spot (id null) or the hero being levelled.
  const copies = (team, id, except) => team.filter((member, i) => i !== except && member.id === id).length;
  const fixed = (member) => !member.id || member.leveling;
  const copyOf = (state) => ({ team: state.team.map((member) => ({ ...member })), presets: { ...state.presets }, attacker: state.attacker, rePerk: state.rePerk });
  const place = (state, i, id) => {
    if (fixed(state.team[i]) || copies(state.team, id, i) >= MAX_COPIES) return false;
    // Never take out a copy of a hero the lineup has to keep.
    const out = state.team[i].id;
    if (out !== id && required[out] && copies(state.team, out) <= required[out]) return false;
    if (forced && i === state.attacker && id !== forced) return false;
    state.team[i] = { id, style: styleSeed(id) };
    return true;
  };
  const swap = (state, i, j) => {
    [state.team[i], state.team[j]] = [state.team[j], state.team[i]];
    if (state.attacker === i) state.attacker = j;
    else if (state.attacker === j) state.attacker = i;
  };

  // The perk on each spot. For the goal's perk it can be put under the attacker (for skill power, under every
  // copy of the chosen hero). A map only takes so many of one perk, so past that it is moved from another spot.
  const perked = (state, spot) => (goal === "skillPower" ? state.team[spot].id === hero : spot === state.attacker);
  function perksFor(state) {
    if (!state.rePerk) return spots;
    const placed = [...spots];
    for (let spot = 0; spot < SPOT_COUNT; spot += 1) {
      if (!perked(state, spot) || placed[spot].perk === attackerPerk) continue;
      if (placed.filter((entry) => entry.perk === attackerPerk).length < MAX_SAME_PERK) {
        placed[spot] = { perk: attackerPerk, perkLevel: attackerPerkLevel };
        continue;
      }
      const from = placed.findIndex((entry, other) => entry.perk === attackerPerk && !perked(state, other));
      if (from >= 0) [placed[spot], placed[from]] = [placed[from], placed[spot]];
    }
    return placed;
  }
  const valueOf = (result, slots) => target.value(result, slots, { hero, copies: wantedCopies, immortalType });
  if (goal === "skillPower" && !ids.includes(hero)) throw new Error("This save doesn't have that hero ranked.");

  function simulate(state) {
    const placed = state.team.map((member, spot) => ({ member, spot })).filter((entry) => entry.member.id);
    const perks = perksFor(state);
    const slots = placed.map(({ member, spot }) => ({
      heroId: member.id, rank: rank(member.id), milestones: member.leveling ? 0 : milestones[member.id], style: member.style, ...perks[spot],
    }));
    const heroLevels = {};
    for (const slot of slots) heroLevels[slot.heroId] = levelsFor(slot.heroId, state.presets[slot.heroId] ?? 0);
    const attacker = Math.max(0, placed.findIndex((entry) => entry.spot === state.attacker));
    return { placed, slots, perks, heroLevels, attacker, result: simulateLineup(slots, heroesById, accountLevels, attacker, heroLevels) };
  }
  // A hero being levelled only gets EXP through Veteran's share, so those lineups must have a Veteran.
  const needsShare = goal === "exp" && !!leveling && ids.includes("veteran");
  const mayAttack = (member) => !fixed(member) && (!forced || member.id === forced);
  const score = (state) => (!mayAttack(state.team[state.attacker]) || (needsShare && !state.team.some((member) => member.id === "veteran"))
    ? -Infinity : scoreOf(simulate(state)));
  const scoreOf = ({ result, slots }) => valueOf(result, slots);

  function start() {
    const team = Array.from({ length: SPOT_COUNT }, () => ({ id: null }));
    const free = randomSpot();
    for (let i = 0; i < SPOT_COUNT; i += 1) {
      if (leveling && i === free) {
        team[i] = leveling === "empty" ? { id: null } : { id: leveling, style: styleSeed(leveling), leveling: true };
        continue;
      }
      // With only a few heroes the spots left over stay empty.
      const open = ids.filter((id) => copies(team, id, i) < (leveling === id ? MAX_COPIES - 1 : MAX_COPIES));
      if (!open.length) continue;
      const id = pick(open);
      team[i] = { id, style: styleSeed(id) };
    }
    if (goal === "skillPower") {
      // Start with the copies asked for.
      const open = team.map((_, i) => i).sort(() => random() - 0.5);
      for (const i of open.slice(0, Math.max(0, wantedCopies - team.filter((member) => member.id === hero).length))) {
        if (team[i].id !== hero) team[i] = { id: hero, style: styleSeed(hero) };
      }
      while (team.filter((member) => member.id === hero).length < wantedCopies) {
        const spot = team.findIndex((member) => member.id !== hero);
        team[spot] = { id: hero, style: styleSeed(hero) };
      }
    }
    if (needsShare && !team.some((member) => member.id === "veteran")) {
      const spot = team.findIndex((member) => !fixed(member));
      team[spot] = { id: "veteran", style: styleSeed("veteran") };
    }
    // The heroes asked for go in first, over spots that aren't another of them.
    for (const [id, wanted] of Object.entries(required)) {
      if (!ids.includes(id)) continue;
      const open = team.map((_, i) => i).filter((i) => !fixed(team[i]) ? !required[team[i].id] : !team[i].id).sort(() => random() - 0.5);
      for (const i of open.slice(0, Math.max(0, wanted - team.filter((member) => member.id === id).length))) team[i] = { id, style: styleSeed(id) };
    }
    const chosen = Object.fromEntries(heroesData.heroes.map((hero) => [hero.id, pick(presets[hero.id])]));
    if (forced && !team.some((member) => member.id === forced)) {
      const spot = randomSpot();
      team[spot] = { id: forced, style: styleSeed(forced) };
    }
    return { team, presets: chosen, attacker: team.findIndex(mayAttack), rePerk: attackerPerkLevel > 0 && random() < 0.5 };
  }

  function change(state) {
    const next = copyOf(state);
    const roll = random();
    const i = randomSpot();
    const member = next.team[i];
    if (roll < 0.22) place(next, i, pick(ids));
    else if (roll < 0.36) {
      // A hero together with the partners of one of its synergies, which can be several copies of one hero.
      const id = pick(ids);
      const synergy = pick(heroesById[id].synergies);
      place(next, i, id);
      let spot = i;
      for (const partner of [synergy?.hero1, synergy?.hero2, synergy?.hero3]) {
        if (!heroesById[partner] || !(rank(partner) > 0)) continue;
        spot = (spot + 1 + Math.floor(random() * 3)) % SPOT_COUNT;
        place(next, spot, partner);
      }
    } else if (roll < 0.62) { if (member.id) member.style = pick(styles[member.id]); }
    else if (roll < 0.70) { if (member.id) next.presets[member.id] = pick(presets[member.id]); }
    else if (roll < 0.85) swap(next, i, randomSpot());
    else if (roll < 0.88) next.rePerk = attackerPerkLevel > 0 && !next.rePerk;
    else if (mayAttack(member)) next.attacker = i;
    return next;
  }

  // Every single change, over and over, until none helps.
  function polish(state) {
    let best = copyOf(state);
    let top = score(best);
    let improved = true;
    const attempt = (next) => {
      const value = score(next);
      if (value > top + 1e-9) {
        best = next;
        top = value;
        improved = true;
      }
    };
    while (improved) {
      improved = false;
      if (attackerPerkLevel > 0) attempt({ ...copyOf(best), rePerk: !best.rePerk });
      for (let i = 0; i < SPOT_COUNT; i += 1) {
        for (const id of ids) { const next = copyOf(best); if (place(next, i, id)) attempt(next); }
        for (const style of styles[best.team[i].id] ?? []) { const next = copyOf(best); next.team[i].style = style; attempt(next); }
        for (const preset of presets[best.team[i].id] ?? []) { const next = copyOf(best); next.presets[next.team[i].id] = preset; attempt(next); }
        for (let j = i + 1; j < SPOT_COUNT; j += 1) { const next = copyOf(best); swap(next, i, j); attempt(next); }
        if (mayAttack(best.team[i])) { const next = copyOf(best); next.attacker = i; attempt(next); }
      }
    }
    return { state: best, score: top };
  }

  // Several heroes attacking can give the same figure: the one that hits hardest is named, so that every search
  // that finds a lineup shows it the same way.
  function settleAttacker({ state, score: found }) {
    const options = state.team.map((member, index) => index).filter((index) => mayAttack(state.team[index])).map((attacker) => {
      const tried = simulate({ ...state, attacker });
      return { attacker, id: state.team[attacker].id, score: valueOf(tried.result, tried.slots), damage: tried.result.damage.average };
    }).filter((option) => option.score >= found - 1e-9);
    options.sort((a, b) => (Math.abs(a.damage - b.damage) > 1e-9 ? b.damage - a.damage : a.id.localeCompare(b.id)));
    return options.length ? { state: { ...state, attacker: options[0].attacker }, score: found } : { state, score: found };
  }

  function describe({ state, score: found }) {
    const { placed, slots, perks, heroLevels: standard, attacker, result: before } = simulate(state);
    // Spend each hero's points for this lineup.
    const heroLevels = suggestPoints({
      goal: pointsGoal, points, goalShare, heroLevels: standard, attackerId: slots[attacker].heroId,
      heroIds: [...new Set(slots.map((slot) => slot.heroId))],
      score: (levels) => {
        const tried = simulateLineup(slots, heroesById, accountLevels, attacker, { ...standard, ...levels });
        return [valueOf(tried, slots), pointsGoal === "damage" ? tried.damage.hit : tried.damage.average];
      },
    });
    for (const id of Object.keys(standard)) heroLevels[id] ??= standard[id];
    const result = simulateLineup(slots, heroesById, accountLevels, attacker, heroLevels);
    const total = valueOf(result, slots);
    const valueWith = (levels) => valueOf(simulateLineup(slots, heroesById, levels, attacker, heroLevels), slots);
    // The map perks that change the figure: those whose absence would give a different one. A map only has so
    // many slots, so the ones that add least are left out when there are more.
    let levels = accountLevels;
    let score = total;
    const useful = () => Object.keys(mapPerks).filter((key) => levels[key] && !key.endsWith("Penalty") && Math.abs(valueWith({ ...levels, [key]: 0 }) - score) > 1e-9);
    let usedPerks = useful();
    while (mapNames.length && usedPerks.filter((key) => mapNames.includes(key)).length > (profile.mapSlots ?? 5)) {
      const slotted = usedPerks.filter((key) => mapNames.includes(key));
      const least = slotted.reduce((low, key) => (valueWith({ ...levels, [key]: 0 }) > valueWith({ ...levels, [low]: 0 }) ? key : low));
      levels = { ...levels, [least]: 0 };
      score = valueWith(levels);
      usedPerks = useful();
    }
    // Spot perks that change nothing are left blank. They are taken off one at a time, so that of two copies
    // that tie, one keeps its perk.
    let shown = slots;
    slots.forEach((_, i) => {
      if (!shown[i].perk) return;
      const without = shown.map((entry, j) => (i === j ? { ...entry, perk: "", perkLevel: undefined } : entry));
      if (Math.abs(valueOf(simulateLineup(without, heroesById, levels, attacker, heroLevels), without) - score) <= 1e-9) shown = without;
    });
    const skillPowers = simulateLineup(shown, heroesById, levels, attacker, heroLevels).skillPowers;
    const counted = (spot) => {
      const index = placed.findIndex((entry) => entry.spot === spot);
      return index >= 0 ? shown[index].perk : "";
    };
    // For skill power: each copy of the hero, copies that match listed once.
    const shownResult = simulateLineup(shown, heroesById, levels, attacker, heroLevels, true);
    let breakdown;
    if (goal === "skillPower") {
      const found = new Map();
      shown.forEach((slot, i) => {
        if (slot.heroId !== hero) return;
        const entry = shownResult.explain.skillPower(i);
        const key = JSON.stringify(entry);
        if (found.has(key)) found.get(key).copies += 1;
        else found.set(key, { ...entry, copies: 1 });
      });
      breakdown = [...found.values()].sort((a, b) => b.total - a.total);
    }
    return {
      stats: target.stats ? shownResult[target.stats] : undefined,
      breakdown,
      immortal: goal === "immortal" ? immortalScore(shownResult, shown, heroesById, immortalType) : undefined,
      usedPerks,
      score,
      target: goal === "skillPower" ? hero : undefined,
      suggested: [...new Set(slots.map((slot) => slot.heroId))].filter((id) => points[id]).map((id) => ({ heroId: id, points: points[id], levels: heroLevels[id] })),
      shareChance: result.exp.shareChance,
      spellUptime: target.uptime(result),
      attackerId: slots[attacker].heroId,
      attackerIndex: attacker,
      attackerSpot: state.attacker,
      slots: shown.map((slot) => ({ ...slot, rank: String(slot.rank), preset: state.presets[slot.heroId] ?? 0 })),
      heroLevels,
      map,
      mapPerks,
      team: state.team.map((member, spot) => {
        const index = placed.findIndex((entry) => entry.spot === spot);
        return { spot, heroId: member.id, style: member.style, leveling: !!member.leveling, perk: counted(spot), preset: state.presets[member.id] ?? 0, skillPower: index < 0 ? null : skillPowers[index] };
      }),
    };
  }

  // Spending points takes a while, so it is only done again for a lineup better than any before.
  const shownBests = {};
  // The best result known, from an earlier search or passed in; half the searches start from a shaken copy of it.
  let elite = seed ?? null;

  // A result's lineup as a state to search from, with the spot perk under the attacker or not, whichever is better.
  function fromResult({ team: members, attackerSpot }) {
    const team = Array.from({ length: SPOT_COUNT }, () => ({ id: null }));
    const chosen = {};
    for (const member of members) {
      if (!member.heroId) continue;
      team[member.spot] = { id: member.heroId, style: member.style, ...(member.leveling ? { leveling: true } : {}) };
      chosen[member.heroId] = member.preset ?? 0;
    }
    const state = { team, presets: chosen, attacker: attackerSpot, rePerk: false };
    return attackerPerkLevel > 0 && score({ ...state, rePerk: true }) > score(state) ? { ...state, rePerk: true } : state;
  }

  // Simulated annealing from one state: worse lineups are taken less often as it cools from hot to cold.
  function anneal(from, steps, hot, cold) {
    let current = from;
    let currentScore = score(current);
    let best = current;
    let bestScore = currentScore;
    for (let step = 0; step < steps; step += 1) {
      const temperature = hot * (cold / hot) ** (step / steps);
      const next = change(current);
      const value = score(next);
      if (value > currentScore || random() < Math.exp((value - currentScore) / temperature)) {
        current = next;
        currentScore = value;
        if (value > bestScore) {
          best = next;
          bestScore = value;
        }
      }
    }
    return { state: best, score: bestScore };
  }

  // Brings several heroes in at once, often with the partners of their synergies.
  function shake(state) {
    const next = copyOf(state);
    for (let n = 0; n < SHAKE_SPOTS; n += 1) {
      const id = pick(ids);
      place(next, randomSpot(), id);
      if (random() < 0.5) {
        const synergy = pick(heroesById[id].synergies);
        for (const partner of [synergy?.hero1, synergy?.hero2, synergy?.hero3]) {
          if (heroesById[partner] && rank(partner) > 0) place(next, randomSpot(), partner);
        }
      }
    }
    return next;
  }

  function runOnce(steps = STEPS, shakes = SHAKES) {
    // In turns: from scratch judged each way, then from the best lineup judged each way.
    asSaved = runs % 2 === 1;
    const again = elite && runs % 4 >= 2;
    runs += 1;
    let polished = polish(again ? anneal(shake(fromResult(elite)), steps, 0.15, 0.003).state : anneal(start(), steps, 0.6, 0.003).state);
    for (let turn = 0; turn < shakes; turn += 1) {
      const settled = anneal(shake(polished.state), SHAKE_STEPS, 0.08, 0.0032);
      // Only a lineup close to the best is worth polishing.
      if (settled.score < polished.score - 0.03) continue;
      const tried = polish(settled.state);
      if (tried.score > polished.score + 1e-9) polished = tried;
    }
    const shown = shownBests[asSaved];
    if (!shown || polished.score > shown.found + 1e-9) shownBests[asSaved] = { found: polished.score, result: describe(settleAttacker(polished)) };
    const { result } = shownBests[asSaved];
    if (!elite || result.score > elite.score) elite = result;
    return result;
  }

  return { runOnce };
}
