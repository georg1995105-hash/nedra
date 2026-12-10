export function createAudio() {
  let context;
  let output;
  let motor;
  let motorGain;
  let active = false;
  let enabled = true;
  let motorState = 0;

  function unlock() {
    try {
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = Number(active && enabled);
        output.connect(context.destination);
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 350;
        motorGain = context.createGain();
        motorGain.gain.value = 0;
        motor = context.createOscillator();
        motor.type = 'sawtooth';
        motor.frequency.value = 55;
        motor.connect(filter).connect(motorGain).connect(output);
        motor.start();
      }
      if (active && enabled) void context.resume().catch(() => {});
    } catch {
      // The game also works when Web Audio is unavailable.
    }
  }

  function sync() {
    if (!context) return;
    const time = context.currentTime;
    output.gain.cancelScheduledValues(time);
    output.gain.setValueAtTime(Number(active && enabled), time);
    if (!active || !enabled) {
      motorState = 0;
      motorGain.gain.cancelScheduledValues(time);
      motorGain.gain.setValueAtTime(0, time);
      void context.suspend().catch(() => {});
    } else {
      void context.resume().catch(() => {});
    }
  }

  function engine(drilling, moving) {
    if (!context || !active || !enabled) return;
    const state = drilling ? 2 : moving ? 1 : 0;
    if (motorState === state) return;
    motorState = state;
    motor.frequency.setTargetAtTime(drilling ? 73 : 49, context.currentTime, .065);
    motorGain.gain.setTargetAtTime(drilling ? .027 : moving ? .013 : 0, context.currentTime, .035);
  }

  function tone(frequency, delay, duration, volume, type = 'triangle') {
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(volume,start+.013);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(gain).connect(output);
    osc.start(start);
    osc.stop(start+duration+.01);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  function cue(event) {
    if (!context || !active || !enabled || context.state !== 'running') return;
    switch (event) {
      case 'mine': tone(554,0,.15,.086); tone(831,.065,.17,.066); break;
      case 'dig': tone(88,0,.075,.056,'triangle'); break;
      case 'water': tone(160,0,.18,.028,'sine'); tone(95,.08,.24,.023,'sine'); break;
      case 'scan': tone(350,0,.19,.043,'sine'); tone(700,.08,.28,.036,'sine'); break;
      case 'blocked': tone(147,0,.17,.047); break;
      case 'sale': case 'upgrade': case 'achievement':
        for (const [index,note] of [392,494,659].entries()) tone(note,index*.068,.24,.055);
        break;
      case 'surface': tone(349,0,.26,.045); tone(523,.11,.21,.048); break;
    }
  }

  return { unlock, engine, cue, enable(value) { enabled = value; sync(); }, setActive(value) {
    if (active === value) return;
    active = value;
    sync();
  } };
}
