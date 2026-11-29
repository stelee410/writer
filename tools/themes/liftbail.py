# Raise the paper bail so the typed line sits right at the type guide, as on a real machine.
# Reads the original sprites and writes *-lift.png next to them (safe to run again).
import numpy as np
from PIL import Image
import os
A=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../dist/themes/')
K=2  # sprites are stored at 2x

def lift(src, dst, origin, region, D, legs, extra_top, guide=None, guide_out=None):
    """region=(x0,x1,y0,y1) design px moved up by D; legs=[(x0,x1)] columns stretched to bridge the gap;
       extra_top: design px added on top of the canvas; guide=(x0,y0,x1,y1) cut out to its own sprite."""
    im=np.array(Image.open(A+src).convert('RGBA')).astype(np.float32)
    ox,oy=origin; H,W=im.shape[:2]; E=extra_top*K
    out=np.zeros((H+E,W,4),np.float32); out[E:]=im
    X=lambda x:int(round((x-ox)*K)); Y=lambda y:int(round((y-oy)*K))+E
    if guide:
        gx0,gy0,gx1,gy1=guide
        g=out[Y(gy0):Y(gy1),X(gx0):X(gx1)].copy()
        Image.fromarray(g.astype(np.uint8),'RGBA').save(A+guide_out)
        # the rod runs on behind the guide: rebuild it from the column just left of the guide
        ry0,ry1=region[4],region[5]
        col=out[Y(ry0):Y(ry1),X(gx0)-2:X(gx0)-1]
        out[Y(gy0):Y(region[3]),X(gx0):X(gx1)]=0
        out[Y(ry0):Y(ry1),X(gx0):X(gx1)]=np.repeat(col,X(gx1)-X(gx0),axis=1)
    x0,x1,y0,y1=region[:4]
    block=out[Y(y0):Y(y1),X(x0):X(x1)].copy()
    out[Y(y0):Y(y1),X(x0):X(x1)]=0
    d=D*K
    out[Y(y0)-d:Y(y1)-d,X(x0):X(x1)]=np.where(block[...,3:]>0,block,out[Y(y0)-d:Y(y1)-d,X(x0):X(x1)])
    # stretch the legs through the gap
    for lx0,lx1 in legs:
        row=out[Y(y1)-d-1:Y(y1)-d,X(lx0):X(lx1)]
        out[Y(y1)-d:Y(y1),X(lx0):X(lx1)]=np.maximum(out[Y(y1)-d:Y(y1),X(lx0):X(lx1)],np.repeat(row,d,axis=0))
    Image.fromarray(np.clip(out,0,255).astype(np.uint8),'RGBA').save(A+dst)
    return (ox,oy-extra_top,W//K,(H+E)//K)

print('porcelain', lift('porcelain/assets/carriage.png','porcelain/assets/carriage-lift.png',(220,734),(340,1245,734,790,0,0),60,[(352,372),(1218,1234)],62))
print('vintage', lift('vintage/assets/machine.png','vintage/assets/machine-lift.png',(170,660),(338,1248,690,741,704,719),60,[(345,366),(1219,1241)],32,
      guide=(744,694,842,768),guide_out='vintage/assets/guide.png'))
