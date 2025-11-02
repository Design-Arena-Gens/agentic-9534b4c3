"use client";

import { useCallback, useMemo, useState } from "react";
import DropZone from "../components/DropZone";
import { analyzeZip, generateBuilderZip } from "../lib/generator";

export default function Page() {
  const [zipFile, setZipFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [projectName, setProjectName] = useState("");
  const [version, setVersion] = useState("0.1.0");
  const [entryScript, setEntryScript] = useState("");
  const [consoleApp, setConsoleApp] = useState(true);
  const [iconPath, setIconPath] = useState("");
  const [packages, setPackages] = useState("");
  const [excludes, setExcludes] = useState("");
  const [includeAllNonPy, setIncludeAllNonPy] = useState(true);

  const onDrop = useCallback(async (files) => {
    setError("");
    if (!files || files.length === 0) return;
    const f = files[0];
    setZipFile(f);
    setLoading(true);
    try {
      const a = await analyzeZip(f);
      setAnalysis(a);
      setProjectName(a.inferredName || f.name.replace(/\.[^.]+$/, ""));
      if (a.entryCandidates && a.entryCandidates.length) {
        setEntryScript(a.entryCandidates[0]);
      } else if (a.pyFiles && a.pyFiles.length) {
        setEntryScript(a.pyFiles[0]);
      } else {
        setEntryScript("");
      }
      if (a.foundIcon) setIconPath(a.foundIcon);
    } catch (e) {
      console.error(e);
      setError("Failed to analyze zip. Ensure it's a valid .zip containing a Python project.");
    } finally {
      setLoading(false);
    }
  }, []);

  const canGenerate = useMemo(() => {
    return zipFile && entryScript && projectName && version;
  }, [zipFile, entryScript, projectName, version]);

  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;
    setLoading(true);
    setError("");
    try {
      const blob = await generateBuilderZip({
        zipFile,
        analysis,
        projectName,
        version,
        entryScript,
        consoleApp,
        iconPath: iconPath || null,
        packages: packages.split(',').map(s => s.trim()).filter(Boolean),
        excludes: excludes.split(',').map(s => s.trim()).filter(Boolean),
        includeAllNonPy,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${projectName}-cxfreeze-builder.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      setError("Failed to generate builder zip.");
    } finally {
      setLoading(false);
    }
  }, [canGenerate, zipFile, analysis, projectName, version, entryScript, consoleApp, iconPath, packages, excludes, includeAllNonPy]);

  return (
    <main className="container">
      <h1>cx_Freeze EXE Builder</h1>
      <p className="subtitle">Drag-and-drop a zipped Python project, configure, and download a ready-to-build cx_Freeze bundle.</p>

      <section>
        <DropZone onDrop={onDrop} disabled={loading} />
        {loading && <p>Processing...</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {analysis && (
        <section className="grid">
          <div className="card">
            <h3>Project</h3>
            <label>
              Name
              <input value={projectName} onChange={e => setProjectName(e.target.value)} placeholder="my-app" />
            </label>
            <label>
              Version
              <input value={version} onChange={e => setVersion(e.target.value)} placeholder="0.1.0" />
            </label>
            <label>
              Entry script (relative inside project)
              <select value={entryScript} onChange={e => setEntryScript(e.target.value)}>
                {analysis.pyFiles.map(f => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="row">
              <input type="checkbox" checked={consoleApp} onChange={e => setConsoleApp(e.target.checked)} /> Console app (uncheck for GUI)
            </label>
            <label>
              Icon path (optional)
              <input value={iconPath} onChange={e => setIconPath(e.target.value)} placeholder={analysis.foundIcon || "assets/app.ico"} />
            </label>
          </div>

          <div className="card">
            <h3>Build options</h3>
            <label>
              Include packages (comma-separated)
              <input value={packages} onChange={e => setPackages(e.target.value)} placeholder="requests, numpy" />
            </label>
            <label>
              Exclude packages (comma-separated)
              <input value={excludes} onChange={e => setExcludes(e.target.value)} placeholder="tkinter" />
            </label>
            <label className="row">
              <input type="checkbox" checked={includeAllNonPy} onChange={e => setIncludeAllNonPy(e.target.checked)} /> Include all non-.py files
            </label>
            <div className="hint">Detected entry points: {analysis.entryCandidates.length ? analysis.entryCandidates.join(', ') : 'none'}</div>
          </div>
        </section>
      )}

      <section>
        <button className="primary" disabled={!canGenerate || loading} onClick={handleGenerate}>
          {loading ? 'Working?' : 'Generate Builder Zip'}
        </button>
      </section>

      <footer>
        <small>All processing runs in your browser. No uploads leave your device.</small>
      </footer>
    </main>
  );
}
