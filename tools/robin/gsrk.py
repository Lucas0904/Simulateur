# Livrée de F-GSRK, DR400/120 Dauphin 2+2, d'après une photo : python3 gsrk.py (sorties dans /tmp)
from livree import *
B=hx('2a67a8');M=hx('8a7452');W=hx('ecedec');N=hx('26272a')
imm=texte('F-GSRK','BarlowSemiCondensed-SemiBold.ttf',500);dau=texte('Dauphin','Yellowtail-Regular.ttf',300);dd=texte('2 2','BarlowSemiCondensed-SemiBold.ttf',300,0,.3);rob=texte('ROBIN','BarlowCondensed-SemiBold.ttf',300,6)
def L(q):
    x,y,z,I=[q[k] for k in 'xyzI'];nx,ny=q['nx'],q['ny'];C=np.broadcast_to(W,x.shape+(3,)).copy()
    def P(m,c): C[m]=c
    P((I==3),B); P((I==2)&(z<-1.78)&(y>YW)&~q['ventre'],B); P((I==24)&(z<-1.78)&(y>YW+.005)&(y<.62)&(z<-1.45-.75*(y-YW)*0),B)
    fl=q['flanc']&(I==2)|(q['flanc']&(I==24))
    zc,yc=2.45,YW+.16;dz=z-zc;t=np.where(dz<0,yc-y,np.where(y<yc,np.hypot(dz,y-yc),dz))
    # bande bleue arrière, coupée par l'immatriculation
    ar=(z>-.36+(y-YW)*.5)&~((z>.24)&(z<1.63));P(fl&ar&(t>.057)&(t<.16)&(y<.3),B)
    b0,b1=.222,.385;mi=(b0+b1)/2;br=fl&(t>b0)&(t<b1)&(abs(t-mi)>.0055)&(y<.3)&~((z>.24)&(z<1.63))
    # nez : le bas des bandes s'arrondit
    e=np.clip((-2.86-z)/.22,0,1);br&=(z>-3.08)&(y>YW-.225+.10*(1-np.sqrt(1-e**2)));P(br,M)
    C=script(q,C,imm,.27,1.60,YW-.18,YW+.103,N)
    # Dauphin 2 2, dans la bande
    txt=fl&(z>-2.335)&(z<-1.905)&(abs(t-mi)<.012);C[txt]=M
    w=.40;g=lambda f:f
    def ecrit(C,a,f0,f1,y0,y1): # f : 0 au début du mot
        z0=-2.32;z1=-1.92;return script(dict(q,z=np.where(x<0,z,z)),C,a,z0+(z1-z0)*f0 if 0 else z0,z1,y0,y1,W)
    d=np.zeros((dau.shape[0],int(dau.shape[1]*1.42)));d[:,:dau.shape[1]]=dau;h2=int(dau.shape[0]*.62);im=np.asarray(Image.fromarray((dd*255).astype(np.uint8)).resize((int(dau.shape[1]*.34),h2)))/255.;d[int(dau.shape[0]*.08):int(dau.shape[0]*.08)+h2,int(dau.shape[1]*1.07):int(dau.shape[1]*1.07)+im.shape[1]]=im
    C=script(q,C,d,-2.315,-1.925,YW-.143-.052,YW-.143+.052,W)
    # dérive
    de=q['derive']&(y>.3);s=z-.73*(y-.33);C[de&(s>2.563)&(s<2.80)]=B;m=de&(s>2.876)&(s<3.02);C[m&(abs(s-2.948)>.006)]=M
    # ROBIN le long de la bande : u le long de la montée
    ln=np.hypot(.73,1);u=((y-.55)*1+(z-(2.948+.73*(.55-.33)))*.73)/ln;v=((z-(2.948+.73*(y-.33))))/ln
    um=np.where(x<0,(u+.02)/.24,1-(u+.02)/.24);vm=np.where(x<0,.5-v/.075,.5+v/.075)
    k=de&(um>-.06)&(um<1.06)&(abs(s-2.948)<.012);C[k]=M;C=mix(C,pose(rob,um,vm)*de,W);return C
L.base=W;L.lisse=lambda q:q['flanc']&(q['z']>-1.1)&(q['z']<.24)&(q['y']<YW-.02)&(q['y']>YW-.25)
if __name__=='__main__': fuselage(L,'/tmp/gsrk-fuselage');ailes('/tmp/gsrk-wings',B,W,imm,N)
