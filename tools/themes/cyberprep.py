# 赛博终端主题素材。参考图里的第三方角色、徽标和日文标签都不使用：
# 右翼板抹掉后镜像到左边，覆盖左侧人物区域；屏幕和 LCD 上的文字改为程序实时显示。
import numpy as np, cv2, os, sys
from PIL import Image
REF=sys.argv[1] if len(sys.argv)>1 else 'ref/cyber.png'
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../dist/themes/cyber/assets/')
os.makedirs(OUT,exist_ok=True)
img=np.array(Image.open(REF).convert('RGB'))[:, :1585].astype(np.float32)
H,W,_=img.shape
yy,xx=np.mgrid[0:H,0:W]
rect=lambda x0,y0,x1,y1:(xx>=x0)&(xx<=x1)&(yy>=y0)&(yy<=y1)
def rowfill(f,mask,x0,x1,y0,y1,ok_fn,keep=.5,seed=1):
    med=f.copy(); prev=None
    for y in range(y0,y1+1):
        seg=f[y,x0:x1]; ok=(~mask[y,x0:x1])&ok_fn(seg)
        if ok.sum()>6: prev=np.median(seg[ok],axis=0)
        if prev is not None: med[y,x0:x1]=prev
    res=np.clip(f-med+128,0,255).astype(np.uint8)
    res=cv2.inpaint(res,mask.astype(np.uint8),6,cv2.INPAINT_TELEA).astype(np.float32)
    out=med+(res-128)*keep+np.random.default_rng(seed).normal(0,1.0,f.shape)
    f[mask]=out[mask]
f=img.copy()
L=f.mean(2)
hsv=cv2.cvtColor(np.clip(img,0,255).astype(np.uint8),cv2.COLOR_RGB2HSV).astype(np.float32)
gray=lambda s:(s.max(1)-s.min(1)<28)&(s.mean(1)>120)
# right wing: the sticker robot, the logo lettering and the badge go; plain panel fills in
rw=rect(1366,612,1562,802)|rect(1372,548,1532,616)|rect(1350,800,1506,854)
rowfill(f,rect(1372,548,1532,616)|rect(1366,800,1506,856),1366,1556,540,860,gray,keep=.35)
# the wing's lower panel under the robot: blend each column from just above it to just below it
def colblend(x0,x1,y0,y1):
    a=f[y0-1,x0:x1].copy(); b=f[y1+1,x0:x1].copy()
    t=np.linspace(0,1,y1-y0+1)[:,None,None]
    f[y0:y1+1,x0:x1]=a[None]*(1-t)+b[None]*t+np.random.default_rng(7).normal(0,1.1,(y1-y0+1,x1-x0,3))
colblend(1366,1562,612,802)
# robot legs that reached over the bottom bar's right end
# where the robot overlapped the screen bezel and the bar's right end, rebuild the structure:
# the bezel's vertical side runs on down, its bottom band runs on right, the bar below is plain panel
rng=np.random.default_rng(5)
for x in range(1320,1367): f[628:723,x]=f[627,x]
band=f[695:723,1306:1307]
f[695:723,1320:1342]=np.repeat(band,22,axis=1)
# below the bezel the bar surface runs on: interpolate each row between the clean panel on
# either side (this also takes away the badge's leftover cyan edge and the bezel's edge light)
for y in range(723,862):
    near_screw=727<=y<=751          # keep the screw at (1317, 738) and don't smear it sideways
    x0=1325 if near_screw else 1319
    lc=np.median(f[y,1296:1302] if near_screw else f[y,1313:1319],axis=0); rc=np.median(f[y,1369:1377],axis=0)
    t=np.linspace(0,1,1368-x0)[:,None]
    f[y,x0:1368]=lc*(1-t)+rc*t+rng.normal(0,1.0,(1368-x0,3))
# left: mirror the cleaned right wing (and the backdrop beyond it) over the character
src=f[:, 1335:1585][:, ::-1].copy()
f[40:945, 0:250]=src[40:945]
# the bottom bar's left end, where the character's shoulder was
# the bar is uniform left to right here: repeat a clean column of it
strip=f[688:906,588:595].mean(1,keepdims=True)
f[688:906,232:270]=np.repeat(strip,38,axis=1)
for y0,y1 in [(688,783),(853,906)]:
    f[y0:y1,232:346]=f[y0:y1,1239:1353][:, ::-1]   # the bar's mirror-image corner on the right
f[783:853,232:270]=f[783:853,1315:1353][:, ::-1]
# blend the seam at x=250 a little
for x in range(246,255):
    t=(x-246)/8; f[40:945,x]=f[40:945,x]*t+f[40:945,245]*(1-t)
# screen text (body, header label, draft label, page count) and LCD word count
bright=(L>120)
scr=rect(352,166,960,560)|rect(306,112,556,142)|(cv2.dilate((bright&(rect(346,648,447,674)|rect(1222,648,1302,674))).astype(np.uint8),np.ones((9,9),np.uint8))>0)
rowfill(f,scr,272,1328,100,688,lambda s:s.mean(1)<70,keep=.04,seed=3)
lcd=cv2.dilate(((L>90)&rect(472,802,532,830)).astype(np.uint8),np.ones((5,5),np.uint8))>0
rowfill(f,lcd,440,540,790,846,lambda s:s.mean(1)<60,keep=.3,seed=4)
# the painted header/footer labels are live text in the app
hl=cv2.GaussianBlur(f,(0,0),8).mean(2)
lab=((f.mean(2)>hl+30)&(rect(20,0,1585,40)|rect(20,958,1585,991)))
lab=cv2.dilate(lab.astype(np.uint8),np.ones((7,7),np.uint8))
f=cv2.inpaint(np.clip(f,0,255).astype(np.uint8),lab,9,cv2.INPAINT_TELEA).astype(np.float32)
Image.fromarray(np.clip(f,0,255).astype(np.uint8)).resize((3170,1984),Image.LANCZOS).save(OUT+'bg.jpg',quality=90)
def btn(name,box,shape='rect',r=9):
    x0,y0,x1,y1=box; mk=np.zeros((H,W),np.uint8)
    if shape=='circ': cv2.circle(mk,((x0+x1)//2,(y0+y1)//2),(x1-x0)//2,1,-1)
    else:
        cv2.rectangle(mk,(x0+r,y0),(x1-r,y1),1,-1); cv2.rectangle(mk,(x0,y0+r),(x1,y1-r),1,-1)
        for cx,cy in [(x0+r,y0+r),(x1-r,y0+r),(x0+r,y1-r),(x1-r,y1-r)]: cv2.circle(mk,(cx,cy),r,1,-1)
    a=cv2.GaussianBlur(mk.astype(np.float32),(0,0),.6)
    Image.fromarray(np.dstack([np.clip(f,0,255),a*255])[y0-1:y1+2,x0-1:x1+2].astype(np.uint8),'RGBA').resize(((x1-x0+3)*2,(y1-y0+3)*2),Image.LANCZOS).save(OUT+name)
btn('doc.png',(1003,792,1055,844)); btn('list.png',(1060,792,1112,844)); btn('search.png',(1115,792,1167,844)); btn('cut.png',(1177,792,1230,844))
btn('knob.png',(1250,795,1295,840),'circ')
print('ok')
