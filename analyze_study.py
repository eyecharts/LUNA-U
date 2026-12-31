#!/usr/bin/env python3
"""analyze_study.py — Análise das réplicas geradas por simulate_study.js (SIMULAÇÃO de planejamento, C2/E5).

Modelo por família (versão rápida do modelo hierárquico E3; na tese o ajuste é bayesiano completo, em Stan):
    p = γ + (1−γ−λ)·logística((x − θ_s − w_i)/b_f),   θ_s ~ N(μ_f, τ_f²),  Σ w_i = 0,  λ = 0,02 fixo
  passo 1: máxima verossimilhança MARGINAL (θ_s integrado por quadratura de Gauss–Hermite) → μ, τ, w_i, b_f.
           (Com θ_s livre por sujeito a inclinação sai enviesada quando há poucas tentativas por sujeito: opção --fixed.)
  passo 2: θ̂_s de cada sujeito por máxima verossimilhança, com w_i e b_f fixos → diferenças pareadas contra a âncora.

Saídas: A. derivação (erro do fator de ligação em Th_q75 e do fator por item); B. confirmação em amostra independente
(TOST, Δ = 0,05) e taxa de falso "equivalente" com resíduo verdadeiro = Δ; C. efeito da inclinação.
Uso: python3 analyze_study.py sim/deriv [--fixed] [--reps N]
"""
import json, sys, glob, os
import numpy as np
from scipy.optimize import minimize
from scipy import stats

LAM = 0.02
L75, L90 = np.log(3.0), np.log(9.0)
GH_X, GH_W = np.polynomial.hermite.hermgauss(21)
LOGW = np.log(GH_W / np.sqrt(np.pi))
TH_GRID = np.arange(-1.0, 1.5001, 0.004)
FIXED = '--fixed' in sys.argv

# desenhos: tentativas por item conforme o nº de itens da família
DESIGNS = {
    'k10 (40/80/100)':  {4: 10, 8: 10, 10: 10},
    'k15 (60/120/150)': {4: 15, 8: 15, 10: 15},
    'k20 (80/160/200)': {4: 20, 8: 20, 10: 20},
    'N80 (80/80/100)':  {4: 20, 8: 10, 10: 10},
    'N40 (40/40/50)':   {4: 10, 8: 5, 10: 5},      # metade das tentativas: 340 por participante
    'N56 (56/56/60)':   {4: 14, 8: 7, 10: 6},      # 476 por participante
}


def _ll_terms(z, y, gamma):
    sg = 1 / (1 + np.exp(-z)); pr = np.clip(gamma + (1 - gamma - LAM) * sg, 1e-9, 1 - 1e-9)
    return np.where(y == 1, np.log(pr), np.log(1 - pr))


