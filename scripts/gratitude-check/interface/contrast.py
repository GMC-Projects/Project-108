"""WCAG contrast of each text box against the pixels behind it (contrast.mjs captures; Audit F §4).
   python3 -I scripts/gratitude-check/interface/contrast.py DIR  -> DIR/contrast-ratios.json and a table on stdout"""
import json, os, sys
from PIL import Image
def lin(c):
    c/=255; return c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
def lum(p): return 0.2126*lin(p[0])+0.7152*lin(p[1])+0.0722*lin(p[2])
def ratio(a,b):
    x,y=sorted([lum(a),lum(b)],reverse=True); return (x+0.05)/(y+0.05)
D=sys.argv[1]
items=json.load(open(os.path.join(D,'contrast.json'))); cache={}; out=[]
for it in items:
    im=cache.setdefault(it['file'], Image.open(os.path.join(D,it['file'])).convert('RGB'))
    x0,y0=max(0,int(it['x'])),max(0,int(it['y'])); x1,y1=min(im.width,int(it['x']+it['w'])),min(im.height,int(it['y']+it['h']))
    if x1<=x0 or y1<=y0: continue
    px=sorted(im.crop((x0,y0,x1,y1)).getdata(), key=lum)
    med,hi=px[len(px)//2],px[int(len(px)*0.95)]
    a=it['a']; fg=lambda bg:[it['rgb'][i]*a+bg[i]*(1-a) for i in range(3)]
    rm,rh=ratio(fg(med),med),ratio(fg(hi),hi)
    size=float(it['size'][:-2]); large=size>=24 or (size>=18.66 and int(it['weight'])>=700)
    need=3 if large else 4.5
    out.append(dict(where=it['where'],el=it['s'],size=it['size'],text=f"rgba({','.join(map(str,it['rgb']))},{a:.2f})",bgMedian=med,bgBright5=hi,ratioMedian=round(rm,2),ratioWorst=round(rh,2),need=need,ok=min(rm,rh)>=need))
json.dump(out,open(os.path.join(D,'contrast-ratios.json'),'w'),indent=1)
for r in out: print(f"{'ok  ' if r['ok'] else 'FAIL'} {r['where']:<22} {r['el']:<50} {r['size']:<8} med {r['ratioMedian']:<6} worst {r['ratioWorst']:<6} need {r['need']}")
