// Sound, synthesized live with WebAudio — no audio files, no network. The thrust hum is a
// low oscillator whose gain follows the engine; the other sounds are short envelopes. Every
// call is guarded, so a browser without audio (or a headless screenshot run) simply stays
// silent instead of throwing.

export function createAudio() {
  let context = null;
  let master = null;
  let thrustOsc = null;
  let thrustGain = null;
  let thrustFilter = null;

  /** Build the audio graph on the first user gesture; silent until then. */
  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = 0.32;
      master.connect(context.destination);
      thrustOsc = context.createOscillator();
      thrustOsc.type = 'sawtooth';
      thrustOsc.frequency.value = 52;
      thrustFilter = context.createBiquadFilter();
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.value = 320;
      thrustGain = context.createGain();
      thrustGain.gain.value = 0;
      thrustOsc.connect(thrustFilter);
      thrustFilter.connect(thrustGain);
      thrustGain.connect(master);
      thrustOsc.start();
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  /** Follow the engine: on while thrusting, off otherwise. */
  function setThrust(on) {
    if (!context || !thrustGain) return;
    try {
      const target = on ? 0.11 : 0;
      thrustGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      thrustOsc.frequency.setTargetAtTime(on ? 64 : 52, context.currentTime, 0.1);
    } catch {
      // A graph that went away mid-frame is not worth crashing the game over.
    }
  }

  function blip(frequency, duration, type, volume) {
    if (!context || !master) return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume || 0.2, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(context.currentTime + duration + 0.02);
    } catch {
      // See setThrust.
    }
  }

  /** The scan's short ping. */
  function scanBlip() {
    blip(880, 0.18, 'sine', 0.18);
  }

  /** Two notes that land when a discovery is made. */
  function discoveryChime() {
    blip(660, 0.22, 'sine', 0.2);
    if (!context) return;
    try {
      window.setTimeout(() => blip(990, 0.3, 'sine', 0.2), 110);
    } catch {
      // Timers are best effort here.
    }
  }

  /** A dull thud for a hull hit. */
  function hitThud() {
    blip(90, 0.25, 'square', 0.25);
  }

  /** A soft click for docking and beacon pickup. */
  function dockClick() {
    blip(520, 0.12, 'triangle', 0.2);
  }

  return { ensure, setThrust, scanBlip, discoveryChime, hitThud, dockClick };
}
