// The compass: a small arrow that points from the player's view toward the current objective (the
// nearest find, or the beacon once the find is in hand). It is DOM, like the rest of the HUD, and
// takes a screen angle computed by the game loop: 0 points straight ahead, positive to the right.

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Build the compass inside `root` and return the setters the loop uses. */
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
   * Point at an objective: `angle` is radians in screen space (0 ahead, + right), `distance` in
   * blocks. Passing null hides the compass (victory, end screens).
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
 * The screen-space angle from a yaw to a world point: negative means the target is to the player's
 * left, positive to the right, and ±PI means directly behind. Pure maths, so the tests can check it.
 */
export function bearingToTarget(player, target) {
  const dx = target.x - player.x;
  const dz = target.z - player.z;
  // The camera's forward vector for this yaw is (-sin(yaw), -cos(yaw)) in x/z.
  const forwardX = -Math.sin(player.yaw);
  const forwardZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);
  return Math.atan2(dx * rightX + dz * rightZ, dx * forwardX + dz * forwardZ);
}
