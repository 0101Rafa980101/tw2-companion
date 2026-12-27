let audio: AudioContext | null = null;

function tones(list: { at: number; hz: number; length: number }[]) {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (const t of list) {
      const start = audio.currentTime + t.at;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = t.hz;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + t.length);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + t.length + 0.02);
    }
  } catch { /* sem dispositivo de som */ }
}

/** Dois toques curtos; três e mais agudos quando é urgente. */
export const beep = (urgent: boolean) => tones(Array.from({ length: urgent ? 3 : 2 }, (_, i) => ({ at: i * 0.22, hz: urgent ? 920 : 620, length: 0.18 })));
/** Contagem final do modo de envio. */
export const tick = (go: boolean) => tones([{ at: 0, hz: go ? 1320 : 760, length: go ? 0.5 : 0.09 }]);
