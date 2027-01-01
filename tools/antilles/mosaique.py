"""Mosaïque Sentinel-2 sans nuage, 10 m, par île : médiane des passages dégagés (2022 à 2026)."""
import warnings;warnings.filterwarnings('ignore')
import sys,re,json,os,math,urllib.request,numpy as np,concurrent.futures as cf
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='2',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',VSI_CACHE='TRUE')
import rasterio;from rasterio.vrt import WarpedVRT;from rasterio.windows import from_bounds;from rasterio.enums import Resampling;from rasterio.transform import from_origin
from iles import B, MGRS as T
W=2*math.pi*6378137;X=lambda lo:(lo/360+.5);Y=lambda la:.5-math.log(math.tan(math.pi/4+math.radians(la)/2))/(2*math.pi)
R='https://sentinel-cogs.s3.us-west-2.amazonaws.com/';P='sentinel-s2-l2a-cogs/'
g=lambda u:urllib.request.urlopen(u,timeout=60).read()
def ls(p): return re.findall(r'<Prefix>([^<]+/)</Prefix></CommonPrefixes>',g(R+'?list-type=2&delimiter=/&prefix='+p).decode())
def scenes(t):
    z,a,b=t[:2],t[2],t[3:];q=[f'{P}{z}/{a}/{b}/{y}/{m}/' for y in range(2022,2027) for m in range(1,13)]
    with cf.ThreadPoolExecutor(24) as ex:
        S=[s for L in ex.map(ls,q) for s in L]
        def c(s):
            try:
                n=s.split('/')[-2];d=json.loads(g(R+s+n+'.json'));p=d['properties'];return None if p.get('s2:nodata_pixel_percentage',0)>70 else (s,p['eo:cloud_cover'],d['properties'].get('earthsearch:boa_offset_applied',True),d['assets'])
            except Exception: return None
        return [q for q in ex.map(c,S) if q]
def grid(k,Z=14):
    b=B[k];n=2**Z;x0,x1=int(X(b[0])*n),int(X(b[2])*n)+1;y0,y1=int(Y(b[3])*n),int(Y(b[1])*n)+1;return x0,y0,x1,y1
def lit(s,band,k,res):
    x0,y0,x1,y1=grid(k);n=2**14;px=W/n/256*(256/res);w,h=(x1-x0)*res,(y1-y0)*res
    tr=from_origin(x0*W/n-W/2,W/2-y0*W/n,px,px)
    with rasterio.open('/vsicurl/'+R+s[0]+band+'.tif') as d, WarpedVRT(d,crs='EPSG:3857',transform=tr,width=w,height=h,resampling=Resampling.nearest if band=='SCL' else Resampling.cubic) as v: return v.read(1)
def pct(a,p): # centile sans les vides, par tri (np.nanpercentile passe point par point, très lent)
    s=np.sort(a,0);n=(~np.isnan(a)).sum(0);t=np.maximum(n-1,0)*p/100;i=t.astype(int);j=np.minimum(i+1,np.maximum(n-1,0));f=(t-i).astype(np.float32)
    return np.take_along_axis(s,i[None],0)[0]*(1-f)+np.take_along_axis(s,j[None],0)[0]*f
if __name__=='__main__':
    for k in sys.argv[1:] or B:
        f=f's2/{k}.npy'
        if os.path.exists(f): continue
        L=[]
        for t in T[k]:
            cj=f's2/{t}.json'
            if not os.path.exists(cj): json.dump([(a,b,c) for a,b,c,_ in scenes(t)],open(cj,'w'))
            L+=sorted([q for q in json.load(open(cj)) if q[2]],key=lambda q:q[1])[:80//len(T[k])**.5.__trunc__() if 0 else int(80/len(T[k])**.5)]
        def scl(s):
            try:
                m=lit(s,'SCL',k,128)
                if (m>0).mean()<=(.7 if len(T[k])==1 else .12): return s,None
                a=lit(s,'B04',k,32);b=lit(s,'B02',k,32);t=m[2::4,2::4];t=np.isin(t,(4,5))&(a>0) # certains passages ont le décalage radiométrique retiré deux fois (tout noir) ou pas du tout (voilé)
                if t.sum()<30 or (a[t]<30).mean()>.04 or (b[t]<30).mean()>.04 or np.percentile(a[t],5)>800 or np.percentile(b[t],5)>800: return s,None
                return s,m
            except Exception as e: return s,None
        with cf.ThreadPoolExecutor(16) as ex: M=[q for q in ex.map(scl,L) if q[1] is not None and (q[1]>0).mean()>(.7 if len(T[k])==1 else .12)][:200]
        from scipy.ndimage import binary_dilation
        ok=[]
        for s,m in M:
            v=(m==4)|(m==5)|(m==6)|(m==7)|(m==2);v&=~binary_dilation(np.isin(m,(3,8,9,10)),iterations=5);ok.append(v)
        terre=np.mean([np.isin(m,(4,5)) for _,m in M],0)>.12
        n=np.zeros(terre.shape,int);ch=[]
        rest=list(range(len(M)))
        while rest and len(ch)<{1:20,2:30}.get(len(T[k]),36): # passages qui dégagent le plus de terre encore mal couverte
            sc=[((ok[i]&terre)*(1/(1+n)**1.5)).sum() for i in rest];b=int(np.argmax(sc))
            if sc[b]<20: break
            i=rest.pop(b);ch.append(i);n+=ok[i]
        print(k,len(L),'passages,',len(ch),'gardés, terre vue en médiane',np.median(n[terre]),'jamais',round((n[terre]==0).mean(),4),'moins de 3',round((n[terre]<3).mean(),4),flush=True)
        H,Wd=terre.shape[0]*2,terre.shape[1]*2;fm=f's2/{k}.tmp';Q=np.memmap(fm,np.uint16,'w+',shape=(len(ch),3,H,Wd))
        def rgb(a):
            n,i=a
            for _ in range(3):
                try:
                    for c,b in enumerate(('B04','B03','B02')): Q[n,c]=lit(M[i][0],b,k,256)
                    return i
                except Exception as e: err=e
            print(err);Q[n]=0;return i
        with cf.ThreadPoolExecutor(8) as ex: ix=list(ex.map(rgb,enumerate(ch)))
        N=len(ix)
        s4=(slice(None),slice(None),slice(0,None,4),slice(0,None,4));q=Q[s4].astype(np.float32);o4=np.stack([ok[i][::2,::2] for i in ix]);q[~np.repeat(o4[:,None],3,1)|(q<=0)]=np.nan
        g0=pct(q,50);t4=terre[::2,::2];r=np.stack([np.nanmedian((q[j]/np.maximum(g0,50))[:,t4],1) for j in range(N)]);r=1/np.clip(np.nan_to_num(r,nan=1),.6,1.7);del q
        G=np.zeros((3,H,Wd),np.float32);tr=0
        for y in range(0,H,256):
            a=Q[:,:,y:y+256].astype(np.float32);a[a<=0]=np.nan;a*=r[:,:,None,None];b=a.copy();m=np.stack([np.repeat(np.repeat(ok[i][y//2:y//2+128],2,0),2,1) for i in ix]);b[~np.repeat(m[:,None],3,1)]=np.nan
            z=pct(b,38);V=np.isnan(z[0]);tr+=int(V.sum())
            if V.any(): z[:,V]=pct(a[:,:,V],20)
            G[:,y:y+256]=z
        np.save(f,np.nan_to_num(G));np.save(f's2/{k}_terre.npy',terre);del Q;os.remove(fm);print(k,G.shape,'trous',tr,flush=True)
