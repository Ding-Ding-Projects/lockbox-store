# Installing a package

[Back to Store](README.md)

## Steps

1. Open **Store**, enter the registry (default `registry-1.docker.io`), the repository, and the catalog password. Tick "remember" to save the password with Windows protected storage.
2. Search the catalog. The search box does plain text by default; the `.*` button opens the regular expression builder (pattern, flags, token buttons, live validation).
3. Select a package to see its command, size, success codes and history, then choose **Install**.

## What happens

| Stage | Detail |
| --- | --- |
| Download, verify and decrypt | Streams the layer, checks its SHA-256 digest, decrypts and extracts into a new folder under the work folder |
| Run installer | Runs the command inside the extracted `files` folder with no window |
| Clean up | Deletes the extracted folder unless "Keep installer files" is on |

How the command runs:

- A file in the package runs directly: `setup.exe /S`.
- An `.msi` in the package runs through `msiexec /i "<file>" <arguments>`.
- A `.bat` or `.cmd` runs through `cmd /d /s /c`; a `.ps1` through `powershell -NoProfile -File`.
- Anything else is treated as a program on the PATH, for example `winget install ...`.
- When the package requires administrator rights, the command is started with Windows' normal consent prompt. If the prompt is cancelled, nothing is installed and the result says so (exit code 1223).

The install counts as successful when the exit code is in the package's success list (default `0 3010`). Exit codes 3010 and 1641 mean a restart is needed; the result says so and never restarts the computer.

## Results

Success shows a short celebration with the package, command, exit code and time taken, and closes on its own. Failure shows an alarm that stays until dismissed, with the exact command, exit code, the last lines of output (for non-elevated installers), and a suggested next step. Windows also shows a notification.

## Limits

- Output of elevated installers is not captured, because Windows starts them in a separate process.
- An installer that ignores its silent switch can still show windows.
- Installers run with the rights of the signed-in user unless the package requires administrator rights.

## Verification

The test suite runs a real `install.cmd` with arguments and checks the exit code, the output tail and a file it writes.
