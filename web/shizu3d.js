/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";
/* Shizu'nun 3B sahnesi. Kütüphane kullanmaz: gövde, su ve ışık tek bir gölgelendiricide hesaplanır. */
const SHIZU_VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const SHIZU_FRAGMENT = `
precision highp float;
uniform vec2 uRes; uniform float uT, uX, uLeap, uDay, uClosed, uSmile; uniform float uBeat, uDepth, uWarm;
#define PI 3.14159265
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
  gPitch-=.16*uBeat;
  if(uLeap>0.){ // yükleme bitti: suya dalış
    // uLeap: dalışın başından beri geçen saniye. Çömelir, sıçrar, burun üstü dalar, derine iner.
    float a=smoothstep(0.,.45,uLeap), k=clamp((uLeap-.45)/1.2,0.,1.), deep=max(uLeap-1.65,0.);
    vec3 arc=vec3(uX+1.35*k+.25*min(deep,1.),mix(-.40,-1.75,k)+2.32*sin(PI*k)-2.2*deep,0.);
    gPos=mix(gPos,arc,a); gPitch=mix(gPitch,-mix(.42,1.,smoothstep(0.,.16,k))*cos(PI*k)+.30*k,a);
  }
}
vec3 toLocal(vec3 p){p-=gPos;p.xy=rot(-gPitch)*p.xy;p.xz=rot(-gYaw)*p.xz;return p;}
vec3 toHead(vec3 p){p-=vec3(.93,.36,0.);p.xz=rot(-gTurn)*p.xz;return p;}
// x: uzaklık, y: malzeme (1 kürk, 2 koyu parlak, 3 kulaklık, 4 yastık)
vec2 map(vec3 w){
  vec3 p=toLocal(w), h=toHead(p);
  float back=max(0.,-p.x-.1);
  vec3 q=p; q.y-=back*back*(.10*sin(uT*(uLeap>0.?9.:5.2)-back*1.4)+.05);
  float d=el(q-vec3(-.12,0.,0.),vec3(1.02,.50,.54));
  d=smin(d,cone(q,vec3(-.72,-.02,0.),vec3(-1.60,.02,0.),.33,.10),.30);
  vec3 t=q-vec3(-1.62,.03,0.); t.z=abs(t.z); t.xz=rot(-.55)*t.xz; t.xy=rot(.30)*t.xy;
  d=smin(d,el(t-vec3(-.24,0.,.03),vec3(.32,.050,.135)),.10);
  vec3 f=q-vec3(.30,-.24,0.); float sd=sign(f.z); f.z=abs(f.z)-.40;
  float flap=.55+.38*sin(uT*3.4+sd*.5);
  f.yz=rot(-flap)*f.yz; f.xz=rot(-.55)*f.xz;
  d=smin(d,el(f-vec3(0.,0.,.26),vec3(.155,.052,.34)),.13);
  float far=length(h-vec3(-.02,0.,0.))-.68; // başın tamamı bu kürenin içinde
  bool near=far<.36; vec3 m=h; m.z=abs(m.z);
  if(near){ // uzaktaki ışın için başın ayrıntısı hesaplanmaz
  d=smin(d,el(h,vec3(.50,.47,.50)),.26);
  d=smin(d,length(m-vec3(.40,-.13,.115))-.165,.10);
  d=smin(d,length(h-vec3(.40,-.25,0.))-.10,.09);
  // göz yuvası ve kapanan göz
  vec3 e=m-vec3(.385,.085,.235);
  d=max(d,-(length(e-vec3(.05,0.,.03))-.085+uClosed*.3)); d=smin(d,length(e+vec3(.035,0.,.03))-.118*uClosed,.05);
  }
  if(d<.03)d-=.0035*noise3(p*46.);
  vec2 r=vec2(near?d:min(d,far),1.);
  if(near){
  float open=1.-uClosed; vec3 g=m-vec3(.372,.085,.226)-uClosed*vec3(.012,-.01,.008);
  float gl=length(g);
  g.y-=uClosed*(uSmile*2.-1.)*(.040-g.z*g.z*5.5);
  float eye=el(g,vec3(.108,mix(.013,.112,open),.105));
  if(gl>.17)eye=gl-.125; // ince elipsin uzaktaki uzaklığı hatalı çıkar
  if(eye<r.x)r=vec2(eye,2.);
  vec3 n=h-vec3(.560,-.030,0.); float taper=1.+n.y*4.5; n.z/=max(taper,.35);
  float no=el(n,vec3(.050,.056,.085))*.7; if(no<r.x)r=vec2(no,2.);
  float mo=max(abs(length(m.yz-vec2(-.150,.062))-.062)-.008,max(m.y+.150,abs(m.x-.50)-.12)); if(mo<r.x&&h.x>.3)r=vec2(max(mo,abs(d)-.012),2.);
  // kulaklık
  vec3 b=h-vec3(-.03,.02,0.); float ring=length(vec2(length(b.yz*vec2(1.,.96))-.525,b.x*.55))-.036; ring=max(ring,-b.y+.02);
  if(ring<r.x)r=vec2(ring,3.);
  vec3 c=vec3(b.x,b.y+.02,abs(b.z)-.545); float cup=length(vec2(max(length(c.xy)-.135,0.),max(abs(c.z)-.045,0.)))-.045; if(cup<r.x)r=vec2(cup,3.);
  c.z+=.085; float pad=length(vec2(length(c.xy)-.125,c.z))-.055; if(pad<r.x)r=vec2(pad,4.);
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
  vec3 n=normalAt(p),l=toLocal(p),h=toHead(l);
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
    spec=.42; gloss=46.;
  }else if(id<2.5){alb=vec3(.022,.018,.026);spec=1.5;gloss=170.;}
  else if(id<3.5){alb=vec3(.36,.29,.9);spec=.75;gloss=85.;}
  else{alb=vec3(.055,.050,.085);spec=.10;gloss=12.;}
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
  vec3 rf=reflect(d,n); c+=sky(rf)*(fr*.55+(id>1.5&&id<2.5?.16:0.)+(id>2.5&&id<3.5?.07:0.))*ao;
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
  // yatay olarak paralel izdüşüm: kenarlarda bozulma olmaz
  vec3 fw=normalize(tgt-o),up=normalize(cross(vec3(1.,0.,0.),fw)); up=up.y<0.?-up:up;
  float zoom=1.42;
  o+=vec3(uv.x*zoom,0.,0.)+up*uv.y*zoom*.93; vec3 d=normalize(fw+up*uv.y*.035);
  vec2 hit=march(o,d,64);
  float tw=d.y<0.?-o.y/d.y:1e5;
  for(int i=0;i<4;i++){vec3 p=o+d*tw;tw+=(p.y-wave(p.xz))/-d.y;}
  vec3 far=vec3(0.),bg=sky(normalize(vec3(uv.x*.16,uv.y*.36+.08,-1.)));
  vec2 sg=(uv+3.)*46.,si=floor(sg); float star=step(.9965,hash(si))*smoothstep(.42,.05,length(fract(sg)-.5))*1.9*(1.-uDay); {vec2 m=vec2(uv.x-uRes.x/uRes.y*.28,uv.y-.66);float ml=length(m);vec3 mc=mix(vec3(.93,.93,1.),vec3(1.,.93,.75),uDay);bg+=mc*(.20*exp(-ml*3.2)+.16*exp(-ml*9.));bg=mix(bg,mc*(1.-.16*(1.-uDay)*noise(m*17.+3.)),smoothstep(.150,.138,ml));}
  bg+=star*step(.17,length(vec2(uv.x-uRes.x/uRes.y*.28,uv.y-.66)))*.55*(.6+.4*sin(uT*2.+uv.x*40.));
  vec3 c;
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
  if(uLeap>0.){ // su damlaları
    for(int i=0;i<40;i++){float k=float(i),a=hash(vec2(k,3.7)),b=hash(vec2(k,9.1)); bool inn=i<10; float s=uLeap-(inn?.55:1.40+.10*hash(vec2(k,1.3))); if(s<0.||s>1.2)continue;
      vec2 v=inn?vec2((a-.5)*1.8+.3,1.3+1.3*b):vec2((a-.5)*3.4,1.9+2.7*b*(1.-abs(a-.5))),q=vec2(uX+(inn?.45:1.52)+v.x*s,.02+v.y*s-3.6*s*s);
      vec2 sc=(vec2(uv.x*1.42,uv.y*1.42+.62)-q); float r=.018+.034*hash(vec2(k,5.)); float g=length(sc);
      if(q.y>-.05)c=mix(c,mix(vec3(.62,.66,1.),vec3(.95,1.,1.),uDay)*(.65+.9*smoothstep(r,.0,length(sc-vec2(-r,r)*.35))),smoothstep(r,r*.55,g)*.9);}
  }
  return vec4(c,1.);
}
void main(){
  gSun=normalize(vec3(-.38,.72,.62)); pose();
  vec4 r=render((gl_FragCoord.xy-.5*uRes)*2./uRes.y);
  r.rgb=(r.rgb*(2.51*r.rgb+.03))/(r.rgb*(2.43*r.rgb+.59)+.14); r.rgb=pow(clamp(r.rgb,0.,1.),vec3(1./1.35));
  gl_FragColor=vec4(r.rgb*r.a,r.a);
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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Programı derler. Sürücü destekliyorsa derleme arka planda sürer, sonucu beklerken iş parçacığı kilitlenmez. */
  prepare() {
    return this.program ||= this.compile();
  }

  async compile() {
    const { gl } = this, program = gl.createProgram(), shaders = [];
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    for (const [type, source] of [[gl.VERTEX_SHADER, SHIZU_VERTEX], [gl.FRAGMENT_SHADER, SHIZU_FRAGMENT]]) {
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

  /**
   * Kareyi yatay şeritler halinde çizer; aralarda ekran kartı arayüze de zaman ayırabilir.
   */
  async render(width, height, options, strips = 1, measure = false) {
    const { gl, canvas } = this, ready = await this.prepare();
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) throw new Error("Bu boyut çizilemiyor");
    const head = this.aim(ready, options), pixel = new Uint8Array(4);
    let spent = 0;
    gl.enable(gl.SCISSOR_TEST);
    for (let i = 0; i < strips; i++) {
      const from = Math.round(height * i / strips), started = performance.now();
      gl.scissor(0, from, width, Math.round(height * (i + 1) / strips) - from);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (measure) { // ekran kartının gerçekten bitirmesini bekler
        gl.readPixels(0, from, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        spent += performance.now() - started;
      }
      if (strips > 1) await pause(measure ? 8 : 16);
    }
    return { head, spent };
  }

  aim({ program, places }, { time = 0, progress = 0, leap = 0, day = false, closed = 0, smile = 0, beat = 0, depth = 0, warm = 0 }) {
    const { gl, canvas } = this;
    const half = canvas.width / canvas.height * 1.42;
    // Sağda dalış için yer bırakılır.
    const left = Math.min(0, 1.95 - half), right = Math.max(left + .5, half - 3.1);
    gl.useProgram(program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(places.uRes, canvas.width, canvas.height);
    const values = { uT: time, uX: left + (right - left) * progress, uLeap: leap, uDay: +day, uWarm: warm, uClosed: closed, uSmile: smile, uBeat: beat, uDepth: depth };
    for (const [name, value] of Object.entries(values)) if (places[name]) gl.uniform1f(places[name], value);
    // Shizu'nun başının sahnedeki yatay yeri (0-1); yüzde yazısı bunu izler. Sıçrarken yüzünü kapatmasın.
    return .5 + (left + (right - left) * progress + .85) / (2 * half) - .3 * Math.min(1, leap / .4);
  }
}
