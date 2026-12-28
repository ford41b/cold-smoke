import numpy as np, json, sys
from PIL import Image
H=np.fromfile('/tmp/H.f32',np.float32).reshape(3072,2048); R=np.fromfile('/tmp/rock.f32',np.float32).reshape(3072,2048); S=np.fromfile('/tmp/snow.u8',np.uint8).reshape(768,512,4)
def shade(H,cell=1):
    gz,gx=np.gradient(H,cell); n=1/np.sqrt(1+gx*gx+gz*gz); L=np.array([-.5,.45,.62]);L/=np.linalg.norm(L)
    return np.clip((-gx*L[0]+L[1]-gz*L[2])*n,0,1), np.degrees(np.arctan(np.hypot(gx,gz)))
s,sl=shade(H); img=np.stack([s*255]*3,-1); img=img*(1-R[...,None]*.55)
for x,z,a,b in json.load(open('/tmp/trees.json')):
    i,j=int(x+1024),int(z); img[max(0,j-1):j+2,max(0,i-1):i+2]=[30,70,40]
Image.fromarray(img.astype(np.uint8)).resize((1024,1536),3).save('/tmp/map.png')
c=np.zeros(sl.shape+(3,)); 
for lo,hi,col in [(0,10,(60,120,60)),(10,20,(120,200,120)),(20,28,(240,230,120)),(28,36,(250,160,60)),(36,46,(230,60,50)),(46,90,(90,30,120))]: c[(sl>=lo)&(sl<hi)]=col
Image.fromarray((c*(.5+.5*s[...,None])).astype(np.uint8)).resize((683,1024),3).save('/tmp/slope.png')
sn=np.zeros((768,512,3)); sn[...,2]=S[...,0]; sn[...,1]=S[...,1]; sn[...,0]=S[...,2]; sn+=S[...,3:4]; Image.fromarray(np.clip(sn,0,255).astype(np.uint8)).save('/tmp/snow.png')
F=np.fromfile('/tmp/far.f32',np.float32).reshape(512,512); s,_=shade(F,32); Image.fromarray((s*255).astype(np.uint8)).save('/tmp/far.png')
a=Image.new('RGB',(683+512+20,1024)); a.paste(Image.open('/tmp/slope.png'),(0,0)); a.paste(Image.open('/tmp/snow.png').resize((341,512)),(693,0)); a.paste(Image.open('/tmp/far.png'),(693,512)); a.save('/tmp/aux.png')
