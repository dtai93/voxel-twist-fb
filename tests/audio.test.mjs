// Sound without a browser: only the pure cue decisions are checked here. Heavy material must strike
// lower and longer than soft ground, a creak must climb as stability drains, and every label the
// HUD prints has to name its key.

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  creakLevel,
  deliveryChord,
  footstepInterval,
  mineCue,
  muteLabel,
  placeCue,
  stepCue,
} from '../game/src/audio/sound-cues.js';

test('heavy blocks strike lower and louder than soft ground', () => {
  const soft = mineCue('grass');
  const hard = mineCue('stone');
  assert.ok(hard.pitch < soft.pitch);
  assert.ok(hard.gain > soft.gain);
  assert.ok(hard.duration > soft.duration);
});

test('unknown materials fall back to stone instead of throwing', () => {
  assert.deepEqual(mineCue('mystery mineral'), mineCue('stone'));
});

test('placing is a drier, higher version of the same material', () => {
  const mined = mineCue('stone');
  const set = placeCue('stone');
  assert.ok(set.pitch > mined.pitch);
  assert.ok(set.gain < mined.gain);
});

test('footsteps differ by surface and stay quiet', () => {
  assert.notEqual(stepCue('grass').pitch, stepCue('timber').pitch);
  assert.ok(stepCue('stone').gain < 0.1);
});

test('the creak rises as stability falls, and is silent for solid blocks', () => {
  assert.equal(creakLevel(100), 0);
  assert.equal(creakLevel(null), 0);
  assert.ok(creakLevel(40) > 0);
  assert.ok(creakLevel(20) > creakLevel(40));
  assert.equal(creakLevel(0), 1);
});

test('a sprint shortens the gap between footsteps', () => {
  assert.ok(footstepInterval(0.2, true) < footstepInterval(0.2, false));
});

test('delivery chords grow with the count and cap at five notes', () => {
  assert.equal(deliveryChord(1).length, 1);
  assert.equal(deliveryChord(3).length, 3);
  assert.equal(deliveryChord(9).length, 5);
});

test('the mute label always names the key', () => {
  assert.match(muteLabel(false), /ON.*M/);
  assert.match(muteLabel(true), /OFF.*M/);
});
