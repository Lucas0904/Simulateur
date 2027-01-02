#!/usr/bin/env python3
"""Prépare les sons du simulateur à partir des modèles libres de FlightGear.

  python3 tools/sons.py <a320-family> <dr400-dauphin> <PC-12> <fgdata> assets/sons
  python3 tools/sons.py - - - <fgdata> assets/sons     (refait seulement les sons tirés de fgdata)
  EC130=<ec130/Sounds> python3 tools/sons.py - - - - assets/sons     (refait seulement les sons de l'hélicoptère)

Chaque boucle est refermée par un fondu, puis entourée d'un peu de la même boucle :
le décalage ajouté par le MP3 ne s'entend donc jamais. sons.json donne le début et la
durée de chaque boucle. Les sons joués une fois n'y figurent qu'avec leur durée.
"""
import json, os, subprocess, sys
import numpy as np

A, D, P, F, OUT = sys.argv[1:6]
C, X = A + '/Sounds/SASA/CFM56B/cockpit/cfm-', A + '/Sounds/SASA/CFM56B/external/cfm-'
S, K, G = A + '/Sounds/SASA/', A + '/Sounds/Cockpit/', A + '/Sounds/GPWS/'
R, PAD = 32000, .12

LOOPS = {  # nom : (fichier, durée maximale)
    'c-idle': (C + 'idle.wav', 5), 'c-idle2': (C + 'idle2.wav', 5), 'c-spool': (C + 'lowspool.wav', 5), 'c-hum': (C + 'hum.wav', 5),
    'c-comb': (C + 'comb.wav', 5), 'c-comb2': (C + 'comb-full.wav', 6), 'c-rev': (C + 'reverse.wav', 5),
    'x-idle': (X + 'idleClose.wav', 5), 'x-idler': (X + 'idleRear.wav', 5), 'x-spool': (X + 'spoolClose.wav', 6), 'x-low': (X + 'lowspool.wav', 5),
    'x-rumble': (X + 'rumble.wav', 6), 'x-dist': (X + 'rumbleDist.wav', 6), 'x-rev': (X + 'reverse.wav', 5),
    'vent': (S + 'wind_cockpit.wav', 3), 'air': (S + 'A320_aircond.wav', 4), 'roule': (S + 'Cockpit_Roll.wav', 4), 'roulex': (S + 'Roll.wav', 5),
    'train': (S + 'A320_gear.wav', 6), 'volets': (S + 'A320_flapmotor.wav', 4), 'pluie': (A + '/Sounds/Effects/rain-windshield.wav', 5),
    'crc': (K + 'crc.wav', 3), 
    'dr-int': (D + '/Sounds/engine-internal.wav', 6), 'dr-ext': (D + '/Sounds/engine.wav', 6), 'dr-helice': (D + '/Sounds/prop.wav', 5),
    'dr-vent': (D + '/Sounds/wind.wav', 5), 'dr-decro': (D + '/Sounds/stall.wav', 3), 'dr-volets': (D + '/Sounds/flaps.wav', 2),
    'pt6': (P + '/Sounds/running.wav', 5), 'pt6-train': (P + '/Sounds/gear.wav', 4), 'pt6-volets': (P + '/Sounds/flaps.wav', 2),
    'dr-lance': ('fg:Sounds/cranking.wav', 3),
}
ONCE = {
    'toucher': S + 'Touch-Main.wav', 'levier': S + 'A320_flaplever.wav', 'clic': K + 'button3.wav',
    'criquet': K + 'cricket.wav', 'ap-off': K + 'cavalry-charge-once.wav', 'stall': K + 'stall_voice.wav',
    'dr-arret': D + '/Sounds/shutdown.wav', 'tirette': D + '/Sounds/tirette.wav',
    'pneu': 'fg:Sounds/squeal2.wav', 'verrou': 'fg:Sounds/gear-lck.wav',
    **{f'v-{n}': f'{G}{n}.wav' for n in (2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5)},
    'v-retard': G + 'retard.wav', 'v-sink': G + 'sink-rate.wav', 'v-pull': G + 'pull-up.wav', 'v-gear': G + 'too-low-gear.wav', 'v-flaps': G + 'too-low-flaps.wav',
    'v-bank': 'fg:Sounds/mk-viii/bank-angle.wav',
    'v-plan': 'fg:Sounds/mk-viii/glideslope.wav', 'v-dont': 'fg:Sounds/mk-viii/dont-sink.wav', 'v-terrain': 'fg:Sounds/mk-viii/terrain.wav', 'v-trop': 'fg:Sounds/mk-viii/too-low-terrain.wav',
    'v-cent': 'fg:Sounds/mk-viii/100-above.wav', 'v-mini': 'fg:Sounds/mk-viii/minimums.wav', 'v-trafic': 'fg:Sounds/tcas/female/traffic.wav',
}

