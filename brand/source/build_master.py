import re,os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','master'); os.makedirs(OUT,exist_ok=True)
INK='#1F1A10'
def tf(d,s=1,dx=0,dy=0):
    n=lambda v:f'{round(v,2):g}'; out=''
    for c,a in re.findall(r'([MLHVAZ])([^MLHVAZ]*)',d):
        v=[float(x) for x in re.findall(r'-?[\d.]+',a)]
        if c in 'ML': v=[v[0]*s+dx,v[1]*s+dy]
        elif c=='H': v=[v[0]*s+dx]
        elif c=='V': v=[v[0]*s+dy]
        elif c=='A': v=[v[0]*s,v[1]*s,*v[2:5],v[5]*s+dx,v[6]*s+dy]
        out+=c+' '.join(map(n,v))
    return out
BODY='M44 24H124A104 104 0 0 1 228 128V212A20 20 0 0 1 208 232H176A20 20 0 0 1 156 212V188A28 28 0 0 0 100 188V212A20 20 0 0 1 80 232H48A20 20 0 0 1 28 212V40A16 16 0 0 1 44 24Z'
def eye(cx,w,y0,y1): r=w/2; return f'M{cx-r} {y0+r}A{r} {r} 0 0 1 {cx+r} {y0+r}V{y1-r}A{r} {r} 0 0 1 {cx-r} {y1-r}Z'
STD=eye(126,28,74,126)+eye(178,28,74,126)
REV=eye(126,31,72,128)+eye(178,31,72,128)     # dark eyes on a light body look smaller
SMALL=eye(116,36,66,130)+eye(178,36,66,130)   # 16-32 px
def ring(x,y,R,r=None):
    f=lambda r:f'M{x-r} {y}A{r} {r} 0 0 1 {x+r} {y}A{r} {r} 0 0 1 {x-r} {y}Z'
    return f(R)+(f(r) if r else '')
def tail(x):  # "otti": x = left edge of the o; returns path, right edge
    a=x+64+64+12+44; b=a+84; k=b+48+15+18
    foot=lambda t:f'V166A6 6 0 0 0 {t+24} 172H{t+30}A18 18 0 0 1 {t+30} 208H{t+24}A42 42 0 0 1 {t-18} 166V118'
    tt=(f'M{a-18} 50A18 18 0 0 1 {a+18} 50V82H{b-18}V50A18 18 0 0 1 {b+18} 50V82H{b+28}A18 18 0 0 1 {b+28} 118H{b+18}'
        f'{foot(b)}H{a+18}{foot(a)}H{a-26}A18 18 0 0 1 {a-26} 82H{a-18}Z')
    ii=f'M{k-18} 100A18 18 0 0 1 {k+18} 100V190A18 18 0 0 1 {k-18} 190Z'
    return ring(x+64,146,64,28)+tt+ii+ring(k,48,22), k+22
N='M0 100A18 18 0 0 1 18 82H60A60 60 0 0 1 120 142V190A18 18 0 0 1 84 190V142A24 24 0 0 0 36 142V190A18 18 0 0 1 0 190Z'
TOP,BOT=26,210
def save(name,d,w,h):
    open(f'{OUT}/{name}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img"><title>Notti</title><path fill="{INK}" fill-rule="evenodd" d="{d}"/></svg>\n')
S=.76
def logo(eyes):
    t,e=tail(200*S+14); return tf(tf(BODY+eyes,S,-28*S,208-232*S)+t,1,12,12-TOP), round(e+24)
def plain():
    t,e=tail(120+14); return N+t,e
if __name__=='__main__':
    for n,e in (('',STD),('-reversed',REV),('-small',SMALL)): save('notti-symbol'+n,tf(BODY+e),256,256)
    for n,e in (('',STD),('-reversed',REV)):
        d,w=logo(e); save('notti-logo'+n,d,w,BOT-TOP+24)
        p,pw=plain(); k=.56; W=round(pw*k+24)
        save('notti-stacked'+n,tf(BODY+e,1,W/2-128,12-24)+tf(p,k,12,12+208+30-TOP*k),W,round(12+208+30+(BOT-TOP)*k+12))
    p,pw=plain(); save('notti-wordmark',tf(p,1,12,12-TOP),round(pw+24),BOT-TOP+24)
