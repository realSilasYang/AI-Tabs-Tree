"""Pure tactile UI Foley & acoustic interaction sound engine (ZERO background music, 45.0s)."""
import wave
import numpy as np

SAMPLE_RATE = 48000

# Frame-accurate (time_sec, kind, stereo_pan [-1.0..+1.0]) synchronized 1:1 with 45.0s scene.js
AUDIO_CUES = [
    # Beat 00: Opening Brand Bookend (Official Logo + AI 标签树) -> Window rise
    (0.06, "bookendOpen", 0.0),
    (1.18, "windowRise", 0.0),

    # Beat 01: Caption (1.85s) -> Hover link -> Click (2.60s) -> 4th-level child tab unfurl + camera push
    (2.42, "hoverDetent", 0.04),
    (2.60, "trackpadClick", 0.04),
    (2.64, "branchOpen", -0.26),
    (2.72, "cameraPush", -0.14),

    # Beat 02: Caption (4.55s) -> Hover twisty -> Click (5.30s) -> Accordion fold + badge "6" snap
    (5.12, "hoverDetent", -0.34),
    (5.30, "trackpadClick", -0.34),
    (5.33, "branchCollapse", -0.30),

    # Beat 03: Caption (7.20s) -> Camera reframe + outer-edge summon pneumatic drawer slide (7.98s)
    (7.24, "cameraPull", -0.18),
    (7.96, "drawerSlideOpen", -0.34),

    # Beat 04: Caption (9.85s) -> Hover branch -> 4-level frosted preview bloom (10.62s) -> Studio frame
    (10.45, "hoverDetent", -0.28),
    (10.62, "previewCardBloom", -0.12),
    (10.68, "cameraPull", 0.0),
    (11.48, "hoverDetent", -0.08),

    # Beat 05: Caption (12.85s) -> Glide back to page -> Auto-hide drawer (13.60s)
    (13.58, "drawerSlideClose", -0.24),

    # Beat 06: Caption (14.85s) -> Summon (15.52s) -> Lock latch (16.12s) -> Timestamped view shuffle (16.85s)
    (14.92, "cameraPush", -0.18),
    (15.50, "drawerSlideOpen", -0.34),
    (15.96, "hoverDetent", -0.24),
    (16.12, "lockEngage", -0.24),
    (16.70, "hoverDetent", -0.26),
    (16.85, "trackpadClick", -0.26),
    (16.88, "viewShuffle", -0.24),

    # Beat 07: Caption (18.45s) -> Click "排列" (19.20s) -> Confirm "保留标签树结构" domino cascade (20.42s)
    (19.04, "hoverDetent", -0.24),
    (19.20, "trackpadClick", -0.24),
    (19.23, "sheetOpen", -0.22),
    (20.24, "hoverDetent", -0.25),
    (20.42, "trackpadClick", -0.25),
    (20.46, "sortDomino", -0.18),

    # Beat 08: Caption (21.85s) -> Return to tree (22.50s) & Expand All fan-out (23.20s)
    (22.50, "trackpadClick", -0.26),
    (22.53, "treeReturn", -0.24),
    (23.06, "hoverDetent", -0.25),
    (23.20, "trackpadClick", -0.25),
    (23.24, "expandFanOut", -0.24),

    # Beat 09: Caption (24.45s) -> Click AI Organize (25.22s) -> Pulses -> 3-branch bloom (26.65s)
    (25.06, "hoverDetent", -0.26),
    (25.22, "trackpadClick", -0.26),
    (25.25, "aiTrigger", -0.20),
    (25.64, "aiPulse1", -0.12),
    (26.02, "aiPulse2", -0.02),
    (26.08, "cameraPull", 0.0),
    (26.36, "aiPulse3", 0.06),
    (26.65, "aiOrganizeBloom", 0.0),

    # Beat 10: Caption (28.15s) -> Unlock latch (28.68s) -> Drawer close -> Inspect Virtual Branch Card (29.15s)
    (28.68, "lockRelease", -0.24),
    (29.08, "drawerSlideClose", -0.22),
    (29.16, "cardInspect", 0.06),

    # Beat 11: Caption (31.10s) -> Drag lift (31.88s) -> Red boundary warn (32.22s) -> Reject & toast (32.85s)
    (31.16, "cameraPush", -0.20),
    (31.72, "hoverDetent", -0.32),
    (31.88, "dragLift", -0.32),
    (31.95, "dragSlide", -0.30),
    (32.22, "dragBoundaryWarn", -0.28),
    (32.80, "cameraPull", 0.0),
    (32.85, "dragRejectSnap", -0.22),
    (32.91, "toastSlideIn", 0.34),

    # Beat 12: Caption (34.80s) -> Summon navigator (35.48s) -> Click "标签树" Settings (36.15s)
    (34.86, "cameraPush", -0.16),
    (35.46, "drawerSlideOpen", -0.32),
    (35.98, "hoverDetent", -0.32),
    (36.15, "trackpadClick", -0.32),
    (36.19, "settingsSheet", -0.04),

    # Beat 13: Caption (37.35s) -> Click "历史与排序" (38.05s) -> Focus "混合排列（默认）" (38.90s)
    (37.90, "hoverDetent", -0.12),
    (38.05, "trackpadClick", -0.12),
    (38.09, "navTabTap", -0.02),
    (38.18, "cameraPush", 0.10),
    (38.75, "hoverDetent", 0.22),
    (38.90, "controlFocus", 0.22),

    # Beat 14: Caption (39.95s) -> Click "AI 智能整理" (40.65s)
    (40.48, "hoverDetent", -0.04),
    (40.65, "trackpadClick", -0.04),
    (40.69, "navTabTap", 0.06),

    # Beat 15: Caption (41.95s) -> Click 42-language switcher (42.60s) -> Cascade ticks
    (42.44, "hoverDetent", 0.34),
    (42.60, "trackpadClick", 0.34),
    (42.64, "menuCascade", 0.32),
    (42.90, "menuTick1", 0.30),
    (43.02, "menuTick2", 0.30),
    (43.14, "menuTick3", 0.30),

    # Beat 16: Symmetric Closing Brand Bookend (Window recedes -> Logo + AI 标签树 resolves)
    (43.58, "bookendClose", 0.0),
]


