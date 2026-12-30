# Repeint fuselage et ailes du DR400 à partir des positions 3D de chaque point de la planche.
# Planches d'origine (assets/dr400 au commit 25f1955) attendues dans /tmp/orig.
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd
from pos import carte
from polices import police
hx=lambda h:np.array([int(h[i:i+2],16) for i in (0,2,4)],np.float32)
def texte(t,font,h=400,gras=0,ital=0):
    f=police(font,h);b=f.getbbox(t,stroke_width=gras);im=Image.new('L',(b[2]-b[0]+8,b[3]-b[1]+8),0);ImageDraw.Draw(im).text((4-b[0],4-b[1]),t,font=f,fill=255,stroke_width=gras)
    if ital: w,hh=im.size;im=im.transform((int(w+hh*ital),hh),Image.AFFINE,(1,ital,-hh*ital,0,1,0),Image.BICUBIC)
    a=np.asarray(im)/255.;r=np.where(a.max(1)>.2)[0];c=np.where(a.max(0)>.2)[0];return a[r[0]:r[-1]+1,c[0]:c[-1]+1]
def pose(a,u,v): # u,v : 0..1 dans le cadre (v vers le haut)
    ok=(u>=0)&(u<1)&(v>=0)&(v<1);o=np.zeros(u.shape,np.float32);h,w=a.shape
    o[ok]=a[np.clip(((1-v[ok])*h).astype(int),0,h-1),np.clip((u[ok]*w).astype(int),0,w-1)];return o
mix=lambda C,m,c:C*(1-m[...,None])+c*m[...,None]
YW=.113
def detail(L):
    g=nd.grey_closing(L,7);d=np.clip(L/np.maximum(g,.02),0,1);d[nd.binary_dilation(g<.62,iterations=7)]=1;return d
def bas(im,k=2): return np.asarray(im.resize((im.width//k,im.height//k),Image.LANCZOS)) 
def remplit(C,m,n=14):
    i=nd.distance_transform_edt(~m,return_distances=True,return_indices=True);d,(a,b)=i[0],i[1];o=C.copy();z=(~m)&(d<n);o[z]=C[a[z],b[z]];return o,m|z
def fuselage(livree,sortie,k=2):
    O=np.asarray(Image.open('/tmp/orig/fuselage.webp').convert('RGB')).astype(np.float32);N=O.shape[0]
    P,I,NX=carte('fuselage',[2,3,23,24],N*k)
    up=lambda a:np.repeat(np.repeat(a,k,0),k,1)
    L=O.max(2)/255;s=(O.max(2)-O.min(2))/255;jaune=(O[...,0]-O[...,2]>70)
    D=up(detail(L));x,y,z=P[...,0],P[...,1],P[...,2];ok=I>=0;x,y,z=[np.where(ok,a,0) for a in (x,y,z)]
    nx,ny=np.abs(NX[...,0]),NX[...,1]
    zone=up((np.arange(N)[:,None]*0+np.arange(N)[None])*0+np.arange(N)[:,None]+0*O[...,0].astype(int))
    yy,xx=np.mgrid[0:N*k,0:N*k]/k
    flanc=((yy>445)&(yy<830)|(yy>815)&(yy<1200))&(I!=3); derive=(yy>1455)&(xx>1045)&(xx<2048)&((y>.3)|(I==23))
    ventre=(yy>1270)&(yy<1610)&(xx<1980)&~derive
    J=up(jaune);Lu=up(L);clair=Lu>.62;peint=ok&(J|clair|(flanc&(y<YW+.03))|derive)
    peint&=~((yy<85)&(xx<1075));peint&=~((yy>1160)&(yy<1310)&(xx>1120))
    peint&=~((yy>1560)&(xx<1045))&~((yy>1720)&(xx>1380)&(xx<1650))&~((yy>1870)&(xx>1600)&(xx<1880));peint|=ok&J|(I==23)&(Lu>.15)
    # ouvertures sombres et montants de la verrière gardés
    mont=flanc&(y>YW+.03)&~J;peint&=~mont
    D=np.where(derive&(y>.32),1,D)
    q=dict(x=x,y=y,z=z,nx=nx,ny=ny,I=I,ventre=ventre,derive=derive,flanc=flanc)
    if hasattr(livree,'lisse'): D=np.where(livree.lisse(q),1,D) # zones sans les détails gravés de la planche d'origine
    C=livree(q)
    R=up(O).copy();C=C*D[...,None]
    R[peint]=C[peint]
    v=ventre&~peint&ok;R[v]=R[v]*.55+np.minimum(livree.base,235)*.40
    # marges des îlots : prolonge la peinture au bord
    gris=(xx<2048)&~ok&(J|((Lu>.7)&(s.repeat(k,0).repeat(k,1)<.06)&((yy<1300)|derive)))
    i=nd.distance_transform_edt(~peint,return_indices=True);gris|=~ok&(i[0]<5*k)&(Lu>.6)
    d,(a,b)=i;z2=gris&(d<16*k);R[z2]=C[a[z2],b[z2]]
    im=Image.fromarray(np.clip(R,0,255).astype(np.uint8)).resize((N,N),Image.LANCZOS)
    im.save(sortie+'.png');im.save(sortie+'.webp',quality=90,method=6);return im
def cote(q): return q['x']<0
def script(q,C,a,z0,z1,y0,y1,c,g=None): # écrit de part et d'autre, lisible des deux côtés ; g : pente
    u=np.where(q['x']<0,(q['z']-z0)/(z1-z0),(z1-q['z'])/(z1-z0));v=(q['y']-y0)/(y1-y0);m=pose(a,u,v)*(q['nx']>.6);return mix(C,m,c)

def ailes(sortie,bleu,blanc,immat,noir,bout=4.2,k=2):
    O=np.asarray(Image.open('/tmp/orig/wings.webp').convert('RGB')).astype(np.float32);N=O.shape[0];P,I,_=carte('wings',[0,1,4,5,6,7,14,25],N)
    O=O.copy();J=(O[...,0]-O[...,2]>60)&(O[...,0]>150)&(O[...,1]>105);J&=~((np.arange(N)[:,None]>546)&(np.arange(N)[:,None]<740)&(np.arange(N)[None]>585)&(np.arange(N)[None]<690))
    ii=nd.distance_transform_edt(I<0,return_indices=True)[1];X=np.abs(np.nan_to_num(P[...,0]))[ii[0],ii[1]]
    L=O.max(2);yy,xx=np.mgrid[0:N,0:N]
    r=(xx>838)&(xx<922)&(yy>508)&(yy<892)&(L<205);O[r]=206 # ancienne immatriculation sous l'aile
    L=O.max(2);s=O.max(2)-O.min(2);g=(s<14)&(L>120)&~((xx>505)&(yy>480)&(yy<546)&(xx<695))&~((xx>340)&(xx<420)&(yy>330)&(yy<495));base=np.where(L>214,232,200);f=np.clip(L/base,0,1.06)
    O[g]=(f[...,None]*np.where((L>214)[...,None],blanc,blanc*.93))[g]
    fj=np.clip(O[...,0]/235,.8,1.06);c=np.where((X>bout)[...,None],blanc,bleu);O[J]=(c*fj[...,None])[J]
    im=Image.fromarray(np.clip(O,0,255).astype(np.uint8))
    a=Image.fromarray((immat*255).astype(np.uint8)).resize((370,74),Image.LANCZOS).rotate(-90,expand=True);im.paste(tuple(int(v) for v in noir),(843,515),a)
    im.save(sortie+'.png');im.save(sortie+'.webp',quality=90,method=6)
