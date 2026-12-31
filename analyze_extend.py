#!/usr/bin/env python3
"""analyze_extend.py — (1) amostras maiores juntando sujeitos de réplicas diferentes (são independentes e da mesma população);
(2) exporta os fatores estimados (ligação + item) para a simulação da fase de confirmação com tamanhos corrigidos;
(3) analisa essa fase de confirmação real (sim/conf), se existir.   SIMULAÇÃO de planejamento.
Uso: python3 analyze_extend.py sim/deriv [sim/conf]"""
import sys, json, os, numpy as np
from scipy import stats
from multiprocessing import Pool
import analyze_study as A

DES = os.environ.get('DESIGN', 'N80 (80/80/100)'); DELTA = 0.05; L75 = A.L75   # DESIGN='N40 (40/40/50)' python3 analyze_extend.py sim/deriv

def merged_fit(args):
    truth, reps_idx, n, reps = args
    fams = truth['families']; F = len(fams); out = []
    for fi, fam in enumerate(fams):
        S_, I_, X_, Y_ = [], [], [], []; off = 0
        for ri in reps_idx:
            s, i, x, y, order = A.prep(reps[ri], truth)[fi]; nI = fam['nItems']; k = A.DESIGNS[DES][nI]
            take = min(truth['S'], n - off)
            m = (s < take) & (order < k * nI)
            S_.append(s[m] + off); I_.append(i[m]); X_.append(x[m]); Y_.append(y[m]); off += take
            if off >= n: break
        s = np.concatenate(S_); i = np.concatenate(I_); x = np.concatenate(X_); y = np.concatenate(Y_)
        mu, tau, w, b, se_lb = A.fit_marginal(s, i, x, y, n, fam['nItems'], fam['gamma'], truth['muRef'] + fam['dAlpha'] + fam['priorErr'])
        th = A.theta_ml(s, i, x, y, n, w, b, fam['gamma'])
        out.append({'th': th, 'w': w, 'b': b, 'seb': b * se_lb})
    th75 = [o['th'] + L75 * o['b'] for o in out]
    return {'d': [t - th75[0] for t in th75], 'c': np.array([(t - th75[0]).mean() for t in th75]), 'seb': [o['seb'] for o in out], 'w': [o['w'] for o in out], 'b': [o['b'] for o in out]}

def tost(dd, extra, n):
    tc = stats.t.ppf(0.95, n - 1); m = dd.mean(); se = np.sqrt(dd.var(ddof=1) / n + extra)
    return m, tc * se

