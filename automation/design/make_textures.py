import numpy as np, cv2
rng=np.random.default_rng(7)
def linen(W,H,p=6.0,seed=1):
  r=np.random.default_rng(seed); S=2; w,h=W*S,H*S; P=p*S
  def centers(n):
    d=P*(1+r.normal(0,.13,int(n/P*1.4)+8)).clip(.55,1.6); c=np.cumsum(d)-P*2; return c,d
  def field(n,m):  # threads run along m; returns profile, idx, brightness
    c,d=centers(n); x=np.arange(n); i=np.searchsorted(c,x).clip(1,len(c)-1); i=np.where(np.abs(c[i]-x)<np.abs(c[i-1]-x),i,i-1)
    wob=cv2.resize(r.normal(0,1,(40,len(c))).astype(np.float32),(len(c),m),interpolation=cv2.INTER_CUBIC)
    sl=cv2.resize(r.normal(0,1,(14,len(c))).astype(np.float32),(len(c),m),interpolation=cv2.INTER_CUBIC)
    off=(x[None,:]-c[i][None,:]-wob[:,i]*P*.10)/(d[i][None,:]*.5*(1+.16*sl[:,i]))
    prof=np.sqrt(np.clip(1-off**2,0,1)); tone=r.normal(0,.055,len(c)); return prof,i,tone[i][None,:]+.03*sl[:,i],off
  pv,iv,tv,ov=field(w,h); ph,ih,th,oh=field(h,w); ph,th,oh=ph.T,th.T,oh.T
  X=(iv[None,:]+ih[:,None])%2
  # under/over modulation
  yy=np.arange(h)[:,None]; xx=np.arange(w)[None,:]
  hv=pv*(.62+.38*np.where(X==0,1,-1)*np.abs(ph)); hh=ph*(.62+.38*np.where(X==1,1,-1)*np.abs(pv))
  top=hv>hh; z=np.maximum(hv,hh); tone=np.where(top,tv,th)
  fib=cv2.GaussianBlur(r.normal(0,1,(h,w)).astype(np.float32),(0,0),.9); fa=cv2.GaussianBlur(fib,(0,0),sigmaX=.6,sigmaY=5)*3; fb=cv2.GaussianBlur(fib,(0,0),sigmaX=5,sigmaY=.6)*3
  z=cv2.GaussianBlur(z.astype(np.float32),(0,0),1.1); gx=cv2.Sobel(z,cv2.CV_32F,1,0); gy=cv2.Sobel(z,cv2.CV_32F,0,1)
  L=.80+.18*z+.10*(-gx-gy)+tone*.7+.05*np.where(top,fa,fb)
  L=cv2.resize(L.astype(np.float32),(W,H),interpolation=cv2.INTER_AREA); return L/L.mean()
def save(n,L,c=1.0): cv2.imwrite(n,np.clip(200*(1+(L-1)*c),0,255).astype('uint8'),[cv2.IMWRITE_JPEG_QUALITY,90])
save('assets/linen.jpg',linen(1080,1920,6.2),1.0)
def paper(W,H):
  n=sum(cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),s)*s*k for s,k in((.7,1.),(2.2,.7),(9,.5),(60,.8)))
  n/=n.std(); gx=cv2.Sobel(cv2.GaussianBlur(n,(0,0),.8),cv2.CV_32F,1,1); gx/=gx.std()
  L=1+.010*n+.006*gx
  im=(200*L).astype(np.float32)
  for _ in range(420):
    x,y=rng.integers(0,W),rng.integers(0,H); a=rng.uniform(0,6.28); l=rng.uniform(8,36); b=a+rng.normal(0,.8)
    pts=np.array([[x,y],[x+l*np.cos(a),y+l*np.sin(a)],[x+l*np.cos(a)+l*np.cos(b),y+l*np.sin(a)+l*np.sin(b)]],np.int32)
    o=im.copy(); cv2.polylines(o[max(0,y-80):y+80,max(0,x-80):x+80],[pts-np.array([max(0,x-80),max(0,y-80)])],False,float(200*(1+rng.choice([-.05,.05]))),1,cv2.LINE_AA); im=o
  return im/200
save('assets/paper.jpg',paper(1080,1920))
# stitch sprites: 6 variants, 128px cells, 176 canvas
def strand(N,a,b,wd,seed):
  r=np.random.default_rng(seed); yy,xx=np.mgrid[0:N,0:N].astype(np.float32); a=np.array(a,float);b=np.array(b,float); d=b-a;L=np.hypot(*d);u=d/L;n=np.array([-u[1],u[0]])
  t=(xx-a[0])*u[0]+(yy-a[1])*u[1]; s=(xx-a[0])*n[0]+(yy-a[1])*n[1]
  tt=t/L; W=wd*(.80+.26*np.sin(np.pi*tt.clip(0,1))); s=s-np.sin(np.pi*tt.clip(0,1))*r.normal(0,1.5)
  e=np.where(t<0,t*1.3,np.where(t>L,(t-L)*1.3,0)); q=np.sqrt((s/W)**2+(e/W)**2); al=np.clip((1-q)*W/1.3,0,1)
  prof=np.sqrt(np.clip(1-q*q,0,1)); tw=(t/(wd*.62)+s/W*.7+r.uniform(0,1)); f=np.abs(((tw)%1)-.5)*2; ply=.5+.5*np.cos((tw%1)*2*np.pi)
  fine=.5+.5*np.sin((t*.33+s*1.5)+r.uniform(0,6)); 
  light=(.50+.50*prof)*(.86+.14*(1-ply**2))*(.90+.10*fine)-.16*(s/W)*np.sign(n[1]+n[0]*.5+1e-6)
  light*=.86+.14*np.sin(np.pi*tt.clip(0,1)); return light.clip(0,1.2),al
for v in range(6):
  N=176;o=24;c=128;r=np.random.default_rng(v); j=lambda:r.normal(0,2.4)
  l1,a1=strand(N,(o+9+j(),o+9+j()),(o+c-9+j(),o+c-9+j()),27,v*2+1); l2,a2=strand(N,(o+c-9+j(),o+9+j()),(o+9+j(),o+c-9+j()),27,v*2+2)
  sh=cv2.GaussianBlur(np.roll(a2,(6,4),(0,1)).astype(np.float32),(0,0),5); L=l1*(1-.55*sh)*(1-a2)+l2*a2; A=1-(1-a1)*(1-a2)
  cv2.imwrite(f'assets/st{v}.png',np.dstack([(L*236).clip(0,255)]*3+[A*255]).astype('uint8'))
