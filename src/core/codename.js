'use strict';
// Dim sum release code names: pure rules. Each release takes the next dish from the public
// Ding-Ding-Projects/dim-sum-photos catalog that has a published photo and that no earlier release
// of this app has used. The choice is recorded in the release notes themselves (one hidden marker
// line), so the mapping can be audited from the releases and is never kept anywhere else.
// Nothing here touches the network or the disk.

const MARKER = /<!--\s*dim-sum-code-name:\s*([a-z0-9-]{1,40})\s*-->/;

// Dish ids already taken, read from the notes of every earlier release.
function usedIds(releases) {
  const used = new Set();
  for (const r of releases || []) {
    const m = typeof (r && r.body) === 'string' ? r.body.match(MARKER) : null;
    if (m) used.add(m[1]);
  }
  return used;
}

// The next unused dish, in catalog order (never a favourite, never random). Null when none is left.
function next(dishes, used) {
  for (const d of dishes || []) if (d && d.id && !used.has(d.id)) return d;
  return null;
}

// The code name as a label beside the version: the exact catalog names, never styled.
function label(dish) {
  return `${dish.en} · ${dish.zh}`;
}

// The release notes section. With a dish: the code name, its public photo (linked, never attached)
// with alt text naming the dish, and the hidden marker. Without one: says the release has its
// version alone, and why.
function notes(dish, reason) {
  if (!dish) return `Code name: none for this release (${reason || 'the public dim sum catalog could not be read'}), so it is known by its version alone.`;
  return [
    `Code name: **${label(dish)}**`,
    '',
    `[![${dish.altEn || `Photo of ${dish.en}`}](${dish.url})](${dish.url})`,
    '',
    `Photo from the public [dim sum photo catalog](https://github.com/Ding-Ding-Projects/dim-sum-photos) (${dish.id}).`,
    `<!-- dim-sum-code-name: ${dish.id} -->`,
  ].join('\n');
}

// Reads the code name back out of one release's notes (for the changelog and the website).
function fromNotes(body) {
  if (typeof body !== 'string') return null;
  const m = body.match(MARKER);
  if (!m) return null;
  const name = body.match(/Code name: \*\*(.{1,200}?) · (.{1,80}?)\*\*/);
  const photo = body.match(/\]\((https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\/catalog-v1[a-z0-9-]*\/[a-z0-9-]+\.png)\)\]/);
  const alt = body.match(/\[!\[([^\]]{1,200})\]\(/);
  if (!name || !photo) return null;
  return { id: m[1], en: name[1], zh: name[2], url: photo[1], altEn: alt ? alt[1] : `Photo of ${name[1]}` };
}

// A code name file baked into a build is used only if it has the expected shape.
function valid(c) {
  return Boolean(c && typeof c.id === 'string' && /^[a-z0-9-]{1,40}$/.test(c.id) && typeof c.en === 'string' && c.en && typeof c.zh === 'string' && c.zh
    && typeof c.url === 'string' && /^https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\/catalog-v1[a-z0-9-]*\/[a-z0-9-]+\.png$/.test(c.url));
}

module.exports = { MARKER, usedIds, next, label, notes, fromNotes, valid };
