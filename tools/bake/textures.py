"""Builds public/tex from CC0 Poly Haven scans (downloaded to argv[1]) plus code-made snow and cloud noise."""
import sys, numpy as np
from PIL import Image, ImageFilter
P=sys.argv[1]; O='public/tex/'; rs=np.random.RandomState(7)
def L(n,s=None):
    i=Image.open(f'{P}/{n}').convert('RGB'); return i.resize((s,s),Image.LANCZOS) if s else i
def spec(n,beta,lo=1,hi=1e9,ax=1.0,rot=0.0):
    f=np.fft.fftfreq(n)*n; fx,fy=np.meshgrid(f,f); c,s=np.cos(rot),np.sin(rot); a=(fx*c+fy*s)*ax; b=(-fx*s+fy*c); r=np.hypot(a,b); r[0,0]=1
    A=r**(-beta/2)*((r>=lo)&(r<=hi)); A[0,0]=0; h=np.real(np.fft.ifft2(A*np.exp(2j*np.pi*rs.rand(n,n)))); return (h-h.mean())/h.std()
def nrm(h,k):
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*.5*k; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*.5*k; return -gx,-gy
def blur(h,r):
    n=h.shape[0]; f=np.fft.fftfreq(n)*2*np.pi; X,Y=np.meshgrid(f,f); return np.real(np.fft.ifft2(np.fft.fft2(h)*np.exp(-(X*X+Y*Y)*r*r/2)))
def save(ch,name,q=92): Image.fromarray(np.clip(np.stack(ch,-1)*255,0,255).astype(np.uint8)).save(O+name,quality=q,method=6)
N=1024
# grain: settled crystals, clumps, small slumps. RG normal, B height
cl=blur(np.maximum(0,spec(N,1.2,8,160)-.9),1.2)*1.6; g=spec(N,1.7,6,90)*.55+spec(N,.7,60,400)*.22+cl
nx,ny=nrm(g,1.5); save([nx*.5+.5,ny*.5+.5,g*.12+.45],'snow_grain.webp',90)
# wind: sastrugi, sharp on the windward side, elongated
w=spec(N,2.3,3,60,ax=.28)+.35*spec(N,1.8,10,120,ax=.3); w=w+.35*np.abs(w); w=(w-w.mean())/w.std(); sh=np.where(w>0,np.abs(w)**.8,-(np.abs(w)**1.25)); sh=blur(sh,1.5)
nx,ny=nrm(sh,5.5); save([nx*.5+.5,ny*.5+.5,sh*.16+.5],'snow_wind.webp',90)
# clouds: R billow, G wisps, B fine, for sky, cloud shadow and spindrift
a=spec(N,2.9,2,300); b=spec(N,2.5,2,300,ax=.35,rot=.4); c=spec(N,1.9,8,400); f=lambda h:h*.17+.5
save([f(a),f(b),f(c)],'cloud.webp',88)
def rock(n,out,tint):
    d=np.asarray(L(n+'__Diffuse.jpg',1024),float)/255; l=d.mean(-1,keepdims=True); d=l*.82+d*.18; d=(d/d.mean())*np.array(tint)*.30; d=np.clip((d-.30*np.mean(tint))*1.25+.30*np.mean(tint),0,1)
    Image.fromarray((d*255).astype(np.uint8)).save(O+out+'.webp',quality=82,method=6); L(n+'__nor_gl.jpg',1024).save(O+out+'_n.webp',quality=86,method=6)
rock('rock_face_03','rock',[1.0,.985,.97])
L('fir_tree_01__bark_diff.jpg',256).save(O+'bark.webp',quality=82); L('weathered_planks__Diffuse.jpg',512).save(O+'planks.webp',quality=82); L('weathered_planks__nor_gl.jpg',512).save(O+'planks_n.webp',quality=82)
L('rust_coarse_01__Diffuse.jpg',256).save(O+'rust.webp',quality=82); L('corrugated_iron_02__Diffuse.jpg',256).save(O+'iron.webp',quality=82); L('corrugated_iron_02__nor_gl.jpg',256).save(O+'iron_n.webp',quality=85)
# branch atlas: left half needles, right half the snow that sits on them. Twig 5 = lower right, points up
d=L('fir_tree_01__twig_diff.jpg'); al=Image.open(f'{P}/fir_tree_01__twig_alpha.png').convert('L'); S=d.size[0]/200
def cut(x0,y0,x1,y1): b=tuple(int(v*S) for v in (x0,y0,x1,y1)); return d.crop(b),al.crop(b)
c1,a1=cut(126,90,189,157); c2,a2=cut(62,80,128,155)
def tile(c,a,w,h):
    k=min(w/c.size[0],h/c.size[1]); sz=(int(c.size[0]*k),int(c.size[1]*k)); C=Image.new('RGB',(w,h),(44,56,30)); A=Image.new('L',(w,h),0); C.paste(c.resize(sz,3),((w-sz[0])//2,h-sz[1])); A.paste(a.resize(sz,3),((w-sz[0])//2,h-sz[1])); return C,A
at=Image.new('RGBA',(1024,1024)); 
for i,(c,a) in enumerate([(c1,a1),(c2,a2)]):
    C,A=tile(c,a,512,512); A=np.array(A); A[:,:40]=0; A[400:,330:]=0; A[495:,460:]=0; A=Image.fromarray(A); cc=np.asarray(C,float)/255; m=np.asarray(A,float)/255; cc=cc*np.array([.62,.78,.62]); cc[...,:]*=.9
    n=blur(spec(512,2.0,6,60),2)
    R=np.dstack([np.clip(cc,0,1),np.clip(m*1.6,0,1)]); at.paste(Image.fromarray((R*255).astype(np.uint8)),(0,i*512))
    fat=np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(13)),float)/255; core=np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(26)),float)/255
    h=fat*1.5+core*1.1+n*.10-.50; sm=np.clip(h*7,0,1); hh=np.clip(h,0,1)**.5; gx=(np.roll(hh,-2,1)-np.roll(hh,2,1)); gy=(np.roll(hh,-2,0)-np.roll(hh,2,0)); shd=np.clip(.90-gy*2.1+gx*.5+n*.02,.45,1)
    R=np.dstack([shd*.985,shd*.99,np.clip(shd*1.0+.02,0,1),sm]); at.paste(Image.fromarray((np.clip(R,0,1)*255).astype(np.uint8)),(512,i*512))
at.save(O+'branch.webp',quality=86,method=6)
