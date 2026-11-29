// Everything around the blocks: a WebGL renderer, one perspective camera, a golden-hour sky dome
// that follows the camera, warm distance fog, and the lights that give the valley its contrast. The
// sun is low in the west so every rim casts a warm face against cool shadow, and the chasm reads.
// Own shaders, no textures, no network.

import * as THREE from 'three';

/** The sky's three stops, bottom to top: hot gold at the horizon, rose above it, deep blue at the top. */
const HORIZON_COLOR = 0xffc46b;
const MID_COLOR = 0xff8f6e;
const ZENITH_COLOR = 0x2b6fb5;
const SUN_COLOR = 0xfff4c9;
/** Fog matches the horizon band so distant ridges dissolve into the light instead of grey air. */
const FOG_COLOR = 0xf5b183;

/** Unit vector toward the sun: low, west of the beacon, so the far rim glows and near faces shade. */
export const SUN_DIRECTION = new THREE.Vector3(0.62, 0.14, -0.45).normalize();

/**
 * A huge inverted sphere with a horizon-to-zenith gradient, a broad warm glow and a hard sun disc.
 * No depth write and no fog, so it always sits behind the world; the game keeps it on the camera.
 */
function createSkyDome() {
  const geometry = new THREE.SphereGeometry(300, 32, 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenithColor: { value: new THREE.Color(ZENITH_COLOR) },
      midColor: { value: new THREE.Color(MID_COLOR) },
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
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDirection;
      varying vec3 vDirection;

      void main() {
        vec3 direction = normalize(vDirection);
        // Three bands: gold hugging the horizon, rose through the low sky, blue overhead.
        float height = clamp(direction.y, 0.0, 1.0);
        vec3 color = mix(horizonColor, midColor, smoothstep(0.0, 0.16, height));
        color = mix(color, zenithColor, smoothstep(0.1, 0.62, height));
        // A hot band right at the sun's azimuth even at eye level, so the horizon washes gold.
        float towardSun = max(dot(normalize(vec3(direction.x, 0.0, direction.z)), normalize(vec3(sunDirection.x, 0.0, sunDirection.z))), 0.0);
        color += vec3(0.22, 0.1, 0.02) * pow(towardSun, 4.0) * (1.0 - smoothstep(0.0, 0.45, height));
        // Sun: a tight disc, a quick rim, and a long bloom that survives the brightest terrain.
        float align = max(dot(direction, sunDirection), 0.0);
        float halo = pow(align, 40.0);
        float bloom = pow(align, 6.0);
        float disc = smoothstep(0.9993, 0.9997, align);
        color += sunColor * (bloom * 0.26 + halo * 0.55 + disc * 2.4);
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
 * Build the renderer, scene and camera for `canvas`, wire resizing, and return the handles the loop
 * needs.
 */
export function createRenderScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Filmic tone mapping keeps the sun from clipping to white while the shadow side stays open.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;
  renderer.setClearColor(FOG_COLOR, 1);

  const scene = new THREE.Scene();
  const fog = new THREE.Color(FOG_COLOR);
  scene.background = fog;
  scene.fog = new THREE.Fog(fog, 58, 190);

  const camera = new THREE.PerspectiveCamera(74, 16 / 10, 0.08, 360);
  camera.rotation.order = 'YXZ';

  const sky = createSkyDome();
  scene.add(sky);

  // Warm sky bounce and a dark warm ground bounce: lit faces read gold, shade reads cool brown.
  const hemi = new THREE.HemisphereLight(0xffe6c2, 0x5c4a3a, 1.5);
  scene.add(hemi);

  // The key: a low warm sun from the west, bright enough to separate every block face.
  const sun = new THREE.DirectionalLight(0xffd79a, 4.1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(140);
  scene.add(sun);

  // Cool fill from the sky opposite the sun: the shaded side goes blue, not black.
  const fill = new THREE.DirectionalLight(0x7fb2e8, 1.15);
  fill.position.set(-90, 60, 80);
  scene.add(fill);

  // A low bounce from the gorge keeps the canyon's near wall readable under the rim.
  const bounce = new THREE.DirectionalLight(0xffb877, 0.62);
  bounce.position.set(20, -30, 110);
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
  return { renderer, scene, camera, sky, sun, hemi, horizon: fog, resize, render };
}
