/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";
/* Shizu'nun 3B sahnesi. Kütüphane kullanmaz: gövde, su ve ışık tek bir gölgelendiricide hesaplanır. */
const SHIZU_VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const SHIZU_FRAGMENT = `
precision highp float;
uniform vec2 uRes; uniform float uT, uX, uLeap, uDay, uClosed, uSmile; uniform vec3 uCup; uniform float uHat, uGlasses, uWear, uBeat, uDance, uDepth, uWarm, uSnow, uFire, uRider, uZoom, uGroove, uPhase, uMouth;
#if STILL==2
uniform float uWiggle, uSpin, uNose, uTail, uLow;
vec3 dC, dH, dB, dT; // göğüs, baş, kalça, kuyruk
#endif
#define PI 3.14159265
const float uStill=STILL==1?1.:0.; // üç ayrı program: 1 duran Shizu, 0 deniz, 2 buzda dans
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float noise3(vec3 p){return (noise(p.xy+p.z*.7)+noise(p.yz+p.x*.7+9.)+noise(p.zx+p.y*.7+21.))/3.;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float el(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float cone(vec3 p,vec3 a,vec3 b,float r,float s){vec3 q=p-a,d=b-a;float h=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*h)-mix(r,s,h);}

vec3 gPos; float gYaw, gPitch, gTurn;
void pose(){
  gYaw=-.40; gTurn=-.72; gPitch=.05*sin(uT*2.1); gPos=vec3(uX,.10+.06*sin(uT*2.1+.8)+.13*uBeat-uDepth,0.);
  gPitch-=.16*uBeat; gYaw+=.16*uDance*sin(uT*3.1); gTurn+=.20*uDance*sin(uT*3.1+.9);
  if(uGroove>.001){ // fok dansı: göğsü sudan kaldırıp her vuruşta zıplar. uPhase: geçen vuruş sayısı
    float hop=abs(sin(PI*uPhase)),side=sin(PI*uPhase);
    gPos.y+=uGroove*(.10+.40*hop); gPos.x+=uGroove*.10*side;
    gPitch-=uGroove*(.62-.20*hop); gYaw+=uGroove*.16*side; gTurn+=uGroove*(-.06+.24*sin(PI*uPhase-.5));
  }
  if(uLeap>0.){ // yükleme bitti: suya dalış
    // uLeap: dalışın başından beri geçen saniye. Çömelir, sıçrar, burun üstü dalar, derine iner.
    float a=smoothstep(0.,.45,uLeap), k=clamp((uLeap-.45)/1.2,0.,1.), deep=max(uLeap-1.65,0.);
    vec3 arc=vec3(uX+1.35*k+.25*min(deep,1.),mix(-.40,-1.75,k)+2.32*sin(PI*k)-2.2*deep,0.);
    gPos=mix(gPos,arc,a); gPitch=mix(gPitch,-mix(.42,1.,smoothstep(0.,.16,k))*cos(PI*k)+.30*k,a);
  }
  if(uStill>.5){gPos=vec3(.24,0.,0.);gPitch=0.;}
#if STILL==2
  gPos=vec3(0.,.75,0.);
  dC=vec3(.10,.56-.14*uLow,0.); dH=dC+vec3(.28+.30*uLow,.80-.34*uLow,0.);
  dB=dC+vec3(-.82*cos(uWiggle),-.17+.10*uTail,.82*sin(uWiggle));
  dT=dB+vec3(-.66*cos(1.9*uWiggle),-.14+.66*uTail,.66*sin(1.9*uWiggle));
#endif
}
#if STILL==2
vec3 toLocal(vec3 p){p.xz=rot(1.42-uSpin)*p.xz;return p;}
vec3 toHead(vec3 p){p-=dH;p.xy=rot(uNose)*p.xy;return p;}
vec3 scarfFrame(vec3 l){l-=mix(dC,dH,.47);l.xy=rot(1.23-.6*uLow)*l.xy;return l;}
vec3 ringFrame(vec3 l){l-=mix(dC,dB,.60);l.xz=rot(-uWiggle)*l.xz;return l;}
vec3 riderFrame(vec3 l){l-=dB;l.xz=rot(-uWiggle)*l.xz;return l+vec3(-.62,.02-.10*uTail,0.);}
#else
vec3 toLocal(vec3 p){p-=gPos;p.xy=rot(-gPitch)*p.xy;p.xz=rot(-gYaw)*p.xz;return p;}
vec3 toHead(vec3 p){p-=vec3(.93,.36-.03*uClosed*uStill,0.);p.xz=rot(-gTurn)*p.xz;p.xy=rot(.07*uClosed*uStill)*p.xy;return p;}
vec3 scarfFrame(vec3 l){return l-vec3(.52,.10,0.);}
vec3 ringFrame(vec3 l){return l-vec3(-.22,0.,0.);}
vec3 riderFrame(vec3 l){float k=max(0.,-l.x-.1);l.y-=k*k*(.10*sin(uT*(uLeap>0.?9.:5.2)-k*1.4)*(1.-uStill)+.05+.10*uStill);return l;}
#endif

vec3 toRider(vec3 q){q-=vec3(uWear>1.5?-.80:-.66,uWear>1.5?.34:.40,0.);q.xz=rot(.62)*q.xz;q.xy=rot(-.06*sin(uT*2.1+1.)*(1.-uStill))*q.xy;return q;}
// x: uzaklık, y: malzeme (1 kürk, 2 koyu parlak, 3 kulaklık, 4 yastık)
vec2 map(vec3 w){
  vec3 p=toLocal(w), h=toHead(p);
#if STILL==2
  vec3 q=p;
  float d=smin(length(p-dC)-.45,cone(p,dC,dB,.45,.41),.12);
  d=smin(d,cone(p,dB,dT,.37,.11),.22);
  d=smin(d,cone(p,dC,dH,.43,.38),.18);
  vec3 t=p-dT; t.xz=rot(-1.9*uWiggle)*t.xz; t.z=abs(t.z); t.xz=rot(-.50)*t.xz;
  d=smin(d,el(t-vec3(-.22,0.,.03),vec3(.31,.050,.135)),.10);
  vec3 f=p-vec3(dC.x,0.,0.); f.z=abs(f.z); // ön yüzgeçler buza basar
  d=smin(d,cone(f,vec3(.08,.36,.34),vec3(.20,.11,.62),.14,.10),.12);
  f-=vec3(.24,.055,.74); f.xz=rot(.42)*f.xz; d=smin(d,el(f-vec3(0.,0.,.17),vec3(.17,.050,.36)),.10);
#else
  float swim=1.-uStill, back=max(0.,-p.x-.1);
  vec3 q=p; q.y-=back*back*(.10*sin(uT*(uLeap>0.?9.:5.2)-back*1.4)*swim+.05+.10*uStill);
  float d=el(q-vec3(-.12,0.,0.),vec3(1.02,.50,.54));
  d=smin(d,cone(q,vec3(-.72,-.02,0.),vec3(-1.60,.02,0.),.33,.10),.30);
  vec3 t=q-vec3(-1.62,.03,0.); t.z=abs(t.z); t.xz=rot(-.55)*t.xz; t.xy=rot(.30)*t.xy;
  d=smin(d,el(t-vec3(-.24,0.,.03),vec3(.32,.050,.135)),.10);
  vec3 f=q-vec3(.30,-.24,0.); float sd=sign(f.z); f.z=abs(f.z)-.40;
  float flap=.55+.38*sin(uT*3.4+sd*.5)*swim-1.20*uStill;
  flap=mix(flap,-.50+1.75*pow(.5+.5*cos(2.*PI*uPhase),1.3),uGroove); // vuruşta yüzgeçler önde çırpılır
  f.yz=rot(-flap)*f.yz; f.xz=rot(-.55-.35*uGroove)*f.xz;
  d=smin(d,el(f-vec3(0.,0.,.26),vec3(.155,.052,.34)),.13);
#endif
  float far=length(h-vec3(-.02,uHat>.5?.10:0.,0.))-(uHat>.5?.78:.68); // başın tamamı bu kürenin içinde
  bool near=far<.36; vec3 m=h; m.z=abs(m.z); float hole=1.;
  if(near){ // uzaktaki ışın için başın ayrıntısı hesaplanmaz
  d=smin(d,el(h,vec3(.50,.47,.50)),.26);
  d=smin(d,length(m-vec3(.40,-.13,.115))-.165,.10);
  d=smin(d,length(h-vec3(.40-.04*uMouth,-.25-.22*uMouth,0.))-.10-.03*uMouth,.09+.05*uMouth);
  if(uMouth>.03){hole=el(h-vec3(.53,-.27-.05*uMouth,0.),vec3(.27,.035+.175*uMouth,.155)); d=smin(d,1e3,.01); d=-smin(-d,hole,.03);}
  // göz yuvası ve kapanan göz
  vec3 e=m-vec3(.385,.085,.235);
  d=max(d,-(length(e-vec3(.05,0.,.03))-.085+uClosed*.3)); d=smin(d,length(e+vec3(.035,0.,.03))-.118*uClosed,.05);
  }
  if(d<.03)d-=.0035*noise3(p*46.);
  vec2 r=vec2(near?d:min(d,far),hole<.022?10.:1.);
  if(near){
  if(uMouth>.03){float tongue=el(h-vec3(.44,-.355-.08*uMouth,0.),vec3(.17,.045,.085)); if(tongue<r.x)r=vec2(tongue,11.);}
  float open=1.-uClosed; vec3 g=m-vec3(.372,.085,.226)-uClosed*vec3(.012,-.01,.008);
  float gl=length(g);
  g.y-=uClosed*(uSmile*2.-1.)*(.040-g.z*g.z*5.5);
  float eye=el(g,vec3(.108,mix(.013,.112,open),.105));
  if(gl>.17)eye=gl-.125; // ince elipsin uzaktaki uzaklığı hatalı çıkar
  if(eye<r.x)r=vec2(eye,2.);
  vec3 n=h-vec3(.560,-.030,0.); float taper=1.+n.y*4.5; n.z/=max(taper,.35);
  float no=el(n,vec3(.050,.056,.085))*.7; if(no<r.x)r=vec2(no,2.);
  float mo=max(abs(length(m.yz-vec2(-.150,.062))-.062)-.008,max(m.y+.150,abs(m.x-.50)-.12))+.3*uMouth; if(mo<r.x&&h.x>.3)r=vec2(max(mo,abs(d)-.012),2.);
  // kulaklık
  vec3 b=h-vec3(-.03,.02,0.); float ring=length(vec2(length(b.yz*vec2(1.,.96))-.525,b.x*.55))-.036; ring=max(ring,-b.y+.02); if(uHat>.5&&uHat<1.5)ring=max(ring,b.y-.24);
  if(ring<r.x)r=vec2(ring,3.);
  vec3 c=vec3(b.x,b.y+.02,abs(b.z)-.545); float cup=length(vec2(max(length(c.xy)-.135,0.),max(abs(c.z)-.045,0.)))-.045; if(cup<r.x)r=vec2(cup,3.);
  c.z+=.085; float pad=length(vec2(length(c.xy)-.125,c.z))-.055; if(pad<r.x)r=vec2(pad,4.);
  // baş aksesuarı
  if(uHat>.5&&uHat<1.5){ // bere
    vec3 k=h-vec3(-.07,.13,0.); float w=el(k,vec3(.485,.475,.515)); w=max(w,-(k.y-.17+k.x*.30));
    vec3 rim=vec3(k.x,k.y-.19+k.x*.30,k.z); float e=length(vec2(length(rim.xz*vec2(1.04,1.))-.455,rim.y))-.062;
    w=smin(w,e,.03); w=min(w,length(k-vec3(-.03,.535,0.))-.115+.012*noise3(p*30.)); if(w<r.x)r=vec2(w*.85,5.);
  }else if(uHat>1.5){ // taç
    vec3 k=h-vec3(-.03,.63,0.); k.xy=rot(.10)*k.xy; float a=atan(k.z,k.x),q=length(k.xz)-(.225+k.y*.22);
    float top=.065+.085*abs(fract(a*5./(2.*PI))*2.-1.); float w=max(abs(q)-.014,max(-k.y-.10,k.y-top)); w=min(w,length(vec2(q,k.y+.085))-.030);
    if(w<r.x)r=vec2(w*.7,6.);
  }
  if(uGlasses>.5){ // güneş gözlüğü
    vec3 k=m-vec3(.485,.085,.225); k.xz=rot(.62)*k.xz; vec3 a=abs(k)-vec3(.010,.078,.112); float w=length(max(a,0.))+min(max(a.x,max(a.y,a.z)),0.)-.055;
    if(w<r.x)r=vec2(w,2.);
    vec3 br=h-vec3(.535,.125,0.); float bar=length(vec2(br.x+br.z*br.z*1.2,br.y))-.018; bar=max(bar,abs(br.z)-.12);
    float side=length(vec2(m.y-.125,m.z-.415-(.30-m.x)*.22))-.018; side=max(side,max(-m.x-.02,m.x-.40)); bar=min(bar,side); if(bar<r.x)r=vec2(bar,2.);
  }
  }
  // gövde aksesuarı
  if(uWear>.5&&uWear<1.5){ // atkı
#if STILL==2
    vec3 k=scarfFrame(p);
#else
    vec3 k=scarfFrame(p); k.xy=rot(-.62)*k.xy;
#endif
    float a=atan(k.z,k.y);
    float w=length(vec2(length(k.yz*vec2(1.,.95))-.50,k.x*.60))-.115+.008*sin(a*46.); 
#if STILL==2
    vec3 t=p-mix(dC,dH,.40)-vec3(.46,-.10,.16);
#else
    vec3 t=p-vec3(.66,-.30,.40);
#endif
    t.xy=rot(.18+.10*sin(uT*2.6))*t.xy; vec3 b=abs(t-vec3(0.,-.10,-.03))-vec3(.085,.20,.022); w=min(w,length(max(b,0.))+min(max(b.x,max(b.y,b.z)),0.)-.03);
    if(w<r.x)r=vec2(w*.8,5.);
  }else if(uWear>1.5){ // can simidi
    vec3 k=ringFrame(q); k.xy=rot(.10)*k.xy; float w=length(vec2(length(k.yz)-.60,k.x))-.155; if(w<r.x)r=vec2(w,7.);
  }
  // sırttaki arkadaş
  if(uRider>.5){
    vec3 k=toRider(riderFrame(p)); float z=abs(k.z);
    if(length(k-vec3(0.,.3,0.))>.75){float w=length(k-vec3(0.,.3,0.))-.6;if(w<r.x)r=vec2(w,8.);}
    else{
      float w,b,ey;
      if(uRider<1.5){ // lastik ördek
        w=smin(el(k-vec3(0.,.16,0.),vec3(.26,.17,.19)),el(k-vec3(-.23,.25,0.),vec3(.09,.09,.07)),.08);
        w=smin(w,length(k-vec3(.12,.41,0.))-.145,.05); w=smin(w,el(vec3(k.x+.02,k.y-.20,z-.18),vec3(.14,.09,.04)),.03);
        b=el(k-vec3(.285,.385,0.),vec3(.095,.030,.075)); ey=length(vec3(k.x-.215,k.y-.455,z-.082))-.027;
      }else{ // penguen
        w=smin(el(k-vec3(0.,.25,0.),vec3(.20,.27,.21)),length(k-vec3(.02,.55,0.))-.165,.09);
        vec3 a=vec3(k.x,k.y-.27,z-.215); a.yz=rot(.35+.18*sin(uT*5.)*(1.-uStill))*a.yz; w=smin(w,el(a,vec3(.075,.17,.032)),.03);
        b=el(k-vec3(.205,.535,0.),vec3(.080,.030,.042)); b=min(b,el(vec3(k.x-.11,k.y-.01,z-.095),vec3(.12,.035,.075))); ey=length(vec3(k.x-.150,k.y-.595,z-.072))-.025;
      }
      if(w<r.x)r=vec2(w*.9,8.); if(b<r.x)r=vec2(b*.9,9.); if(ey<r.x)r=vec2(ey,2.);
    }
  }
  return r;
}
// Şekil işlevi az yerde çağrılır: derleyici her çağrıyı kopyalar, program büyürse hazırlanırken ekran takılır.
vec3 normalAt(vec3 p){vec3 n=vec3(0.);for(int i=0;i<4;i++){vec3 e=i==0?vec3(1.,-1.,-1.):i==1?vec3(-1.,-1.,1.):i==2?vec3(-1.,1.,-1.):vec3(1.);n+=e*map(p+e*.0035).x;}return normalize(n);}
// Işın yalnızca Shizu'yu saran küre içinde yürür.
vec2 march(vec3 o,vec3 d,int steps){
  vec3 q=o-gPos; float b=dot(q,d),c=dot(q,q)-4.4,h=b*b-c; if(h<0.)return vec2(-1.);
  h=sqrt(h); float t=max(-b-h,0.),end=-b+h; if(end<0.)return vec2(-1.);
  for(int i=0;i<90;i++){ if(i>=steps)break; vec2 r=map(o+d*t); if(r.x<.0022)return vec2(t,r.y); t+=r.x*.82; if(t>end)break; }
  return vec2(-1.);
}
vec3 gSun;
vec3 sky(vec3 d){
  float y=clamp(d.y*1.6+.12,0.,1.);
  vec3 night=mix(vec3(.105,.120,.215),vec3(.030,.036,.072),y);
  vec3 day=mix(vec3(.93,.90,.90),vec3(.45,.68,.93),y);
  vec3 c=mix(night,day,uDay); c=mix(c,mix(vec3(1.02,.47,.25),vec3(.36,.24,.50),smoothstep(0.,.75,y)),uWarm*.88); float s=max(dot(d,gSun),0.);
  c+=mix(vec3(.50,.52,.95),vec3(1.,.84,.6),uDay)*(pow(s,10.)*.16+pow(s,350.)*1.6);
  return c;
}
vec3 shade(vec3 p,vec3 d,float id){
  vec3 n=normalAt(p),l=toLocal(p),h=toHead(l); float wet=1.-uStill;
  vec3 alb; float gloss=30.,spec=.22;
  if(id<1.5){
    float back=smoothstep(-.25,.55,l.y+.25*noise3(l*2.2)-.12*l.x);
    alb=mix(vec3(.98,.94,.90),vec3(.50,.50,.57),back*.75);
    float headMask=smoothstep(.62,.40,length(h)); alb=mix(alb,vec3(1.0,.965,.94),headMask*.85);
    alb*=1.-.20*smoothstep(.56,.68,noise3(l*5.+3.))*(1.-headMask)*smoothstep(-.2,.2,l.y);
    alb*=.90+.18*noise3(vec3(l.x*16.,l.y*62.,l.z*62.));
    vec3 m=vec3(h.x,h.y,abs(h.z));
    alb=mix(alb,vec3(.95,.60,.62),.42*smoothstep(.13,.02,length(m-vec3(.34,-.09,.335))));
    alb=mix(alb,vec3(.16,.13,.18),.75*smoothstep(.135,.100,length(m-vec3(.385,.085,.235)))*step(.2,h.x)*(1.-uClosed));
    vec2 w=(m.yz-vec2(-.115,.150))*vec2(1.,1.); vec2 cell=mod(w+.0,.046)-.023;
    alb*=1.-.55*smoothstep(.0095,.005,length(cell))*smoothstep(.085,.06,length(w))*step(.42,h.x);
    spec=mix(.10,.42,wet); gloss=mix(18.,46.,wet);
  }else if(id<2.5){alb=vec3(.022,.018,.026);spec=1.5;gloss=170.;}
  else if(id<3.5){alb=uCup;spec=.75;gloss=85.;}
  else if(id<4.5){alb=vec3(.055,.050,.085);spec=.10;gloss=12.;}
  else if(id<5.5){ // örgü: çizgiler ve ilmekler
    bool hat=uHat>.5&&uHat<1.5&&h.y>.17&&length(h)<.95; vec3 k=hat?h:scarfFrame(l); float band=hat?k.y*7.:atan(k.z,k.y)*3.2;
    alb=mix(vec3(.88,.10,.16),vec3(.96,.93,.90),step(.5,fract(band))); if(hat&&h.y>.55)alb=vec3(.97,.95,.93);
    alb*=.78+.30*noise(vec2(band*9.,(k.x+k.z)*46.)); spec=.03; gloss=8.;}
  else if(id<6.5){alb=vec3(.95,.62,.13);spec=1.7;gloss=70.;}
  else if(id>10.5){alb=vec3(.86,.30,.36);spec=.5;gloss=40.;}
  else if(id>9.5){alb=mix(vec3(.12,.015,.03),vec3(.62,.13,.18),smoothstep(.36,.62,h.x));spec=.35;gloss=30.;}
  else if(id>8.5){alb=vec3(.97,.42,.06);spec=.6;gloss=50.;}
  else if(id>7.5){
    vec3 k=toRider(riderFrame(l));
    if(uRider<1.5){alb=vec3(1.,.72,.05);spec=.8;gloss=60.;}
    else{ float belly=smoothstep(.150,.125,length(vec2(k.z,(k.y-.24)*.62)))*step(.05,k.x),face=smoothstep(.095,.075,length(vec2(abs(k.z)-.062,k.y-.565)))*step(.08,k.x);
      alb=mix(vec3(.045,.06,.11),vec3(.96,.95,.93),max(belly,face)); spec=.25; gloss=26.; }
  }
  else{ vec3 k=ringFrame(l); alb=mix(vec3(.98,.33,.07),vec3(.97,.96,.94),step(.5,fract(atan(k.z,k.y)/PI*2.+.25))); spec=.65; gloss=50.;}
  float dif=max(dot(n,gSun),0.),sh=1.;
  if(dif>0.){float t=.05;for(int i=0;i<14;i++){float r=map(p+gSun*t).x;sh=min(sh,9.*r/t);t+=clamp(r,.03,.16);if(sh<.02||t>1.5)break;}sh=clamp(sh,0.,1.);}
  float ao=1.;for(int i=0;i<2;i++){float k=i==0?.13:.32,m=i==0?.55:.45;ao*=clamp(1.-m+m*map(p+n*k).x/k,0.,1.);}
  vec3 key=mix(vec3(1.22,1.14,1.16),vec3(1.30,1.18,1.0),uDay)*mix(vec3(1.),vec3(1.10,.86,.72),uWarm);
  vec3 fill=mix(vec3(.17,.18,.30),vec3(.30,.38,.48),uDay),bounce=mix(vec3(.13,.11,.24),vec3(.12,.24,.30),uDay);
  float wrap=clamp((dot(n,gSun)+.35)/1.35,0.,1.);
  vec3 c=alb*(key*mix(dif*sh,wrap*mix(sh,1.,.4),id<1.5?.55:0.)+(fill*(.55+.45*n.y)+bounce*(.5-.5*n.y))*ao);
  if(id<1.5)c+=alb*vec3(.20,.09,.07)*pow(1.-abs(dot(n,d)),2.)*wrap;
  vec3 hv=normalize(gSun-d); float fr=pow(1.-max(dot(n,-d),0.),4.);
  c+=key*spec*pow(max(dot(n,hv),0.),gloss)*sh;
  vec3 rf=reflect(d,n); c+=sky(rf)*(fr*.55+(id>1.5&&id<2.5?.16:0.)+(id>2.5&&id<3.5?.07:0.)+(id>5.5&&id<6.5?.45:0.))*ao;
  if(id>1.5&&id<2.5&&h.x>.2&&h.y>.0){vec3 k=normalize(vec3(-.35,.75,1.));c+=vec3(1.)*smoothstep(.955,.975,dot(n,k));}
  return c;
}
float wave(vec2 p){
  float t=uT; float w=0.; if(uLeap>1.38){float e=uLeap-1.38,rr=length(p-vec2(uX+1.52,0.));w+=.17*sin(rr*7.-e*8.)*exp(-pow((rr-e*1.15)*1.7,2.))*exp(-e*.9);}
  w+=.060*sin(p.x*1.25-t*1.5+p.y*.5)+.036*sin(p.x*2.3-t*2.1-p.y*1.3)+.020*sin(p.x*4.3-t*2.9+p.y*2.7);
  w+=.014*(noise(p*3.1+vec2(-t*1.1,t*.4))-.5)+.008*(noise(p*8.+vec2(-t*1.6,-t*.5))-.5);
  vec2 r=p-gPos.xz; float d=length(r*vec2(.62,1.)),near=exp(-d*1.25)*smoothstep(1.7,.2,abs(gPos.y));
  return w+.045*sin(d*9.-t*6.5)*near;
}
vec3 waveN(vec2 p){float e=.03,a=wave(p);return normalize(vec3(a-wave(p+vec2(e,0.)),e,a-wave(p+vec2(0.,e))));}
vec4 render(vec2 uv){
  vec3 o=vec3(0.,3.15,13.),tgt=vec3(0.,.62,0.);
  if(uStill>.5){o=vec3(0.,2.2,13.);tgt=vec3(.0,.10,0.);}
#if STILL==2
  o=vec3(0.,4.6,13.);tgt=vec3(0.,.86,0.);
#endif
  // yatay olarak paralel izdüşüm: kenarlarda bozulma olmaz
  vec3 fw=normalize(tgt-o),up=normalize(cross(vec3(1.,0.,0.),fw)); up=up.y<0.?-up:up;
  float zoom=uStill>.5?1.28:1.42*uZoom;
  o+=vec3(uv.x*zoom,0.,0.)+up*uv.y*zoom*.93; vec3 d=normalize(fw+up*uv.y*.035);
  vec2 hit=march(o,d,uStill>.5?90:64);
#if STILL==1
  if(hit.x<0.)return vec4(0.); return vec4(shade(o+d*hit.x,d,hit.y),1.);
#else
  float tw=d.y<0.?-o.y/d.y:1e5;
  for(int i=0;i<4;i++){vec3 p=o+d*tw;tw+=(p.y-wave(p.xz))/-d.y;}
  vec3 far=vec3(0.),bg=sky(normalize(vec3(uv.x*.16,uv.y*.36+.08,-1.)));
  vec2 sg=(uv+3.)*46.,si=floor(sg); float star=step(.9965,hash(si))*smoothstep(.42,.05,length(fract(sg)-.5))*1.9*(1.-uDay); {vec2 m=vec2(uv.x-uRes.x/uRes.y*.28,uv.y-.66);float ml=length(m);vec3 mc=mix(vec3(.93,.93,1.),vec3(1.,.93,.75),uDay);bg+=mc*(.20*exp(-ml*3.2)+.16*exp(-ml*9.));bg=mix(bg,mc*(1.-.16*(1.-uDay)*noise(m*17.+3.)),smoothstep(.150,.138,ml));}
  bg+=star*step(.17,length(vec2(uv.x-uRes.x/uRes.y*.28,uv.y-.66)))*.55*(.6+.4*sin(uT*2.+uv.x*40.));
  vec3 c;
#if STILL==2
  if(hit.x>0.)c=shade(o+d*hit.x,d,hit.y);
  else{ // buz parçası ve çevresindeki deniz
    vec3 g=o+d*(-o.y/d.y),s=o+d*((-.17-o.y)/d.y); float a=atan(g.z,g.x),edge=2.05+.13*sin(a*3.+.6)+.09*sin(a*7.)+.05*sin(a*13.+2.);
    float top=length(g.xz*vec2(1.,1.12))-edge, side=length(s.xz*vec2(1.,1.12))-edge+.05;
    if(top<0.){
      float sh=1.,t=.06; vec3 near=g-gPos; float go=dot(near,gSun),gap=dot(near,near)-go*go; for(int i=0;i<12;i++){if(gap>4.4)break; float r=map(g+gSun*t).x;sh=min(sh,7.*r/t);t+=clamp(r,.05,.22);if(sh<.02||t>2.4)break;} sh=clamp(sh,0.,1.);
      float ao=1.; if(dot(near,near)<4.4)ao=clamp(.35+.65*map(g+vec3(0.,.16,0.)).x/.16,0.,1.); float grain=noise(g.xz*3.)*.6+noise(g.xz*11.)*.4;
      vec3 ice=mix(vec3(.62,.76,.92),vec3(.93,.97,1.),.35+.65*grain); ice*=1.-.16*smoothstep(.47,.50,noise(g.xz*2.1+4.))*smoothstep(.53,.50,noise(g.xz*2.1+4.));
      c=ice*(mix(vec3(.46,.48,.74),vec3(.98,.95,.90),uDay)*mix(vec3(1.),vec3(1.15,.80,.68),uWarm)*(.34+.66*sh)+.10)*ao;
      c=mix(c,vec3(.80,.93,1.)*mix(.6,1.,uDay),smoothstep(-.10,0.,top)*.5);
    }else if(side<0.){c=mix(vec3(.10,.26,.46),vec3(.36,.66,.82),uDay)*(.8+.5*noise(vec2(a*14.,s.z*3.)));}
    else{
      vec2 w=s.xz; float v=noise(w*1.6+vec2(uT*.35,-uT*.2))*.65+noise(w*4.+vec2(-uT*.5,uT*.4))*.35,e=.05;
      vec3 n=normalize(vec3(v-noise((w+vec2(e,0.))*1.6+vec2(uT*.35,-uT*.2)),.5,v-noise((w+vec2(0.,e))*1.6+vec2(uT*.35,-uT*.2)))*vec3(.5,1.,.5)),r=reflect(d,n); r.y=abs(r.y);
      c=mix(mix(vec3(.050,.048,.150),vec3(.03,.30,.42),uDay),mix(vec3(.10,.24,.46),vec3(.16,.60,.66),uDay),v); c=mix(c,sky(r),.30);
      c+=mix(vec3(.55,.62,1.),vec3(1.),uDay)*smoothstep(.70,.86,v)*.35;
      c=mix(c,mix(vec3(.55,.65,.95),vec3(1.),uDay),smoothstep(.16,0.,side-.07*v)*.55);
      c=mix(c,bg,smoothstep(-2.6,-5.2,w.y));
    }
  }
#else
  vec3 p=o+d*tw; bool sea=p.z>-7.5;
  bool solid=hit.x>0.&&(hit.x<tw||!sea); vec3 n=vec3(0.,1.,0.),r=d,q=d,seen=vec3(0.),above=vec3(0.),below=vec3(0.); float under=-1.;
  if(sea&&!solid){
    n=waveN(p.xz); n=normalize(mix(n,vec3(0.,1.,0.),smoothstep(0.,-8.,p.z)*.6));
    r=reflect(d,n); r.y=abs(r.y); above=sky(r); q=refract(d,n,.75);
  }
  for(int i=0;i<3;i++){ // Shizu'nun kendisi, sudaki yansıması ve suyun altından görünüşü
    vec3 a=o,b=d; vec2 g=hit;
    if(i==0){if(!solid)continue;}
    else{if(solid||!sea)break; a=i==1?p+n*.02:p-n*.02; b=i==1?r:q; g=march(a,b,26);}
    if(g.x>0.){vec3 k=shade(a+b*g.x,b,g.y); if(i==0)seen=k; else if(i==1)above=k*.85; else{below=k;under=g.x;}}
  }
  if(solid)c=seen;
  else if(sea){
    float fr=.03+.97*pow(1.-max(dot(n,-d),0.),4.2);
    vec3 rc=above;
    vec3 deep=mix(vec3(.050,.048,.150),vec3(.03,.30,.42),uDay),shal=mix(vec3(.150,.130,.400),vec3(.16,.60,.66),uDay);
    vec3 bc=mix(deep,shal,clamp(.35+p.z*.05+wave(p.xz)*3.2,0.,1.));
    if(under>0.)bc=mix(bc,below*mix(vec3(.50,.50,.95),vec3(.55,.92,.95),uDay),exp(-under*1.5)*.85);
    c=mix(bc,rc,clamp(fr*1.25,0.,1.));
    // yüklenen bölüm: Shizu'nun geçtiği su ışıldar
    float edge=p.x-(uX+.55+uLeap*3.5)-.12*sin(p.z*2.+uT*2.),fill=smoothstep(.22,-.22,edge);
    c+=mix(vec3(.03,.21,.30),vec3(.16,.10,.34),uDay)*fill*clamp(.55+2.7*n.x+.35*noise(p.xz*3.-uT*.6),.12,1.6);
    c+=mix(vec3(.20,.75,.85),vec3(.50,.35,.95),uDay)*exp(-edge*edge*60.)*.35*(1.-min(uLeap,1.));
    c+=mix(vec3(.75,.75,1.2),vec3(1.4,1.25,1.),uDay)*pow(max(dot(reflect(d,n),gSun),0.),240.)*1.4;
    vec3 gl=normalize(vec3(uv.x*.10-.12,.42,-1.)); float g=max(dot(r,gl),0.); // ay ışığının sudaki parıltısı
    c+=mix(vec3(.55,.60,1.05),vec3(1.1,1.,.85),uDay)*(pow(g,26.)*.20+pow(g,260.)*1.3)*exp(-pow(uv.x-uRes.x/uRes.y*.28,2.)*mix(1.1,.4,uDay));
    // gövdenin çevresindeki ve arkasındaki köpük
    vec3 away=p-gPos; float s=1.; if(dot(away,away)<4.4)s=map(p).x; float fn=noise(p.xz*9.+vec2(uT*1.3,-uT))*.6+noise(p.xz*22.-uT)*.4;
    float foam=smoothstep(.17,.0,s)*smoothstep(.30,.62,fn+.25*smoothstep(.09,0.,s));
    float wx=gPos.x-.9-p.x,wk=exp(-abs(abs(p.z)-.25-wx*.22)*7.)*smoothstep(0.,.4,wx)*exp(-wx*.55)*(1.-min(uLeap*2.,1.));
    foam=max(foam,wk*smoothstep(.45,.75,fn)*.8);
    if(uLeap>0.){ // çıkış ve dalış halkaları, dalış yerinde kaynayan köpük
      float out1=length((p.xz-vec2(uX+.35,0.))*vec2(.8,1.)),in1=length((p.xz-vec2(uX+1.52,0.))*vec2(.8,1.)),e=uLeap-1.38;
      float u=uLeap-.55; if(u>0.)foam=max(foam,exp(-pow((out1-u*.95)*6.,2.))*(1.-smoothstep(.3,1.3,u))*smoothstep(.3,.65,fn));
      if(e>0.){foam=max(foam,exp(-pow((in1-e*1.15)*4.5,2.))*(1.-smoothstep(.5,2.3,e))*smoothstep(.25,.6,fn)*1.2);
        foam=max(foam,exp(-pow((in1-e*.62)*6.,2.))*(1.-smoothstep(.6,2.5,e))*smoothstep(.3,.65,fn)*.8);
        foam=max(foam,smoothstep(.75,.1,in1)*(1.-smoothstep(.5,2.2,e))*smoothstep(.25,.6,fn+.15));}}
    c=mix(c,mix(vec3(.72,.74,.98),vec3(1.),uDay),clamp(foam,0.,1.)*.85);
    c=mix(c,bg,smoothstep(-4.5,-7.5,p.z));
  }else c=bg;
#endif
  if(uLeap>0.){ // su damlaları
    for(int i=0;i<40;i++){float k=float(i),a=hash(vec2(k,3.7)),b=hash(vec2(k,9.1)); bool inn=i<10; float s=uLeap-(inn?.55:1.40+.10*hash(vec2(k,1.3))); if(s<0.||s>1.2)continue;
      vec2 v=inn?vec2((a-.5)*1.8+.3,1.3+1.3*b):vec2((a-.5)*3.4,1.9+2.7*b*(1.-abs(a-.5))),q=vec2(uX+(inn?.45:1.52)+v.x*s,.02+v.y*s-3.6*s*s);
      vec2 sc=(vec2(uv.x*1.42,uv.y*1.42+.62)-q); float r=.018+.034*hash(vec2(k,5.)); float g=length(sc);
      if(q.y>-.05)c=mix(c,mix(vec3(.62,.66,1.),vec3(.95,1.,1.),uDay)*(.65+.9*smoothstep(r,.0,length(sc-vec2(-r,r)*.35))),smoothstep(r,r*.55,g)*.9);}
  }
  if(uFire>.5&&uv.y>-.1&&hit.x<0.){ // yılbaşı
    float wide=uRes.x/uRes.y;
    for(int b=0;b<3;b++){
      float t=uT*.42+float(b)*.37,k=floor(t),f=fract(t); vec2 m=vec2((hash(vec2(k,float(b)))-.5)*1.7*wide,.35+.42*hash(vec2(float(b),k+4.))),v=uv-m; v.y+=.16*f*f;
      if(length(v)>.62)continue;
      vec3 tone=.55+.45*cos(6.3*(hash(vec2(k+7.,float(b)))+vec3(0.,.33,.67))); float glow=0.,open=.52*(1.-pow(1.-f,3.));
      for(int j=0;j<22;j++){float n=float(j),a=n*PI/11.+k; vec2 e=v-vec2(cos(a),sin(a))*open*(mod(n,2.)<.5?1.:.55)*(.86+.14*hash(vec2(n,k))); glow+=.00040/(dot(e,e)+.00012);}
      glow*=smoothstep(.62,.42,length(v));
      c+=tone*min(glow,2.5)*(1.-f)*(1.-f)*smoothstep(-.1,.1,uv.y);
    }
  }
  if(uSnow>.01){ // kar
    float s=0.;
    for(int i=0;i<3;i++){float k=float(i); vec2 g=uv*(3.6+2.4*k); g.y+=uT*(1.05+.35*k); g.x+=k*3.7+.35*sin(uT*.7+g.y*.6+k); vec2 id=floor(g); float a=hash(id+k*17.);
      vec2 o=fract(g)-.5-.55*(vec2(a,hash(id+31.))-.5); s+=step(.35,a)*smoothstep(.115-.018*k,.02,length(o))*(.95-.2*k);}
    c=mix(c,vec3(1.05),min(s,1.)*uSnow*.85);
  }
  return vec4(c,1.);
#endif
}
uniform sampler2D uFirst; uniform float uExtra;
// İlk geçişte her noktaya bir örnek alınır. İkinci geçiş yalnızca kenarlara uExtra örnek daha ekler.
void main(){
  gSun=normalize(uStill>.5?vec3(-.45,.85,.70):vec3(-.38,.72,.62)); pose();
  vec4 c=vec4(0.); int more=1;
  if(uExtra>.5){
    vec2 at=gl_FragCoord.xy/uRes,e=1./uRes; c=texture2D(uFirst,at); more=int(uExtra);
    vec4 a=texture2D(uFirst,at+vec2(e.x,0.)),b=texture2D(uFirst,at-vec2(e.x,0.)),f=texture2D(uFirst,at+vec2(0.,e.y)),g=texture2D(uFirst,at-vec2(0.,e.y));
    vec4 d=max(max(a,b),max(max(f,g),c))-min(min(a,b),min(min(f,g),c));
    if(max(max(d.r,d.g),max(d.b,d.a))<EDGE){gl_FragColor=c;return;}
  }
  for(int i=0;i<8;i++){
    if(i>=more)break;
    float k=float(i); vec2 s=uExtra<.5?vec2(0.):fract(vec2(k+.5,(more<5?k*2.+(k>1.5?0.:1.):k*3.)+.5)/uExtra)-.5; // her satır ve sütunda bir örnek
    vec4 r=render((gl_FragCoord.xy+s-.5*uRes)*2./uRes.y);
    r.rgb=(r.rgb*(2.51*r.rgb+.03))/(r.rgb*(2.43*r.rgb+.59)+.14); r.rgb=pow(clamp(r.rgb,0.,1.),vec3(1./1.35)); c+=vec4(r.rgb*r.a,r.a); }
  gl_FragColor=c/(float(more)+(uExtra>.5?1.:0.));
}`;