def _midi_to_hz(midi_note):
    return 440.0 * (2.0 ** ((midi_note - 69.0) / 12.0))


def _pan_gains(pan):
    angle = (np.clip(pan, -1.0, 1.0) + 1.0) * (np.pi / 4.0)
    return float(np.cos(angle)), float(np.sin(angle))


def _mix_stereo(buf, mono, start_sec, pan=0.0, gain=1.0):
    if gain <= 0.0 or len(mono) == 0:
        return
    idx = int(round(start_sec * SAMPLE_RATE))
    if idx >= buf.shape[0]:
        return
    if idx < 0:
        mono = mono[-idx:]
        idx = 0
    end = min(buf.shape[0], idx + len(mono))
    seg = mono[: end - idx]
    gl, gr = _pan_gains(pan)
    buf[idx:end, 0] += seg * (gain * gl)
    buf[idx:end, 1] += seg * (gain * gr)


def _one_pole_lowpass(signal, cutoff_hz):
    rc = 1.0 / (2.0 * np.pi * max(20.0, cutoff_hz))
    dt = 1.0 / SAMPLE_RATE
    alpha = dt / (rc + dt)
    out = np.empty_like(signal)
    acc = 0.0
    for i in range(len(signal)):
        acc += alpha * (signal[i] - acc)
        out[i] = acc
    return out


def _one_pole_highpass(signal, cutoff_hz):
    return signal - _one_pole_lowpass(signal, cutoff_hz)


def _bandpass(signal, low_hz, high_hz):
    return _one_pole_lowpass(_one_pole_highpass(signal, low_hz), high_hz)


def _apply_studio_early_reflections(stereo, wet=0.14):
    """Short acoustic studio room reflection (17-63 ms) so dry UI foley feels physically real."""
    n = stereo.shape[0]
    taps = [
        (0.017, 0.36, 0),
        (0.024, 0.31, 1),
        (0.037, 0.22, 1),
        (0.049, 0.16, 0),
        (0.063, 0.11, 1),
    ]
    reflL = np.zeros(n, dtype=np.float64)
    reflR = np.zeros(n, dtype=np.float64)
    for idx, (delay_s, g, ch_swap) in enumerate(taps):
        d = int(round(delay_s * SAMPLE_RATE))
        if d >= n:
            continue
        srcL = stereo[:-d, 1] if ch_swap else stereo[:-d, 0]
        srcR = stereo[:-d, 0] if ch_swap else stereo[:-d, 1]
        if idx % 2 == 0:
            reflL[d:] += srcL * g
            reflR[d:] += srcR * (g * 0.88)
        else:
            reflR[d:] += srcR * g
            reflL[d:] += srcL * (g * 0.88)
    reflL = _one_pole_lowpass(reflL, 3400.0)
    reflR = _one_pole_lowpass(reflR, 3400.0)
    return stereo * (1.0 - wet * 0.25) + np.column_stack([reflL, reflR]) * wet


