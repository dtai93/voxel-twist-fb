// The one label the lens owes the player: WEAK POINT, over the joint where a load path runs out of
// hold, and the instruction that fixes it (a pillar under that cell). One callout, not a number on
// every block. A DOM plate projected from a world cell.

import * as THREE from 'three';

export function createWeakCallout(root) {
  const el = document.createElement('div');
  el.className = 'weak-callout';
  el.hidden = true;

  const title = document.createElement('span');
  title.className = 'weak-label';
  title.textContent = 'WEAK POINT';

  const hint = document.createElement('span');
  hint.className = 'weak-hint';
  hint.textContent = 'pillar here';

  el.append(title, hint);
  root.appendChild(el);

  const projected = new THREE.Vector3();

  function placeOn(camera, cell) {
    camera.updateMatrixWorld();
    projected.set(cell.x + 0.5, cell.y + 2.7, cell.z + 0.5).project(camera);
    if (projected.z > 1 || projected.z < -1) return false;
    el.style.left = `${((projected.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)}px`;
    el.style.top = `${((-projected.y * 0.5 + 0.5) * window.innerHeight).toFixed(1)}px`;
    return true;
  }

  function hide() {
    el.hidden = true;
  }

  function show(camera, cell, value) {
    if (!cell) {
      hide();
      return;
    }
    hint.textContent = `pillar here · ${Math.max(0, Math.round(value))}% hold`;
    el.hidden = false;
    if (!placeOn(camera, cell)) hide();
  }

  return { element: el, show, hide };
}
