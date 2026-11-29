// The stone mule: a little cargo walker built from the same voxel language as the valley — a grey
// stone body with rust straps, four stiff legs, a wooden pack of girders and one warm amber eye.
// It walks the length of a proof span, bobbing with each step; on a certified run it stops at the
// far end and flares its eye; on a failed one it drops into the chasm, tipping as it goes.
//
// Pure presentation: sim/proof-load.js owns the walk and the verdict, this module only reacts.

import * as THREE from 'three';

const STONE = 0xa39d8c;
const STONE_DARK = 0x635f54;
const RUST = 0xb2603a;
const WOOD = 0x7d5a36;
const IRON = 0x4a4740;
const EYE = 0xffb45a;

function box(width, height, depth, color, { emissive = 0, emissiveIntensity = 0, roughness = 0.85 } = {}) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness: 0.05,
      emissive,
      emissiveIntensity,
    }),
  );
}

/** Build the mule. Its origin sits between its feet, so position it on the deck's top face. */
export function createProofMule({ scene }) {
  const group = new THREE.Group();
  group.name = 'proof-load-mule';
  group.scale.setScalar(1.72);
  group.visible = false;
  scene.add(group);

  const body = box(1.05, 0.5, 0.68, STONE, { emissive: 0x2b2114, emissiveIntensity: 0.5 });
  body.position.y = 0.78;
  group.add(body);

  const strap = box(0.12, 0.54, 0.72, RUST);
  strap.position.set(-0.18, 0.78, 0);
  group.add(strap);

  const pack = box(0.56, 0.42, 0.52, WOOD);
  pack.position.set(0.02, 1.18, 0);
  group.add(pack);
  for (let i = -1; i <= 1; i += 1) {
    const girder = box(0.66, 0.09, 0.1, IRON);
    girder.position.set(0.02, 1.2 + i * 0.12, 0.16);
    group.add(girder);
  }

  const head = box(0.36, 0.36, 0.46, STONE_DARK, { emissive: 0x241a10, emissiveIntensity: 0.6 });
  head.position.set(0.62, 0.86, 0);
  group.add(head);
  const muzzle = box(0.2, 0.2, 0.3, RUST);
  muzzle.position.set(0.84, 0.79, 0);
  group.add(muzzle);
  const eye = box(0.08, 0.11, 0.3, EYE, { emissive: EYE, emissiveIntensity: 4.2, roughness: 0.3 });
  eye.position.set(0.7, 0.96, 0);
  group.add(eye);
  const earLeft = box(0.1, 0.18, 0.07, STONE_DARK);
  earLeft.position.set(0.54, 1.1, 0.16);
  group.add(earLeft);
  const earRight = earLeft.clone();
  earRight.position.z = -0.16;
  group.add(earRight);

  const legs = [];
  for (const [x, z] of [[0.34, 0.22], [0.34, -0.22], [-0.34, 0.22], [-0.34, -0.22]]) {
    const leg = box(0.15, 0.58, 0.15, IRON);
    leg.position.set(x, 0.29, z);
    group.add(leg);
    legs.push(leg);
  }

  let walk = 0;
  let fall = 0;
  let tip = 0;
  let mode = 'hidden';
  let lastState = 'idle';

  function begin(span, forward) {
    group.visible = true;
    mode = 'rolling';
    walk = 0;
    fall = 0;
    tip = 0;
    lastState = 'rolling';
    const alongX = span.axis === 'x';
    // The model faces +X; turn it down the span and, if needed, around to the walking direction.
    group.rotation.y = alongX ? (forward ? 0 : Math.PI) : forward ? -Math.PI / 2 : Math.PI / 2;
  }

  /** Follow the proof run: position on the deck, bob and leg swing, and the failure fall. */
  function update(dt, proof, snapshot) {
    if (!proof || snapshot.state === 'idle' || snapshot.state === 'none') {
      group.visible = false;
      return;
    }
    const place = proof.position();
    if (!place) return;
    group.visible = true;

    if (snapshot.state === 'rolling') {
      mode = 'rolling';
      walk += dt * 9;
      const bob = Math.abs(Math.sin(walk)) * 0.055;
      group.position.set(place.x, place.y + bob, place.z);
      group.rotation.z = 0;
      legs.forEach((leg, index) => {
        leg.rotation.z = Math.sin(walk + index * Math.PI) * 0.42;
        leg.position.y = 0.29 + Math.max(0, -Math.sin(walk + index * Math.PI)) * 0.04;
      });
      eye.material.emissiveIntensity = 2.4;
    } else if (snapshot.state === 'certified') {
      mode = 'certified';
      // A single proud hop as it reaches the far pier, then a steady glow.
      const hop = Math.max(0, Math.sin(Math.min(1, (snapshot.progress - 0.86) / 0.14) * Math.PI)) * 0.16;
      group.position.set(place.x, place.y + hop, place.z);
      legs.forEach((leg) => {
        leg.rotation.z = 0;
        leg.position.y = 0.29;
      });
      eye.material.emissiveIntensity = mode === 'certified' ? 4 : 2.4;
    } else if (snapshot.state === 'failed') {
      if (lastState !== 'failed') {
        mode = 'failed';
        fall = 0;
        tip = 0;
      }
      fall += dt * 4.2;
      tip = Math.min(1.35, tip + dt * 2.4);
      group.position.set(place.x, place.y - fall * fall * 0.5, place.z);
      group.rotation.z = -tip;
      eye.material.emissiveIntensity = 0.5;
    }
    lastState = snapshot.state;
  }

  function hide() {
    group.visible = false;
    mode = 'hidden';
    lastState = 'idle';
    eye.material.emissiveIntensity = 2.4;
    group.rotation.z = 0;
  }

  return {
    group,
    begin,
    update,
    hide,
    get mode() {
      return mode;
    },
    get eyePosition() {
      return new THREE.Vector3(0.7, 1.05, 0).applyEuler(group.rotation).add(group.position);
    },
  };
}
