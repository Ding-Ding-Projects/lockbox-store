# Drives a console program in a hidden console window: starts it, types keys into its console
# input, and prints the screen after each step. Used by test/host-setup.test.js to press real
# keys in the store's setup form. Nothing is shown on the desktop and no window takes focus.
#   drive-console.ps1 -Script <host.ps1> -Arguments '--setup' -Keys 'Down,Enter,text:abc,Enter,j,...'
# Named keys: Up, Down, Enter, Esc, Tab, Back. Anything else (or text:...) is typed as characters.
# snap:NAME saves the screen with its colours as HTML (used by scripts/design/capture-store-setup.js).
param([string]$Script, [string]$Arguments, [string]$Keys, [int]$Settle = 700)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ConsoleDriver {
  [DllImport("kernel32.dll")] static extern bool FreeConsole();
  [DllImport("kernel32.dll")] static extern bool AttachConsole(int pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)]
  struct KEY_EVENT_RECORD {
    [FieldOffset(0)] public int bKeyDown; [FieldOffset(4)] public short wRepeatCount;
    [FieldOffset(6)] public short wVirtualKeyCode; [FieldOffset(8)] public short wVirtualScanCode;
    [FieldOffset(10)] public char UnicodeChar; [FieldOffset(12)] public int dwControlKeyState;
  }
  [StructLayout(LayoutKind.Explicit)]
  struct INPUT_RECORD { [FieldOffset(0)] public short EventType; [FieldOffset(4)] public KEY_EVENT_RECORD Key; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool WriteConsoleInput(IntPtr h, INPUT_RECORD[] recs, int n, out int written);
  [StructLayout(LayoutKind.Sequential)] struct COORD { public short X; public short Y; }
  [StructLayout(LayoutKind.Sequential)] struct SMALL_RECT { public short L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct CSBI { public COORD Size; public COORD Cursor; public short Attr; public SMALL_RECT Win; public COORD Max; }
  [DllImport("kernel32.dll")] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out CSBI info);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool ReadConsoleOutputCharacter(IntPtr h, StringBuilder sb, int len, COORD at, out int read);
  static IntPtr input, output;
  public static bool Attach(int pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return false;
    input = CreateFile("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    output = CreateFile("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    return input != new IntPtr(-1) && output != new IntPtr(-1);
  }
  public static void Key(short vk, char ch, bool shift) {
    var recs = new INPUT_RECORD[2];
    for (int i = 0; i < 2; i++) {
      recs[i].EventType = 1;
      recs[i].Key.bKeyDown = i == 0 ? 1 : 0; recs[i].Key.wRepeatCount = 1;
      recs[i].Key.wVirtualKeyCode = vk; recs[i].Key.UnicodeChar = ch;
      recs[i].Key.dwControlKeyState = shift ? 0x10 : 0;
    }
    int n; WriteConsoleInput(input, recs, 2, out n);
  }
  public static string Screen() {
    CSBI info; GetConsoleScreenBufferInfo(output, out info);
    var all = new StringBuilder();
    for (short y = info.Win.T; y <= info.Win.B; y++) {
      var sb = new StringBuilder(info.Size.X); int read;
      ReadConsoleOutputCharacter(output, sb, info.Size.X, new COORD { X = 0, Y = y }, out read);
      all.Append(sb.ToString(0, read).TrimEnd()).Append('\n');
    }
    return all.ToString().TrimEnd();
  }
  [DllImport("kernel32.dll")]
  static extern bool ReadConsoleOutputAttribute(IntPtr h, [Out] ushort[] attrs, int len, COORD at, out int read);
  // The screen as HTML: one span per run of the same console colour (class c0 to c15).
  public static string ScreenHtml() {
    CSBI info; GetConsoleScreenBufferInfo(output, out info);
    var rows = new System.Collections.Generic.List<string>();
    for (short y = info.Win.T; y <= info.Win.B; y++) {
      var sb = new StringBuilder(info.Size.X); int read;
      ReadConsoleOutputCharacter(output, sb, info.Size.X, new COORD { X = 0, Y = y }, out read);
      string line = sb.ToString(0, read).TrimEnd();
      var attrs = new ushort[info.Size.X]; int aread;
      ReadConsoleOutputAttribute(output, attrs, info.Size.X, new COORD { X = 0, Y = y }, out aread);
      var html = new StringBuilder(); int i = 0;
      while (i < line.Length) {
        int fg = attrs[i] & 15, j = i;
        while (j < line.Length && (attrs[j] & 15) == fg) j++;
        string part = line.Substring(i, j - i).Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
        html.Append("<span class=\"c" + fg + "\">" + part + "</span>");
        i = j;
      }
      rows.Add(html.ToString());
    }
    while (rows.Count > 0 && rows[rows.Count - 1] == "") rows.RemoveAt(rows.Count - 1);
    return string.Join("\n", rows);
  }
}
'@
$p = Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $Script, $Arguments) -WindowStyle Hidden -PassThru
Start-Sleep -Milliseconds 800
if (-not [ConsoleDriver]::Attach($p.Id)) { Write-Output 'DRIVER: could not attach to the console'; Stop-Process -Id $p.Id -Force; exit 2 }
# Wait for the program's first screen before pressing anything.
for ($i = 0; $i -lt 100 -and -not ([ConsoleDriver]::Screen()).Trim(); $i++) { Start-Sleep -Milliseconds 100 }
Start-Sleep -Milliseconds 300
$out = New-Object System.Collections.Generic.List[string]
$out.Add("=== start`n" + [ConsoleDriver]::Screen())
$vk = @{ Up = 0x26; Down = 0x28; Enter = 0x0D; Esc = 0x1B; Tab = 0x09; Back = 0x08 }
$ch = @{ Enter = [char]13; Esc = [char]27; Tab = [char]9; Back = [char]8 }
foreach ($step in ($Keys -split ',')) {
  if ($step.StartsWith('snap:')) {
    # snap:NAME saves the current screen with its colours to DRIVE_HTML_DIR\NAME.html.
    [IO.File]::WriteAllText((Join-Path $env:DRIVE_HTML_DIR ($step.Substring(5) + '.html')), [ConsoleDriver]::ScreenHtml())
    continue
  }
  $text = $null
  if ($step.StartsWith('text:')) { $text = $step.Substring(5) } elseif (-not $vk.ContainsKey($step)) { $text = $step }
  if ($null -ne $text) {
    foreach ($c in $text.ToCharArray()) { [ConsoleDriver]::Key(0, $c, $false); Start-Sleep -Milliseconds 40 }
  } else {
    $c = [char]0; if ($ch.ContainsKey($step)) { $c = $ch[$step] }
    [ConsoleDriver]::Key([int16]$vk[$step], $c, $false)
  }
  Start-Sleep -Milliseconds $Settle
  $out.Add("=== $step`n" + [ConsoleDriver]::Screen())
}
Start-Sleep -Milliseconds 800
$exited = $p.HasExited
if (-not $exited) { Stop-Process -Id $p.Id -Force }
# Output goes to the file named by DRIVE_OUT, because this process gave up its own console.
[IO.File]::WriteAllText($env:DRIVE_OUT, (($out -join "`n") + "`n=== exited: $exited`n"))
