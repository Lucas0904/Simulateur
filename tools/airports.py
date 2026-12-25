import csv,json,math,re
T='/tmp/t/'
A={r['ident']:r for r in csv.DictReader(open(T+'a.csv')) if r['iso_country']=='FR' and r['type'] in('small_airport','medium_airport','large_airport')}
R={}
f=lambda s:float(s) if s not in('',None) else None
def surf(s):
    s=s.upper()
    if s.startswith(('ASP','CON','PAV','BIT','HARD','MAC','PEM')): return 'H'
    if s.startswith('SNO'): return 'S'
    if s.startswith('WATER'): return None
    if s.startswith(('GRAV','DIRT','EARTH','UNP','SAND')): return 'T'
    return 'G'
def off(lat,lon,h,d):
    return lat+d*math.cos(math.radians(h))/111195, lon+d*math.sin(math.radians(h))/(111195*math.cos(math.radians(lat)))
n=0;skip=0
for r in csv.DictReader(open(T+'w.csv')):
    a=r['airport_ident']
    if a not in A or r['closed']!='0': continue
    s=surf(r['surface']); L=f(r['length_ft'])
    if s is None or r['le_ident'].startswith('H') or r['le_ident'].endswith('H'): continue
    la,lo,ha,ho=[f(r[k]) for k in('le_latitude_deg','le_longitude_deg','he_latitude_deg','he_longitude_deg')]
    m=re.match(r'(\d+)',r['le_ident']); hd=f(r['le_heading_degT']) or (int(m[1])*10+1 if m else None)
    if None in(la,lo,ha,ho):
        if L is None or hd is None: skip+=1; continue
        c=(float(A[a]['latitude_deg']),float(A[a]['longitude_deg'])); L2=L*.3048
        if la is not None and lo is not None: ha,ho=off(la,lo,hd,L2)
        elif ha is not None and ho is not None: la,lo=off(ha,ho,hd+180,L2)
        else: la,lo=off(*c,hd,-L2/2); ha,ho=off(*c,hd,L2/2)
        approx=1
    else: approx=0
    dx=(ho-lo)*111195*math.cos(math.radians(la)); dy=(ha-la)*111195; g=math.hypot(dx,dy)
    if g<150 or g>5500: skip+=1; continue
    if m:
        d=abs((math.degrees(math.atan2(dx,dy))-int(m[1])*10+180)%360-180)
        if d>90: la,lo,ha,ho=ha,ho,la,lo
        if min(d,180-d)>25: skip+=1; continue
    W=(f(r['width_ft']) or 0)*.3048
    if W<8 or W>120: W={'H':30 if g>1300 else 20}.get(s,40)
    e=[f(r['le_elevation_ft']),f(r['he_elevation_ft'])]; ae=f(A[a]['elevation_ft'])
    e=[None if v is None or (ae is not None and abs(v-ae)>1200) else round(v*.3048,1) for v in e]
    lit=1 if r['lighted']=='1' or (s=='H' and g>1500) else 0
    R.setdefault(a,[]).append([r['le_ident'],r['he_ident'],round(la,6),round(lo,6),round(ha,6),round(ho,6),round(W),s,lit,e[0],e[1],round((f(r['le_displaced_threshold_ft'])or 0)*.3048),round((f(r['he_displaced_threshold_ft'])or 0)*.3048),approx]); n+=1
out=[]
for i,rw in R.items():
    a=A[i]; out.append([a['icao_code'] or i,a['iata_code'],a['name'],a['municipality'],{'s':0,'m':1,'l':2}[a['type'][0]],round(float(a['latitude_deg']),5),round(float(a['longitude_deg']),5),round((f(a['elevation_ft'])or 0)*.3048,1),rw])
out.sort(key=lambda x:x[0])
open('/home/user/sim/data/airports.json','w').write('[\n'+',\n'.join(json.dumps(o,ensure_ascii=False,separators=(',',':')) for o in out)+'\n]\n')
print(len(out),n,skip,[o for o in out if o[0] in('LFLJ','LFPB')])
