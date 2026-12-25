"""Independent reference for the statistics engine. Written from the formulas in research/methods.md, not from src/engine.

pip install numpy scipy arch, then: python reference.py   (writes vectors.json next to this file, takes under a minute)
"""
import itertools, json, math, pathlib
import numpy as np
from scipy import integrate, optimize, special, stats

EULER = 0.5772156649015329

def moments(x):
    return dict(n=len(x), mean=float(np.mean(x)), sd=float(np.std(x, ddof=1)), skew=float(stats.skew(x)), kurt=float(stats.kurtosis(x, fisher=False)))

def z_from_t(t, df):
    """Normal z with the same upper-tail probability, in logs so it survives far out."""
    if t < 0: return -z_from_t(-t, df)
    lp = stats.t.logsf(t, df)
    return float(optimize.brentq(lambda z: special.log_ndtr(-z) - lp, -1, 60, xtol=1e-13))

def evidence(x):
    m, n = moments(x), len(x)
    sr = m['mean'] / m['sd']
    adj = sr * math.sqrt(n - 1) / math.sqrt(1 - m['skew'] * sr + (m['kurt'] - 1) / 4 * sr * sr)
    t = math.copysign(min(abs(adj), abs(sr) * math.sqrt(n)), adj)
    z_plain = z_from_t(t, n - 1)
    # EWC: average of squared type-II cosine projections, Student t with that many degrees of freedom.
    nu = round(0.4 * n ** (2 / 3))
    s = (np.arange(1, n + 1) - 0.5) / n
    lam = np.array([math.sqrt(2 / n) * np.sum(np.cos(math.pi * j * s) * (x - m['mean'])) for j in range(1, nu + 1)])
    lrv = float(np.mean(lam ** 2))
    z_linked = z_from_t(t / (math.sqrt(lrv) / m['sd']), nu)
    return dict(m, adjusted=adj, lrv=lrv, df=nu, zPlain=z_plain, zLinked=z_linked, z=min(z_plain, z_linked))

def expected_max(n):
    # The published approximation, with upper-tail quantiles so that huge n doesn't round to infinity.
    return 0.0 if n <= 1 else max(0.0, (1 - EULER) * stats.norm.isf(1 / n) + EULER * stats.norm.isf(1 / (n * math.e)))

def expected_max_exact(n):
    return integrate.quad(lambda u: u * n * stats.norm.pdf(u) * stats.norm.cdf(u) ** (n - 1), -9, 12, limit=400)[0]

def chance(z, years, n, prior, scale, held=None):
    """P(chosen has no edge | best of n scored z). Everything by numerical integration over the true Sharpe, held data included."""
    theta = lambda f, points: integrate.quad(lambda s: f(s) * 2 / scale * stats.norm.pdf(s / scale), 0, 10 * scale, limit=800, points=points, epsabs=0, epsrel=1e-11)[0]
    dens = lambda s: stats.norm.pdf(z - s * math.sqrt(years)) * (stats.norm.pdf(held[0] - s * math.sqrt(held[1])) if held else 1)
    peak = [min(9 * scale, max(1e-3, z / math.sqrt(years)))]
    null_dens = dens(0)
    phi = stats.norm.cdf(z)
    # Terms are divided by phi^(n-2), which they share.
    a = (1 - prior) * n * null_dens * phi
    if n > 1: a += prior * (n - 1) * null_dens * theta(lambda s: stats.norm.cdf(z - s * math.sqrt(years)), peak)
    return a / (a + prior * theta(dens, peak) * phi)

def z_needed(years, n, prior, scale, target=0.1):
    return float(optimize.brentq(lambda z: chance(z, years, n, prior, scale) - target, 0, 12, xtol=1e-9))

