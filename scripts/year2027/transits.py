import ephem, math, json
from datetime import timezone
from zoneinfo import ZoneInfo
ET=ZoneInfo('America/New_York')
def lon(b,d):
    b.compute(d); e=ephem.Ecliptic(ephem.Equatorial(b.ra,b.dec,epoch=d),epoch=d); return math.degrees(e.lon)%360
def node(d):
    T=(float(ephem.Date(d))-(ephem.Date('2000/1/1 12:00')))/36525
    return (125.04452-1934.136261*T)%360
def et(d): return ephem.Date(d).datetime().replace(tzinfo=timezone.utc).astimezone(ET).strftime('%Y-%m-%dT%H:%M')
NATAL={'Sun':276.3178,'Moon':298.5139,'Mercury':277.4491,'Venus':322.2554,'Mars':212.454,'Jupiter':62.5561,'Saturn':54.7883,'Uranus':318.4488,'Neptune':305.1804,'Pluto':253.616,'North Node':105.4679,'Ascendant':41.2719,'Midheaven':294.0476}
CUSPS=[41.2719,70.4768,92.6437,114.0476,139.2628,174.1971,221.2719,250.4768,272.6437,294.0476,319.2628,354.1971]
def house(L):
    for i in range(12):
        a=CUSPS[i]; b=CUSPS[(i+1)%12]
        if (L-a)%360 < (b-a)%360: return i+1
ASP={0:'conjunct',60:'sextile',90:'square',120:'trine',180:'opposite'}
TR={'Jupiter':(ephem.Jupiter,2.0),'Saturn':(ephem.Saturn,1.5),'Uranus':(ephem.Uranus,1.5),'Neptune':(ephem.Neptune,1.2),'Pluto':(ephem.Pluto,1.0),'Node':(None,1.5)}
S=ephem.Date('2027/01/01 05:00'); E=ephem.Date('2028/01/01 05:00')
def tlon(nm,d):
    return node(d) if nm=='Node' else lon(TR[nm][0](),d)
out=[]
for nm,(cls,orb) in TR.items():
    for tgt,tl in NATAL.items():
        if nm=='Node' and tgt not in('Sun','Moon','Venus','Ascendant','Midheaven','North Node','Mars','Saturn','Jupiter','Mercury'): continue
        for a,an in ASP.items():
            if nm=='Node' and a not in (0,180): continue
            pts=sorted(set([(tl+a)%360,(tl-a)%360]))
            for p in pts:
                # scan daily
                d=S-40; inwin=False; win=[]; prevdiff=None; exacts=[]
                while d<E+40:
                    diff=(tlon(nm,d)-p+540)%360-180
                    w=abs(diff)<=orb
                    if w and not inwin: start=d; inwin=True
                    if not w and inwin: win.append((start,d)); inwin=False
                    if prevdiff is not None and (diff>=0)!=(prevdiff>=0) and abs(diff-prevdiff)<10:
                        lo,hi=d-1,d
                        for _ in range(30):
                            m=(lo+hi)/2; v=(tlon(nm,m)-p+540)%360-180
                            if (v>=0)==(prevdiff>=0): lo=m
                            else: hi=m
                        exacts.append(hi)
                    prevdiff=diff; d+=1
                if inwin: win.append((start,d))
                for (ws,we) in win:
                    if we<S or ws>E: continue
                    ex=[x for x in exacts if ws<=x<=we]
                    out.append({'planet':nm,'aspect':an,'target':tgt,'start':et(ws),'end':et(we),'exact':[et(x) for x in ex],'tsign_lon':round(tlon(nm,ex[0] if ex else (ws+we)/2),2),'house':house(tlon(nm,ex[0] if ex else (ws+we)/2))})
out.sort(key=lambda x:x['start'])
json.dump(out,open('scripts/year2027/transits.json','w'),indent=1)
for o in out: print(o['planet'],o['aspect'],o['target'],o['start'][:10],o['end'][:10],[e[:10] for e in o['exact']],'h',o['house'])
# ingress of Jupiter/Saturn into houses during 2027
for nm in ['Jupiter','Saturn','Node']:
    d=S; h=house(tlon(nm,d)); print(nm,'starts 2027 in house',h)
    while d<E:
        h2=house(tlon(nm,d))
        if h2!=h: print(nm,'-> house',h2,et(d)); h=h2
        d+=1