def _micro_detent(freq=1320.0, decay=420.0, dur=0.012, seed=7):
    n = int(round(dur * SAMPLE_RATE))
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    rng = np.random.default_rng(seed)
    burst = _bandpass(rng.standard_normal(n), 700.0, 3600.0) * np.exp(-t * 680.0)
    phase = 2.0 * np.pi * (freq * 0.55 * t + (freq * 0.45 / 380.0) * (1.0 - np.exp(-380.0 * t)))
    tone = np.sin(phase) * np.exp(-t * decay)
    sig = 0.62 * tone + 0.38 * burst
    att = max(2, int(round(0.0008 * SAMPLE_RATE)))
    sig[:att] *= np.linspace(0.0, 1.0, att)
    return sig


def _trackpad_press_wave():
    n = int(round(0.024 * SAMPLE_RATE))
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    rng = np.random.default_rng(19)
    thump_phase = 2.0 * np.pi * (165.0 * t + (980.0 / 340.0) * (1.0 - np.exp(-340.0 * t)))
    thump = np.sin(thump_phase) * np.exp(-t * 230.0)
    snap = _bandpass(rng.standard_normal(n), 900.0, 4200.0) * np.exp(-t * 620.0)
    sig = 0.72 * thump + 0.34 * snap
    att = max(2, int(round(0.0009 * SAMPLE_RATE)))
    sig[:att] *= np.linspace(0.0, 1.0, att)
    return sig


def _trackpad_release_wave():
    n = int(round(0.016 * SAMPLE_RATE))
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    phase = 2.0 * np.pi * (310.0 * t + (1250.0 / 420.0) * (1.0 - np.exp(-420.0 * t)))
    sig = np.sin(phase) * np.exp(-t * 340.0)
    att = max(2, int(round(0.0008 * SAMPLE_RATE)))
    sig[:att] *= np.linspace(0.0, 1.0, att)
    return sig


def _wooden_mallet(freq, dur=0.22, brightness=1.0):
    n = int(round(dur * SAMPLE_RATE))
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    rng = np.random.default_rng(int(freq) % 997 + 3)
    strike = _bandpass(rng.standard_normal(n), 500.0, 2900.0) * np.exp(-t * 290.0) * 0.24
    f1 = np.sin(2.0 * np.pi * freq * t) * np.exp(-t * (13.5 / max(0.10, dur * 4.2)))
    f2 = np.sin(2.0 * np.pi * (freq * 2.0) * t) * np.exp(-t * 36.0) * (0.24 * brightness)
    f3 = np.sin(2.0 * np.pi * (freq * 3.98) * t) * np.exp(-t * 72.0) * (0.10 * brightness)
    sig = f1 + f2 + f3 + strike
    att = min(n, int(round(0.0028 * SAMPLE_RATE)))
    if att > 1:
        sig[:att] *= 0.5 * (1.0 - np.cos(np.pi * np.arange(att) / att))
    return _one_pole_lowpass(sig, 4600.0)


def _glass_droplet(freq, dur=0.24):
    n = int(round(dur * SAMPLE_RATE))
    t = np.arange(n, dtype=np.float64) / SAMPLE_RATE
    env = np.exp(-t * (14.0 / max(0.10, dur * 4.5)))
    att = min(n, int(round(0.0035 * SAMPLE_RATE)))
    if att > 1:
        env[:att] *= 0.5 * (1.0 - np.cos(np.pi * np.arange(att) / att))
    sig = (
        np.sin(2.0 * np.pi * freq * t)
        + 0.18 * np.exp(-t * 28.0) * np.sin(2.0 * np.pi * (freq * 2.0) * t + 0.3)
        + 0.06 * np.exp(-t * 52.0) * np.sin(2.0 * np.pi * (freq * 3.0) * t)
    ) * env
    return sig


def _brushed_air_glide(dur=0.14, f_start=320.0, f_end=840.0, seed=31):
    n = int(round(dur * SAMPLE_RATE))
    rng = np.random.default_rng(seed)
    raw = _bandpass(rng.standard_normal(n), 180.0, 2200.0)
    freq = np.linspace(f_start, f_end, n)
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    murmur = np.sin(phase) * 0.22
    win = np.maximum(0.0, np.sin(np.pi * np.arange(n) / max(1, n - 1))) ** 1.6
    return _one_pole_lowpass((raw * 0.78 + murmur) * win, max(f_start, f_end) * 1.45)


