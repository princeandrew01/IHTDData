import { useState } from "react";
import { ASTRAL_GROUP, CHECKS, GLOBAL_STYLES, LEVELS, MAPS, MAP_PERKS, MAX_FIELD_HEROES, OWN_STYLES, PERK_CHECKS, PERK_STRENGTH } from "../lib/bonusUpgrades";

export function BonusUpgradesPanel({ kind, inputs, setInputs, colors }) {
  const [open, setOpen] = useState(false);
  const set = (key, value) => setInputs((current) => ({ ...current, [key]: value }));
  const map = inputs[`${kind}Map`] ?? "";
  const mapPerks = MAP_PERKS[kind].filter((perk) => perk.map === map);

  function maxAll() {
    setInputs((current) => {
      const next = { ...current };
      for (const item of [...LEVELS[kind].filter((entry) => entry.group === "Upgrades"), ...PERK_STRENGTH]) next[item.key] = item.max;
      for (const item of [...CHECKS[kind], ...PERK_CHECKS]) next[item.key] = true;
      return next;
    });
  }

  const titleStyle = { fontSize: 11, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 };
  const fieldStyle = { background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 6, color: colors.text, fontFamily: "inherit", fontSize: 13, padding: "4px 6px" };
  const rowStyle = { display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 13, color: colors.text };
  const boxStyle = { width: 15, height: 15, cursor: "pointer", accentColor: colors.accent, flexShrink: 0 };
  const buttonStyle = { borderRadius: 6, padding: "5px 16px", cursor: "pointer", fontWeight: 700, fontSize: 12, fontFamily: "inherit", background: "transparent", color: colors.accent, border: `1px solid ${colors.accent}` };

  const levelRow = (item, max = item.max, note = `+${item.pct}% per level`) => (
    <label key={item.key} style={rowStyle}>
      <span style={{ flex: 1 }}>{item.label} <span style={{ color: colors.muted, fontSize: 11 }}>{note}</span></span>
      <input type="number" min={0} max={max} value={inputs[item.key] ?? ""} placeholder="0" onChange={(event) => set(item.key, event.target.value === "" ? "" : Math.min(max, Math.max(0, parseInt(event.target.value, 10) || 0)))} style={{ ...fieldStyle, width: 58, textAlign: "center" }} />
      <span style={{ color: colors.muted, width: 34, fontSize: 12 }}>/ {max}</span>
    </label>
  );
  const checkRow = (item) => (
    <label key={item.key} style={{ ...rowStyle, cursor: "pointer" }}>
      <input type="checkbox" checked={!!inputs[item.key]} onChange={(event) => set(item.key, event.target.checked)} style={boxStyle} />
      <span style={{ flex: 1 }}>{item.label}</span>
      <span style={{ color: colors.muted, fontSize: 11 }}>{item.note}</span>
    </label>
  );

  return (
    <div style={{ background: colors.panel, border: `1px solid ${colors.border}`, borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: colors.accent, fontFamily: "inherit", fontWeight: 800, fontSize: 14, flex: 1, textAlign: "left" }}>
          {open ? "▾" : "▸"} Your Upgrades
        </button>
        <button type="button" onClick={maxAll} style={buttonStyle}>Max</button>
        <button type="button" onClick={() => setInputs({})} style={{ ...buttonStyle, color: colors.muted, border: `1px solid ${colors.border}` }}>Reset</button>
      </div>

      {open && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18, marginTop: 12, alignItems: "start" }}>
          <div>
            <div style={titleStyle}>Upgrades</div>
            {LEVELS[kind].filter((item) => item.group === "Upgrades").map((item) => levelRow(item))}
            {CHECKS[kind].map(checkRow)}
          </div>
          <div>
            <div style={titleStyle}>This hero</div>
            {LEVELS[kind].filter((item) => item.group === "This Hero").map((item) => levelRow(item))}
            <label style={rowStyle}>
              <span style={{ flex: 1 }}>Combat style</span>
              <select value={inputs[`${kind}Style`] ?? ""} onChange={(event) => set(`${kind}Style`, event.target.value)} style={fieldStyle}>
                <option value="">Other</option>
                {OWN_STYLES[kind].map((style) => <option key={style.key} value={style.key}>{style.label} (+{Math.round((style.mult - 1) * 100)}%)</option>)}
              </select>
            </label>
            <div style={{ ...titleStyle, marginTop: 14 }}>Heroes using a global style</div>
            {GLOBAL_STYLES[kind].map((style) => {
              // The field holds 10 heroes, so each style gets whatever the others have not used.
              const used = GLOBAL_STYLES[kind].reduce((total, other) => (other.key === style.key ? total : total + (parseInt(inputs[other.key], 10) || 0)), 0);
              return levelRow(style, Math.max(0, MAX_FIELD_HEROES - used), `+${Math.round((style.mult - 1) * 100)}% each`);
            })}
          </div>
          <div>
            <div style={titleStyle}>Map</div>
            <label style={rowStyle}>
              <span style={{ flex: 1 }}>Playing on</span>
              <select value={map} onChange={(event) => set(`${kind}Map`, event.target.value)} style={fieldStyle}>
                <option value="">Other</option>
                {MAPS[kind].map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}
              </select>
            </label>
            {mapPerks.map((perk) => (
              <div key={perk.key}>
                {checkRow({ key: `${perk.key}On`, label: `${perk.label} perk equipped`, note: "" })}
                {inputs[`${perk.key}On`] && levelRow(perk, perk.max, `${perk.base}% + ${perk.pct}% per level`)}
              </div>
            ))}
            {map === "astral" && levelRow(ASTRAL_GROUP, ASTRAL_GROUP.max, "+3% on Synergy Day, boosted per level")}
            {map !== "" && (
              <>
                <div style={{ ...titleStyle, marginTop: 14 }}>Map perk strength</div>
                {PERK_STRENGTH.map((item) => levelRow(item))}
                {PERK_CHECKS.map(checkRow)}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
