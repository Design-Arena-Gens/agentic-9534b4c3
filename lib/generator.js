import JSZip from 'jszip';

function inferProjectNameFromPaths(paths) {
  if (!paths || paths.length === 0) return '';
  const topDirs = new Set(paths.map(p => p.split('/')[0]).filter(Boolean));
  if (topDirs.size === 1) return [...topDirs][0];
  return '';
}

async function findEntryCandidates(zip) {
  const candidates = [];
  const pyFiles = [];
  const iconFiles = [];
  await Promise.all(Object.keys(zip.files).map(async (path) => {
    const entry = zip.files[path];
    if (entry.dir) return;
    if (/\.(ico|icns|png)$/i.test(path)) iconFiles.push(path);
    if (!/\.py$/i.test(path)) return;
    pyFiles.push(path);
    try {
      const text = await entry.async('string');
      if (/if __name__\s*==\s*["']__main__["']\s*:/m.test(text)) {
        candidates.push(path);
      }
    } catch (_) {}
  }));
  return { candidates, pyFiles, iconFiles };
}

export async function analyzeZip(file) {
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const paths = Object.keys(zip.files);
  const inferredName = inferProjectNameFromPaths(paths) || file.name.replace(/\.[^.]+$/, '');
  const { candidates, pyFiles, iconFiles } = await findEntryCandidates(zip);
  const foundIcon = iconFiles.find(p => /\.(ico)$/i.test(p)) || iconFiles[0] || '';
  const hasRequirements = paths.some(p => /(^|\/)requirements\.txt$/i.test(p));
  const nonPyFiles = paths.filter(p => !zip.files[p].dir && !/\.py$/i.test(p));
  return {
    inferredName,
    entryCandidates: candidates,
    pyFiles: pyFiles.sort(),
    foundIcon,
    hasRequirements,
    nonPyFiles,
    allPaths: paths
  };
}

function setupPyTemplate({ projectName, version, entryScript, consoleApp, iconPath, includeFiles, packages, excludes }) {
  const safeInclude = (includeFiles || []).map(f => `"${f}"`);
  const safePackages = (packages || []).map(p => `"${p}"`);
  const safeExcludes = (excludes || []).map(p => `"${p}"`);
  return `from cx_Freeze import setup, Executable
import sys

build_exe_options = {
    "packages": [${safePackages.join(', ')}],
    "excludes": [${safeExcludes.join(', ')}],
    "include_files": [${safeInclude.join(', ')}],
}

base = None
if ${consoleApp ? 'False' : 'True'}:
    base = "Win32GUI"

executables = [
    Executable(
        script="project/${entryScript}",
        base=base,
        target_name="${projectName}.exe",
        ${iconPath ? `icon="project/${iconPath}",` : ''}
    )
]

setup(
    name="${projectName}",
    version="${version}",
    description="${projectName} built with cx_Freeze",
    options={"build_exe": build_exe_options},
    executables=executables,
)
`;
}

function buildPs1Template() {
  return `# PowerShell build script for Windows
$ErrorActionPreference = 'Stop'
python --version

# Create venv
python -m venv .venv
. .venv/Scripts/Activate.ps1

python -m pip install --upgrade pip wheel
if (Test-Path requirements.txt) { pip install -r requirements.txt }
pip install cx-Freeze

python setup.py build

Write-Host "Build complete. Check 'build' directory."
`;
}

function buildShTemplate() {
  return `#!/usr/bin/env bash
set -euo pipefail
python3 --version || true

python3 -m venv .venv
source .venv/bin/activate

python -m pip install --upgrade pip wheel
if [ -f requirements.txt ]; then pip install -r requirements.txt; fi
pip install cx-Freeze

python setup.py build

echo "Build complete. Check 'build' directory."
`;
}

function githubActionsTemplate(projectName) {
  return `name: Build EXE (cx_Freeze)

on:
  workflow_dispatch: {}
  push:
    branches: [ main ]

jobs:
  build-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
      - name: Install dependencies
        run: |
          python -m pip install --upgrade pip wheel
          if (Test-Path requirements.txt) { pip install -r requirements.txt }
          pip install cx-Freeze
      - name: Build
        run: |
          python setup.py build
      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${projectName}-build
          path: build
`;
}

export async function generateBuilderZip({ zipFile, analysis, projectName, version, entryScript, consoleApp, iconPath, packages, excludes, includeAllNonPy }) {
  const sourceZipBuf = await zipFile.arrayBuffer();
  const srcZip = await JSZip.loadAsync(sourceZipBuf);

  const includeFiles = includeAllNonPy ? (analysis.nonPyFiles || []) : [];

  const setupPy = setupPyTemplate({
    projectName,
    version,
    entryScript,
    consoleApp,
    iconPath,
    includeFiles: includeFiles.map(p => `project/${p}`),
    packages,
    excludes,
  });

  const out = new JSZip();

  // Add project files under project/
  const projFolder = out.folder('project');
  await Promise.all(Object.keys(srcZip.files).map(async (path) => {
    const entry = srcZip.files[path];
    if (entry.dir) {
      projFolder.folder(path);
    } else {
      const data = await entry.async('arraybuffer');
      projFolder.file(path, data);
    }
  }));

  // Add setup and scripts at root
  out.file('setup.py', setupPy);

  // Bring requirements.txt if present at root of original or anywhere
  let reqContent = '';
  const reqPath = analysis.allPaths.find(p => /(^|\/)requirements\.txt$/i.test(p));
  if (reqPath) {
    reqContent = await srcZip.files[reqPath].async('string');
  }
  if (reqContent) out.file('requirements.txt', reqContent);

  out.file('build.ps1', buildPs1Template());
  out.file('build.sh', buildShTemplate(), { unixPermissions: '755' });

  out.file('.github/workflows/build.yml', githubActionsTemplate(projectName));

  const blob = await out.generateAsync({ type: 'blob' });
  return blob;
}
