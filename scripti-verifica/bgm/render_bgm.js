// Render offline: MIDI -> WAV dry con spessasynth_core + GeneralUser GS
// Pattern dalla documentazione: seq.processTick() + synth.process() per quantum.
const fs = require("fs");
const path = require("path");
const {
  SpessaSynthProcessor,
  SoundBankLoader,
  BasicMIDI,
  SpessaSynthSequencer,
  audioToWav,
} = require("spessasynth_core");

const SR = 44100;
const HERE = __dirname;
const SF2 = path.join(HERE, "node_modules/generaluser/GeneralUser.sf2");
const MIDI = path.join(HERE, "volleydolls_theme.mid");
const OUT = path.join(HERE, "theme_dry.wav");
const TAIL = 3.5; // secondi di coda per il tail-wrap del loop

function toAB(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function main() {
  console.log("Carico soundfont GeneralUser GS...");
  const sf2buf = fs.readFileSync(SF2);
  const bank = SoundBankLoader.fromArrayBuffer(toAB(sf2buf));
  console.log(`Soundfont: ${bank.presets.length} preset`);

  console.log("Inizializzo sintetizzatore...");
  const synth = new SpessaSynthProcessor(SR);
  synth.soundBankManager.addSoundBank(bank, "gu");

  console.log("Carico MIDI...");
  const midibuf = fs.readFileSync(MIDI);
  const midi = BasicMIDI.fromArrayBuffer(toAB(midibuf));
  console.log(`MIDI: ${midi.duration.toFixed(1)} s, ${midi.tracks.length} tracce`);

  const seq = new SpessaSynthSequencer(synth);
  seq.loadNewSongList([midi]);
  seq.play();

  const total = Math.ceil((midi.duration + TAIL) * SR);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const CHUNK = 128; // = maxBufferSize di default; quantum fine = timing preciso

  console.log(`Rendering ${total} campioni (${(total / SR).toFixed(1)} s)...`);
  const t0 = Date.now();
  let filled = 0;
  while (filled < total) {
    seq.processTick();
    const n = Math.min(CHUNK, total - filled);
    synth.process(left, right, filled, n);
    filled += n;
  }
  console.log(`Render completato in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  // normalizzazione soft (-1 dBFS di margine)
  let peak = 0;
  for (let i = 0; i < total; i++) {
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const gain = peak > 0 ? Math.min(2, 0.89 / peak) : 1;
  if (gain !== 1) {
    for (let i = 0; i < total; i++) {
      left[i] *= gain;
      right[i] *= gain;
    }
    console.log(`Normalizzato: picco ${(20 * Math.log10(peak)).toFixed(1)} dBFS -> gain ${gain.toFixed(2)}`);
  }

  const wav = audioToWav([left, right], SR);
  fs.writeFileSync(OUT, Buffer.from(wav));
  console.log(`Salvato: ${OUT} (${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
