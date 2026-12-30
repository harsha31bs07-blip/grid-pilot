import test from 'node:test';
import assert from 'node:assert/strict';
import { sound } from '../src/sound.js';

test('the wind loops to the sample just after the crossfade', (t) => {
  const wind = {},
    node = () => ({
      connect: (to) => to,
      start() {},
      gain: {},
      frequency: {},
      pan: {},
      Q: {},
    });
  globalThis.AudioContext = class {
    sampleRate = 48000;
    createDynamicsCompressor = node;
    createGain = node;
    createStereoPanner = node;
    createOscillator = node;
    createBiquadFilter = node;
    createBuffer = (_, length) => ({ getChannelData: () => new Float32Array(length) });
    createBufferSource = () => Object.assign(wind, node());
  };
  globalThis.document = { addEventListener() {} };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  t.after(() => {
    delete globalThis.AudioContext;
    delete globalThis.document;
  });
  new sound.constructor().build();
  assert.ok(wind.loop);
  assert.equal(wind.loopStart * 48000, 4000);
});
