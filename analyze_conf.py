#!/usr/bin/env python3
"""analyze_conf.py — fase de confirmação simulada com a sessão real e tamanhos corrigidos (fatores da derivação, n1 = 60).
Uso: python3 analyze_conf.py sim/conf"""
import sys, json, os, numpy as np
import analyze_study as A, analyze_extend as E
d = sys.argv[1]; t2, reps2 = A.load(d); fams = t2['families']; F = len(fams); n2 = t2['S']; R2 = len(reps2); L75 = A.L75
Eb = np.exp(t2['sdLogSlope'] ** 2 / 2)
c_true = np.array([(f['dAlpha'] - fams[0]['dAlpha']) + L75 * Eb * (f['b'] - fams[0]['b']) for f in fams])
C, W, P, H = [], [], [], []
for r in range(R2):
    e = E.merged_fit((t2, [r], n2, reps2)); C.append(e['c'][1:]); W.append(np.concatenate(e['w']))
    ps, hs = [], []
    for f in range(1, F):
        m, h = E.tost(e['d'][f], L75 ** 2 * (e['seb'][f] ** 2 + e['seb'][0] ** 2), n2); ps.append(abs(m) + h < 0.05); hs.append(h)
    P.append(ps); H.append(hs)
C = np.array(C); W = np.array(W); P = np.array(P)
res = {'R': R2, 'n2': n2, 'family_range_before': float(np.ptp(c_true)), 'family_sd_before': float(np.sqrt(np.mean(c_true[1:] ** 2))),
       'item_sd_before': float(np.sqrt(np.mean(np.concatenate([np.square(f['w']) for f in fams])))),
       'resid_family_rmse': float(np.sqrt((C ** 2).mean())), 'resid_family_max': float(np.abs(C).max()), 'resid_family_mean': float(C.mean()),
       'resid_item_rmse': float(np.sqrt((W ** 2).mean())), 'tost_pass_rate': float(P.mean()), 'tost_all_rate': float(P.all(1).mean()), 'half_mean': float(np.mean(H))}
json.dump(res, open(os.path.join(d, 'analysis_conf.json'), 'w'), indent=1)
print(f"CONFIRMAÇÃO COM TAMANHOS CORRIGIDOS (sessão real; {R2} réplicas; n2 = {n2}; fatores da derivação com n1 = 60) — SIMULAÇÃO")
print(f"  antes: diferença entre famílias e âncora, RMS {res['family_sd_before']:.3f} (faixa {res['family_range_before']:.3f}) logMAR; DP entre itens {res['item_sd_before']:.3f}")
print(f"  depois: resíduo família−âncora RMS {res['resid_family_rmse']:.4f} (média {res['resid_family_mean']:+.4f}; máx {res['resid_family_max']:.4f}); resíduo por item RMS {res['resid_item_rmse']:.4f}")
print(f"  TOST q75* aprovado em {100 * res['tost_pass_rate']:.0f}% dos testes de família; todas as 7 juntas em {100 * res['tost_all_rate']:.0f}% das réplicas; meia-largura IC90 {res['half_mean']:.4f}")
