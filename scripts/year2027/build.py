import ephem, json, math
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo
ET=ZoneInfo('America/New_York')
SIGNS=["Aries","Taurus","Gemini","Cancer","Leo","Virgo","Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"]
def lon(body,d):
    body.compute(d); e=ephem.Ecliptic(ephem.Equatorial(body.ra,body.dec,epoch=d),epoch=d); return math.degrees(e.lon)%360
def et(d): return ephem.Date(d).datetime().replace(tzinfo=timezone.utc).astimezone(ET).strftime('%Y-%m-%dT%H:%M')
def deg(L): return f"{int(L%30)}°{int(round((L%1)*60)):02d}'" if int(round((L%1)*60))<60 else f"{int(L%30)+1}°00'"
def degs(L):
    d=int(L%30); m=int(round(((L%30)-d)*60))
    if m==60: d+=1; m=0
    return f"{d}°{m:02d}′ {SIGNS[int(L//30)]}"
A=json.load(open('scripts/year2027/astro.json'))
out={}
# moon signs (ET)
ms=[]
for t,s in A['moonSigns']:
    d=ephem.Date(datetime.fromisoformat(t.replace('Z','+00:00')).replace(tzinfo=None))
    ms.append([et(d),SIGNS.index(s)])
out['moonSigns']=[m for m in ms if m[0]<'2028-01-03']
# phases
moon=ephem.Moon(); ph=[]
for t,n,s,dg in A['phases']:
    d=ephem.Date(datetime.fromisoformat(t.replace('Z','+00:00')).replace(tzinfo=None))
    ph.append([et(d),n,degs(lon(moon,d))])
out['phases']=[p for p in ph if '2026-12-15'<p[0]<'2028-01-10']
# sun signs
ss=[]
for t,s in A['sunSigns']:
    d=ephem.Date(datetime.fromisoformat(t.replace('Z','+00:00')).replace(tzinfo=None)); ss.append([et(d),SIGNS.index(s)])
out['sunSigns']=ss
# stations + shadows for Mercury & Mars
cls={'Mercury':ephem.Mercury,'Venus':ephem.Venus,'Mars':ephem.Mars,'Jupiter':ephem.Jupiter,'Saturn':ephem.Saturn,'Uranus':ephem.Uranus,'Neptune':ephem.Neptune,'Pluto':ephem.Pluto}
def find_cross(body,target,start,step):
    # first time from start moving by step (+/-) that lon crosses target
    d=start; prev=(lon(body,d)-target+540)%360-180
    for _ in range(4000):
        n=d+step; cur=(lon(body,n)-target+540)%360-180
        if (cur>=0)!=(prev>=0) and abs(cur-prev)<180:
            a,b=d,n
            for _ in range(40):
                m=(a+b)/2; v=(lon(body,m)-target+540)%360-180
                if (v>=0)==(prev>=0): a=m
                else: b=m
            return ephem.Date(b)
        prev=cur; d=n
retro=[]
for nm,st in A['stations'].items():
    b=cls[nm]()
    for i,(t,k,s,dg) in enumerate(st):
        if k!='R': continue
        if i+1>=len(st): continue
        r=ephem.Date(datetime.fromisoformat(t.replace('Z','+00:00')).replace(tzinfo=None))
        dd=ephem.Date(datetime.fromisoformat(st[i+1][0].replace('Z','+00:00')).replace(tzinfo=None))
        if et(dd)<'2027-01-01' or et(r)>'2027-12-31T23:59': continue
        item={'planet':nm,'start':et(r),'end':et(dd),'from':degs(lon(b,r)),'to':degs(lon(b,dd))}
        if nm in('Mercury','Mars'):
            pre=find_cross(b,lon(b,dd),r-0.5,-0.25); post=find_cross(b,lon(b,r),dd+0.5,0.25)
            item['shadowStart']=et(pre); item['shadowEnd']=et(post)
        retro.append(item)
out['retrogrades']=retro
# Jupiter into Virgo
j=ephem.Jupiter(); d=ephem.Date('2027/04/15')
while int(lon(j,d)//30)==4: d+=0.5
a,bb=d-0.5,d
for _ in range(40):
    m=(a+bb)/2
    if int(lon(j,m)//30)==4: a=m
    else: bb=m
out['jupiterVirgo']=et(bb)
# eclipses NASA greatest (UT) -> ET + sign
ecl=[('2027/02/06 16:00','solar','Annular solar eclipse'),('2027/02/20 23:13','lunar','Penumbral lunar eclipse'),('2027/07/18 16:03','lunar','Penumbral lunar eclipse'),('2027/08/02 10:07','solar','Total solar eclipse'),('2027/08/17 07:14','lunar','Penumbral lunar eclipse')]
out['eclipses']=[[et(ephem.Date(t)),k,n,degs(lon(ephem.Moon(),ephem.Date(t)))] for t,k,n in ecl]
# equinox/solstice
out['seasons']=[[et(ephem.next_equinox('2027')),'Spring equinox'],[et(ephem.next_solstice('2027')),'Summer solstice'],[et(ephem.next_equinox('2027/06/01')),'Fall equinox'],[et(ephem.next_solstice('2027/07/01')),'Winter solstice']]
# daylight Baltimore
o=ephem.Observer(); o.lat='39.2904'; o.lon='-76.6122'; o.elevation=10; o.pressure=0; o.horizon='-0:34'
rise=[];sets=[]
day=datetime(2027,1,1)
for i in range(365):
    loc=(day+timedelta(days=i)).replace(hour=12,tzinfo=ET)
    o.date=ephem.Date(loc.astimezone(timezone.utc).replace(tzinfo=None))
    r=o.previous_rising(ephem.Sun()); s=o.next_setting(ephem.Sun())
    def mins(x):
        t=ephem.Date(x).datetime().replace(tzinfo=timezone.utc).astimezone(ET); return t.hour*60+t.minute
    rise.append(mins(r)); sets.append(mins(s))
out['sunrise']=rise; out['sunset']=sets
json.dump(out,open('scripts/year2027/year.json','w'))
print(out['retrogrades']); print(out['eclipses']); print(out['seasons']); print(out['jupiterVirgo'])
print([p for p in out['phases'] if p[1]=='full'])
print(rise[0],sets[0],rise[171],sets[171], rise[72],rise[73])
