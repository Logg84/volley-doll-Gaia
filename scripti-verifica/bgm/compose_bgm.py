#!/usr/bin/env python3
"""
VolleyDolls BGM — "Pallavolo delle Bambole" tema principale.
Pipeline della skill light-game-bgm: MIDI espressivo -> render soundfont.
Tonalità C maggiore, 118 BPM, forma A A' B A'' (32 battute, 128 beat ≈ 65 s).
Strumenti GM: Music Box (lead), Vibraphone (contrasto/risposte), EP2 (comping),
Bass finger (33), Warm pad (89), batteria leggera su ch10.
"""
import sys
sys.path.insert(0, "/home/z/my-project/skills/@yzwu2017/light-game-bgm/scripts")
import mido
from mido import Message, MetaMessage, MidiFile, MidiTrack, bpm2tempo

BPM = 118
TPB = 480  # tick per battuta: 4/4 -> 1920
BEAT = TPB
BAR = BEAT * 4

rng_seed = 20261207
import random
rng = random.Random(rng_seed)

NOTE_TO_NUM = {}
_names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
for _oct in range(0, 9):
    for _i, _n in enumerate(_names):
        NOTE_TO_NUM[f"{_n}{_oct}"] = 12 * (_oct + 1) + _i

def n(name: str) -> int:
    return NOTE_TO_NUM[name]

class Voice:
    """Una voce = una traccia MIDI su un canale, con espressione umana."""
    def __init__(self, mid: MidiFile, channel: int, program: int, pan: int,
                 vol: int = 100, rev: int = 0, cho: int = 0):
        self.t = mido.MidiTrack()
        mid.tracks.append(self.t)
        self.ch = channel
        self.prog = program
        self.pan = pan
        self.vol = vol
        self.rev = rev
        self.cho = cho
        self.abs = 0
        self.last = 0
        self._header_done = False

    def _ensure_header(self):
        if self._header_done:
            return
        self.t.append(MetaMessage("track_name", name=f"ch{self.ch}", time=0))
        self.t.append(Message("program_change", channel=self.ch, program=self.prog, time=0))
        self.t.append(Message("control_change", channel=self.ch, control=7, value=self.vol, time=0))   # volume
        self.t.append(Message("control_change", channel=self.ch, control=10, value=self.pan, time=0))  # pan
        self.t.append(Message("control_change", channel=self.ch, control=91, value=self.rev, time=0))  # reverb OFF (post)
        self.t.append(Message("control_change", channel=self.ch, control=93, value=self.cho, time=0))  # chorus OFF
        self.t.append(Message("control_change", channel=self.ch, control=11, value=100, time=0))       # expression
        self._header_done = True

    def note(self, at_beat: float, name: str, dur_beats: float, vel: int = 90,
             gate: float = 0.92, hum: int = 6):
        """Nota singola: at/dur in beat, hum = tick di umanizzazione."""
        self._ensure_header()
        start = max(0, int(at_beat * BEAT) + rng.randint(-hum, hum))
        dur = max(60, int(dur_beats * BEAT * gate))
        v = max(20, min(127, vel + rng.randint(-7, 7)))
        off = start + dur
        self._events = getattr(self, "_events", [])
        self._events.append((start, "on", n(name), v))
        self._events.append((off, "off", n(name), 0))

    def drum(self, at_beat: float, key: str, vel: int = 90, hum: int = 3):
        """Percussione sul canale 9 (drum map GM)."""
        self._ensure_header()
        DRUMS = {"kick": 36, "snare": 38, "clap": 39, "hatC": 42, "hatO": 46,
                 "ride": 51, "rim": 37, "tamb": 54}
        start = max(0, int(at_beat * BEAT) + rng.randint(-hum, hum))
        v = max(20, min(127, vel + rng.randint(-6, 6)))
        self._events = getattr(self, "_events", [])
        self._events.append((start, "on", DRUMS[key], v))
        self._events.append((start + 60, "off", DRUMS[key], 0))

    def cc(self, at_beat: float, controller: int, value: int):
        self._ensure_header()
        at = int(at_beat * BEAT)
        self._events = getattr(self, "_events", [])
        self._events.append((at, "cc", controller, value))

    def swell(self, from_beat: float, beats: float, base: int = 70, amp: int = 25, steps: int = 8):
        """Crescendo/diminuendo CC11 su una finestra."""
        import math
        for i in range(steps + 1):
            t = i / steps
            v = base + amp * math.sin(t * math.pi)  # arco: sale e scende
            self.cc(from_beat + t * beats, 11, max(0, min(127, int(v))))

    def finish(self, end_beat: float):
        self._ensure_header()
        evs = sorted(getattr(self, "_events", []), key=lambda e: (e[0], 0 if e[1] == "on" else 1))
        prev = 0
        for e in evs:
            at, kind, a, b = e
            d = at - prev
            prev = at
            if kind == "on":
                m = Message("note_on", channel=self.ch, note=a, velocity=b, time=d)
            elif kind == "off":
                m = Message("note_off", channel=self.ch, note=a, velocity=0, time=d)
            else:
                m = Message("control_change", channel=self.ch, control=a, value=b, time=d)
            self.t.append(m)
        # chiusura traccia
        self.t.append(MetaMessage("end_of_track", time=max(0, int(end_beat * BEAT) - prev) + 10))