H = os.environ.get('EC130')  # dossier ec130/Sounds du modèle FlightGear (GPL-2) : ne refait que les sons de l'hélicoptère
HELICO = {'he-int': ('ec_rotor_in', 5.4), 'he-ext': ('ec_rotor_out', 5.8), 'he-fen': ('fenestron_ec135', .88), 'he-ral': ('idle_ec135_out', 5), 'he-tur': ('flight_ec135_out', 6), 'he-lance': ('starter_loop', 2.6), 'he-slap': ('blade_vortex', 2.8)}
if H: LOOPS, ONCE = {k: (f'{H}/{f}.wav', d) for k, (f, d) in HELICO.items()}, {}


def read(path):
    if path.startswith('fg:') and not os.path.exists(f'{F}/{path[3:]}'): data = subprocess.run(['git', '-C', F, 'show', 'HEAD:' + path[3:]], capture_output=True, check=True).stdout
    else: data = open(f'{F}/{path[3:]}' if path.startswith('fg:') else path, 'rb').read()
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], input=data, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def write(name, x, rate):
    x = np.clip(x, -.98, .98).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', f'{OUT}/{name}.mp3'], input=x.tobytes(), check=True)


def cale(x, longest):  # coupe la boucle après un nombre entier de coups de pale, pour que le battement reste régulier
    m = min(len(x), int(longest * R)); n = min(int(.35 * R), m // 4); a = x[:n]; L = range(int(m * .72), m - n, 8); e = np.sqrt((a * a).sum()) + 1e-9
    k = max(L, key=lambda i: float((a * x[i:i + n]).sum()) / (e * (np.sqrt((x[i:i + n] ** 2).sum()) + 1e-9))); t = np.linspace(0, 1, n, dtype=np.float32); y = x[:k].copy(); y[:n] = a * t + x[k:k + n] * (1 - t); return y


def loop(x, longest):
    if H: return cale(x, longest)
    keep = min(len(x), int(longest * R)); start = (len(x) - keep) // 2; x = x[start:start + keep]
    n = min(int(.35 * R), keep // 4); t = np.linspace(0, np.pi / 2, n, dtype=np.float32); y = x[:keep - n].copy()
    y[:n] = x[:n] * np.sin(t) + x[keep - n:] * np.cos(t)
    return y


os.makedirs(OUT, exist_ok=True); meta = {}
if H: meta = json.load(open(f'{OUT}/sons.json'))
elif A == '-':
    meta = json.load(open(f'{OUT}/sons.json')); LOOPS = {k: v for k, v in LOOPS.items() if v[0].startswith('fg:')}; ONCE = {k: v for k, v in ONCE.items() if v.startswith('fg:')}
for name, (path, longest) in LOOPS.items():
    y = loop(read(path), longest); p = int(PAD * R); reps = np.concatenate([y[-p:], y, y[:p]]) if len(y) > p else np.tile(y, 3)
    write(name, reps, '72k'); meta[name] = [PAD, round(len(y) / R, 5)]
for name, path in ONCE.items():
    x = read(path)[:R * 8]; loud = np.nonzero(np.abs(x) > .01)[0]; x = x[max(0, loud[0] - 200):loud[-1] + 800] if len(loud) else x
    write(name, x, '56k'); meta[name] = round(len(x) / R, 3)
json.dump(meta, open(f'{OUT}/sons.json', 'w'), separators=(',', ':'))
print(len(meta), 'sons,', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'Ko')
