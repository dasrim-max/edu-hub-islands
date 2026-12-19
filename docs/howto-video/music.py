import numpy as np, wave
SR = 44100; BPM = 128; BEAT = 60 / BPM; DUR = 101.0
def note(f): return 440 * 2 ** ((f - 69) / 12)
N = {'C4':60,'D4':62,'E4':64,'F4':65,'G4':67,'A4':69,'B4':71,'C5':72,'D5':74,'E5':76,'F5':77,'G5':79,'A5':81,'C3':48,'F3':53,'G3':55,'A3':57,'E3':52,'D3':50}
out = np.zeros(int(SR * (DUR + 2)))
def add(t, freq, length, vol, kind):
    n = int(length * SR); tt = np.arange(n) / SR
    if kind == 'lead':   # 마림바·벨 느낌
        w = np.sin(2*np.pi*freq*tt) + 0.35*np.sin(2*np.pi*freq*2*tt) + 0.12*np.sin(2*np.pi*freq*4*tt)
        env = np.exp(-tt * 6) * np.minimum(1, tt * 200)
    elif kind == 'bass':
        w = np.sin(2*np.pi*freq*tt) + 0.25*np.sign(np.sin(2*np.pi*freq*tt)) * 0.3
        env = np.exp(-tt * 4) * np.minimum(1, tt * 150)
    elif kind == 'chord':
        w = np.sin(2*np.pi*freq*tt); env = np.exp(-tt * 3) * np.minimum(1, tt * 80)
    elif kind == 'kick':
        f = 120 * np.exp(-tt * 25) + 45; w = np.sin(2*np.pi*np.cumsum(f)/SR); env = np.exp(-tt * 12)
    elif kind == 'hat':
        w = np.random.uniform(-1, 1, n); w = np.diff(np.concatenate([[0], w])); env = np.exp(-tt * 60)
    elif kind == 'clap':
        w = np.random.uniform(-1, 1, n); env = np.exp(-tt * 25)
    i = int(t * SR); seg = w * env * vol
    m = min(n, len(out) - i)
    if m > 0: out[i:i+m] += seg[:m]
# 8마디 반복 (4/4), 코드 진행 C - G - Am - F
prog = [('C3',['C4','E4','G4']),('G3',['B4','D4','G4']),('A3',['A4','C4','E4']),('F3',['F4','A4','C5'])]
melA = ['E5','G5','E5','C5', 'D5','E5','G5',None, 'D5','B4','D5','G5', 'D5',None,'B4','G4',
        'C5','E5','A5','G5', 'E5','C5','E5',None, 'F5','E5','D5','C5', 'A4','C5','D5',None]
melB = ['G5','E5','G5','A5', 'G5','E5','C5',None, 'B4','D5','G5','D5', 'B4',None,'G4','B4',
        'A4','C5','E5','C5', 'A4','C5','E5','G5', 'F5','A5','G5','F5', 'E5','D5','C5',None]
bar = 4 * BEAT; t = 0.0; loop = 0
while t < DUR:
    mel = melA if loop % 2 == 0 else melB
    for b in range(4):
        root, ch = prog[b]; t0 = t + b * bar
        for k in range(4):   # 베이스 8분 리듬
            add(t0 + k * BEAT, note(N[root]), BEAT * 0.9, 0.22, 'bass')
            add(t0 + k * BEAT + BEAT/2, note(N[root]) * 2, BEAT * 0.4, 0.10, 'bass')
        for c in ch: add(t0, note(N[c]), bar, 0.06, 'chord'); add(t0 + 2*BEAT, note(N[c]), bar/2, 0.05, 'chord')
        for k in range(4):
            add(t0 + k * BEAT, 0, BEAT, 0.35, 'kick') if k in (0, 2) else add(t0 + k * BEAT, 0, BEAT*0.4, 0.10, 'clap')
            add(t0 + k * BEAT + BEAT/2, 0, BEAT*0.2, 0.05, 'hat'); add(t0 + k * BEAT, 0, BEAT*0.15, 0.03, 'hat')
        for k in range(8):
            m = mel[b*8 + k]
            if m: add(t0 + k * BEAT/2, note(N[m]), BEAT * 0.9, 0.16, 'lead')
    t += 4 * bar; loop += 1
out = out[:int(SR * DUR)]
fade = int(SR * 4); out[-fade:] *= np.linspace(1, 0, fade); out[:int(SR*0.5)] *= np.linspace(0, 1, int(SR*0.5))
out = out / np.max(np.abs(out)) * 0.8
with wave.open('bgm.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
print("ok")
