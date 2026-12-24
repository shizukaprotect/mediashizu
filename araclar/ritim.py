# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
# Shizu'nun ritmi: tamamen hesaplanarak üretilir, hiçbir kayıttan örnek alınmaz.
import numpy as np,wave
sr=44100;B=.5;N=24*4;L=int(N*B*sr);x=np.zeros((L+sr,2));g=np.random.default_rng(7)
def put(s,t,v=1,pan=0):
    i=int(t*sr);s=s[:len(x)-i];x[i:i+len(s),0]+=s*v*(1-max(0,pan));x[i:i+len(s),1]+=s*v*(1+min(0,pan))
def T(d):return np.arange(int(d*sr))/sr
def kick():t=T(.32);return np.sin(2*np.pi*(48*t+ 26*(1-np.exp(-t*34))/1.0*.35*4))*np.exp(-t*11)
def clap():
    t=T(.2);n=g.standard_normal(len(t));f=np.convolve(n,[1,-.92],'same');e=np.exp(-t*26)+.6*np.exp(-np.maximum(0,t-.018)*40)*(t>.018);return f*e*.42
def hat(d=.045):t=T(d);n=g.standard_normal(len(t));return np.diff(np.diff(n,prepend=0),prepend=0)*np.exp(-t*85)*.16
def bass(f,d):t=T(d);return (np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)+.12*np.sign(np.sin(2*np.pi*f*t)))*np.minimum(1,t*200)*np.exp(-t*3.4)*np.minimum(1,(d-t)*80)
def mar(f,d=.4):t=T(d);return (np.sin(2*np.pi*f*t)+.45*np.sin(2*np.pi*4*f*t)*np.exp(-t*26))*np.exp(-t*9)*np.minimum(1,t*400)
def bark(p=1,d=.26):
    t=T(d);f=p*(330+150*np.sin(np.pi*np.minimum(1,t/d*1.15)))*(1+.03*np.sin(2*np.pi*31*t));ph=2*np.pi*np.cumsum(f)/sr
    s=sum(np.sin(k*ph)/k**.7*np.exp(-((k*f-950)/700)**2)+.5*np.sin(k*ph)/k*np.exp(-((k*f-2100)/600)**2) for k in range(1,14))
    s=s*(1+.55*np.sign(np.sin(ph/2)))+.10*g.standard_normal(len(t));return np.tanh(s*1.4)*np.minimum(1,t*90)*np.minimum(1,(d-t)*22)
note=lambda n:220*2**(n/12)
ezgi=[0,None,7,None,5,3,None,0, 3,None,10,None,7,5,3,None];alt=[0,0,-4,-2]
for tur in range(4):
    o=tur*24
    for b in range(24):
        t=(o+b)*B
        if b<4:
            for j,(dt,p) in enumerate([(0,1),(.25,1.12)] if b<3 else [(0,1.25)]):put(bark(p,.24 if b<3 else .46),t+dt,.34,(-1)**j*.12)
            put(kick(),t,.55)
            continue
        put(kick(),t,.95)
        if b%2:put(clap(),t,.75)
        put(hat(),t+.25,1,.25); 
        if b>=16 and True:put(hat(),t+.125,.7,-.25);put(hat(),t+.375,.7,.25)
        r=alt[(b//4+tur)%4];put(bass(note(r)/4,.22),t,.42);put(bass(note(r)/4,.2),t+.25,.34)
        if b>=16:put(bass(note(r+12)/4,.1),t+.375,.25)
        for k in (0,1):
            m=ezgi[(b*2+k)%16]
            if m is not None:put(mar(note(m+12)),t+k*.25,.20,.15);b>=16 and put(mar(note(m+24)),t+k*.25,.09,-.3)
        if b in(11,15):put(bark(1.2,.18),t+.25,.18,.3)
    for i in range(8):put(hat(),(o+3)*B+i*B/8,.5+i*.09)
x[:sr]+=x[L:L+sr];x=x[:L];x=np.tanh(x*1.05)*.88;print('tepe',abs(x).max(),'sn',L/sr)
w=wave.open('ritim.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(sr);w.writeframes((x*32767).astype(np.int16).tobytes())
