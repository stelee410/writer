# 废土主题素材：背景（纸、会动的零件、指针、CRT 字都抹掉）、做旧纸张贴图、纸上方的滚筒层、换行杆和各个按键。
import numpy as np, cv2, os, sys
from PIL import Image
REF=sys.argv[1] if len(sys.argv)>1 else 'ref/waste.png'
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../dist/themes/wasteland/assets/')
os.makedirs(OUT,exist_ok=True)
img=np.array(Image.open(REF).convert('RGB'))[:, :1585].astype(np.float32)
H,W,_=img.shape
yy,xx=np.mgrid[0:H,0:W]
rect=lambda x0,y0,x1,y1:(xx>=x0)&(xx<=x1)&(yy>=y0)&(yy<=y1)
circ=lambda cx,cy,r:(xx-cx)**2+(yy-cy)**2<=r*r
def poly(pts):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(pts,np.int32)],1); return m>0
def save(rgba,box,name,k=2):
    x0,y0,x1,y1=box
    im=Image.fromarray(np.clip(rgba[y0:y1,x0:x1],0,255).astype(np.uint8),'RGBA' if rgba.shape[2]==4 else 'RGB')
    im.resize(((x1-x0)*k,(y1-y0)*k),Image.LANCZOS).save(OUT+name)
def rowfill(f,mask,x0,x1,y0,y1,ok_fn,keep=.5):
    med=f.copy(); prev=None
    for y in range(y0,y1+1):
        seg=f[y,x0:x1]; ok=(~mask[y,x0:x1])&ok_fn(seg)
        if ok.sum()>8: prev=np.median(seg[ok],axis=0)
        if prev is not None: med[y,x0:x1]=prev
    res=np.clip(f-med+128,0,255).astype(np.uint8)
    res=cv2.inpaint(res,mask.astype(np.uint8),6,cv2.INPAINT_TELEA).astype(np.float32)
    out=med+(res-128)*keep+np.random.default_rng(3).normal(0,1.2,f.shape)
    f[mask]=out[mask]
f=img.copy()

# ── the aged sheet: cut from the reference, text erased, extended to a full page ──
PX0,PY0,PX1,PY1=290,82,1293,716
L=img.mean(2)
txt=cv2.dilate(((L<120)&rect(400,140,1000,560)).astype(np.uint8),np.ones((5,5),np.uint8))>0
sheet=img.copy()
rowfill(sheet,txt,330,1260,120,600,lambda s:s.mean(1)>150,keep=.3)
sh=sheet[PY0:700,PX0:PX1]
tile=sh[80:]
parts=[sh]; h=sh.shape[0]; flip=True
while h<1420:
    t=tile[::-1] if flip else tile; parts.append(t); h+=t.shape[0]; flip=not flip
page=np.concatenate(parts)[:1420]
# soft alpha on the worn outline (the reference's corners are rounded and frayed)
pa=np.ones(page.shape[:2],np.float32)
edge=np.abs(page-np.array([80,67,43])).max(2)<60
pa[:40][edge[:40]]=0
pa=cv2.GaussianBlur(pa,(0,0),.8)
Image.fromarray(np.dstack([np.clip(page,0,255),pa*255]).astype(np.uint8),'RGBA').save(OUT+'paper.png')

