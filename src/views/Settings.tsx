import { useStore, initialState } from '../store';
import { useUI } from '../ui';
import { sampleData } from '../sample';
import { disconnect } from '../lib/connect/connections';
import type { State } from '../types';

export function Settings() {
  const { state, update } = useStore();
  const { toast } = useUI();
  const st = state.settings;
  const setS = (patch: Partial<typeof st>) => update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  const setP = (k: keyof typeof st.pomo, v: number) => setS({ pomo: { ...st.pomo, [k]: Math.max(1, Math.min(180, v || 1)) } });

  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `planner-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as State;
      if (!Array.isArray(data.tasks) || !data.settings) throw new Error();
      update(() => ({ ...initialState(), ...data }));
      toast('Backup restored', true);
    } catch { toast('That file is not a planner backup'); }
  };

  return (
    <div className="page">
      <h1>Settings</h1>
      <div className="sub">Everything is stored privately in this browser.</div>

      <h2>Appearance</h2>
      <div className="seg">
        {(['system', 'light', 'dark'] as const).map((t) => <button key={t} className={st.theme === t ? 'on' : ''} onClick={() => setS({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      <label className="row small" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={st.weekStartsMonday} onChange={(e) => setS({ weekStartsMonday: e.target.checked })} /> Week starts on Monday
      </label>

      <h2>Focus timer</h2>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {([['work', 'Focus (min)'], ['short', 'Short break'], ['long', 'Long break'], ['every', 'Long break every']] as const).map(([k, l]) => (
          <label key={k} className="field">{l}<input className="input" type="number" min={1} value={st.pomo[k]} onChange={(e) => setP(k, Number(e.target.value))} /></label>
        ))}
      </div>

      <h2>Data</h2>
      <div className="row">
        <button className="btn outline" onClick={exportData}>Export backup</button>
        <label className="btn outline">Import backup<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} /></label>
        <button className="btn outline" onClick={() => { update((s) => sampleData(s)); toast('Sample data added', true); }}>Add sample data</button>
        <span className="spacer" />
        <button className="btn danger" onClick={() => { disconnect('notion'); disconnect('obsidian'); update(() => initialState()); toast('All data cleared', true); }}>Clear everything</button>
      </div>

      <h2>Keyboard shortcuts</h2>
      <table className="tbl small">
        <tbody>
          {[['Ctrl/⌘ K', 'Search and commands'], ['Q', 'Add a task'], ['G then T / U / A / C / W / F / L / N', 'Go to Today, Upcoming, All, Calendar, Timetable, Focus, Study lobby, Notes'], ['Esc', 'Close panel'], ['Ctrl/⌘ Z', 'Undo']].map(([k, d]) => (
            <tr key={k}><td style={{ width: 220 }}><span className="kbd">{k}</span></td><td>{d}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
