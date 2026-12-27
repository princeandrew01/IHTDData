import { useState } from "react";
import immortalBossData from "../data/immortal_boss.json";

// Master League pays out for damage goals reached, not for placement.
export function MasterLeaguePanel({ colors, tier, trophyMult, ticketMult }) {
  const master = immortalBossData.master;
  const [modifierId, setModifierId] = useState(() => localStorage.getItem("masterModifier") ?? "none");
  const modifier = master.modifiers.find((item) => item.id === modifierId) ?? master.modifiers[0];

  const goal = (step, level) => Math.min(Math.round(step * level * modifier.goalMultiplier), master.damageCap);
  // Team rewards are based on one tournament tier below your best.
  const trophies = Math.round(Math.round(1000 * (tier - 1) * (tier - 1) * trophyMult) * ticketMult);
  const tickets = 250 * ticketMult;
  const extra = (value, share) => Math.round(value * (1 + share) - value);

  const personal = ["2 Mastery Points", "1 Master Rune", "3 Mastery Points", "2 Master Runes", "3 Mastery Points", "3 Master Runes"];
  const team = [
    `${trophies.toLocaleString()} Trophies, ${tickets} Tickets`,
    `+${extra(trophies, 0.1).toLocaleString()} Trophies, +${extra(tickets, 0.1)} Tickets`,
    "2 Mastery Points",
    "2 Master Runes",
    `+${extra(trophies, 0.25).toLocaleString()} Trophies, +${extra(tickets, 0.25)} Tickets`,
    "250 Gems",
  ];

  const cell = { padding: "8px 12px", borderBottom: `1px solid ${colors.border}`, textAlign: "left", fontSize: 13 };
  const head = { ...cell, color: colors.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" };

  return (
    <div style={{ background: colors.panel, border: `1px solid ${master.color}55`, borderRadius: 10, overflow: "hidden", marginTop: 14 }}>
      <div style={{ background: master.color + "22", borderBottom: `1px solid ${master.color}55`, padding: "10px 14px", fontWeight: 800, color: master.color }}>{master.name}</div>
      <div style={{ padding: "12px 14px", fontSize: 13, color: colors.muted, lineHeight: 1.7 }}>
        <div>Entry: a best Immortal Boss damage of {master.entryBestDamage.toLocaleString()}.</div>
        <div>Only the class named by the event modifier can deal damage. With no immunity, only skill and spell damage counts.</div>
        <div>Reaching your damage tier {master.master2PersonalTier} moves you to Master 2; missing it there moves you back.</div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <span style={{ color: colors.text, fontWeight: 700 }}>Event modifier</span>
          <select value={modifier.id} onChange={(event) => { setModifierId(event.target.value); localStorage.setItem("masterModifier", event.target.value); }}
            style={{ background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, padding: "5px 8px", fontFamily: "inherit" }}>
            {master.modifiers.map((item) => <option key={item.id} value={item.id}>{item.label} (goals ×{item.goalMultiplier})</option>)}
          </select>
        </label>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>{["Tier", "Your Damage", "Your Reward", "Bracket Damage", "Bracket Reward"].map((label) => <th key={label} style={head}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {personal.map((reward, index) => (
              <tr key={index}>
                <td style={{ ...cell, color: colors.accent, fontWeight: 700 }}>{index + 1}</td>
                <td style={{ ...cell, color: colors.text }}>{goal(master.personalGoalStep, index + 1).toLocaleString()}</td>
                <td style={{ ...cell, color: colors.positive }}>{reward}</td>
                <td style={{ ...cell, color: colors.text }}>{goal(master.bracketGoalStep, index + 1).toLocaleString()}</td>
                <td style={{ ...cell, color: colors.gold }}>{team[index]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
