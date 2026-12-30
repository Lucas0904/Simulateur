# Livrée rouge de F-HLMD, DR500 Président : python3 hlmd.py (sorties dans /tmp). Rouge demandé ; dessin des filets estimé, faute de photo lisible.
from livree import *
R=hx('b5161c');W=hx('f0efec');N=hx('f4f3ef')
imm=texte('F-HLMD','BarlowSemiCondensed-SemiBold.ttf',500);pre=texte('Président','Yellowtail-Regular.ttf',300);dr=texte('DR500','BarlowSemiCondensed-SemiBold.ttf',300,0,.25);rob=texte('ROBIN','BarlowCondensed-SemiBold.ttf',300,6)
def L(q):
    x,y,z,I=[q[k] for k in 'xyzI'];C=np.broadcast_to(R,x.shape+(3,)).copy()
    fl=q['flanc']&(I!=3)
    # deux filets blancs, coupés par l'immatriculation, qui remontent vers la dérive
    s=y-(YW-.055)-.10*np.clip((z-1.7)/1.0,0,1)**2;m=fl&(z>-3.02)&~((z>.22)&(z<1.68))&~((z>-2.42)&(z<-1.66));C[m&(abs(s)<.013)]=W;C[m&(abs(s+.036)<.005)]=W
    C=script(q,C,imm,.29,1.60,YW-.165,YW+.095,N)
    C=script(q,C,pre,-2.36,-1.73,YW-.115,YW+.045,W);C=script(q,C,dr,-1.40,-1.08,YW-.165,YW-.095,W)
    # dérive : deux bandes blanches parallèles au bord d'attaque
    de=q['derive']&(y>.3);k=z-.73*(y-.33);C[de&(k>2.80)&(k<2.875)]=W;C[de&(k>2.90)&(k<2.915)]=W
    return C
L.base=R;L.lisse=lambda q:q['flanc']&(q['z']>-1.45)&(q['z']<.24)&(q['y']<YW-.02)&(q['y']>YW-.25)
if __name__=='__main__': fuselage(L,'/tmp/hlmd-fuselage');ailes('/tmp/hlmd-wings',R,W,imm,hx('b5161c'),bout=9)
