# 电子纸主题素材：设备整体（屏幕文字、页码、LCD 数字抹掉，改为程序实时显示），各按键单独切图。
import numpy as np, cv2, os, sys
from PIL import Image
REF=sys.argv[1] if len(sys.argv)>1 else 'ref/eink.png'
OUT=os.path.join(os.path.dirname(__file__),'../../dist/themes/eink/assets/')
os.makedirs(OUT,exist_ok=True)
img=np.array(Image.open(REF).convert('RGB'))[:, :1585].astype(np.float32)
H,W,_=img.shape
yy,xx=np.mgrid[0:H,0:W]
rect=lambda x0,y0,x1,y1:(xx>=x0)&(xx<=x1)&(yy>=y0)&(yy<=y1)
circ=lambda cx,cy,r:(xx-cx)**2+(yy-cy)**2<=r*r
def save2x(rgba,box,name):
    x0,y0,x1,y1=box
    Image.fromarray(np.clip(rgba[y0:y1,x0:x1],0,255).astype(np.uint8),'RGBA').resize(((x1-x0)*2,(y1-y0)*2),Image.LANCZOS).save(OUT+name)
L=img.mean(2)
def plainfill(f,mask,x0,x1,y0,y1,dark=150,keep=.7):
    med=f.copy(); prev=None
    for y in range(y0,y1+1):
        seg=f[y,x0:x1]; ok=(~mask[y,x0:x1])&(seg.mean(1)>dark)
        if ok.sum()>10: prev=np.median(seg[ok],axis=0)
        if prev is not None: med[y,x0:x1]=prev
    res=np.clip(f-med+128,0,255).astype(np.uint8)
    res=cv2.inpaint(res,mask.astype(np.uint8),6,cv2.INPAINT_TELEA).astype(np.float32)
    out=med+(res-128)*keep+np.random.default_rng(1).normal(0,.8,f.shape)
    f[mask]=out[mask]
f=img.copy()
# screen text, caret and page number
ink=(L<150)
tm=cv2.dilate(((ink&(rect(368,175,965,572)|rect(1215,706,1290,738)))).astype(np.uint8),np.ones((5,5),np.uint8))>0
plainfill(f,tm,285,1305,160,745,dark=170,keep=.15)
# LCD figures
L2=f.mean(2)
lm=cv2.dilate(((L2<120)&(rect(322,845,396,872)|rect(423,845,519,872))).astype(np.uint8),np.ones((5,5),np.uint8))>0
plainfill(f,lm,318,523,834,884,dark=120)
# silhouette
bg=np.median(img[:,20:150],axis=1)[:,None,:]
diff=np.abs(img-bg).max(2)
m=((diff>18)&rect(200,78,1386,940)).astype(np.uint8)
ff=m.copy(); fl=np.zeros((H+2,W+2),np.uint8); cv2.floodFill(ff,fl,(5,5),2)
sil=((ff!=2)&rect(200,78,1386,940)).astype(np.uint8)
sil=cv2.morphologyEx(sil,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
a=cv2.GaussianBlur(sil.astype(np.float32),(0,0),.7)
near=cv2.GaussianBlur(cv2.dilate(sil,np.ones((41,41))).astype(np.float32),(0,0),8)
shadow=np.clip((bg.mean(2)-L)/40,0,.7)*near*(1-a)
alpha=a  # the drop shadow is drawn by CSS (theme.css)
rgb=f
save2x(np.dstack([rgb,alpha*255]),(195,74,1392,945),'device.png')
# buttons
btns={'up':(1019,825,1054,858),'down':(1019,858,1054,892),'doc':(1073,833,1122,882),'list':(1128,833,1177,882),
      'search':(1182,833,1231,882),'ret':(1237,833,1287,882),'power':(1308,838,1351,881)}
for n,(x0,y0,x1,y1) in btns.items():
    mk=np.zeros((H,W),np.uint8)
    if n=='power': cv2.circle(mk,((x0+x1)//2,(y0+y1)//2),(x1-x0)//2-1,1,-1)
    else: cv2.rectangle(mk,(x0+1,y0+1),(x1-1,y1-1),1,-1)
    ka=cv2.GaussianBlur(mk.astype(np.float32),(0,0),.6)
    save2x(np.dstack([f,ka*255]),(x0,y0,x1,y1),n+'.png')
print('ok')
