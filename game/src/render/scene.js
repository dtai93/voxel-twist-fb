// Everything around the blocks: a WebGL renderer, one perspective camera, a gradient sky dome that
// follows the camera, distance fog that hides the world's edge, and the lights that give the valley
// its golden hour. Own shaders, no textures, no network.

import * as THREE from 'three';

const HORIZON_COLOR = 0xd9e2dc;
const ZENITH_COLOR = 0x5d8cc2;
const SUN_COLOR = 0xfff3d6;

/** Unit vector toward the sun, shared by the dome and the lights so the glow matches the shadow. */
const SUN_DIRECTION = new THREE.Vector3(0.42, 0.62, 0.28).normalize();

/**
 * A huge inverted sphere carrying a vertical gradient plus a soft sun glow. No depth write and no
 * fog, so it always sits behind the world; the game keeps it centred on the camera.
 */
function createSkyDome() {
  const geometry = new THREE.SphereGeometry(300, 24, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenithColor: { value: new THREE.Color(ZENITH_COLOR) },
      horizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      sunColor: { value: new THREE.Color(SUN_COLOR) },
      sunDirection: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 zenithColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDirection;
      varying vec3 vDirection;

      void main() {
        vec3 direction = normalize(vDirection);
        float height = clamp(direction.y * 1.15 + 0.16, 0.0, 1.0);
        vec3 color = mix(horizonColor, zenithColor, pow(height, 0.9));
        float glow = pow(max(dot(direction, sunDirection), 0.0), 24.0);
        float disc = pow(max(dot(direction, sunDirection), 0.0), 220.0);
        color += sunColor * (glow * 0.22 + disc * 0.75);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = 'sky-dome';
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

/**
 * Build the renderer, scene and camera for `canvas`, wire resizing, and return the handles the game
 * loop needs.
 */
export function createRenderScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(HORIZON_COLOR, 1);

  const scene = new THREE.Scene();
  const horizon = new THREE.Color(HORIZON_COLOR);
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 62, 172);

  const camera = new THREE.PerspectiveCamera(74, 16 / 10, 0.08, 360);
  camera.rotation.order = 'YXZ';

  const sky = createSkyDome();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xe4efff, 0x7d6b4e, 1.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(SUN_COLOR, 2.1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(120);
  scene.add(sun);

  // A warm counter-light from the west: the gorge's far wall faces away from the sun and would
  // otherwise read as a flat dark slab.
  const fill = new THREE.DirectionalLight(0xffe3bd, 1.0);
  fill.position.set(-80, 46, -40);
  scene.add(fill);

  // A south bounce keeps the shaded stone of the bridge face and the canyon's dark wall out of black.
  const bounce = new THREE.DirectionalLight(0xffeeda, 0.55);
  bounce.position.set(12, 38, 92);
  scene.add(bounce);

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render() {
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
  }

  resize();
  return { renderer, scene, camera, sky, sun, hemi, horizon, resize, render };
}
