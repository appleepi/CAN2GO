/**
 * The new-order chime (§5.5): two short tones made with the Web Audio API, so
 * there is no audio file. Browsers only allow sound after the user has tapped
 * something, so the AudioContext is created (or resumed) by the switch's tap
 * (unlock), and only then can play() be heard. Fails silently where there is
 * no Web Audio.
 */

type AudioContextClass = typeof AudioContext;

export type Chime = { unlock: () => void; play: () => void; close: () => void };

export function createChime(): Chime {
  let ctx: AudioContext | null = null;

  function context(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext) as
      | AudioContextClass
      | undefined;
    if (!Ctor) return null;
    ctx = new Ctor();
    return ctx;
  }

  function tone(audio: AudioContext, frequency: number, start: number, length: number) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    // a soft attack and release, so it doesn't click
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }

  function play() {
    try {
      const audio = context();
      if (!audio || audio.state !== "running") return;
      const t = audio.currentTime + 0.01;
      tone(audio, 880, t, 0.16);
      tone(audio, 1320, t + 0.18, 0.22);
    } catch {
      // no sound, the tab title and the highlight still show the new order
    }
  }

  return {
    unlock() {
      try {
        const audio = context();
        if (!audio) return;
        void audio.resume().then(play);
      } catch {
        // ignore
      }
    },
    play,
    close() {
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}
