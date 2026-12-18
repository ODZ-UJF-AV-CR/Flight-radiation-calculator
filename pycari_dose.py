"""Dávka za let modelem pycari (Python přepis CARI-7A, https://github.com/roman-dvorak/cari-reverse).

Profil letu z prohlížeče (body s polohou, výškou a časem od startu) se převzorkuje po jedné
minutě a dávkový příkon se sečte lichoběžníkovou metodou (krajní body s vahou 0,5), stejně
jako CARI-7 u souborů .DEG. Poloha mezi body se interpoluje po ortodromě, výška lineárně.

Kontrola: Praha (PRG) – New York (JFK), 12 000 m, 1. 1. 2025 dává 37,9 µSv (E103)
a 42,6 µSv (H*(10)), shodně s binárkou CARI-7 (viz notes.md).
"""
from __future__ import annotations

import numpy as np

try:
    import pycari
except ImportError:  # pycari je volitelný, aplikace funguje i bez něj
    pycari = None

_model = None


def available() -> bool:
    return pycari is not None


def get_model():
    """Model se vytvoří jednou (načtení dat a kompilace Numba trvá několik sekund)."""
    global _model
    if _model is None:
        _model = pycari.Model()
    return _model


def _to_xyz(lat, lon):
    lat, lon = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=-1)


def resample_profile(lat, lon, alt_ft, time_min, step_min: float = 1.0):
    """Body profilu po ``step_min`` minutách; poloha po ortodromě, výška lineárně.

    Vrací (lat, lon, alt_ft, time_min, weight), kde ``weight`` je délka úseku v minutách,
    kterou bod reprezentuje (lichoběžníková metoda).
    """
    lat, lon, alt_ft, time_min = (np.asarray(v, dtype=float) for v in (lat, lon, alt_ft, time_min))
    t0, t1 = time_min[0], time_min[-1]
    if t1 <= t0:
        raise ValueError("profil letu musí mít kladnou délku")
    n = max(int(np.ceil((t1 - t0) / step_min)), 1)
    t = np.linspace(t0, t1, n + 1)

    # Úsek profilu, do kterého každý čas padá, a poloha v něm
    seg = np.clip(np.searchsorted(time_min, t, side="right") - 1, 0, len(time_min) - 2)
    dt = time_min[seg + 1] - time_min[seg]
    f = np.where(dt > 0, (t - time_min[seg]) / np.where(dt > 0, dt, 1.0), 0.0)

    # Sférická lineární interpolace mezi koncovými body úseku
    a, b = _to_xyz(lat[seg], lon[seg]), _to_xyz(lat[seg + 1], lon[seg + 1])
    omega = np.arccos(np.clip(np.sum(a * b, axis=-1), -1.0, 1.0))
    so = np.sin(omega)
    small = so < 1e-12
    wa = np.where(small, 1.0 - f, np.sin((1.0 - f) * omega) / np.where(small, 1.0, so))
    wb = np.where(small, f, np.sin(f * omega) / np.where(small, 1.0, so))
    p = wa[:, None] * a + wb[:, None] * b
    lat_i = np.degrees(np.arctan2(p[:, 2], np.hypot(p[:, 0], p[:, 1])))
    lon_i = np.degrees(np.arctan2(p[:, 1], p[:, 0]))
    alt_i = alt_ft[seg] + f * (alt_ft[seg + 1] - alt_ft[seg])

    w = np.empty_like(t)
    steps = np.diff(t)
    w[0], w[-1] = steps[0] / 2, steps[-1] / 2
    w[1:-1] = (steps[:-1] + steps[1:]) / 2
    return lat_i, lon_i, alt_i, t, w


def flight_dose(date: str, lat, lon, alt_ft, time_min, quantity: str = "E103") -> float:
    """Dávka za let v µSv (viz :func:`flight_dose_profile`)."""
    return flight_dose_profile(date, lat, lon, alt_ft, time_min, quantity)["dose"]


def flight_dose_profile(date: str, lat, lon, alt_ft, time_min, quantity: str = "E103",
                        max_points: int = 600) -> dict:
    """Dávka za let v µSv a průběh dávkového příkonu podél trajektorie.

    ``date`` je den letu ve formátu ``YYYY/MM/DD``. Jako v CARI-7 s hodinou 0 se použije
    denní průměr (sluneční modulace, Forbushův pokles a Kp pro daný den).

    Vrací slovník ``dose`` (µSv) a ``series`` s poli ``time_min``, ``rate`` (µSv/h),
    ``alt_ft`` a ``cum_dose`` (µSv od startu). Průběh je zředěný nejvýš na ``max_points``
    bodů (pro graf); dávka se vždy počítá z celého minutového kroku.
    """
    lat_i, lon_i, alt_i, t, w = resample_profile(lat, lon, alt_ft, time_min)
    day = np.datetime64(date.replace("/", "-"), "m")
    times = day + np.round(t).astype("timedelta64[m]")
    alt_i = np.maximum(alt_i, 0.0)
    rate = get_model().dose_rate(lat_i, lon_i, alt_ft=alt_i, time=times,
                                 quantity=quantity, average="day")  # µSv/h
    rate = np.atleast_1d(rate)
    # Kumulativní dávka lichoběžníkovou metodou, poslední hodnota je dávka za let
    cum = np.concatenate([[0.0], np.cumsum((rate[1:] + rate[:-1]) / 2 * np.diff(t)) / 60.0])
    idx = np.unique(np.linspace(0, t.size - 1, min(t.size, max_points)).round().astype(int))
    return {
        "dose": float(cum[-1]),
        "series": {
            "time_min": np.round(t[idx], 2).tolist(),
            "rate": np.round(rate[idx], 4).tolist(),
            "alt_ft": np.round(alt_i[idx], 0).tolist(),
            "cum_dose": np.round(cum[idx], 4).tolist(),
        },
    }
