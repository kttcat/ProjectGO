import sys,json,colorsys
from PIL import Image
import numpy as np
for f in sys.argv[1:]:
    a=np.asarray(Image.open(f).convert('RGB')).astype(float); H=a.shape[0]
    L=0.2126*a[...,0]+0.7152*a[...,1]+0.0722*a[...,2]
    mx=a.max(-1); mn=a.min(-1); sat=np.where(mx>0,(mx-mn)/np.maximum(mx,1),0)
    def st(sl): l=L[sl]; return dict(mean=round(l.mean(),1), std=round(l.std(),1), white=round((l>230).mean()*100,1), sat=round(sat[sl].mean()*100,1))
    print(f.split('/')[-1], 'ground(下40%)',st(slice(int(H*.6),H)),'mid(30-60%)',st(slice(int(H*.3),int(H*.6))))
