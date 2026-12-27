// The Apply / Max / Clear row used by every calculator, shown directly under the page title.
const base = { borderRadius: 6, padding: "8px 22px", minWidth: 92, cursor: "pointer", fontWeight: 700, fontSize: 13, fontFamily: "inherit" };

export function ActionBar({ onApply, onMax, onClear, children }) {
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16, padding: "10px 12px", background: "#152e4a", border: "1px solid #2a5a8a", borderRadius: 10 }}>
      {onApply && <button type="button" onClick={() => onApply()} style={{ ...base, background: "#f5921e", color: "#000", border: "1px solid #f5921e" }}>Apply</button>}
      {onMax && <button type="button" onClick={() => onMax()} style={{ ...base, background: "transparent", color: "#f5921e", border: "1px solid #f5921e" }}>Max</button>}
      {onClear && <button type="button" onClick={() => onClear()} style={{ ...base, background: "transparent", color: "#7aaacf", border: "1px solid #2a5a8a" }}>Clear</button>}
      {children}
    </div>
  );
}
