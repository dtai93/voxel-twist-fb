// The one label the lens owes the player: WEAK POINT, over the joint where a load path runs out of
// hold, with the instruction that fixes it (a pillar under that cell). One callout, not a number on
// every block. DOM plate projected from a world cell.

import * as THREE from 'three';

export function createWeakCallout(root) {
  const element = document.createElement('div');
  element.className = 'weak-callout';
  element.hidden = true;
  const label = document.createElement('span');
  label.className = 'weak-label';
  label.textContent = 'WEAK POINT';
  const hint = document.createElement('span');
  hint.className = 'weak-hint';
  hint.textContent = 'pillar here';
  element.append(label, hint);
  root.appendChild(element);

  const projected = new THREE.Vector3();

  function show(camera, cell, value) {
    if (!cell) {
      hide();
      return;
    }
    hint.textContent = `pillar here · ${Math.max(0, Math.round(value))}% hold`;
    element.hidden = false;
    camera.updateMatrixWorld();
    projected.set(cell.x + 0.5, cell.y + 2.7, cell.z + 0.5).project(camera);
    if (projected.z > 1 || projected.z < -1) {
      hide();
      return;
    }
    element.style.left = `${((projected.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)}px`;
    element.style.top = `${((-projected.y * 0.5 + 0.5) * window.innerHeight).toFixed(1)}px`;
  }

  function hide() {
    element.hidden = true;
  }

  return { element, show, hide };
}
