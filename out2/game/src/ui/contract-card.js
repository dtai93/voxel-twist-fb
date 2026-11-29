// The contract card: three small optional builds, each with a progress bar and its reward. It sits
// under the goal panel so it never competes with the load rule on the right. DOM only.

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Build the card in a HUD root; `update(rows)` fills it from sim/contracts.js. */
export function createContractCard(root) {
  const card = element('section', 'contract-card');
  card.setAttribute('aria-label', 'Building contracts');
  const heading = element('div', 'contract-heading');
  const title = element('span', 'contract-title', 'Contracts');
  const count = element('span', 'contract-count', '0 / 3');
  heading.append(title, count);
  const list = element('div', 'contract-list');
  card.append(heading, list);
  root.appendChild(card);

  const rows = new Map();

  function update(contracts) {
    const done = contracts.filter((row) => row.done).length;
    count.textContent = `${done} / ${contracts.length}`;
    for (const contract of contracts) {
      let row = rows.get(contract.id);
      if (!row) {
        row = {
          root: element('div', 'contract-row'),
          label: element('span', 'contract-label'),
          note: element('span', 'contract-note'),
          bar: element('span', 'contract-bar'),
          fill: element('span', 'contract-fill'),
        };
        row.bar.appendChild(row.fill);
        row.root.append(row.label, row.note, row.bar);
        rows.set(contract.id, row);
        list.appendChild(row.root);
      }
      row.root.dataset.done = contract.done ? 'yes' : 'no';
      row.label.textContent = contract.label;
      row.note.textContent = contract.note;
      row.fill.style.width = `${Math.round(contract.fraction * 100)}%`;
    }
  }

  function setVisible(visible) {
    card.hidden = !visible;
  }

  return { element: card, update, setVisible };
}
