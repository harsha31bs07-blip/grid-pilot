// What a hand feels and hears. Nothing makes a sound or shakes before the first tap, and sound stays off until it is asked for.
const SHAKE = { press: 8, tick: 5, yes: [18, 40, 28], snap: [35, 25, 60], no: [60, 50, 60], trip: [90, 40, 160] };
const touched = () => navigator.userActivation?.hasBeenActive ?? true;
let tick = null; // iPhones do not let a page vibrate; a switch of their own ticks when it is turned by a tap

export function feel(kind) {
  if (!touched()) return;
  if (navigator.vibrate) {
    try {
      navigator.vibrate(SHAKE[kind] ?? 8);
    } catch {
      /* not allowed here */
    }
  } else if (matchMedia('(pointer: coarse)').matches && kind !== 'tick') {
    if (!tick) {
      tick = document.createElement('label');
      tick.hidden = true;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('switch', '');
      tick.append(box);
      document.body.append(tick);
    }
    tick.click();
  }
  sound.play(kind);
}

// The hum of a grid at 50 Hz is a tone at 100 Hz and its multiples: iron is pulled twice in every wave.
const HUM = [
  [100, 0.5],
  [200, 0.34],
  [300, 0.2],
  [400, 0.13],
  [600, 0.06],
];
const FILES = {
  press: ['press'],
  tick: ['tick1', 'tick2', 'tick3'],
  yes: ['yes'],
  snap: ['snap'],
  trip: ['trip'],
  no: ['press'],
};
const LOUD = { press: 0.25, tick: 0.35, yes: 0.7, snap: 1, trip: 1, no: 0.4 },
  SPEED = { trip: 0.75, no: 0.7 };

/** Off until somebody turns it on. The left ear hears the left side of the page: where its lights go out, its hum goes too. */
class Sound {
  on = false;
  turn = 0;
  async set(on) {
    this.on = on;
    if (on && !this.audio) this.build();
    if (on) await this.audio.resume();
    else this.audio?.suspend();
  }
  build() {
    const a = (this.audio = new AudioContext()),
      out = (this.out = a.createDynamicsCompressor());
    out.connect(a.destination);
    this.hum = [-0.8, 0.8].map((side) => {
      const level = a.createGain(),
        pan = a.createStereoPanner();
      level.gain.value = 0;
      pan.pan.value = side;
      level.connect(pan).connect(out);
      for (const [hz, loud] of HUM) {
        const o = a.createOscillator(),
          g = a.createGain();
        o.frequency.value = hz;
        g.gain.value = loud;
        o.connect(g).connect(level);
        o.start();
      }
      return level;
    });
    // the wind of a cyclone: noise through a filter that opens and closes slowly, like gusts
    const noise = a.createBuffer(1, a.sampleRate * 5, a.sampleRate),
      data = noise.getChannelData(0),
      wind = a.createBufferSource(),
      band = a.createBiquadFilter(),
      gust = a.createOscillator(),
      deep = a.createGain();
    for (let i = 0, x = 0; i < data.length; i++) data[i] = x = x * 0.97 + (Math.random() - 0.5) * 0.3;
    const fade = 4000;
    for (let i = 0; i < fade; i++) {
      const j = data.length - fade + i;
      data[j] = (data[j] * (fade - i) + data[i] * i) / fade;
    }
    wind.buffer = noise;
    wind.loop = true;
    wind.loopStart = fade / a.sampleRate;
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.8;
    gust.frequency.value = 0.17;
    deep.gain.value = 170;
    gust.connect(deep).connect(band.frequency);
    this.air = a.createGain();
    this.air.gain.value = 0;
    wind.connect(band).connect(this.air).connect(out);
    wind.start();
    gust.start();
    this.takes = {};
    for (const name of new Set(Object.values(FILES).flat()))
      fetch(`./sound/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => a.decodeAudioData(b))
        .then((b) => {
          this.takes[name] = b;
        })
        .catch(() => {
          /* this one stays silent */
        });
    document.addEventListener('visibilitychange', () => {
      if (this.on) document.hidden ? a.suspend() : a.resume();
    });
  }
  play(kind) {
    const names = FILES[kind],
      take = this.on && names && this.takes[names[this.turn++ % names.length]];
    if (!take) return;
    const s = this.audio.createBufferSource(),
      g = this.audio.createGain();
    s.buffer = take;
    s.playbackRate.value = SPEED[kind] ?? 1;
    g.gain.value = LOUD[kind];
    s.connect(g).connect(this.out);
    s.start();
  }
  /** Every picture: how much of each side still has light, or null when there is no grid to hear; and the strongest wind over India, in m/s. */
  grid(sides, storm = 0) {
    if (!this.on) return;
    this.air.gain.setTargetAtTime(Math.min(1, storm / 60) ** 2 * 0.24, this.audio.currentTime, 0.4);
    this.hum.forEach((h, k) => {
      let v = 0;
      if (sides) {
        for (const x of sides[k]) v += x;
        v /= sides[k].length;
      }
      h.gain.setTargetAtTime(0.06 * v * v, this.audio.currentTime, 0.12);
    });
  }
}
export const sound = new Sound();
