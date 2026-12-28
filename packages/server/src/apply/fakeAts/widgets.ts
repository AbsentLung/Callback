import type { Field } from './forms.js';

// Stand-ins copied from the recorded pages (src/apply/ats/recordings, notes/apply.md): the same roles, ids and
// open/type/pick behavior, small enough to read. The fake ATS posts each one's value as `answer:<name>`.
export const postedName = (f: Field) => `answer:${f.name}`;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const script = (body: string) => `<script>(() => { ${body} })();</script>`;

// Shared by both dropdowns: a listbox of options; mousedown keeps focus in the input so a click can pick.
const menuJs = `
  function showMenu(list, options, pick) {
    list.innerHTML = '';
    options.forEach((o, i) => {
      const d = document.createElement('div');
      d.setAttribute('role', 'option'); d.id = list.id + '-option-' + i; d.textContent = o;
      d.addEventListener('mousedown', (e) => e.preventDefault());
      d.addEventListener('click', () => pick(o));
      list.append(d);
    });
  }`;

/** Greenhouse's react-select: options in react-select-<id>-listbox once opened; typing filters; the pick shows as text. */
export function reactSelectHtml(f: Field, value: string): string {
  const id = `f-${f.name}`;
  const shown = value
    ? `<div class="select__single-value">${esc(value)}</div>` : '<div class="select__placeholder">Select...</div>';
  return `<div class="select"><label id="${id}-label" for="${id}">${esc(f.label)}<span aria-hidden="true">*</span></label>`
    + `<div class="select__control"><div class="select__value-container">${shown}<div class="select__input-container">`
    + `<input id="${id}" class="select__input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false"`
    + ` aria-haspopup="true" aria-labelledby="${id}-label"${f.required ? ' aria-required="true"' : ''} autocomplete="off" value="">`
    + `</div></div></div><input${f.required ? ' required' : ''} tabindex="-1" aria-hidden="true" class="requiredInput" value="${esc(value)}">`
    + `<input type="hidden" name="${esc(postedName(f))}" value="${esc(value)}"></div>`
    + script(`${menuJs}
      const input = document.getElementById(${JSON.stringify(id)});
      const control = input.closest('.select__control');
      const field = control.parentElement;
      const options = ${JSON.stringify(f.options ?? [])};
      let menu = null;
      const close = () => { menu?.remove(); menu = null; input.setAttribute('aria-expanded', 'false'); };
      function pick(o) {
        field.querySelector('input[type=hidden]').value = o;
        field.querySelector('.requiredInput').value = o;
        control.querySelector('.select__placeholder, .select__single-value').outerHTML = '<div class="select__single-value"></div>';
        control.querySelector('.select__single-value').textContent = o;
        input.value = ''; close();
      }
      function open() {
        if (!menu) {
          menu = document.createElement('div'); menu.className = 'select__menu';
          menu.innerHTML = '<div role="listbox" id="react-select-' + input.id + '-listbox"></div>';
          control.after(menu); input.setAttribute('aria-expanded', 'true');
        }
        const q = input.value.toLowerCase();
        showMenu(menu.firstChild, options.filter((o) => o.toLowerCase().includes(q)), pick);
      }
      input.addEventListener('click', open); input.addEventListener('input', open); input.addEventListener('blur', close);
      input.addEventListener('keydown', (e) => {
        const first = menu?.querySelector('[role=option]');
        if (e.key === 'Enter' && first) { e.preventDefault(); pick(first.textContent); }
        if (e.key === 'Escape') close();
      });`);
}

/** Ashby's autocomplete: no name or id, nothing listed until typing, results arrive after a short fetch. */
export function autocompleteHtml(f: Field, value: string): string {
  return `<div class="field-entry" data-field-path="${esc(f.name)}"><label for="${esc(f.name)}">${esc(f.label)}</label>`
    + `<div class="input-container"><input placeholder="Start typing..." aria-autocomplete="list" aria-expanded="false"`
    + ` aria-haspopup="listbox" role="combobox" value="${esc(value)}"></div>`
    + `<input type="hidden" name="${esc(postedName(f))}" value="${esc(value)}"></div>`
    + script(`${menuJs}
      const entry = document.querySelector('[data-field-path=${JSON.stringify(f.name)}]');
      const input = entry.querySelector('[role=combobox]');
      const options = ${JSON.stringify(f.options ?? [])};
      let list = null; let timer = 0;
      const close = () => { list?.remove(); list = null; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-controls'); };
      const pick = (o) => { input.value = o; entry.querySelector('input[type=hidden]').value = o; close(); };
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const q = input.value.trim().toLowerCase();
        if (!q) return close();
        timer = setTimeout(() => {
          if (!list) {
            list = document.createElement('div'); list.setAttribute('role', 'listbox'); list.id = ':r' + ${JSON.stringify(f.name)} + ':';
            document.body.append(list); input.setAttribute('aria-controls', list.id); input.setAttribute('aria-expanded', 'true');
          }
          showMenu(list, options.filter((o) => o.toLowerCase().includes(q)), pick);
        }, 150);
      });
      input.addEventListener('blur', close);`);
}

/** Ashby's Yes/No: two aria-pressed buttons in a group over a hidden checkbox named by the field path. */
export function yesNoHtml(f: Field, value: string): string {
  const pressed = (o: string) => (value === o ? 'true' : 'false');
  return `<div class="field-entry" data-field-path="${esc(f.name)}"><label for="${esc(f.name)}">${esc(f.label)}</label>`
    + '<div role="group" class="yesno">'
    + (f.options ?? []).map((o) => `<button type="button" aria-pressed="${pressed(o)}" data-option="${esc(o.toLowerCase())}">${esc(o)}</button>`).join('')
    + `<input type="checkbox" tabindex="-1" name="${esc(f.name)}" style="display:none"${value === 'Yes' ? ' checked' : ''}></div>`
    + `<input type="hidden" name="${esc(postedName(f))}" value="${esc(value)}"></div>`
    + script(`
      const entry = document.querySelector('[data-field-path=${JSON.stringify(f.name)}]');
      entry.querySelectorAll('[aria-pressed]').forEach((b) => b.addEventListener('click', () => {
        entry.querySelectorAll('[aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        entry.querySelector('input[type=checkbox]').checked = b.textContent === 'Yes';
        entry.querySelector('input[type=hidden]').value = b.textContent;
      }));`);
}

// Greenhouse keeps its phone-country options on the page, hidden, all the time; Apply must not pick from them.
export const decoyOptionsHtml = '<ul role="listbox" id="iti-0__country-listbox" style="display:none">'
  + ['United States +1', 'United Kingdom +44', 'Canada +1'].map((o) => `<li role="option">${o}</li>`).join('') + '</ul>';
