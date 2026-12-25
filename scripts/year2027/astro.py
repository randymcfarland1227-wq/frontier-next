import ephem, json, math
from datetime import datetime, timedelta, timezone
SIGNS=["Aries","Taurus","Gemini","Cancer","Leo","Virgo","Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"]
def lon(body, d):
    body.compute(d)
    e = ephem.Ecliptic(ephem.Equatorial(body.ra, body.dec, epoch=d), epoch=d)
    return math.degrees(e.lon) % 360
START=ephem.Date('2026/12/20'); END=ephem.Date('2028/01/05')
def iso(d): return ephem.Date(d).datetime().replace(tzinfo=timezone.utc).isoformat().replace('+00:00','Z')
def ingresses(body, step):
    out=[]; d=START; prev=int(lon(body,d)//30)
    while d<END:
        n=d+step; s=int(lon(body,n)//30)
        if s!=prev:
            a,b=d,n
            for _ in range(40):
                m=(a+b)/2
                if int(lon(body,m)//30)==prev: a=m
                else: b=m
            out.append((iso(b), SIGNS[s]))
            prev=s
        d=n
    return out
moon=ingresses(ephem.Moon(), 1/24)
sun=ingresses(ephem.Sun(), 0.5)
# phases
ph=[]
d=START
for fn,name in [(ephem.next_new_moon,'new'),(ephem.next_first_quarter_moon,'first'),(ephem.next_full_moon,'full'),(ephem.next_last_quarter_moon,'last')]:
    d=START
    while True:
        d=fn(d)
        if d>END: break
        ph.append((iso(d),name,SIGNS[int(lon(ephem.Moon(),d)//30)], round(lon(ephem.Moon(),d)%30,1)))
        d=ephem.Date(d+1)
ph.sort()
# retrogrades
def speed(body,d): 
    a=lon(body,d-0.5); b=lon(body,d+0.5); x=(b-a+540)%360-180; return x
retro={}
for nm,cls in [('Mercury',ephem.Mercury),('Venus',ephem.Venus),('Mars',ephem.Mars),('Jupiter',ephem.Jupiter),('Saturn',ephem.Saturn),('Uranus',ephem.Uranus),('Neptune',ephem.Neptune),('Pluto',ephem.Pluto)]:
    b=cls(); st=[]; d=ephem.Date('2026/06/01'); prev=speed(b,d)
    while d<ephem.Date('2028/06/01'):
        n=d+0.5; s=speed(b,n)
        if (s<0)!=(prev<0):
            lo,hi=d,n
            for _ in range(40):
                m=(lo+hi)/2
                if (speed(b,m)<0)==(prev<0): lo=m
                else: hi=m
            L=lon(b,hi); st.append((iso(hi),'R' if s<0 else 'D',SIGNS[int(L//30)],round(L%30,1)))
        prev=s; d=n
    retro[nm]=st
json.dump({'moonSigns':moon,'sunSigns':sun,'phases':ph,'stations':retro},open('scripts/year2027/astro.json','w'),indent=0)
print(len(moon),sun[:14]); 
for k,v in retro.items(): print(k,v)
print(ph[:8])
