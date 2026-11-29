// The compass: a small dial whose arrow points from the player's view toward the current objective
// (the nearest find, or the beacon once the finds are in hand). It is DOM like the rest of the HUD;
// the game loop hands it a screen angle, where 0 points ahead and positive is to the right.

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Build the compass inside a HUD root and return the setters the loop uses. */
export function createCompass(root) {
  const wrap = element('div', 'compass');
  const ring = element('div', 'compass-ring');

  const arrow = element('div', 'compass-arrow');
  arrow.appendChild(element('div', 'compass-arrow-head'));
  arrow.appendChild(element('div', 'compass-arrow-tail'));

  const north = element('span', 'compass-north', 'N');
  ring.append(arrow, north);

  const readout = element('div', 'compass-readout');
  const label = element('span', 'compass-label', 'Objective');
  const distance = element('span', 'compass-distance', '—');
  readout.append(label, distance);

  wrap.append(ring, readout);
  root.appendChild(wrap);

  /**
   * Point at an objective: `angle` in radians of screen space (0 ahead, positive right), `distance`
   * in blocks. A null target fades the compass out on the end screens.
   */
  function setTarget(target) {
    if (!target) {
      wrap.style.opacity = '0';
      return;
    }
    wrap.style.opacity = '1';
    label.textContent = target.label;
    distance.textContent = `${Math.max(1, Math.round(target.distance))}m`;
    const degrees = (target.angle * 180) / Math.PI;
    arrow.style.transform = `rotate(${degrees.toFixed(1)}deg)`;
    wrap.dataset.kind = target.kind ?? 'heartstone';
  }

  return { root: wrap, setTarget };
}

/**
 * Screen-space angle from a yaw to a world point: negative is left, positive right, plus or minus PI
 * straight behind. Pure maths, so the tests can check it without a browser.
 */
export function bearingToTarget(player, target) {
  const dx = target.x - player.x;
  const dz = target.z - player.z;
  // With this yaw convention the camera forward is (-sin, -cos) and its right is (cos, -sin).
  const forwardX = -Math.sin(player.yaw);
  const forwardZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);
  return Math.atan2(dx * rightX + dz * rightZ, dx * forwardX + dz * forwardZ);
}