def fit_marginal(s, i, x, y, S, nI, gamma, mu0):
    """ML marginal com gradiente analítico: parâmetros (μ, log τ, w[0..nI-2], log b)."""
    A = 1 - gamma - LAM; Q = len(GH_X); yb = (y == 1)[:, None]
    def unpack(p):
        wf = p[2:2 + nI - 1]; return p[0], np.exp(p[1]), np.concatenate([wf, [-wf.sum()]]), np.exp(p[-1])
    def nll(p):
        mu, tau, w, b = unpack(p)
        th = mu + np.sqrt(2) * tau * GH_X
        z = (x[:, None] - th[None, :] - w[i][:, None]) / b
        sg = 1 / (1 + np.exp(-z)); pr = np.clip(gamma + A * sg, 1e-9, 1 - 1e-9)
        ll = np.where(yb, np.log(pr), np.log(1 - pr))
        lls = np.zeros((S, Q)); np.add.at(lls, s, ll)
        a = lls + LOGW[None, :]; m = a.max(1, keepdims=True); e = np.exp(a - m); tot = e.sum(1, keepdims=True)
        f = -(m[:, 0] + np.log(tot[:, 0])).sum() + 0.5 * np.sum((w / 0.15) ** 2)
        post = (e / tot)[s]                                                 # [T, Q] peso posterior do nó para o sujeito da tentativa
        g = np.where(yb, 1 / pr, -1 / (1 - pr)) * A * sg * (1 - sg) * post  # d ll / d z, ponderado
        gsum = g.sum(1)
        d_mu = -(gsum.sum()) / b
        d_ltau = -(g * (np.sqrt(2) * tau * GH_X)[None, :]).sum() / b
        d_w = -np.bincount(i, weights=gsum, minlength=nI) / b
        d_lb = -(g * z).sum()
        gw = -d_w + w / 0.15 ** 2
        return f, np.concatenate([[-d_mu, -d_ltau], gw[:-1] - gw[-1], [-d_lb]])
    p0 = np.concatenate([[mu0, np.log(0.09)], np.zeros(nI - 1), [np.log(0.10)]])
    r = minimize(nll, p0, jac=True, method='L-BFGS-B', bounds=[(-1, 1.5), (np.log(0.01), np.log(0.5))] + [(-0.3, 0.3)] * (nI - 1) + [(np.log(0.02), np.log(0.4))])
    P = len(r.x); H = np.zeros((P, P)); h = 1e-4
    for j in range(P):
        e = np.zeros(P); e[j] = h; H[:, j] = (nll(r.x + e)[1] - nll(r.x - e)[1]) / (2 * h)
    try: cov = np.linalg.inv(0.5 * (H + H.T)); se_lb = float(np.sqrt(max(cov[-1, -1], 0)))
    except np.linalg.LinAlgError: se_lb = float('nan')
    return unpack(r.x) + (se_lb,)


def fit_fixed(s, i, x, y, S, nI, gamma, mu0):
    """Alternativa (para comparação): θ_s livre por sujeito, ML conjunta com gradiente analítico."""
    A = 1 - gamma - LAM
    def unpack(p):
        wf = p[S:S + nI - 1]; return p[:S], np.concatenate([wf, [-wf.sum()]]), np.exp(p[-1])
    def nll(p):
        th, w, b = unpack(p); z = (x - th[s] - w[i]) / b
        sg = 1 / (1 + np.exp(-z)); pr = np.clip(gamma + A * sg, 1e-9, 1 - 1e-9)
        f = -np.where(y == 1, np.log(pr), np.log(1 - pr)).sum() + 0.5 * np.sum(((th - mu0) / 0.5) ** 2) + 0.5 * np.sum((w / 0.15) ** 2)
        g = np.where(y == 1, 1 / pr, -1 / (1 - pr)) * A * sg * (1 - sg)
        gth = -np.bincount(s, weights=-g / b, minlength=S) + (th - mu0) / 0.25
        gwf = -np.bincount(i, weights=-g / b, minlength=nI) + w / 0.15 ** 2
        return f, np.concatenate([gth, gwf[:-1] - gwf[-1], [(g * z).sum()]])
    r = minimize(nll, np.concatenate([np.full(S, mu0), np.zeros(nI - 1), [np.log(0.10)]]), jac=True, method='L-BFGS-B', options={'maxiter': 500})
    th, w, b = unpack(r.x); return float(th.mean()), float(th.std(ddof=1)), w, b, 0.0


def theta_ml(s, i, x, y, S, w, b, gamma):
    """θ̂ por sujeito (ML em grade fina + interpolação parabólica), com w e b fixos."""
    out = np.zeros(S)
    xe = x - w[i]
    for sj in range(S):
        m = s == sj
        z = (xe[m][:, None] - TH_GRID[None, :]) / b
        ll = _ll_terms(z, y[m][:, None], gamma).sum(0) - 0.5 * ((TH_GRID - 0.0) / 1.0) ** 2
        j = int(np.argmax(ll))
        if 0 < j < len(TH_GRID) - 1:
            a, c, d = ll[j - 1], ll[j], ll[j + 1]; den = a - 2 * c + d
            out[sj] = TH_GRID[j] + (0.5 * (a - d) / den if den != 0 else 0) * 0.004
        else: out[sj] = TH_GRID[j]
    return out