# ---------------- struttura ----------------
mid = MidiFile(type=1, ticks_per_beat=TPB)
meta = MidiTrack()
mid.tracks.append(meta)
meta.append(MetaMessage("track_name", name="VolleyDolls Theme", time=0))
meta.append(MetaMessage("set_tempo", tempo=bpm2tempo(BPM), time=0))
meta.append(MetaMessage("time_signature", numerator=4, denominator=4, time=0))
meta.append(MetaMessage("end_of_track", time=0))

# voci: canale, programma GM, pan, volume, reverb synth OFF (faremo in post)
lead  = Voice(mid, 0, 10, 72, vol=108)  # music box — lead
vibes = Voice(mid, 1, 11, 40, vol=88)   # vibrafono — risposte/contrasto
ep    = Voice(mid, 2, 5, 96, vol=72)    # electric piano 2 — comping
bass  = Voice(mid, 3, 33, 64, vol=92)   # basso elettrico finger
pad   = Voice(mid, 4, 89, 64, vol=54)   # warm pad — note tenute
drums = Voice(mid, 9, 0, 64, vol=96)    # batteria

TOTAL_BARS = 32
B = 4  # beat per battuta

# accordi per sezione: (root, tipo) -> note
CH = {
    "C":  ["C3", "E3", "G3"],
    "Am": ["A2", "C3", "E3"],
    "F":  ["F2", "A2", "C3"],
    "G":  ["G2", "B2", "D3"],
    "Em": ["E2", "G2", "B2"],
}
BASS_ROOT = {"C": "C2", "Am": "A1", "F": "F1", "G": "G1", "Em": "E1"}
BASS_FIFTH = {"C": "G2", "Am": "E2", "F": "C2", "G": "D2", "Em": "B1"}

# progressione A (battute 1-8): C Am F G / C Am F-G C
prog_A = ["C", "Am", "F", "G", "C", "Am", "F", "G"]
# A' (9-16) uguale
prog_A2 = ["C", "Am", "F", "G", "C", "Am", "F", "G"]
# B (17-24): F G Em Am / F G C G(turnaround)
prog_B = ["F", "G", "Em", "Am", "F", "G", "C", "G"]
# A'' (25-32)
prog_A3 = ["C", "Am", "F", "G", "C", "Am", "F", "G"]

def bar_prog(section_bar: int):
    if section_bar < 8: return prog_A[section_bar]
    if section_bar < 16: return prog_A2[section_bar - 8]
    if section_bar < 24: return prog_B[section_bar - 16]
    return prog_A3[section_bar - 24]

# ---------------- arrangiamento armonico ----------------
for bar in range(TOTAL_BARS):
    b0 = bar * B
    ch_name = bar_prog(bar)
    chord = CH[ch_name]
    section = "B" if 16 <= bar < 24 else "A"

    # --- basso: root-al-primo, quinta-al-terzo (walk simple) ---
    if section == "B":
        bass.note(b0 + 0.0, BASS_ROOT[ch_name], 2.0, vel=74, gate=0.95)
        bass.note(b0 + 2.0, BASS_ROOT[ch_name], 2.0, vel=68, gate=0.95)
    else:
        bass.note(b0 + 0.0, BASS_ROOT[ch_name], 1.4, vel=86, gate=0.9)
        bass.note(b0 + 2.0, BASS_FIFTH[ch_name], 1.4, vel=78, gate=0.9)
        # pickup ottavo sul 4 quando torna la tonica
        if ch_name == "C":
            bass.note(b0 + 3.5, "C3", 0.5, vel=70, gate=0.9)

    # --- EP comping: stab sincopati 1, 2.5, 4 ---
    if section == "B":
        ep.note(b0 + 1.0, chord[1], 1.0, vel=58, gate=0.6)
        ep.note(b0 + 3.0, chord[1], 1.0, vel=54, gate=0.6)
    else:
        ep.note(b0 + 0.5, chord[0], 0.9, vel=64, gate=0.55)
        ep.note(b0 + 1.0, chord[2], 0.9, vel=58, gate=0.55)
        ep.note(b0 + 2.5, chord[1], 0.9, vel=60, gate=0.55)
        ep.note(b0 + 3.5, chord[2], 0.9, vel=54, gate=0.55)

    # --- pad: note tenute comuni (legato via gate alto, una per battuta) ---
    pad.note(b0 + 0.0, chord[2], float(B), vel=44, gate=0.995, hum=20)

    # --- batteria ---
    if section == "A":
        drums.drum(b0 + 0.0, "kick", 96)
        drums.drum(b0 + 2.0, "kick", 84)
        drums.drum(b0 + 1.0, "clap", 62)
        drums.drum(b0 + 3.0, "clap", 68)
        for e in range(B * 2):
            drums.drum(b0 + e * 0.5, "hatC", 40 if e % 2 else 52)
    else:  # B: più rada e soffice
        drums.drum(b0 + 0.0, "kick", 74)
        drums.drum(b0 + 2.5, "rim", 56)
        for e in range(B):
            drums.drum(b0 + e * 1.0 + 0.5, "hatC", 34)

