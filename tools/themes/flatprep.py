import numpy as np, cv2
from PIL import Image, ImageFilter
S='/private/tmp/claude-501/-Users-stelee-Dev-writer/3c9f7a0d-4d3e-4703-b28f-389163edf3bb/scratchpad'
img=np.array(Image.open(S+'/ref/ref.png').convert('RGB')).astype(np.float32)
H,W,_=img.shape
yy,xx=np.mgrid[0:H,0:W]
def circ(cx,cy,r): return (xx-cx)**2+(yy-cy)**2<=r*r
def rect(x0,y0,x1,y1): return (xx>=x0)&(xx<=x1)&(yy>=y0)&(yy<=y1)
def poly(pts):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(pts,np.int32)],1); return m>0
WIN=rect(438,844,1147,917)

body=img.copy()
# 1) moving parts inside the window: row-wise interpolation keeps the plate's vertical shading
rowmask=(circ(519.2,883.3,46)|circ(590.8,874.2,31)|circ(629.2,896.7,24.5)|circ(780.3,880,65)|
         circ(928.7,885,37.5)|circ(928,900,10)|poly([(918,876),(992,884),(998,904),(922,900)])|
         rect(970,872,998,904)|rect(978,844,989,917)|circ(1094.2,884.2,40.5))&WIN
def rowfill(a,m):
    W=a.shape[1]
    for y in np.where(m.any(1))[0]:
        r=m[y]; x=0
        while x<W:
            if r[x]:
                s=x
                while x<W and r[x]: x+=1
                L=a[y,s-1]; R=a[y,min(W-1,x)]
                t=np.linspace(0,1,x-s+2)[1:-1][:,None]
                a[y,s:x]=L*(1-t)+R*t
            else: x+=1
# the rod band crossing the post between panels: fill column-wise
colmask=rect(1006,878,1050,892)
rowfill(body.transpose(1,0,2),colmask.T)
# panels are plain: each masked pixel takes the median of its row inside the same panel
rodband=rect(996,878,1094,892)
mask=(rowmask|rodband)&WIN&~colmask
med=body.copy()
for x0,x1 in [(440,668),(687,873),(890,1007),(1048,1142)]:
    prev=None
    for y in range(844,918):
        seg=slice(x0+4,x1-3); m=mask[y,seg]; row=body[y,seg]
        ok=(~m)&(row.mean(1)<120)
        if ok.sum()>6: prev=np.median(row[ok],axis=0)
        if prev is not None: med[y,x0:x1+1]=prev
res=np.clip(body-med+128,0,255).astype(np.uint8)
res=cv2.inpaint(res,mask.astype(np.uint8),6,cv2.INPAINT_TELEA).astype(np.float32)
fill=med+res-128+np.random.default_rng(3).normal(0,1.0,body.shape)
body[mask]=fill[mask]
# 3) gauge needle
needle=poly([(303,851),(309,849),(339,874),(337,882),(330,882)])|circ(333,876,6.5)
b8=np.clip(body,0,255).astype(np.uint8)
b8=cv2.inpaint(b8,needle.astype(np.uint8),4,cv2.INPAINT_TELEA)
# 4) toggle knob (drawn live) — erase the knob, keep the track
b8=cv2.inpaint(b8,circ(1219,871,10.5).astype(np.uint8),3,cv2.INPAINT_TELEA)
Y0,Y1=808,950
# the platen shafts sat on the body's top edge: rebuild those edge rows from a clear stretch
for y in range(804,813):
    ref=np.median(b8[y,1178:1202].astype(np.float32),axis=0)
    for x0,x1 in [(224,378),(1203,1352)]:
        b8[y,x0:x1]=ref