def load(d, nmax=None):
    truth = json.load(open(os.path.join(d, 'truth.json')))
    files = sorted(glob.glob(os.path.join(d, 'rep_*.json')))
    if nmax: files = files[:nmax]
    return truth, [json.load(open(f)) for f in files]


def prep(rep, truth):
    """Pré-calcula, por família, vetores e a ordem da tentativa dentro do track de cada sujeito."""
    out = []
    for fi, fam in enumerate(truth['families']):
        d = rep['data'][fi]; s = np.array(d['s']); i = np.array(d['i']); x = np.array(d['x']) / 50.0; y = np.array(d['y'])
        order = np.zeros(len(s), int); cnt = np.zeros(s.max() + 1, int)
        for j in range(len(s)): order[j] = cnt[s[j]]; cnt[s[j]] += 1
        out.append((s, i, x, y, order))
    return out


def fits_for(pre, truth, n, design):
    res = []
    for fi, fam in enumerate(truth['families']):
        s, i, x, y, order = pre[fi]; nI = fam['nItems']; k = DESIGNS[design][nI]
        m = (s < n) & (order < k * nI)
        mu0 = truth['muRef'] + fam['dAlpha'] + fam['priorErr']
        mu, tau, w, b, se_lb = (fit_fixed if FIXED else fit_marginal)(s[m], i[m], x[m], y[m], n, nI, fam['gamma'], mu0)
        th = theta_ml(s[m], i[m], x[m], y[m], n, w, b, fam['gamma'])
        res.append({'th': th, 'w': w, 'b': b, 'mu': mu, 'tau': tau, 'seb': b * se_lb})
    return res


_G = None
def _work(args):
    (r,) = args; truth, reps = _G; fams = truth['families']; F = len(fams)
    pre = prep(reps[r], truth); out = {}
    NS = [n for n in (20, 30, 40, 60) if n <= truth['S']]
    for design in DESIGNS:
        for n in NS:
            ft = fits_for(pre, truth, n, design); tt = np.array(reps[r]['theta'])[:n]
            th75 = [ft[f]['th'] + L75 * ft[f]['b'] for f in range(F)]; dd = [th75[f] - th75[0] for f in range(F)]
            d50 = [ft[f]['th'] - ft[0]['th'] for f in range(F)]
            out[(n, design)] = {'c': np.array([x.mean() for x in dd]), 'd': dd, 'c50': np.array([x.mean() for x in d50]), 'd50': d50, 'seb': [ft[f]['seb'] for f in range(F)],
                                'w': [ft[f]['w'] for f in range(F)], 'b': [ft[f]['b'] for f in range(F)],
                                'tau': [ft[f]['tau'] for f in range(F)], 'therr': [ft[f]['th'] - tt[:, f] for f in range(F)]}
    return out