# swell del pad su tutta la sezione B
pad.swell(16 * B, 8 * B, base=58, amp=30, steps=10)

# ---------------- melodia lead (music box) ----------------
# A (battute 1-8): allegra e saltellante
mel_A = [
    # (beat_assoluto_in_battuta, nota, durata)
    (0.0, "G4", 0.5), (0.5, "C5", 0.5), (1.0, "E5", 0.5), (1.5, "G5", 0.5),
    (2.0, "E5", 1.0), (3.0, "C5", 0.75), (3.75, "D5", 0.25),
    (4.0 + 0.0, "E5", 0.5), (4.5, "A5", 0.5), (5.0, "G5", 1.0), (6.0, "E5", 0.5), (6.5, "C5", 0.5), (7.0, "D5", 1.0),
    (8.0, "F5", 0.5), (8.5, "A5", 0.5), (9.0, "C6", 1.0), (10.0, "A5", 0.5), (10.5, "F5", 0.5), (11.0, "G5", 1.0),
    (12.0, "B5", 0.5), (12.5, "D6", 0.5), (13.0, "B5", 0.5), (13.5, "G5", 0.5), (14.0, "A5", 0.5), (14.5, "B5", 0.5), (15.0, "D6", 1.0),
    (16.0, "C6", 1.5), (17.5, "G5", 0.5), (18.0, "E5", 0.5), (18.5, "G5", 0.5), (19.0, "C6", 1.0),
    (20.0, "A5", 1.5), (21.5, "C6", 0.5), (22.0, "B5", 0.5), (22.5, "A5", 0.5), (23.0, "G5", 1.0),
    (24.0, "F5", 0.5), (24.5, "G5", 0.5), (25.0, "A5", 0.5), (25.5, "B5", 0.5), (26.0, "C6", 1.0), (27.0, "D6", 0.5), (27.5, "E6", 0.5),
    (28.0, "D6", 0.5), (28.5, "B5", 0.5), (29.0, "G5", 1.0), (30.0, "D5", 0.5), (30.5, "E5", 0.5), (31.0, "D5", 0.5), (31.5, "B4", 0.5),
]
# A' (battute 9-16): variazione — abbellimenti in sedicesimi sugli stessi contorni
mel_A2 = [
    (32.0, "G4", 0.25), (32.25, "A4", 0.25), (32.5, "C5", 0.5), (33.0, "E5", 0.5), (33.5, "G5", 0.5), (34.0, "E5", 1.0), (35.0, "C5", 0.5), (35.5, "E5", 0.5),
    (36.0, "A5", 0.5), (36.5, "G5", 0.5), (37.0, "E5", 1.0), (38.0, "A4", 0.5), (38.5, "B4", 0.5), (39.0, "D5", 1.0),
    (40.0, "F5", 0.5), (40.5, "A5", 0.5), (41.0, "C6", 0.5), (41.5, "A5", 0.5), (42.0, "F5", 0.5), (42.5, "A5", 0.5), (43.0, "G5", 1.0),
    (44.0, "B5", 0.5), (44.5, "D6", 0.5), (45.0, "G6", 1.0), (46.0, "D6", 0.5), (46.5, "B5", 0.5), (47.0, "G5", 1.0),
    (48.0, "E6", 1.0), (49.0, "C6", 0.5), (49.5, "G5", 0.5), (50.0, "E5", 0.5), (50.5, "G5", 0.5), (51.0, "C6", 1.0),
    (52.0, "A5", 0.5), (52.5, "E5", 0.5), (53.0, "C5", 0.5), (53.5, "E5", 0.5), (54.0, "A5", 1.0), (55.0, "G5", 0.5), (55.5, "E5", 0.5),
    (56.0, "F5", 0.5), (56.5, "A5", 0.5), (57.0, "C6", 0.5), (57.5, "D6", 0.5), (58.0, "E6", 1.5),
    (59.5, "D6", 0.25), (59.75, "B5", 0.25), (60.0, "G5", 0.5), (60.5, "D5", 0.5), (61.0, "G5", 0.5), (61.5, "B5", 0.5), (62.0, "D6", 2.0),
]
# A'' (battute 25-32): come A ma finale tenuto
mel_A3 = [
    (96.0, "G4", 0.5), (96.5, "C5", 0.5), (97.0, "E5", 0.5), (97.5, "G5", 0.5),
    (98.0, "E5", 1.0), (99.0, "C5", 0.75), (99.75, "D5", 0.25),
    (100.0, "E5", 0.5), (100.5, "A5", 0.5), (101.0, "G5", 1.0), (102.0, "E5", 0.5), (102.5, "C5", 0.5), (103.0, "D5", 1.0),
    (104.0, "F5", 0.5), (104.5, "A5", 0.5), (105.0, "C6", 1.0), (106.0, "A5", 0.5), (106.5, "F5", 0.5), (107.0, "G5", 1.0),
    (108.0, "B5", 0.5), (108.5, "D6", 0.5), (109.0, "B5", 0.5), (109.5, "G5", 0.5), (110.0, "A5", 0.5), (110.5, "B5", 0.5), (111.0, "D6", 1.0),
    (112.0, "C6", 1.5), (113.5, "G5", 0.5), (114.0, "E5", 0.5), (114.5, "G5", 0.5), (115.0, "C6", 1.0),
    (116.0, "A5", 1.5), (117.5, "C6", 0.5), (118.0, "B5", 0.5), (118.5, "A5", 0.5), (119.0, "G5", 1.0),
    (120.0, "F5", 0.5), (120.5, "G5", 0.5), (121.0, "A5", 0.5), (121.5, "B5", 0.5), (122.0, "C6", 1.0), (123.0, "D6", 0.5), (123.5, "E6", 0.5),
    (124.0, "G6", 1.0), (125.0, "E6", 1.0), (126.0, "C6", 2.0),
]

