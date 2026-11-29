import numpy as np, cv2, os
from PIL import Image, ImageFilter
S='/private/tmp/claude-501/-Users-stelee-Dev-writer/3c9f7a0d-4d3e-4703-b28f-389163edf3bb/scratchpad'
OUT='/Users/stelee/Dev/writer/dist/themes/vintage/assets/'
os.makedirs(OUT,exist_ok=True)
img=np.array(Image.open(S+'/ref/vintage.png').convert('RGB'))[:, :1585].astype(np.float32)
H,W,_=img.shape
yy,xx=np.mgrid[0:H,0:W]
def circ(cx,cy,r): return (xx-cx)**2+(yy-cy)**2<=r*r
def rect(x0,y0,x1,y1): return (xx>=x0)&(xx<=x1)&(yy>=y0)&(yy<=y1)
def poly(pts):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(pts,np.int32)],1); return m>0
def save2x(rgba,box,name):
    x0,y0,x1,y1=box
    im=Image.fromarray(np.clip(rgba[y0:y1,x0:x1],0,255).astype(np.uint8),'RGBA')
    im=im.resize(((x1-x0)*2,(y1-y0)*2),Image.LANCZOS)
    im.save(OUT+name); return im

# ── background model: page beige (from the margins) and paper (inside its rectangle) ──
left=np.median(img[:,20:140],axis=1); right=np.median(img[:,1460:1570],axis=1)
t=(xx/W)[...,None]
bg=left[:,None,:]*(1-t)+right[:,None,:]*t
paper=rect(298,90,1286,745)
pap=cv2.GaussianBlur(img,(0,0),25)
bg[paper]=pap[paper]
diff=np.abs(img-bg).max(2)

# ── machine silhouette: the body (filled) and everything above it that isn't page or paper ──
band=rect(170,660,1495,948)
m=((diff>34)&band).astype(np.uint8)
m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
body=(m*rect(170,766,1495,948)).astype(np.uint8)
ff=body.copy(); h,w=ff.shape; fl=np.zeros((h+2,w+2),np.uint8)
cv2.floodFill(ff,fl,(5,940),2)
bodyfill=(ff!=2)&rect(170,766,1495,948)
bodyfill=cv2.morphologyEx(bodyfill.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))>0
inner=cv2.erode(bodyfill.astype(np.uint8),np.ones((21,21),np.uint8))>0
lum=img.mean(2); bgl=bg.mean(2)
bodyfill=inner|(bodyfill&(diff>22)&(lum<bgl-8))
bodyfill=cv2.morphologyEx(bodyfill.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))>0
alpha=np.clip((diff-10)/30,0,1)*band
alpha[yy>=766]=0
bf=cv2.GaussianBlur(bodyfill.astype(np.float32),(0,0),.6)
alpha=np.maximum(alpha,bf)
# solid parts of the top band (platen, knobs) so highlights don't go see-through
for r in [rect(296,746,1292,768),rect(222,708,262,770),rect(1326,708,1358,770),rect(746,700,840,766),rect(693,742,890,766)]:
    alpha=np.maximum(alpha,(r&(diff>12)).astype(np.float32))
top=poly([(343,772),(343,736),(362,712),(372,705),(1215,702),(1235,712),(1243,736),(1243,772)])|rect(505,697,553,730)|rect(1027,697,1075,730)|rect(744,697,842,768)|rect(690,738,893,768)
alpha[paper&(yy<746)&~top]=0
objs=top|rect(216,700,296,772)|rect(1288,700,1362,772)|rect(290,745,1296,768)|poly([(1353,773),(1353,712),(1361,690),(1384,679),(1400,670),(1486,666),(1486,708),(1400,708),(1381,702),(1373,713),(1373,773)])
alpha[(yy<766)&~objs]=0
alpha[paper&(yy<746)&top&(diff<44)]=0
# soft shadow under the body
near=cv2.GaussianBlur(cv2.dilate(bodyfill.astype(np.uint8),np.ones((31,31))).astype(np.float32),(0,0),6)
L=img.mean(2); shadow=np.clip((bg.mean(2)-L)/40,0,.75)*near*(1-alpha)*(yy>800)*np.clip((944-yy)/6,0,1)
a_all=np.maximum(alpha,shadow)

# ── moving parts and the gauge needle are erased (they are modelled) ──
work=np.clip(img,0,255).astype(np.uint8)
moving=(circ(515,872.7,48)|circ(586.7,856.7,30)|circ(625,887.3,28)|circ(781.7,870,67.5)|circ(931.7,875,39)|
        poly([(922,866),(998,876),(1000,892),(926,886)])|rect(974,861,1002,883)|rect(998,863,1084,878)|circ(1085,870,47.5))