def _camera_velvet_whoosh(dur=0.42, zoom_in=True):
    n = int(round(dur * SAMPLE_RATE))
    rng = np.random.default_rng(101 if zoom_in else 202)
    noise = _bandpass(rng.standard_normal(n), 75.0, 420.0)
    f0, f1 = (105.0, 190.0) if zoom_in else (185.0, 98.0)
    freq = np.linspace(f0, f1, n)
    sub = np.sin(2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE) * 0.26
    win = np.maximum(0.0, np.sin(np.pi * np.arange(n) / max(1, n - 1))) ** 2.1
    return _one_pole_lowpass((noise * 0.72 + sub) * win, 380.0)


def _build_sfx_event(kind):
    if kind == "bookendOpen":
        # Ascending warm emblem interval (F4 -> C5 -> G5)
        return [
            (0.00, _camera_velvet_whoosh(0.50, True), 0.14),
            (0.03, _wooden_mallet(_midi_to_hz(65), 0.36, 0.9), 0.12),
            (0.09, _glass_droplet(_midi_to_hz(72), 0.42), 0.13),
            (0.15, _glass_droplet(_midi_to_hz(79), 0.48), 0.14),
        ]
    if kind == "bookendClose":
        # Echoing resolving emblem cadence (G5 -> C5 -> F4/A4/C5 gentle rest)
        return [
            (0.00, _camera_velvet_whoosh(0.54, False), 0.15),
            (0.06, _glass_droplet(_midi_to_hz(79), 0.38), 0.12),
            (0.13, _glass_droplet(_midi_to_hz(72), 0.44), 0.13),
            (0.20, _wooden_mallet(_midi_to_hz(65), 0.58, 0.9), 0.15),
            (0.21, _glass_droplet(_midi_to_hz(69), 0.56), 0.10),
        ]
    if kind == "windowRise":
        return [
            (0.00, _camera_velvet_whoosh(0.54, True), 0.18),
            (0.08, _brushed_air_glide(0.24, 220.0, 520.0, 44), 0.12),
        ]
    if kind == "cameraPush":
        return [(0.0, _camera_velvet_whoosh(0.34, True), 0.14)]
    if kind == "cameraPull":
        return [(0.0, _camera_velvet_whoosh(0.38, False), 0.13)]
    if kind == "hoverDetent":
        return [(0.0, _micro_detent(1360.0, 460.0, 0.011, 11), 0.10)]
    if kind == "trackpadClick":
        return [
            (0.000, _trackpad_press_wave(), 0.28),
            (0.023, _trackpad_release_wave(), 0.17),
        ]
    if kind == "branchOpen":
        return [
            (0.000, _brushed_air_glide(0.13, 340.0, 820.0, 12), 0.16),
            (0.014, _wooden_mallet(_midi_to_hz(72), 0.20, 1.0), 0.19),
            (0.062, _wooden_mallet(_midi_to_hz(79), 0.26, 1.1), 0.21),
        ]
    if kind == "branchCollapse":
        return [
            (0.000, _brushed_air_glide(0.13, 760.0, 280.0, 15), 0.16),
            (0.010, _wooden_mallet(_midi_to_hz(76), 0.17, 0.9), 0.18),
            (0.052, _wooden_mallet(_midi_to_hz(69), 0.21, 0.85), 0.18),
            (0.086, _micro_detent(1680.0, 420.0, 0.013, 21), 0.16),
        ]
    if kind == "drawerSlideOpen":
        return [
            (0.000, _brushed_air_glide(0.16, 260.0, 740.0, 33), 0.20),
            (0.105, _micro_detent(1480.0, 440.0, 0.012, 34), 0.12),
        ]
    if kind == "drawerSlideClose":
        return [
            (0.000, _brushed_air_glide(0.14, 680.0, 240.0, 37), 0.16),
            (0.095, _micro_detent(1020.0, 480.0, 0.011, 38), 0.09),
        ]
    if kind == "previewCardBloom":
        return [
            (0.000, _brushed_air_glide(0.10, 420.0, 920.0, 41), 0.13),
            (0.012, _glass_droplet(_midi_to_hz(81), 0.16), 0.12),
            (0.048, _glass_droplet(_midi_to_hz(88), 0.20), 0.11),
        ]
    if kind == "lockEngage":
        return [
            (0.000, _trackpad_press_wave(), 0.24),
            (0.020, _micro_detent(1540.0, 390.0, 0.014, 51), 0.18),
            (0.042, _wooden_mallet(_midi_to_hz(81), 0.14, 1.15), 0.16),
            (0.074, _wooden_mallet(_midi_to_hz(86), 0.16, 1.2), 0.17),
        ]
    if kind == "lockRelease":
        return [
            (0.000, _trackpad_press_wave(), 0.22),
            (0.024, _wooden_mallet(_midi_to_hz(86), 0.13, 1.0), 0.15),
            (0.058, _wooden_mallet(_midi_to_hz(79), 0.16, 0.9), 0.15),
        ]
    if kind == "viewShuffle":
        return [
            (0.010, _micro_detent(1180.0, 440.0, 0.011, 61), 0.13),
            (0.028, _micro_detent(1310.0, 440.0, 0.011, 62), 0.13),
            (0.046, _micro_detent(1460.0, 440.0, 0.011, 63), 0.14),
            (0.064, _wooden_mallet(_midi_to_hz(77), 0.18, 1.0), 0.15),
        ]
    if kind == "treeReturn":
        return [
            (0.012, _micro_detent(1420.0, 450.0, 0.011, 65), 0.12),
            (0.030, _micro_detent(1240.0, 450.0, 0.011, 66), 0.12),
            (0.048, _wooden_mallet(_midi_to_hz(74), 0.16, 0.95), 0.14),
        ]
    if kind == "sheetOpen":
        return [
            (0.000, _brushed_air_glide(0.11, 280.0, 720.0, 71), 0.16),
            (0.015, _wooden_mallet(_midi_to_hz(74), 0.18, 1.0), 0.16),
            (0.050, _glass_droplet(_midi_to_hz(81), 0.22), 0.13),
        ]
    if kind == "sortDomino":
        events = [
            (i * 0.017, _micro_detent(1120.0 + i * 115.0, 430.0, 0.012, 80 + i), 0.14)
            for i in range(5)
        ]
        events += [
            (0.082, _wooden_mallet(_midi_to_hz(72), 0.20, 1.0), 0.16),
            (0.118, _wooden_mallet(_midi_to_hz(76), 0.22, 1.05), 0.17),
            (0.156, _wooden_mallet(_midi_to_hz(84), 0.28, 1.1), 0.19),
        ]
        return events
    if kind == "expandFanOut":
        notes = [69, 72, 76, 81]
        events = [(0.0, _brushed_air_glide(0.15, 300.0, 860.0, 90), 0.16)]
        for idx, m in enumerate(notes):
            events.append((0.014 + idx * 0.026, _wooden_mallet(_midi_to_hz(m), 0.19, 1.05), 0.16))
        return events
    if kind == "aiTrigger":
        return [
            (0.000, _glass_droplet(_midi_to_hz(77), 0.20), 0.15),
            (0.046, _glass_droplet(_midi_to_hz(84), 0.24), 0.16),
        ]
    if kind == "aiPulse1":
        return [(0.0, _glass_droplet(_midi_to_hz(79), 0.16), 0.09)]
    if kind == "aiPulse2":
        return [(0.0, _glass_droplet(_midi_to_hz(81), 0.16), 0.09)]
    if kind == "aiPulse3":
        return [(0.0, _glass_droplet(_midi_to_hz(84), 0.16), 0.10)]
    if kind == "aiOrganizeBloom":
        return [
            (0.000, _wooden_mallet(_midi_to_hz(65), 0.34, 0.9), 0.17),
            (0.038, _wooden_mallet(_midi_to_hz(69), 0.34, 1.0), 0.17),
            (0.076, _glass_droplet(_midi_to_hz(72), 0.36), 0.17),
            (0.114, _glass_droplet(_midi_to_hz(76), 0.38), 0.18),
            (0.154, _glass_droplet(_midi_to_hz(79), 0.46), 0.20),
            (0.050, _micro_detent(1480.0, 420.0, 0.012, 91), 0.13),
            (0.095, _micro_detent(1580.0, 420.0, 0.012, 92), 0.13),
            (0.140, _micro_detent(1690.0, 420.0, 0.012, 93), 0.14),
        ]
    if kind == "cardInspect":
        return [
            (0.000, _brushed_air_glide(0.10, 380.0, 760.0, 95), 0.11),
            (0.018, _glass_droplet(_midi_to_hz(84), 0.18), 0.10),
        ]
    if kind == "dragLift":
        return [
            (0.000, _trackpad_press_wave(), 0.24),
            (0.014, _wooden_mallet(_midi_to_hz(67), 0.11, 0.9), 0.15),
            (0.034, _wooden_mallet(_midi_to_hz(74), 0.13, 1.0), 0.16),
        ]
    if kind == "dragSlide":
        return [(0.0, _brushed_air_glide(0.24, 260.0, 440.0, 96), 0.12)]
    if kind == "dragBoundaryWarn":
        return [
            (0.000, _micro_detent(780.0, 380.0, 0.015, 97), 0.17),
            (0.048, _micro_detent(690.0, 380.0, 0.016, 98), 0.16),
        ]
    if kind == "dragRejectSnap":
        w1 = _one_pole_lowpass(_wooden_mallet(_midi_to_hz(62), 0.15, 0.7), 1100.0)
        w2 = _one_pole_lowpass(_wooden_mallet(_midi_to_hz(57), 0.20, 0.65), 960.0)
        return [
            (0.000, _trackpad_release_wave(), 0.16),
            (0.010, w1, 0.28),
            (0.082, w2, 0.28),
            (0.045, _brushed_air_glide(0.09, 620.0, 290.0, 99), 0.14),
        ]
    if kind == "toastSlideIn":
        return [
            (0.000, _brushed_air_glide(0.09, 360.0, 720.0, 104), 0.12),
            (0.020, _micro_detent(1260.0, 430.0, 0.012, 105), 0.11),
        ]
    if kind == "settingsSheet":
        return [
            (0.000, _brushed_air_glide(0.16, 300.0, 780.0, 106), 0.17),
            (0.022, _wooden_mallet(_midi_to_hz(74), 0.18, 1.0), 0.16),
            (0.064, _glass_droplet(_midi_to_hz(81), 0.24), 0.15),
        ]
    if kind == "navTabTap":
        return [
            (0.000, _brushed_air_glide(0.09, 360.0, 680.0, 107), 0.12),
            (0.014, _wooden_mallet(_midi_to_hz(76), 0.15, 1.0), 0.15),
            (0.048, _wooden_mallet(_midi_to_hz(81), 0.18, 1.05), 0.15),
        ]
    if kind == "controlFocus":
        return [
            (0.000, _trackpad_press_wave(), 0.22),
            (0.022, _trackpad_release_wave(), 0.14),
            (0.030, _glass_droplet(_midi_to_hz(84), 0.16), 0.12),
        ]
    if kind == "menuCascade":
        events = [
            (0.000, _brushed_air_glide(0.12, 360.0, 880.0, 110), 0.15),
            (0.014, _glass_droplet(_midi_to_hz(79), 0.16), 0.14),
            (0.046, _glass_droplet(_midi_to_hz(86), 0.20), 0.15),
        ]
        for i in range(4):
            events.append((0.030 + i * 0.019, _micro_detent(1420.0 + i * 95.0, 460.0, 0.010, 115 + i), 0.11))
        return events
    if kind in ("menuTick1", "menuTick2", "menuTick3"):
        idx = int(kind[-1])
        return [(0.0, _micro_detent(1460.0 + idx * 70.0, 480.0, 0.010, 120 + idx), 0.10)]
    return []


def generate_demo_soundtrack(wav_path, duration_sec=45.0, cues=AUDIO_CUES):
    """Synthesize a pure 48 kHz stereo UI Foley track with ZERO background music."""
    n = int(round(duration_sec * SAMPLE_RATE))
    sfx = np.zeros((n, 2), dtype=np.float64)

    for ts, kind, pan in cues:
        for rel_dt, wave_mono, gain in _build_sfx_event(kind):
            _mix_stereo(sfx, wave_mono, ts + rel_dt, pan=pan, gain=gain)

    mix = _apply_studio_early_reflections(sfx, wet=0.16) * 1.92

    fo = min(n, int(round(0.32 * SAMPLE_RATE)))
    mix[-fo:, :] *= (0.5 * (1.0 + np.cos(np.pi * np.arange(fo) / fo)))[:, None]

    ceiling = 0.89
    mix = ceiling * np.tanh(mix / ceiling)

    pcm16 = np.clip(np.round(mix * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm16.tobytes())
    return wav_path
