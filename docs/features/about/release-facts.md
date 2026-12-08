# Line counts and workflow timing in every release

[Back to About and what's new](README.md)

Every release that the Release workflow publishes carries two facts measured by the same run that built the installer.

## Line count

The workflow runs `node scripts/count-lines.js` over the commit it is releasing and puts the table into the release notes. You can run the same command on a clean checkout to get the same figures for any commit.

- **What it counts.** Every file committed at that commit, read from the commit itself, not from the working folder. Binary files (screenshots and icons) have no lines and are left out, and the notes say how many there were.
- **The groups.** App and website source, tests, styles and markup, build and design scripts, workflows and config, and documentation. These make up the project total.
- **Held out of the project total, but still shown.** The npm lockfile; generated files (the changelog data from `scripts/build-changelog.js`, the stylesheet copied into the app, the design boards and canvas written by the board builders, and DOM captured from the built app); and the dated evidence records under `docs/evidence`. The grand total includes them, so you can see both what the project is and what the repository holds.
- **Lines and non-blank lines.** A line ends at a newline, which is how `git blame` counts. Non-blank lines leave out lines that are empty or only spaces.
- **Who wrote it.** Every surviving line is attributed with `git blame`. A line counts as written by an agent when its commit's author is an automation identity, or the commit carries a `Co-Authored-By` trailer naming an agent. Every other line counts as written by a person. Lines that were written and later deleted belong to nobody.
- **It checks itself.** Lines are counted twice: once from a diff of the commit against the empty tree, and once with `git blame`. If the blame total for any file, the project or the grand total differs from the line total, the counter stops with an error and the release is not published, so a published table always adds up.
- **Human time estimate.** The table ends with a range of working hours one person might need to write the project total by hand: non-blank project lines divided by an assumed rate for each group. It is an estimate, not a measurement, and the rates are printed beside it so you can disagree with them.

## Workflow timing

After the release is published, the workflow adds a timing section:

- `Workflow started`: when the run's first job started, read from the run record, in UTC.
- `Workflow completed`: when publication finished, in UTC.
- `Workflow duration`: the difference as `HH:mm:ss`.

The times come from `node scripts/release-timing.js`. If a timestamp is missing or impossible (for example, the finish is before the start), the notes say the timing was not recorded instead of showing a guessed figure.

## Checks

- `test/release-tools.test.js` covers the grouping of generated files and the lockfile, the table text, and the timing format, including missing timestamps.
