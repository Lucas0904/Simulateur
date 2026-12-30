"""Îles des Petites Antilles : cadres (ouest, sud, est, nord) communs aux outils et au simulateur (js/antilles.js)."""
B = {'AXA': [-63.2, 18.13, -62.90, 18.31], 'SXM': [-63.17, 17.98, -62.97, 18.13], 'SBH': [-62.96, 17.85, -62.77, 17.99], 'SAB': [-63.27, 17.60, -63.19, 17.67], 'EUX': [-63.02, 17.45, -62.92, 17.54], 'SKN': [-62.88, 17.07, -62.52, 17.43], 'ANU': [-61.92, 16.97, -61.65, 17.19],
     'BBQ': [-61.90, 17.53, -61.71, 17.75], 'MNI': [-62.26, 16.66, -62.13, 16.84], 'DOM': [-61.50, 15.18, -61.22, 15.66], 'SLU': [-61.10, 13.69, -60.86, 14.13], 'SVD': [-61.30, 13.10, -61.10, 13.40], 'GRE': [-61.50, 12.40, -61.15, 13.05], 'GND': [-61.82, 11.96, -61.56, 12.27], 'BGI': [-59.67, 13.02, -59.40, 13.35]}
MGRS = {'AXA': ['20QMF', '20QNF'], 'SXM': ['20QNF', '20QNE', '20QMF', '20QME'], 'SAB': ['20QME'], 'EUX': ['20QNE', '20QME'], 'SKN': ['20QNE', '20QND'], 'ANU': ['20QPD', '20QPE'], 'BBQ': ['20QPE'], 'MNI': ['20QND'], 'DOM': ['20PPB', '20PPC'], 'SLU': ['20PQA'], 'SVD': ['20PQV', '20PPV'], 'GRE': ['20PPV', '20PPU', '20PQV', '20PQU'], 'GND': ['20PPU'], 'BGI': ['21PTQ']}
IGN = {'GP': [-61.85, 15.80, -60.95, 16.55], 'MQ': [-61.26, 14.36, -60.78, 14.91]}  # la BD TOPO y est complète
TOPO = list(B)
def trous(x, y, z): return True  # tuile à fabriquer ; les cadres n'empiètent pas sur la Guadeloupe ni la Martinique
