import json,numpy as np,sys
D='/home/user/simulateur/assets/dr400/'
def carte(tex,parts,N):
    j=json.load(open(D+'model.json'));b=open(D+'model.bin','rb').read()
    P=np.full((N,N,3),np.nan,np.float32);I=np.full((N,N),-1,np.int16);NX=np.zeros((N,N,3),np.float32)
    for i in parts:
        p=j['parts'][i];assert p.get('tex')==tex
        uv=np.frombuffer(b,'<f4',p['n']*2,p['ou']).reshape(-1,2)*[N,-N]+[0,N]
        v=np.frombuffer(b,'<u2',p['n']*4,p['op']).reshape(-1,4)[:,:3]/65535*p['sz']+p['lo']
        ix=np.frombuffer(b,'<u4' if p['w']==4 else '<u2',p['i'],p['oi']).reshape(-1,3)
        for f in ix:
            a,c,d=uv[f];x0,y0=np.floor(uv[f].min(0)).astype(int)-1;x1,y1=np.ceil(uv[f].max(0)).astype(int)+1
            x0=max(x0,0);y0=max(y0,0);x1=min(x1,N);y1=min(y1,N)
            if x1<=x0 or y1<=y0: continue
            det=(c[1]-d[1])*(a[0]-d[0])+(d[0]-c[0])*(a[1]-d[1])
            if abs(det)<1e-6: continue
            Y,X=np.mgrid[y0:y1,x0:x1]+.5
            l0=((c[1]-d[1])*(X-d[0])+(d[0]-c[0])*(Y-d[1]))/det;l1=((d[1]-a[1])*(X-d[0])+(a[0]-d[0])*(Y-d[1]))/det;l2=1-l0-l1
            m=(l0>=-.02)&(l1>=-.02)&(l2>=-.02)
            q=l0[...,None]*v[f[0]]+l1[...,None]*v[f[1]]+l2[...,None]*v[f[2]]
            n=np.cross(v[f[1]]-v[f[0]],v[f[2]]-v[f[0]]);n=n/(np.linalg.norm(n)+1e-9)
            P[y0:y1,x0:x1][m]=q[m];I[y0:y1,x0:x1][m]=i;NX[y0:y1,x0:x1][m]=n
    return P,I,NX
if __name__=='__main__':
    P,I,NX=carte('fuselage',[2,3,23,24],2048)
    np.savez('/tmp/pos.npz',P=P,I=I,NX=NX)
    def at(x,y): print((x,y),np.round(P[int(y*1.06),int(x*1.06)],2),I[int(y*1.06),int(x*1.06)],np.round(NX[int(y*1.06),int(x*1.06)],2))
    for x in (30,150,300,430,700,865,1100,1400,1700,1850,1900): at(x,941 if x>420 else 938)
    for x,y in ((100,1050),(1100,952),(1100,1028),(1420,1000),(300,960),(300,995),(1900,880),(1700,1500),(1900,1500),(1600,1700),(1300,1600),(1100,1550),(100,220),(340,300),(600,120),(1000,220),(30,1140),(1700,890),(1600,880)): at(x,y)
    W,J,_=carte('wings',[0,1,4,5,6,7,14,25],1024)
    np.savez('/tmp/posw.npz',P=W,I=J)
    for x,y in ((315,300),(300,300),(280,60),(320,500),(985,500),(500,60),(700,30),(300,720),(560,400),(450,600),(150,400),(850,500)): print((x,y),np.round(W[y,x],2),J[y,x])