def main():
    d = sys.argv[1]; truth, reps = A.load(d); fams = truth['families']; F = len(fams); R = len(reps)
    Eb = np.exp(truth['sdLogSlope'] ** 2 / 2)
    c_true = np.array([(f['dAlpha'] - fams[0]['dAlpha']) + L75 * Eb * (f['b'] - fams[0]['b']) for f in fams])
    out = {'design': DES, 'R': R, 'grid': []}
    fits = {}
    for n in (40, 60, 80, 110):
        with Pool(2) as pool:
            fits[('D', n)] = pool.map(merged_fit, [(truth, [r, (r + 1) % R], n, reps) for r in range(R)])        # derivação: réplicas r, r+1
            fits[('C', n)] = pool.map(merged_fit, [(truth, [(r + 2) % R, (r + 3) % R], n, reps) for r in range(R)])  # confirmação: r+2, r+3
        sys.stderr.write(f'n={n} ok\n')
    print(f"EXTENSÃO — desenho {DES}; {R} réplicas compostas (derivação e confirmação sempre com sujeitos diferentes)\n")
    print(" n1   n2 | erro do fator de ligação (RMSE) | erro por item (RMSE) | poder TOST q75*: médio / menor / todas as 7 | falso equiv. (resíduo = Δ) | meia-largura IC90")
    for n1 in (40, 60, 80, 110):
        link = np.array([fits[('D', n1)][r]['c'] - c_true for r in range(R)])[:, 1:]
        item = np.concatenate([np.concatenate([fits[('D', n1)][r]['w'][f] - np.array(fams[f]['w']) for f in range(F)]) for r in range(R)])
        for n2 in (40, 60, 80, 110):
            P = np.zeros((R, F), bool); PE = np.zeros((R, F), bool); H = np.zeros((R, F))
            for r in range(R):
                e1, e2 = fits[('D', n1)][r], fits[('C', n2)][r]
                for f in range(1, F):
                    dd = e2['d'][f] - e1['c'][f]; m, h = tost(dd, L75 ** 2 * (e2['seb'][f] ** 2 + e2['seb'][0] ** 2), n2)
                    P[r, f] = abs(m) + h < DELTA; m2 = m - (c_true[f] - e1['c'][f]) + DELTA; PE[r, f] = (m2 - h > -DELTA) and (m2 + h < DELTA); H[r, f] = h
            row = {'n1': n1, 'n2': n2, 'link_rmse': float(np.sqrt((link ** 2).mean())), 'link_bias_max': float(np.abs(link.mean(0)).max()), 'item_rmse': float(np.sqrt((item ** 2).mean())),
                   'power_mean': float(P[:, 1:].mean()), 'power_min': float(P[:, 1:].mean(0).min()), 'power_all': float(P[:, 1:].all(1).mean()),
                   'false_equiv': float(PE[:, 1:].mean()), 'half': float(H[:, 1:].mean())}
            out['grid'].append(row)
            print(f"{n1:4d} {n2:4d} |            {row['link_rmse']:.4f}             |        {row['item_rmse']:.4f}        |        {row['power_mean']:.2f} / {row['power_min']:.2f} / {row['power_all']:.2f}           |          {row['false_equiv']:.3f}           |   {row['half']:.4f}")
    # (2) fatores para a confirmação com tamanhos corrigidos: derivação n1 = 60 (réplicas r, r+1), ligação em Th_q75 + item
    corr = {}
    for r in range(R):
        e = fits[('D', 60)][r]; corr[str(r)] = {fams[f]['id']: [round(float(e['c'][f] + e['w'][f][j]), 4) for j in range(fams[f]['nItems'])] for f in range(F)}
    tag = DES.split()[0]
    if tag == 'N80': json.dump(corr, open(os.path.join(d, 'corr_n60.json'), 'w'))
    json.dump(out, open(os.path.join(d, 'analysis_extend_' + tag + '.json'), 'w'), indent=1)
    # (3) confirmação real
    if len(sys.argv) > 2 and os.path.exists(os.path.join(sys.argv[2], 'truth.json')):
        t2, reps2 = A.load(sys.argv[2]); n2 = t2['S']; R2 = len(reps2)
        A_ = {'c': [], 'w': [], 'pass': []}
        for r, rep in enumerate(reps2):
            e = merged_fit((t2, [r], n2, reps2)); A_['c'].append(e['c']); A_['w'].append(np.concatenate(e['w']))
            ps = []
            for f in range(1, F):
                m, h = tost(e['d'][f], L75 ** 2 * (e['seb'][f] ** 2 + e['seb'][0] ** 2), n2); ps.append(abs(m) + h < DELTA)
            A_['pass'].append(ps)
        c = np.array(A_['c'])[:, 1:]; w = np.array(A_['w']); p = np.array(A_['pass'])
        res2 = {'R': R2, 'n2': n2, 'resid_family_mean_abs': float(np.abs(c).mean()), 'resid_family_rmse': float(np.sqrt((c ** 2).mean())), 'resid_family_max': float(np.abs(c).max()),
                'resid_item_rmse': float(np.sqrt((w ** 2).mean())), 'item_sd_before': float(np.sqrt(np.mean(np.concatenate([np.square(f['w']) for f in fams])))),
                'family_range_before': float(np.ptp(c_true)), 'tost_pass_rate': float(p.mean()), 'tost_all_rate': float(p.all(1).mean())}
        json.dump(res2, open(os.path.join(sys.argv[2], 'analysis_conf.json'), 'w'), indent=1)
        print(f"\nCONFIRMAÇÃO COM TAMANHOS CORRIGIDOS (sessão real, {R2} réplicas, n2 = {n2}, fatores da derivação com n1 = 60)")
        print(f"  antes da correção: faixa entre famílias {res2['family_range_before']:.3f} logMAR; DP entre itens {res2['item_sd_before']:.3f}")
        print(f"  depois: resíduo entre famílias RMSE {res2['resid_family_rmse']:.4f} (máx {res2['resid_family_max']:.4f}); resíduo por item RMSE {res2['resid_item_rmse']:.4f}")
        print(f"  TOST q75* aprovado em {100 * res2['tost_pass_rate']:.0f}% das famílias; todas as 7 em {100 * res2['tost_all_rate']:.0f}% das réplicas")

if __name__ == '__main__':
    main()
