// The contract card: three small optional builds, each with a progress bar and its reward. It sits
// under the goal panel so it never competes with the load rule on the right. DOM only, one row per
// contract, built on the first update and then simply refilled.

function node(tag, className, text) {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text != null) made.textContent = text;
  return made;
}

/** Build the card in a HUD root; `update(rows)` fills it from sim/contracts.js. */
export function createContractCard(root) {
  const card = node('section', 'contract-card');
  card.setAttribute('aria-label', 'Building contracts');
  const heading = node('div', 'contract-heading');
  const count = node('span', 'contract-count', '0 / 3');
  heading.append(node('span', 'contract-title', 'Contracts'), count);
  const list = node('div', 'contract-list');
  card.append(heading, list);
  root.appendChild(card);

  const rows = new Map();

  function rowFor(contract) {
    let row = rows.get(contract.id);
    if (row) return row;
    row = {
      root: node('div', 'contract-row'),
      label: node('span', 'contract-label'),
      note: node('span', 'contract-note'),
      bar: node('span', 'contract-bar'),
      fill: node('span', 'contract-fill'),
    };
    row.bar.appendChild(row.fill);
    row.root.append(row.label, row.note, row.bar);
    rows.set(contract.id, row);
    list.appendChild(row.root);
    return row;
  }

  function update(contracts) {
    const done = contracts.filter((contract) => contract.done).length;
    count.textContent = `${done} / ${contracts.length}`;
    for (const contract of contracts) {
      const row = rowFor(contract);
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
