// The proof-load verdict, floating over the mule: a compact plate with the span and load rating,
// changing tone as the run unfolds. Rolling reads as a work order, CERTIFIED stamps gold, FAILED
// burns red. It is a DOM plate projected from a world point, so it stays crisp at any distance.

import * as THREE from 'three';

/** Create the tag once; `update` projects it over a world point each frame. */
export function createProofTag(root) {
  const element = document.createElement('div');
  element.className = 'proof-tag';
  element.dataset.tone = 'rolling';
  element.hidden = true;
  root.appendChild(element);

  const projected = new THREE.Vector3();

  function show(text, tone = 'rolling') {
    element.textContent = text;
    element.dataset.tone = tone;
    element.hidden = false;
  }

  function hide() {
    element.hidden = true;
  }

  /** Project a world point to screen space; returns false when it is behind the camera. */
  function place(camera, point) {
    camera.updateMatrixWorld();
    projected.set(point.x, point.y, point.z).project(camera);
    if (projected.z > 1 || projected.z < -1) return false;
    const left = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const top = (-projected.y * 0.5 + 0.5) * window.innerHeight;
    element.style.left = `${left.toFixed(1)}px`;
    element.style.top = `${top.toFixed(1)}px`;
    return true;
  }

  return {
    element,
    show,
    hide,
    place,
    get text() {
      return element.textContent;
    },
    get tone() {
      return element.dataset.tone;
    },
  };
}
