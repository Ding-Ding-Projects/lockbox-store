'use strict';
// Reads, writes and deletes one generic credential in Windows Credential Manager, through a short
// PowerShell helper that calls CredReadW, CredWriteW and CredDeleteW. The request goes in on
// standard input and the answer comes back on standard output; nothing secret is ever put in a
// command argument, an environment variable or a log. Values are bytes, sent as base64.

const { spawn } = require('node:child_process');

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$req = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LockboxCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CredReadW(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CredWriteW(ref CREDENTIAL cred, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr cred);
  public static string Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) { int e = Marshal.GetLastWin32Error(); if (e == 1168) return "MISSING"; throw new Exception("read " + e); }
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      byte[] b = new byte[c.CredentialBlobSize]; Marshal.Copy(c.CredentialBlob, b, 0, b.Length);
      string s = Convert.ToBase64String(b); Array.Clear(b, 0, b.Length); return "VALUE " + s;
    } finally { CredFree(p); }
  }
  public static void Write(string target, string b64) {
    byte[] b = Convert.FromBase64String(b64);
    IntPtr mem = Marshal.AllocHGlobal(b.Length);
    try {
      Marshal.Copy(b, 0, mem, b.Length);
      CREDENTIAL c = new CREDENTIAL(); c.Type = 1; c.TargetName = target; c.Persist = 2; c.CredentialBlobSize = b.Length; c.CredentialBlob = mem;
      if (!CredWriteW(ref c, 0)) throw new Exception("write " + Marshal.GetLastWin32Error());
    } finally { for (int i = 0; i < b.Length; i++) Marshal.WriteByte(mem, i, 0); Marshal.FreeHGlobal(mem); Array.Clear(b, 0, b.Length); }
  }
  public static void Delete(string target) {
    if (!CredDeleteW(target, 1, 0)) { int e = Marshal.GetLastWin32Error(); if (e != 1168) throw new Exception("delete " + e); }
  }
}
'@
if ($req.op -eq 'read') { [Console]::Out.Write([LockboxCred]::Read($req.target)) }
elseif ($req.op -eq 'write') { [LockboxCred]::Write($req.target, $req.value); [Console]::Out.Write('OK') }
elseif ($req.op -eq 'delete') { [LockboxCred]::Delete($req.target); [Console]::Out.Write('OK') }
else { throw 'unknown operation' }
`;

const TARGET_RE = /^[A-Za-z0-9._/-]{1,200}$/;

function run(request, { timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') { reject(Object.assign(new Error('Windows Credential Manager is only available on Windows.'), { code: 'UNAVAILABLE' })); return; }
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const timer = setTimeout(() => { child.kill(); reject(Object.assign(new Error('Windows Credential Manager did not answer in time.'), { code: 'UNAVAILABLE' })); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(Object.assign(new Error(`Windows Credential Manager could not be reached (${e.message}).`), { code: 'UNAVAILABLE' })); });
    child.on('close', (code) => {
      clearTimeout(timer);
      // Only the Win32 error number is passed on; the helper never prints the value on failure.
      if (code !== 0) { const n = (err.match(/(read|write|delete) (\d+)/) || [])[0]; reject(Object.assign(new Error(`Windows Credential Manager refused the request${n ? ` (${n})` : ''}.`), { code: 'UNAVAILABLE' })); return; }
      resolve(out.trim());
    });
    child.stdin.end(JSON.stringify(request));
  });
}

function createWindowsVault() {
  return {
    kind: 'windows',
    async read(target) {
      if (!TARGET_RE.test(target)) throw new Error('Bad credential name.');
      const r = await run({ op: 'read', target });
      if (r === 'MISSING') return null;
      if (!r.startsWith('VALUE ')) throw Object.assign(new Error('Windows Credential Manager gave an unexpected answer.'), { code: 'UNAVAILABLE' });
      return Buffer.from(r.slice(6), 'base64');
    },
    async write(target, value) {
      if (!TARGET_RE.test(target)) throw new Error('Bad credential name.');
      await run({ op: 'write', target, value: Buffer.from(value).toString('base64') });
    },
    async erase(target) {
      if (!TARGET_RE.test(target)) throw new Error('Bad credential name.');
      await run({ op: 'delete', target });
    },
  };
}

module.exports = { createWindowsVault, SCRIPT };
