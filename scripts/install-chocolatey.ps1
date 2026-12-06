# Installs Chocolatey with its official script, in an elevated window that Windows asks consent for.
$ErrorActionPreference = 'Stop'
$inner = "[Net.ServicePointManager]::SecurityProtocol = 3072; Invoke-Expression ((New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))"
try {
  $p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $inner)
  exit $p.ExitCode
} catch {
  Write-Error "Administrator consent was not given: $($_.Exception.Message)"
  exit 1223
}