moving&=rect(434,822,1139,919)
# plain plate: per-row median of what's left, then the boundary residual diffused inward
f=work.astype(np.float32); med=f.copy()
prev=None
for y in range(822,920):
    seg=f[y,436:1138]; mm=moving[y,436:1138]; ok=(~mm)&(seg.mean(1)<110)
    if ok.sum()>20: prev=np.median(seg[ok],axis=0)
    if prev is not None: med[y,434:1140]=prev
res=np.clip(f-med+128,0,255).astype(np.uint8)
res=cv2.inpaint(res,moving.astype(np.uint8),8,cv2.INPAINT_TELEA).astype(np.float32)
res=128+(res-128)*.6
fill=med+res-128+np.random.default_rng(2).normal(0,1.2,f.shape)
f[moving]=fill[moving]
work=np.clip(f,0,255).astype(np.uint8)
needle=poly([(320,844),(326,842),(372,880),(368,886)])|circ(358.3,871.7,6.5)
work=cv2.inpaint(work,needle.astype(np.uint8),4,cv2.INPAINT_TELEA)
# the lever comes off the machine; the page shows behind it
leverP=poly([(1353,773),(1353,712),(1361,690),(1384,679),(1400,670),(1486,666),(1486,708),(1400,708),(1381,702),(1373,713),(1373,773)])
leverM=leverP&~rect(1320,700,1357,773)
col=work.astype(np.float32)
rgb=np.where(shadow[...,None]>alpha[...,None],0,col)
a_mach=a_all.copy(); a_mach[leverM&(yy<768)]=0
edge=((xx<206)|(xx>1396)|(yy>933))&(yy>800)&(lum>bgl-10)
a_mach[edge]=shadow[edge]; rgb[edge]=0
rgba=np.dstack([rgb,a_mach*255])
save2x(rgba,(170,660,1495,948),'machine.png')

# ── lever, cock, return key, sound knob ──
la=np.clip((diff-10)/28,0,1)*leverP
la=np.maximum(la,(cv2.erode(leverP.astype(np.uint8),np.ones((5,5)))>0)&(diff>14))
la=cv2.GaussianBlur(la.astype(np.float32),(0,0),.5)*leverP
save2x(np.dstack([img,la*255]),(1340,662,1490,776),'lever.png')
cb=rect(672,850,888,892)
hsv=cv2.cvtColor(np.clip(img,0,255).astype(np.uint8),cv2.COLOR_RGB2HSV)
barP=poly([(676,855),(702,855),(742,861),(822,861),(860,855),(886,855),(886,889),(860,889),(822,880),(742,880),(702,889),(676,889)])
blue=(hsv[...,0]>90)&(hsv[...,0]<135)&(hsv[...,1]>35)
silver=(hsv[...,1]<80)&(hsv[...,2]>90)&barP&~blue
silver|=circ(781.7,870,15)
sm=cv2.morphologyEx(silver.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
ff=sm.copy(); fl=np.zeros((H+2,W+2),np.uint8); cv2.floodFill(ff,fl,(672,850),2)
cock=(((ff!=2)&barP)|circ(781.7,870,14.5)).astype(np.uint8)
cock=cv2.morphologyEx(cock,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
ca=cv2.GaussianBlur(cock.astype(np.float32),(0,0),.7)
save2x(np.dstack([img,ca*255]),(670,848,890,894),'cock.png')
key=np.zeros((H,W),np.uint8); cv2.rectangle(key,(1182,846),(1219,889),1,-1); cv2.circle(key,(1182,867),21,1,-1); cv2.circle(key,(1219,867),21,1,-1)
ka=cv2.GaussianBlur(key.astype(np.float32),(0,0),.6)
save2x(np.dstack([img,ka*255]),(1158,843,1243,892),'key.png')
kn=circ(1278.3,868.3,12.2).astype(np.float32); kn=cv2.GaussianBlur(kn,(0,0),.6)
save2x(np.dstack([img,kn*255]),(1264,854,1293,883),'knob.png')
# check
chk=Image.open(OUT+'machine.png'); bgc=Image.new('RGBA',chk.size,(90,150,90,255)); bgc.alpha_composite(chk); bgc.save(S+'/ref/v_mach_check.png')
c2=Image.open(OUT+'cock.png'); b2=Image.new('RGBA',c2.size,(90,150,90,255)); b2.alpha_composite(c2); b2.resize((c2.width*2,c2.height*2)).save(S+'/ref/v_cock_check.png')
c3=Image.open(OUT+'lever.png'); b3=Image.new('RGBA',c3.size,(90,150,90,255)); b3.alpha_composite(c3); b3.save(S+'/ref/v_lever_check.png')
print('ok')