def main():
    d = sys.argv[1]
    nmax = int(sys.argv[sys.argv.index('--reps') + 1]) if '--reps' in sys.argv else None
    truth, reps = load(d, nmax)
    fams = truth['families']; F = len(fams); R = len(reps)
    Eb = np.exp(truth['sdLogSlope'] ** 2 / 2)
    c75_true = np.array([(f['dAlpha'] - fams[0]['dAlpha']) + L75 * Eb * (f['b'] - fams[0]['b']) for f in fams])
    NS = [n for n in (20, 30, 40, 60) if n <= truth['S']]
    from multiprocessing import Pool
    jobs = [(d, r, n, design) for r in range(R) for design in DESIGNS for n in NS]
    global _G; _G = (truth, reps)
    with Pool(2) as pool: outs = pool.map(_work, [(r,) for r in range(R)], chunksize=1)
    est = {}
    res = {'model': 'fixed' if FIXED else 'marginal', 'R': R, 'assumptions': {k: truth[k] for k in ('sdSubject', 'sdSubjFam', 'sdLogSlope', 'lapseMax', 'lambdaAssumed', 'BLOCK')},
           'families': [{k: f[k] for k in ('id', 'nItems', 'gamma', 'dAlpha', 'b')} for f in fams], 'c75_true': c75_true.tolist(), 'deriv': [], 'conf': [], 'slope': []}
    for design in DESIGNS:
        tps = sum(DESIGNS[design][f['nItems']] * f['nItems'] for f in fams)
        for n in NS:
            link_err = np.zeros((R, F)); item_err = [[] for _ in range(F)]; lb = np.zeros((R, F)); th_err = [[] for _ in range(F)]; taus = np.zeros((R, F))
            for r in range(R):
                o = outs[r][(n, design)]
                est[(r, n, design)] = o
                link_err[r] = o['c'] - c75_true
                for f in range(F):
                    item_err[f].extend((o['w'][f] - np.array(fams[f]['w'])).tolist()); lb[r, f] = np.log(o['b'][f] / (fams[f]['b'] * Eb)); th_err[f].extend(o['therr'][f].tolist()); taus[r, f] = o['tau'][f]
            row = {'design': design, 'n': n, 'trials_per_subject': tps, 'by_family': {}}
            for f in range(F):
                row['by_family'][fams[f]['id']] = {'link_bias': float(link_err[:, f].mean()), 'link_rmse': float(np.sqrt((link_err[:, f] ** 2).mean())),
                    'item_rmse': float(np.sqrt(np.mean(np.square(item_err[f])))), 'item_p95': float(np.percentile(np.abs(item_err[f]), 95)),
                    'logb_bias': float(lb[:, f].mean()), 'logb_sd': float(lb[:, f].std(ddof=1)), 'theta_rmse': float(np.sqrt(np.mean(np.square(th_err[f])))), 'theta_bias': float(np.mean(th_err[f])), 'tau_mean': float(taus[:, f].mean())}
            res['deriv'].append(row)
    DELTA = 0.05
    c50_true = np.array([f['dAlpha'] - fams[0]['dAlpha'] for f in fams])
    for design in DESIGNS:
        for n1 in NS:
            for n2 in NS:
                tc = stats.t.ppf(0.95, n2 - 1); row = {'design': design, 'n1': n1, 'n2': n2}
                for name in ('q75_plugin', 'q75', 'q50'):
                    P = np.zeros((R, F), bool); PE = np.zeros((R, F), bool); half = np.zeros((R, F)); sdd = np.zeros((R, F)); resid = np.zeros((R, F))
                    for r in range(R):
                        e1 = est[(r, n1, design)]; e2 = est[((r + 1) % R, n2, design)]
                        for f in range(1, F):
                            if name == 'q50': dd = e2['d50'][f] - e1['c50'][f]; true_resid = c50_true[f] - e1['c50'][f]; extra = 0.0
                            else:
                                dd = e2['d'][f] - e1['c'][f]; true_resid = c75_true[f] - e1['c'][f]
                                extra = 0.0 if name == 'q75_plugin' else L75 ** 2 * (e2['seb'][f] ** 2 + e2['seb'][0] ** 2)   # incerteza das inclinações
                            m = dd.mean(); se = np.sqrt(dd.var(ddof=1) / n2 + extra)
                            P[r, f] = (m - tc * se > -DELTA) and (m + tc * se < DELTA)
                            m2 = m - true_resid + DELTA                            # mesmo ruído, resíduo verdadeiro = +Δ
                            PE[r, f] = (m2 - tc * se > -DELTA) and (m2 + tc * se < DELTA)
                            half[r, f] = tc * se; sdd[r, f] = dd.std(ddof=1); resid[r, f] = true_resid
                    row[name] = {'power_by_family': {fams[f]['id']: float(P[:, f].mean()) for f in range(1, F)}, 'power_all': float(P[:, 1:].all(1).mean()),
                                 'power_min': float(P[:, 1:].mean(0).min()), 'power_mean': float(P[:, 1:].mean()), 'false_equiv_at_delta': float(PE[:, 1:].mean()),
                                 'ci90_half_mean': float(half[:, 1:].mean()), 'sd_diff_mean': float(sdd[:, 1:].mean()), 'resid_rmse': float(np.sqrt((resid[:, 1:] ** 2).mean()))}
                res['conf'].append(row)
    for f in range(1, F):
        db = Eb * (fams[f]['b'] - fams[0]['b'])
        res['slope'].append({'family': fams[f]['id'], 'b': fams[f]['b'], 'b_ref': fams[0]['b'], 'resid_q50_true': float(-L75 * db), 'resid_q90_true': float((L90 - L75) * db)})
    json.dump(res, open(os.path.join(d, 'analysis_' + res['model'] + '.json'), 'w'), indent=1)

    g10, g4 = ['L10a', 'L10b'], ['S4a', 'S4b', 'S4c', 'S4d', 'S4e']
    print(f"SIMULAÇÃO ({res['model']}) — {R} réplicas; DP sujeito×família {truth['sdSubjFam']}; DP entre sujeitos {truth['sdSubject']}; DP do item 0,03; lapso verdadeiro 0–{truth['lapseMax']} (assumido 0,02); mini-blocos de {truth['BLOCK']}\n")
    print("A. DERIVAÇÃO — fator de ligação em Th_q75 (RMSE e viés, logMAR), fator por item (RMSE), inclinação (viés de log b)")
    print("desenho (tent. por track 4/8/10 itens)  tent/suj   n | ligação RMSE 10it  4it | viés lig. máx | item RMSE 8it 10it 4it | P95 item 10it | viés log b: 8it 10it 4it")
    for row in res['deriv']:
        bf = row['by_family']; av = lambda ids, key: float(np.mean([bf[i][key] for i in ids]))
        print(f"{row['design']:22s} {row['trials_per_subject']:5d} {row['n']:4d} |   {av(g10,'link_rmse'):.4f}  {av(g4,'link_rmse'):.4f} |   {max(abs(bf[i]['link_bias']) for i in g10+g4):.4f}    | {bf['REF8']['item_rmse']:.4f} {av(g10,'item_rmse'):.4f} {av(g4,'item_rmse'):.4f} |   {av(g10,'item_p95'):.4f}   | {bf['REF8']['logb_bias']:+.3f} {av(g10,'logb_bias'):+.3f} {av(g4,'logb_bias'):+.3f}")
    print("\nB. CONFIRMAÇÃO — TOST Δ = 0,05; amostra independente n2; fatores da derivação (n1). Três testes:")
    print("   q75* = Th_q75 com a incerteza das inclinações no erro-padrão (primário); q75 plug-in = sem ela; q50 = ponto médio da curva")
    print("desenho                  n1  n2 | q75*: poder médio / menor / todas | falso equiv. || q75 plug-in: poder / falso || q50: poder / falso | meia-largura IC90 q75* | DP dif.")
    for c in res['conf']:
        if c['n1'] == 40 or c['n1'] == c['n2']:
            a_, p_, q_ = c['q75'], c['q75_plugin'], c['q50']
            print(f"{c['design']:22s} {c['n1']:4d} {c['n2']:3d} |   {a_['power_mean']:.2f} / {a_['power_min']:.2f} / {a_['power_all']:.2f}   |   {a_['false_equiv_at_delta']:.3f}   ||   {p_['power_mean']:.2f} / {p_['false_equiv_at_delta']:.3f}   ||  {q_['power_mean']:.2f} / {q_['false_equiv_at_delta']:.3f} |   {a_['ci90_half_mean']:.4f}   | {a_['sd_diff_mean']:.4f}")
    print("\nC. INCLINAÇÃO — resíduo verdadeiro depois de igualar em q = 0,75 (logMAR)")
    for s in res['slope']: print(f"  {s['family']}: b = {s['b']:.2f} (âncora {s['b_ref']:.2f})  resíduo em q50 = {s['resid_q50_true']:+.3f}   em q90 = {s['resid_q90_true']:+.3f}")


if __name__ == '__main__':
    main()
