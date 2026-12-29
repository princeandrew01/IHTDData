const REG_PATH = "HKEY_CURRENT_USER\\Software\\Swell Games LLC\\IdleHeroTD";

// How to get the save file the Experimental pages read. Open until a save has been imported.
export function SaveInstructions({ colors, panel, open }) {
  const text = { fontSize: 12, color: colors.text, lineHeight: 1.7, margin: "6px 0 0", paddingLeft: 20 };
  const code = { background: "#0f2640", border: `1px solid ${colors.border}`, borderRadius: 4, padding: "1px 6px", fontFamily: "monospace", userSelect: "all", wordBreak: "break-all" };
  return (
    <details open={open} style={{ ...panel, padding: 10, marginBottom: 12 }}>
      <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 800, color: colors.accent }}>How to get your save file</summary>
      <div style={{ fontSize: 12, fontWeight: 800, color: colors.text, marginTop: 10 }}>Windows</div>
      <ol style={text}>
        <li>Close the game so your latest progress is saved.</li>
        <li>Press <b>Win + R</b>, type <span style={code}>regedit</span> and press Enter.</li>
        <li>Paste <span style={code}>{REG_PATH}</span> into the address bar at the top and press Enter.</li>
        <li>Right-click the <b>IdleHeroTD</b> folder on the left, choose <b>Export</b> and save it as <span style={code}>IdleHeroTD.reg</span>.</li>
        <li>Press <b>Import my save</b> below and pick that file.</li>
      </ol>
      <div style={{ fontSize: 12, fontWeight: 800, color: colors.text, marginTop: 10 }}>Mac</div>
      <ol style={text}>
        <li>Close the game, then open <b>Terminal</b>.</li>
        <li>Find the game&apos;s settings name: <span style={code}>defaults domains | tr &apos;,&apos; &apos;\n&apos; | grep -i idlehero</span></li>
        <li>Export it, using that name: <span style={code}>defaults export &quot;NAME&quot; ~/Desktop/IdleHeroTD.plist</span></li>
        <li>Press <b>Import my save</b> below and pick that file.</li>
      </ol>
      <div style={{ fontSize: 12, color: "#ff7070", marginTop: 8 }}>The file holds your account login data, so don&apos;t send it to anyone. It is read in your browser and not uploaded.</div>
    </details>
  );
}
