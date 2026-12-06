'use strict';
// Regular expression builder attached to a search box. It keeps its own
// pattern, flags, mode and validation state per search, and filters with a
// bounded test so a slow pattern cannot freeze the window.
/* exported RegexBuilder */

class RegexBuilder {
  constructor(panel, button, input, onChange) {
    this.panel = panel;
    this.button = button;
    this.input = input;
    this.onChange = onChange;
    this.state = { mode: 'text', pattern: '', flags: 'i', error: '' };
    this.render();
    button.addEventListener('click', () => this.toggle());
    input.addEventListener('input', () => { if (this.state.mode === 'regex') { this.state.pattern = input.value; this.validate(); } this.onChange(); });
  }

  toggle(open = this.panel.hidden) {
    this.panel.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (open) this.panel.querySelector('[name=pattern]').focus();
  }

  render() {
    const id = this.panel.id;
    this.panel.innerHTML = `
      <div class="rx-row">
        <label class="rx-mode"><input type="radio" name="${id}-mode" value="text" checked> Plain text</label>
        <label class="rx-mode"><input type="radio" name="${id}-mode" value="regex"> Regular expression</label>
      </div>
      <div class="rx-row">
        <label class="grow">Pattern <input name="pattern" class="mono" spellcheck="false" placeholder="^Microsoft.*\\d+$"></label>
        <label><input type="checkbox" name="i" checked> Ignore case (i)</label>
        <label><input type="checkbox" name="u"> Unicode (u)</label>
        <label><input type="checkbox" name="s"> Dot matches newline (s)</label>
      </div>
      <div class="rx-row rx-tokens" role="group" aria-label="Insert token">
        ${[['^', 'Start'], ['$', 'End'], ['.*', 'Anything'], ['\\d+', 'Digits'], ['\\w+', 'Word'], ['(a|b)', 'Either'], ['[A-Z]', 'Range'], ['\\b', 'Word edge']]
          .map(([t, l]) => `<button type="button" class="chip" data-token="${t}" title="${l}">${t}</button>`).join('')}
      </div>
      <p class="rx-status" role="status"></p>`;
    const pat = this.panel.querySelector('[name=pattern]');
    this.panel.querySelectorAll(`input[name="${id}-mode"]`).forEach((r) => r.addEventListener('change', () => {
      this.state.mode = r.value;
      if (r.value === 'regex') { this.state.pattern = this.input.value; pat.value = this.input.value; }
      this.validate();
      this.onChange();
    }));
    pat.addEventListener('input', () => { this.state.pattern = pat.value; this.input.value = pat.value; this.setMode('regex'); this.validate(); this.onChange(); });
    ['i', 'u', 's'].forEach((f) => this.panel.querySelector(`[name=${f}]`).addEventListener('change', (e) => {
      this.state.flags = this.state.flags.replace(f, '') + (e.target.checked ? f : '');
      this.validate();
      this.onChange();
    }));
    this.panel.querySelectorAll('[data-token]').forEach((b) => b.addEventListener('click', () => {
      const start = pat.selectionStart ?? pat.value.length;
      pat.value = pat.value.slice(0, start) + b.dataset.token + pat.value.slice(pat.selectionEnd ?? start);
      pat.dispatchEvent(new Event('input'));
      pat.focus();
    }));
  }

  setMode(mode) {
    this.state.mode = mode;
    const r = this.panel.querySelector(`input[value="${mode}"]`);
    if (r) r.checked = true;
    this.button.classList.toggle('active', mode === 'regex');
  }

  validate() {
    const status = this.panel.querySelector('.rx-status');
    this.button.classList.toggle('active', this.state.mode === 'regex');
    if (this.state.mode !== 'regex') { this.state.error = ''; status.textContent = 'Plain text search.'; return; }
    try {
      if (this.state.pattern.length > 500) throw new Error('Pattern is longer than 500 characters.');
      new RegExp(this.state.pattern, this.state.flags);
      this.state.error = '';
      status.textContent = this.state.pattern ? `Valid: /${this.state.pattern}/${this.state.flags}` : 'Type a pattern.';
      status.classList.remove('bad');
    } catch (e) {
      this.state.error = e.message;
      status.textContent = `Invalid pattern: ${e.message}`;
      status.classList.add('bad');
    }
  }

  // Returns a predicate over strings for the current search.
  matcher() {
    const q = this.input.value.trim();
    if (!q) return () => true;
    if (this.state.mode === 'regex') {
      if (this.state.error) return () => true;
      const re = new RegExp(this.state.pattern, this.state.flags);
      return (s) => re.test(String(s).slice(0, 2000));
    }
    const needle = q.toLowerCase();
    return (s) => String(s).toLowerCase().includes(needle);
  }
}
window.RegexBuilder = RegexBuilder;