const pause = (time) => new Promise((done) => setTimeout(done, time));

class ShizuScene {
  /** WebGL yoksa veya çizim yalnızca işlemciyle yapılacaksa hata verir. */
  constructor(canvas, { software = false } = {}) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, failIfMajorPerformanceCaveat: !software, preserveDrawingBuffer: true, powerPreference: "low-power" });
    if (!gl) throw new Error("WebGL yok");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (!software && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) throw new Error("Ekran kartı yok");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.canvas = canvas;
    this.gl = gl;
    this.programs = {};
    this.empty = gl.createTexture(); // doku kullanılmayan geçişlerde bağlı durur
    gl.bindTexture(gl.TEXTURE_2D, this.empty);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Programı derler. Sürücü destekliyorsa derleme arka planda sürer, sonucu beklerken iş parçacığı kilitlenmez. */
  prepare(kind) {
    kind = Number(kind);
    return this.programs[kind] ||= this.compile(kind);
  }

  async compile(kind) {
    const { gl } = this, program = gl.createProgram(), shaders = [];
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    for (const [type, source] of [[gl.VERTEX_SHADER, SHIZU_VERTEX], [gl.FRAGMENT_SHADER, `#define EDGE .07\n#define STILL ${kind}\n` + SHIZU_FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      shaders.push(shader);
    }
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await pause(20);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(shaders.map((shader) => gl.getShaderInfoLog(shader)).join("") || gl.getProgramInfoLog(program) || "Çizim programı kurulamadı");
    const places = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(program, i);
      places[name] = gl.getUniformLocation(program, name);
    }
    return { program, places };
  }

  /** Ekran kartının bir seferde çizebildiği en büyük kenar. */
  get limit() {
    const { gl } = this;
    return Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  }

  /** Kenar yumuşatmanın ilk geçişi bu dokuya çizilir. */
  sheet(width, height) {
    const { gl } = this;
    if (!this.first) {
      this.first = { texture: gl.createTexture(), buffer: gl.createFramebuffer() };
      gl.bindTexture(gl.TEXTURE_2D, this.first.texture);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    if (this.first.width !== width || this.first.height !== height) {
      gl.bindTexture(gl.TEXTURE_2D, this.first.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      Object.assign(this.first, { width, height });
      gl.bindTexture(gl.TEXTURE_2D, this.empty);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.first.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.first.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Bu boyut çizilemiyor");
  }

  /** Dans videosundan sonra büyük tuvalin belleğini geri verir. */
  shrink() {
    const { gl, canvas } = this;
    if (this.first) { gl.deleteTexture(this.first.texture); gl.deleteFramebuffer(this.first.buffer); this.first = null; }
    canvas.width = canvas.height = 8;
  }

  /**
   * Kareyi yatay şeritler halinde çizer; aralarda ekran kartı arayüze de zaman ayırabilir.
   * extra: kenarlara eklenecek örnek sayısı. halt true dönerse çizim yarıda bırakılır ve sonuç boş olur.
   */
  async render(width, height, options, strips = 1, measure = false, { extra = 0, rest = measure ? 8 : 16, halt } = {}) {
    const { gl, canvas } = this, ready = await this.prepare(options.still ? 1 : options.ice ? 2 : 0);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) throw new Error("Bu boyut çizilemiyor");
    const head = this.aim(ready, options), pixel = new Uint8Array(4);
    let spent = 0;
    gl.enable(gl.SCISSOR_TEST);
    try {
      for (const pass of extra ? [0, extra] : [0]) {
        if (extra && !pass) this.sheet(width, height);
        else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, pass ? this.first.texture : this.empty);
        gl.uniform1f(ready.places.uExtra, pass);
        for (let i = 0; i < strips; i++) {
          if (halt?.()) return null;
          const from = Math.round(height * i / strips), started = performance.now();
          gl.scissor(0, from, width, Math.round(height * (i + 1) / strips) - from);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (measure) { // ekran kartının gerçekten bitirmesini bekler
            gl.readPixels(0, from, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            spent += performance.now() - started;
          }
          if (strips > 1) await pause(rest);
        }
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, this.empty);
    }
    return { head, spent };
  }

  aim({ program, places }, { time = 0, progress = 0, leap = 0, day = false, closed = 0, smile = 0, cup = [.36, .29, .9], hat = 0, glasses = 0, wear = 0, beat = 0, dance = 0, depth = 0, warm = 0, snow = 0, fire = 0, rider = 0, zoom = 1, groove = 0, phase = 0, mouth = 0, wiggle = 0, spin = 0, nose = 0, tail = 0, low = 0 }) {
    const { gl, canvas } = this;
    const half = canvas.width / canvas.height * 1.42 * zoom;
    // Sağda dalış için yer bırakılır.
    const left = Math.min(0, 1.95 - half), right = Math.max(left + .5, half - 3.1);
    gl.useProgram(program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(places.uRes, canvas.width, canvas.height);
    gl.uniform3fv(places.uCup, cup);
    const values = { uT: time, uX: left + (right - left) * progress, uLeap: leap, uDay: +day, uWarm: warm, uSnow: snow, uFire: +fire, uRider: rider, uZoom: zoom, uGroove: groove, uPhase: phase, uMouth: mouth, uWiggle: wiggle, uSpin: spin, uNose: nose, uTail: tail, uLow: low, uClosed: closed, uSmile: smile, uHat: hat, uGlasses: glasses, uWear: wear, uBeat: beat, uDance: dance, uDepth: depth };
    for (const [name, value] of Object.entries(values)) if (places[name]) gl.uniform1f(places[name], value);
    // Shizu'nun başının sahnedeki yatay yeri (0-1); yüzde yazısı bunu izler. Sıçrarken yüzünü kapatmasın.
    return .5 + (left + (right - left) * progress + .85) / (2 * half) - .3 * Math.min(1, leap / .4);
  }
}

/** Dans videosunun kareleri: sahneyi hazır zeminin üstüne koyar ve JPEG yapar. Arka planda da ön planda da çalışır. */
class ShizuFilm {
  constructor(scene, plate, top, tall) {
    const make = (width, height) => {
      if (self.OffscreenCanvas?.prototype.convertToBlob && !self.document) return new OffscreenCanvas(width, height);
      return Object.assign(document.createElement("canvas"), { width, height });
    };
    if (Math.max(plate.width, tall) > scene.limit) throw new Error("Bu boyut çizilemiyor");
    Object.assign(this, { scene, top, tall, width: plate.width, canvas: make(plate.width, plate.height), small: make(360, Math.round(360 * tall / plate.width)) });
    this.pen = this.canvas.getContext("2d", { alpha: false });
    this.pen.drawImage(plate, 0, 0);
  }

  /** Bir kare çizer. Sıkıştırma beklenmez: blob sözü, sonraki kare çizilirken tamamlanır. */
  async shoot(options, { strips, extra, quality, view, halt }) {
    const drawn = await this.scene.render(this.width, this.tall, options, strips, true, { extra, rest: 2, halt });
    if (!drawn) return null;
    this.pen.drawImage(this.scene.canvas, 0, this.top);
    const type = "image/jpeg", { canvas } = this;
    const blob = canvas.convertToBlob ? canvas.convertToBlob({ type, quality }) : new Promise((done) => canvas.toBlob(done, type, quality));
    if (view) this.small.getContext("2d").drawImage(canvas, 0, this.top, this.width, this.tall, 0, 0, this.small.width, this.small.height);
    return { spent: drawn.spent, blob, image: view ? this.small : null };
  }

  /** Bellek yetmediğinde tarayıcı hata vermeden boş kare üretebilir; önizleme tuvalinden anlaşılır. */
  get blank() {
    const { width, height } = this.small, { data } = this.small.getContext("2d").getImageData(0, 0, width, height);
    return new Set(data.filter((_, i) => i % 4 === 1)).size < 8;
  }

  close() {
    this.canvas.width = this.canvas.height = 8;
    this.scene.shrink();
  }
}
