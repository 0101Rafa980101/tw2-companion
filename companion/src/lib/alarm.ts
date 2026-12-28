/** Alarme de nobres: três toques, repetidos até alguém responder ou passarem dez minutos. Devolve a função que o cala. */
export function ring(): () => void {
  let context: AudioContext;
  try { context = new AudioContext(); } catch { return () => undefined; }
  const chime = () => {
    void context.resume();
    [660, 880, 1175].forEach((frequency, i) => {
      const start = context.currentTime + 0.05 + i * 0.22, tone = context.createOscillator(), volume = context.createGain();
      tone.type = "triangle"; tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.5, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      tone.connect(volume).connect(context.destination);
      tone.start(start); tone.stop(start + 0.5);
    });
  };
  chime();
  const repeat = setInterval(chime, 2500), limit = setTimeout(stop, 600_000);
  function stop() { clearInterval(repeat); clearTimeout(limit); if (context.state !== "closed") void context.close(); }
  return stop;
}