for section_mel in (mel_A, mel_A2, mel_A3):
    for (beat, name, dur) in section_mel:
        lead.note(beat, name, dur, vel=92, gate=0.88, hum=7)

# ---------------- vibrafono: risposte in A, lead in B ----------------
# risposte a fine frase nelle sezioni A
for resp_beat, resp_notes in [
    (7.0, [("D5", 0.5), ("G5", 0.5)]),
    (15.0, [("D6", 0.5), ("G5", 0.5)]),
    (31.0, [("B4", 0.5), ("G4", 1.0)]),
    (47.0, [("D5", 0.5), ("G5", 0.5)]),
    (63.0, [("D6", 1.0), ("B5", 1.0), ("G5", 1.5)]),
]:
    t = resp_beat
    for (name, dur) in resp_notes:
        vibes.note(t, name, dur, vel=64, gate=0.9, hum=10)
        t += dur

# lead nella sezione B: melodia di contrasto (più lirica)
mel_B = [
    (64.0, "A5", 1.5), (65.5, "G5", 0.5), (66.0, "F5", 2.0),
    (68.0, "B5", 1.5), (69.5, "A5", 0.5), (70.0, "G5", 2.0),
    (72.0, "G5", 1.0), (73.0, "B5", 1.0), (74.0, "E5", 2.0),
    (76.0, "C5", 1.5), (77.5, "E5", 0.5), (78.0, "A5", 2.0),
    (80.0, "F5", 0.5), (80.5, "A5", 0.5), (81.0, "C6", 1.0), (82.0, "A5", 1.0), (83.0, "F5", 1.0),
    (84.0, "G5", 0.5), (84.5, "B5", 0.5), (85.0, "D6", 1.0), (86.0, "B5", 1.0), (87.0, "G5", 1.0),
    (88.0, "E6", 1.5), (89.5, "D6", 0.5), (90.0, "C6", 2.0),
    (92.0, "D6", 1.0), (93.0, "B5", 1.0), (94.0, "G5", 1.5), (95.5, "B5", 0.5),
]
for (beat, name, dur) in mel_B:
    vibes.note(beat, name, dur, vel=76, gate=0.95, hum=8)

# ---------------- chiusura ----------------
END_BEAT = TOTAL_BARS * B  # 128 beat
lead.finish(END_BEAT)
vibes.finish(END_BEAT)
ep.finish(END_BEAT)
bass.finish(END_BEAT)
pad.finish(END_BEAT)
drums.finish(END_BEAT)

out = "/home/z/my-project/scripts/bgm/volleydolls_theme.mid"
mid.save(out)
print(f"MIDI salvato: {out}")
print(f"Durata: {END_BEAT} beat @ {BPM} BPM = {END_BEAT * 60 / BPM:.1f} s")
print(f"Tracce: {len(mid.tracks)}")