# Body silhouette: opaque inside the rounded slab, outside only its shadow (as black with alpha).
sil=np.zeros((H,W),np.uint8)
cv2.rectangle(sil,(222,800),(1363,930),1,-1)
for cx,cy in [(222,922),(1363,922)]: cv2.circle(sil,(cx,cy),8,1,-1)
cv2.rectangle(sil,(214,800),(1371,922),1,-1)
sil=cv2.GaussianBlur(sil.astype(np.float32),(0,0),.6)
L=b8.astype(np.float32).mean(2)
bgL=np.median(L[:,40:180],axis=1)[:,None]
near=cv2.GaussianBlur(cv2.dilate((sil>.5).astype(np.uint8),np.ones((25,25))).astype(np.float32),(0,0),5)
shadow=np.clip((bgL-L)/45,0,.7)*(1-sil)*near
alpha=np.maximum(sil,shadow)
rgb=b8.astype(np.float32)*sil[...,None]
rgb=np.where(alpha[...,None]>0,rgb/np.maximum(alpha[...,None],1e-3),0)
rgba=np.dstack([np.clip(rgb,0,255),alpha*255]).astype(np.uint8)
crop=Image.fromarray(rgba[Y0:Y1],'RGBA')
crop=crop.resize((W*2,(Y1-Y0)*2),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2,60,2))
crop.save(S+'/flat/assets/body.png')
Image.fromarray(b8[835:925,420:1165]).resize((745*3,90*3),Image.LANCZOS).save(S+'/ref/body_win_check.png')

# Carriage sprite: object ROIs, background estimated by inpainting, alpha from the difference.
def sprite(rois, box, name, thr=34, solid=()):
    roi=np.zeros((H,W),bool)
    for r in rois: roi|=r
    i8=img.astype(np.uint8)
    bg=cv2.inpaint(i8,(cv2.dilate(roi.astype(np.uint8),np.ones((3,3)),1)),9,cv2.INPAINT_TELEA).astype(np.float32)
    d=np.abs(img-bg).max(2)
    a=np.clip(d/thr,0,1)*roi
    for sm in solid:
        e=cv2.erode(sm.astype(np.uint8),np.ones((3,3)),1)>0
        a=np.maximum(a,e.astype(np.float32))
    a=cv2.GaussianBlur(a.astype(np.float32),(0,0),.5)*roi
    a[808:]=0
    c=(img-(1-a[...,None])*bg)/np.maximum(a[...,None],1e-3)
    c=np.clip(c,0,255)
    x0,y0,x1,y1=box
    rgba=np.dstack([c,a*255])[y0:y1,x0:x1].astype(np.uint8)
    im=Image.fromarray(rgba,'RGBA')
    im.resize(((x1-x0)*2,(y1-y0)*2),Image.LANCZOS).save(S+'/flat/assets/'+name)
car=[rect(228,769,300,809),rect(264,786,300,809),rect(298,795,359,809),rect(358,782,373,809),
     poly([(357,809),(357,782),(380,757),(1197,757),(1229,782),(1229,809),(1222,809),(1222,786),(1193,765),(384,765),(366,786),(366,809)]),
     rect(518,750,553,775),rect(1032,750,1069,775),
     rect(1210,789,1222,809),rect(1219,795,1288,809),rect(1284,780,1322,809),rect(1312,768,1344,809)]
lever=[poly([(1344,809),(1343,758),(1352,746),(1398,738),(1447,738),(1447,759),(1400,759),(1362,764),(1360,809)])]
solid=[rect(230,770,300,809),rect(264,786,300,809),rect(298,796,359,809),rect(363,790,372,809),rect(519,752,551,774),rect(1033,752,1067,774),
       rect(1213,790,1221,809),rect(1220,796,1287,809),rect(1286,782,1321,809),rect(1314,770,1347,809),
       ]
sprite(car,(220,734,1452,810),'carriage.png',solid=solid)
sprite(lever,(1338,734,1452,810),'lever.png',solid=[poly([(1346,808),(1345,758),(1353,749),(1400,741),(1445,741),(1445,756),(1400,757),(1360,762),(1358,808)])])
sprite([rect(750,780,836,809)],(748,778,838,810),'guide.png',thr=26)
print('ok')
