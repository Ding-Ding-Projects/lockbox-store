'use strict';
// Recognises common installer technologies from a file's bytes and suggests
// the silent-install arguments each one documents. A suggestion, never a guarantee:
// the Test button in the Builder is how a publisher confirms it.

const fs = require('node:fs/promises');
const path = require('node:path');

const KINDS = [
  { kind: 'msi', label: 'Windows Installer (MSI)', args: '/qn /norestart', alternatives: ['/qb /norestart', '/passive /norestart'], test: (f) => f.ext === '.msi' },
  { kind: 'msix', label: 'MSIX / AppX package', args: '', alternatives: [], test: (f) => ['.msix', '.appx', '.msixbundle'].includes(f.ext), note: 'Install MSIX packages with Add-AppxPackage from a .ps1 script.' },
  { kind: 'script', label: 'Script', args: '', alternatives: [], test: (f) => ['.bat', '.cmd', '.ps1'].includes(f.ext) },
  { kind: 'squirrel', label: 'Squirrel.Windows', args: '--silent', alternatives: ['-s'], test: (f) => f.has('Squirrel') && (f.has('Update.exe') || f.has('SquirrelSetup')) },
  { kind: 'inno', label: 'Inno Setup', args: '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-', alternatives: ['/SILENT /NORESTART'], test: (f) => f.has('Inno Setup') },
  { kind: 'nsis', label: 'NSIS (Nullsoft)', args: '/S', alternatives: ['/S /D=C:\Program Files\App'], test: (f) => f.has('Nullsoft') || f.has('NSIS Error') },
  { kind: 'installshield', label: 'InstallShield', args: '/s /v"/qn /norestart"', alternatives: ['/s'], test: (f) => f.has('InstallShield') },
  { kind: 'wix-burn', label: 'WiX Burn bundle', args: '/quiet /norestart', alternatives: ['/passive /norestart'], test: (f) => f.has('WixBundle') || f.has('.wixburn') },
  { kind: 'advanced-installer', label: 'Advanced Installer', args: '/exenoui /qn /norestart', alternatives: ['/exenoui /quiet'], test: (f) => f.has('Advanced Installer') },
  { kind: 'electron-nsis', label: 'electron-builder (NSIS)', args: '/S', alternatives: ['/S /allusers'], test: (f) => f.has('electron-builder') },
];

const UNKNOWN = { kind: 'unknown', label: 'Unrecognised installer', args: '/S', alternatives: ['/quiet', '/silent', '--silent', '/qn'], note: 'Run Test to check which arguments it accepts. Many installers print their options with /?.' };

const SAMPLE = 6 * 1024 * 1024;

async function sample(file) {
  const fh = await fs.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const head = Buffer.alloc(Math.min(size, SAMPLE));
    await fh.read(head, 0, head.length, 0);
    let tail = Buffer.alloc(0);
    if (size > SAMPLE) {
      tail = Buffer.alloc(Math.min(size - SAMPLE, 2 * 1024 * 1024));
      await fh.read(tail, 0, tail.length, size - tail.length);
    }
    return { size, text: Buffer.concat([head, tail]).toString('latin1') };
  } finally { await fh.close(); }
}

function utf16(s) { return [...s].map((c) => `${c}\0`).join(''); }

async function detectInstaller(file) {
  const ext = path.extname(file).toLowerCase();
  const { size, text } = await sample(file);
  const has = (s) => text.includes(s) || text.includes(utf16(s));
  const facts = { ext, has };
  const isPe = text.startsWith('MZ');
  const found = KINDS.find((k) => k.test(facts));
  const pick = found || UNKNOWN;
  return {
    file: path.basename(file), size, isExecutable: isPe, kind: pick.kind, label: pick.label,
    args: pick.args, alternatives: pick.alternatives, note: pick.note || '',
    needsAdmin: ['msi', 'inno', 'nsis', 'installshield', 'wix-burn', 'advanced-installer'].includes(pick.kind) && !has('asInvoker'),
  };
}

module.exports = { detectInstaller, KINDS };
