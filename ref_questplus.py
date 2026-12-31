#!/usr/bin/env python3
"""Referência independente do QUEST+ 2D (D10.1). Reimplementa do zero, em numpy, a partir da especificação D6:
 - verossimilhança acumulada em LOG (rota numérica diferente da JS, que normaliza a cada passo);
 - entropia esperada por normalização direta de cada posterior condicional (a JS usa a forma fechada);
 - quantis da mistura por bisecção vetorizada.
Lê a fixture gerada por make_fixture.js, refaz cada sequência (mesmos estímulos e respostas) e compara.
Uso: python3 ref_questplus.py fixture_js.json
"""
import json, sys
import numpy as np

TOL = 1e-9
B_GRID = np.array([0.03, 0.045, 0.067, 0.10, 0.15, 0.22])


def grids(cfg):
    a = np.round(np.arange(81) * 0.02 - 0.6, 9)       # α: −0,6 … 1,0 (passo 0,02)
    s = np.round(np.arange(76) * 0.02 - 0.5, 9)       # estímulos: −0,5 … 1,0
    return a, s


def psi(x, a, b, g, l):
    return g + (1 - g - l) / (1 + np.exp(-(x - a) / b))


def prior(cfg, A):
    pr = cfg["prior"]
    if pr["type"] == "flat":
        wa = np.ones_like(A)
    else:
        wa = np.exp(-0.5 * ((A - pr["mu"]) / pr["sd"]) ** 2) * (np.abs(A - pr["mu"]) <= pr.get("truncate", 0.5) + 1e-9)
    w = wa[:, None] * np.ones(len(B_GRID))[None, :]
    return (w / w.sum()).ravel()


def entropy(p):
    p = p[p > 0]
    return -(p * np.log(p)).sum()


def expected_entropies(post, L):
    """L[s, k] = P(acerto | s, k). Entropia esperada por normalização direta de cada posterior condicional."""
    out = np.zeros(L.shape[0])
    for s in range(L.shape[0]):
        a = post * L[s]; b = post * (1 - L[s]); p1 = a.sum(); p0 = b.sum()
        out[s] = p1 * entropy(a / p1) + p0 * entropy(b / p0)
    return out


def mix_quantile(v, w, h, p):
    """Quantil da mistura de uniformes [v−h, v+h] com massa w, por bisecção vetorizada."""
    m = w > 0; v = v[m]; w = w[m]
    lo, hi = v.min() - h, v.max() + h
    for _ in range(200):
        t = 0.5 * (lo + hi)
        c = (w * np.clip((t - (v - h)) / (2 * h), 0, 1)).sum()
        if c < p: lo = t
        else: hi = t
    return 0.5 * (lo + hi)


def main(path):
    fx = json.load(open(path))
    A, S = grids(None)
    worst = dict(post=0, E=0, alpha=0, b=0, ci=0, th75=0, th75ci=0, raw=0)
    n_sel = n_sel_ok = 0
    for run in fx:
        cfg = run["cfg"]; g, l = cfg["gamma"], cfg.get("lambda", 0.02)
        L = np.empty((len(S), len(A) * len(B_GRID)))
        for si, x in enumerate(S):
            L[si] = psi(x, A[:, None], B_GRID[None, :], g, l).ravel()
        logprior = np.log(np.where(prior(cfg, A) > 0, prior(cfg, A), 1e-300))  # 1e-300 = ainda ~0 após exp
        p0 = prior(cfg, A); logL = np.zeros_like(p0)
        aa = np.repeat(A, len(B_GRID)); bb = np.tile(B_GRID, len(A))
        post_prev = p0.copy()
        for t, st in enumerate(run["steps"]):
            # a) a escolha do JS no passo t foi um mínimo da entropia esperada calculada aqui?
            E = expected_entropies(post_prev, L)
            worst["E"] = max(worst["E"], np.abs(E - np.array(st["E"])).max())
            s_js = int(round((st["x"] + 0.5) / 0.02))
            first_rule = (t == 0 and cfg.get("firstStimulus") is not None)
            if not first_rule:
                n_sel += 1
                if E[s_js] <= E.min() + 1e-11: n_sel_ok += 1
            # b) atualização em log
            s = s_js
            logL += np.log(L[s] if st["correct"] else 1 - L[s])
            lp = np.where(p0 > 0, np.log(np.where(p0 > 0, p0, 1)) + logL, -np.inf)
            post = np.exp(lp - lp.max()); post /= post.sum()
            post_prev = post
            worst["post"] = max(worst["post"], np.abs(post - np.array(st["post"])).max())
            # c) estimativas
            am = (post * aa).sum(); bm = (post * bb).sum()
            worst["alpha"] = max(worst["alpha"], abs(am - st["alphaMean"]))
            worst["b"] = max(worst["b"], abs(bm - st["bMean"]))
            marg = post.reshape(len(A), len(B_GRID)).sum(1); h = 0.01
            lo, hi = mix_quantile(A, marg, h, 0.025), mix_quantile(A, marg, h, 0.975)
            worst["ci"] = max(worst["ci"], abs(lo - st["ciLow"]), abs(hi - st["ciHigh"]))
            c75 = np.log(0.75 / 0.25)
            worst["th75"] = max(worst["th75"], abs(am + c75 * bm - st["th75"]))
            v = aa + c75 * bb
            worst["th75ci"] = max(worst["th75ci"], abs(mix_quantile(v, post, h, 0.025) - st["th75Low"]),
                                  abs(mix_quantile(v, post, h, 0.975) - st["th75High"]))
            qs = (0.75 - g) / (1 - g - l)
            worst["raw"] = max(worst["raw"], abs(am + np.log(qs / (1 - qs)) * bm - st["thRaw75"]))
        print(f"{run['name']:28s} {len(run['steps'])} tentativas comparadas")
    print("\nMaior diferença absoluta (JS × Python):")
    for k, v in worst.items():
        print(f"  {k:6s} {v:.3e}  {'OK' if v < TOL else 'FALHA'}")
    print(f"  estímulos escolhidos que são mínimo da entropia esperada: {n_sel_ok}/{n_sel}")
    ok = all(v < TOL for v in worst.values()) and n_sel_ok == n_sel
    print("\nRESULTADO:", "IGUAIS até 1e-9" if ok else "DIVERGENTE")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main(sys.argv[1])