def pbo(M, S):
    """Algorithm 2.3, literally: join the blocks, compute Sharpes, rank."""
    T, N = M.shape
    edges = [b * T // S for b in range(S + 1)]
    blocks = [M[edges[b]:edges[b + 1]] for b in range(S)]
    bad = count = 0; logits = []
    for chosen in itertools.combinations(range(S), S // 2):
        J = np.vstack([blocks[b] for b in chosen]); K = np.vstack([blocks[b] for b in range(S) if b not in chosen])
        R, Rb = J.mean(0) / J.std(0), K.mean(0) / K.std(0)
        w = stats.rankdata(Rb)[int(np.argmax(R))] / (N + 1)
        logits.append(math.log(w / (1 - w))); bad += logits[-1] <= 0; count += 1
    return dict(pbo=bad / count, splits=count, meanLogit=float(np.mean(logits)))

def block_length(x):
    n = len(x); d = x - x.mean()
    R = np.array([np.sum(d[k:] * d[:n - k]) / n for k in range(n)]); rho = R / R[0]
    K = max(5, math.ceil(math.sqrt(math.log10(n)))); c = 2 * math.sqrt(math.log10(n) / n)
    m = next(m for m in range(1, n) if np.all(np.abs(rho[m + 1:m + K + 1]) < c))
    M = 2 * m; k = np.arange(-M, M + 1); t = np.abs(k) / M
    lam = np.where(t <= 0.5, 1, 2 * (1 - t)); r = R[np.abs(k)]
    G, g = np.sum(lam * np.abs(k) * r), np.sum(lam * r)
    return float(np.clip((2 * G * G / (2 * g * g)) ** (1 / 3) * n ** (1 / 3), 1, min(3 * math.sqrt(n), n / 3)))

def spa(D, block, reps, rng):
    """Hansen (2005): d is version minus cash. Returns the statistic and the three p-values."""
    n, m = D.shape; q = 1 / block; mean = D.mean(0); c = D - mean
    i = np.arange(1, n); w2 = c * c
    var = w2.mean(0)
    for lag in range(1, n):
        kappa = (n - lag) / n * (1 - q) ** lag + lag / n * (1 - q) ** (n - lag)
        var = var + 2 * kappa * np.sum(c[lag:] * c[:-lag], 0) / n
    om = np.sqrt(var); T = max(0, np.max(math.sqrt(n) * mean / om))
    g = dict(lower=np.maximum(0, mean), p=np.where(mean >= -np.sqrt(om ** 2 / n * 2 * math.log(math.log(n))), mean, 0), upper=mean)
    hits = dict.fromkeys(g, 0); top = 0.0
    for _ in range(reps):
        idx = np.empty(n, int); jump = rng.random(n) < q; fresh = rng.integers(0, n, n)
        idx[0] = fresh[0]
        for t in range(1, n): idx[t] = fresh[t] if jump[t] else (idx[t - 1] + 1) % n
        b = D[idx].mean(0)
        top += np.max(math.sqrt(n) * (b - mean) / om)
        for key in g: hits[key] += max(0, np.max(math.sqrt(n) * (b - g[key]) / om)) > T
    return dict(stat=float(T), omega=om.tolist(), meanMax=top / reps, **{k: v / reps for k, v in hits.items()})

if __name__ == '__main__':
    r = np.random.default_rng(42); out = {}
    ar = lambda n, a, e: np.array(list(itertools.accumulate(e, lambda p, x: a * p + x)))
    series = dict(
        normal=r.normal(0.06, 1, 300) / 100, fat=(r.standard_t(4, 500) + 0.1) / 100, crash=np.where(r.random(400) < 0.03, -5, 0.4) + r.normal(0, 0.5, 400),
        jackpot=np.where(r.random(400) < 0.03, 8, -0.1) + r.normal(0, 0.5, 400), linked=ar(600, 0.4, r.normal(0.05, 1, 600)), choppy=ar(600, -0.4, r.normal(0.1, 1, 600)),
        losing=r.normal(-0.2, 1, 200), short=r.normal(0.5, 1, 30), strong=r.normal(0.5, 1, 250))
    out['series'] = {k: dict(x=[float(v) for v in x], block=block_length(x), **evidence(x)) for k, x in series.items()}
    out['normalTail'] = [dict(z=z, logUpper=float(special.log_ndtr(-z))) for z in [-8, -3, -1, 0, 0.5, 1, 2, 2.99, 3, 3.01, 4, 5, 6, 7, 8, 12, 30]]
    out['tTail'] = [dict(t=t, df=df, logUpper=float(stats.t.logsf(t, df)), z=z_from_t(t, df)) for df in [2, 4, 10, 29, 63, 251, 2519, 199999] for t in [-3, 0.01, 0.5, 1, 2, 3, 5, 8]]
    out['expectedMax'] = [dict(n=n, approx=float(expected_max(n)), exact=expected_max_exact(n)) for n in [2, 3, 10, 100, 1000, 10000]]
    out['chance'] = [dict(z=z, years=y, n=n, prior=p, scale=s, held=h, chance=float(chance(z, y, n, p, s, h)))
        for z, y in [(-1, 5), (0.5, 1), (2, 0.25), (3, 5), (4.5, 20), (6, 3)] for n in [1, 10, 1000] for p, s in [(0.1, 1), (0.3, 0.5)] for h in [None, (-1, 2), (2, 1)]]
    out['zNeeded'] = [dict(years=y, n=n, prior=p, scale=s, z=z_needed(y, n, p, s)) for y in [1, 5, 20] for n in [1, 30, 1000] for p, s in [(0.1, 1), (0.02, 0.5)]]
    noise = r.normal(0, 0.01, (243, 7)); edge = r.normal(0, 0.01, (320, 12)); edge[:, 3] += 0.0015
    out['pbo'] = [dict(columns=M.T.tolist(), blocks=S, **pbo(M, S)) for M, S in [(noise, 8), (edge, 10)]]
    base = r.standard_t(5, (400, 1)); D = (0.6 * base + r.standard_t(5, (400, 8))) / 100 + np.linspace(-0.004, 0.0015, 8)
    sharpes = D.mean(0) / D.std(0); block = max(block_length(D[:, k]) for k in np.argsort(-sharpes)[:5])
    out['spa'] = dict(columns=D.T.tolist(), block=block, reps=20000, **spa(D, block, 20000, r))
    try:
        from arch.bootstrap import SPA, optimal_block_length
        s = SPA(np.zeros(400), -D, block_size=max(1, round(block)), reps=20000, bootstrap='stationary', seed=3); s.compute()
        print('arch SPA      ', dict(s.pvalues), 'block', round(block)); print('this file     ', {k: out['spa'][k] for k in ['lower', 'p', 'upper', 'stat']}, 'block', block)
        for k, x in series.items(): print('block', k, round(out['series'][k]['block'], 6), round(float(optimal_block_length(x)['stationary'].iloc[0]), 6))
    except ImportError: print('arch not installed, skipped that comparison')
    pathlib.Path(__file__).with_name('vectors.json').write_text(json.dumps(out) + '\n')
