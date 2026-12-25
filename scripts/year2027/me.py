import ephem, math, json
from datetime import timezone, datetime
from zoneinfo import ZoneInfo
ET=ZoneInfo('America/New_York')
def lon(b,d):
    b.compute(d); e=ephem.Ecliptic(ephem.Equatorial(b.ra,b.dec,epoch=d),epoch=d); return math.degrees(e.lon)%360
def et(d): return ephem.Date(d).datetime().replace(tzinfo=timezone.utc).astimezone(ET).strftime('%Y-%m-%dT%H:%M')
def from_et(s): return ephem.Date(datetime.fromisoformat(s).replace(tzinfo=ET).astimezone(timezone.utc).replace(tzinfo=None))
NATAL={'Sun':276.3178,'Moon':298.5139,'Mercury':277.4491,'Venus':322.2554,'Mars':212.454,'Jupiter':62.5561,'Saturn':54.7883,'Uranus':318.4488,'Neptune':305.1804,'Pluto':253.616,'North Node':105.4679,'Ascendant':41.2719,'Midheaven':294.0476}
CUSPS=[41.2719,70.4768,92.6437,114.0476,139.2628,174.1971,221.2719,250.4768,272.6437,294.0476,319.2628,354.1971]
def house(L):
    for i in range(12):
        a=CUSPS[i]; b=CUSPS[(i+1)%12]
        if (L-a)%360 < (b-a)%360: return i+1
def contacts(L, orb=3, asps=((0,'on'),(180,'opposite'),(90,'square'))):
    out=[]
    for n,v in NATAL.items():
        for a,w in asps:
            dd=min(abs(((L-v)-a+540)%360-180), abs(((L-v)+a+540)%360-180))
            if dd<=orb: out.append([n,w,round(dd,1)])
    return sorted(out,key=lambda x:x[2])
# solar return
s=ephem.Sun(); lo,hi=ephem.Date('2027/12/26'),ephem.Date('2027/12/29')
for _ in range(60):
    m=(lo+hi)/2
    if (lon(s,m)-NATAL['Sun']+540)%360-180<0: lo=m
    else: hi=m
print('SR utc',ephem.Date(hi),'et',et(hi))
Y=json.load(open('scripts/year2027/year.json'))
lun={}
for at,k,w in Y['phases']:
    if k not in('new','full') or not ('2027'<=at<'2028'): continue
    L=lon(ephem.Moon(),from_et(at))
    lun[at]={'house':house(L),'contacts':contacts(L)}
ecl={}
for at,k,n,w in Y['eclipses']:
    L=lon(ephem.Moon(),from_et(at))
    ecl[at]={'house':house(L),'contacts':contacts(L,4)}
# retrogrades: houses & natal points within shadow range
cls={'Mercury':ephem.Mercury,'Mars':ephem.Mars,'Jupiter':ephem.Jupiter,'Saturn':ephem.Saturn,'Uranus':ephem.Uranus,'Neptune':ephem.Neptune,'Pluto':ephem.Pluto}
ret={}
for r in Y['retrogrades']:
    b=cls[r['planet']]()
    a=lon(b,from_et(r['start'])); z=lon(b,from_et(r['end']))
    lo_,hi_=min(a,z),max(a,z)
    if hi_-lo_>180: lo_,hi_=hi_,lo_+360
    hs=sorted(set(house(x%360) for x in [lo_+(hi_-lo_)*i/20 for i in range(21)]))
    hits=[n for n,v in NATAL.items() if lo_-1<= (v if v>=lo_-1 else v+360) <=hi_+1]
    asp=[]
    for n,v in NATAL.items():
        for ang,w in ((180,'opposite'),(90,'square')):
            for t in ((v+ang)%360,(v-ang)%360):
                tt=t if t>=lo_-1 else t+360
                if lo_-1<=tt<=hi_+1: asp.append([n,w])
    ret[r['start']]={'houses':hs,'on':hits,'aspects':asp}
# planet-in-house windows 2027 for Venus, Mars, Jupiter
S=ephem.Date('2027/01/01 05:00'); E=ephem.Date('2028/01/01 05:00')
win=[]
for nm,c in [('Venus',ephem.Venus),('Mars',ephem.Mars),('Jupiter',ephem.Jupiter)]:
    d=S; h=house(lon(c(),d)); st=d
    while d<E:
        h2=house(lon(c(),d))
        if h2!=h: win.append([nm,h,et(st),et(d)]); h=h2; st=d
        d+=1/24
    win.append([nm,h,et(st),et(E)])
# node house: node into 10th
json.dump({'lun':lun,'ecl':ecl,'ret':ret,'win':win},open('scripts/year2027/me.json','w'),indent=0)
for k,v in ecl.items(): print(k,v)
for k,v in ret.items(): print(k,v)
for w in win: print(w)