# ── background: page area, moving parts, needle, CRT text and the lever are erased ──
bgm=rect(PX0-24,PY0-24,PX1+24,718)
# Coons patch across the page area from its left, right and top borders (bottom: blend of the sides)
X0,X1,Y0,Y1=PX0-25,PX1+25,PY0-25,718
B=cv2.GaussianBlur(f,(0,0),9)
top=B[Y0,X0:X1+1]; lc=B[Y0:Y1+1,X0]; rc=B[Y0:Y1+1,X1]
u=np.linspace(0,1,X1-X0+1)[None,:,None]; v=np.linspace(0,1,Y1-Y0+1)[:,None,None]
bot=(lc[-1]*(1-u[0])+rc[-1]*u[0])*.9
patch=(1-v)*top[None]+v*bot[None]+(1-u)*lc[:,None]+u*rc[:,None]-((1-u)*(1-v)*top[0]+u*(1-v)*top[-1]+(1-u)*v*bot[0]+u*v*bot[-1])
smooth=f.copy(); smooth[Y0:Y1+1,X0:X1+1]=patch
hp=f-cv2.GaussianBlur(f,(0,0),6)
src=hp[60:600,20:250]
tex=np.tile(src,(int(np.ceil(H/src.shape[0])),int(np.ceil(W/src.shape[1])),1))[:H,:W]
bgfill=smooth+tex*.9
f[bgm]=bgfill[bgm]
# mechanism window
mov=(circ(811.3,851.3,31.5)|circ(848.8,885,31.5)|circ(913.8,850,38.5)|circ(950,880,40.5))&rect(673,811,1044,893)
rowfill(f,mov,676,1042,811,893,lambda s:s.mean(1)<120,keep=.5)
# RAD needle
nd=poly([(229,836),(236,833),(289,887),(282,893)])&~circ(282,893,9)
fb=np.clip(f,0,255).astype(np.uint8); fb=cv2.inpaint(fb,nd.astype(np.uint8),4,cv2.INPAINT_TELEA); f=fb.astype(np.float32)
# CRT figures (bright green) — row medians keep the scanlines
crt=rect(426,806,636,886)
gm=cv2.dilate(((f[...,1]>110)&(f[...,1]>f[...,0]+25)&crt).astype(np.uint8),np.ones((5,5),np.uint8))>0
rowfill(f,gm,428,634,806,886,lambda s:s[:,1]<100,keep=.35)
# lever comes off; the wall shows behind it
lev=poly([(1351,752),(1351,716),(1370,700),(1394,675),(1409,660),(1482,657),(1482,699),(1412,699),(1399,692),(1382,712),(1369,752)])
levOnly=lev&~rect(1328,698,1357,752)
fb=np.clip(f,0,255).astype(np.uint8); fb=cv2.inpaint(fb,(cv2.dilate(levOnly.astype(np.uint8),np.ones((5,5),np.uint8))&(yy<700).astype(np.uint8)),7,cv2.INPAINT_TELEA); f=fb.astype(np.float32)
# header and footer labels are live text in the app: erase the painted ones
hl=cv2.GaussianBlur(f,(0,0),8).mean(2)
lab=((f.mean(2)>hl+22)|(f[...,1]>f[...,0]+30))&(rect(0,0,1585,44)|rect(0,950,1585,991))
lab=cv2.dilate(lab.astype(np.uint8),np.ones((7,7),np.uint8))
fb=np.clip(f,0,255).astype(np.uint8); fb=cv2.inpaint(fb,lab,9,cv2.INPAINT_TELEA); f=fb.astype(np.float32)
Image.fromarray(np.clip(f,0,255).astype(np.uint8)).resize((3170,1984),Image.LANCZOS).save(OUT+'bg.jpg',quality=90)

# ── over the paper: platen ends, rod, rollers, type guide (objects only) ──
objs=(rect(215,680,288,752)|rect(300,702,1300,722)|rect(320,697,355,728)|rect(505,697,545,727)|rect(1060,697,1100,727)|rect(1225,697,1265,727)|
      rect(760,700,825,752)|rect(690,722,900,752)|rect(1296,680,1362,752)|rect(296,712,1300,752))
bgref=cv2.GaussianBlur(img,(0,0),12)
d=np.abs(img-bgref).max(2)
paperTone=(img.mean(2)>175)&(np.abs(img[...,0]-img[...,2])<70)
a=objs.astype(np.float32)
a[paperTone&(yy<712)&~rect(215,680,288,752)&~rect(1296,680,1362,752)]=0
ends=(rect(215,676,288,712)|rect(1296,676,1362,712))
wall=np.array([80,67,43],np.float32)
metal=(np.abs(img-wall).max(2)>34)|(img.mean(2)<45)
a[ends&~metal]=0
a=cv2.morphologyEx(a,cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
a=cv2.GaussianBlur(a,(0,0),.6)*objs
save(np.dstack([img,a*255]),(212,676,1366,754),'top.png')
tight=poly([(1356,750),(1356,722),(1366,712),(1380,692),(1396,676),(1410,667),(1440,660),(1478,663),(1483,681),(1475,697),(1440,698),(1410,693),(1399,689),(1389,701),(1375,717),(1369,723),(1369,750)])
la=cv2.GaussianBlur(tight.astype(np.float32),(0,0),.7)
save(np.dstack([img,la*255]),(1345,655,1486,756),'lever.png')
# controls
def btn(name,box,shape='rect',r=8):
    x0,y0,x1,y1=box; mk=np.zeros((H,W),np.uint8)
    if shape=='circ': cv2.circle(mk,((x0+x1)//2,(y0+y1)//2),(x1-x0)//2,1,-1)
    else:
        cv2.rectangle(mk,(x0+r,y0),(x1-r,y1),1,-1); cv2.rectangle(mk,(x0,y0+r),(x1,y1-r),1,-1)
        for cx,cy in [(x0+r,y0+r),(x1-r,y0+r),(x0+r,y1-r),(x1-r,y1-r)]: cv2.circle(mk,(cx,cy),r,1,-1)
    ka=cv2.GaussianBlur(mk.astype(np.float32),(0,0),.6)
    save(np.dstack([f,ka*255]),(x0-1,y0-1,x1+2,y1+2),name)
btn('doc.png',(1075,830,1125,876),r=10); btn('list.png',(1133,830,1183,876),r=10)
btn('dial.png',(1208,828,1258,878),'circ'); btn('ret.png',(1273,824,1352,878),r=13)
print('ok')
