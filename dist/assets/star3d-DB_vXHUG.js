import{Ak as e,Cb as t,Db as n,Fk as r,fD as i,jk as a,rr as o,sA as s,wb as c,ya as l}from"./index-Cl-bBys7.js";import{g as u}from"./FullNameTitle-BadlXGpi.js";var d={purple:[`#AA69EA`],gold:[`#FDD219`,`#F9B004`,`#F09903`]},f=50,p=[4,12,10],m=2,h=6,g=.3,_=.55,v=56,y=.55,b=1.2,x=1.45,S=.6,C=1.7,w=.34,T=12,E=6,D=15,O=24,k=12,A=4/660,ee=4,te=1200,ne=3.5,j=.02,M=200,N=2e3,P=3e3,F=200,I=150;function L(e,i,a){let s=e.getContext(`2d`),c=[],l=[],u=0,h=0,g=0,_=0,v=1,L=new ResizeObserver(([{contentRect:e}])=>{u=e.width,h=e.height,r(R)});L.observe(e);function R(){g=window.devicePixelRatio,l=d[a].flatMap(e=>p.map(t=>re(t,e,m*g))),c=[];for(let e=0;e<f;e++)c.push(H());e.width=Math.round(u*g),e.height=Math.round(h*g)}function z(e,t){g&&g!==window.devicePixelRatio&&r(R),B(e,t),V()}function B(e,t){_+=e;let r=Math.min(ne,1+Math.abs(t)*j);v=Math.max(r,1+(v-1)*Math.exp(-e/M));let i=o.easeOutCubic(Math.min(_/te,1)),a=A*e*Math.max(n(ee,1,i),v);c.forEach((t,n)=>{t.age+=e,t.x+=t.directionX*a,t.y+=t.directionY*a,(t.age>t.lifetime||!U(t.x,t.y))&&(c[n]=H(t))})}function V(){let n=y*i,r=x*i;s.clearRect(0,0,e.width,e.height),c.forEach(({x:e,y:i,age:a,lifetime:c,opacity:d,glintIndex:f})=>{let p=u/2+e,m=h/2+i,_=Math.hypot(e,i/S),v=n*_/(Math.hypot(e,i)||1),y=t((r-_)/((r-v)*w),0,1),b=Math.min(1,m/k-1,(h-m)/k,p/O,(u-p)/O),x=t((c-a)/I,0,1),C=d*y*b*x,T=l[f],E=Math.round(T.width*o.easeOvershoot(Math.min(a/F,1)));C<=0||E<=0||(s.globalAlpha=C,s.drawImage(T,Math.round(p*g-E/2),Math.round(m*g-E/2),E,E))})}function H(e){let t=0,r=0;for(let a=0;a<E;a++){let a=Math.random()*Math.PI*2,o=Math.cos(a),s=Math.sin(a),c=y*i/Math.hypot(o,S*s),l=Math.max(c,Math.min(u/2,b*i)),d=n(c,l,Math.random()**C);if(t=d*o,r=d*s*S,U(t,r)&&W(t,r,e))break}let a=Math.hypot(t,r)||1;return{x:t,y:r,directionX:t/a,directionY:r/a,age:0,lifetime:N+Math.random()*P,opacity:(1+Math.random())/2,glintIndex:Math.floor(Math.random()*l.length)}}function U(e,t){return Math.abs(e)<u/2+D&&Math.abs(t)<h/2+D}function W(e,t,n){return c.every(r=>r===n||Math.abs(r.x-e)>=T||Math.abs(r.y-t)>=T)}function ie(){L.disconnect()}return{draw:z,destroy:ie}}function re(e,t,n){let r=document.createElement(`canvas`),i=Math.max(2,Math.round(e*n));r.width=i,r.height=i;let a=r.getContext(`2d`),o=i/2,s=2/(e<h?_:g);a.translate(o,o);for(let e=0;e<v;e++){let t=e/v*Math.PI*2,n=Math.cos(t),r=Math.sin(t);a.lineTo(o*Math.sign(n)*Math.abs(n)**s,o*Math.sign(r)*Math.abs(r)**s)}return a.fillStyle=t,a.fill(),r}var R=360,z=2e3,B=[`pull`,`spin`,`back`,`halfTurns`,`halfTurns`],V=485,H=48,U=4,W=1e4,ie=[0,2,-3,2,-1,2,-3,2,-1,0],G=600,K=220,ae=40,oe=30,se=10,ce=.5,le=.05,ue=13,de=.001,fe=4,pe=1,me=1.1,he=.9,q=Z(0,0,.58,1),J=Z(.25,.1,.25,1),Y=Z(.23,1,.32,1),{easeOvershoot:X}=o;function ge(){let e={turn:0,tilt:0,lift:0},r,i=z,a=s(B);function c(t){r&&l(r,t)&&(r=void 0,e.turn%=R,i??=t+z),!r&&i!==void 0&&t>=i&&d(t)}function l({startTime:r,tracks:i},a){let o=!0;return i.forEach(({axis:i,values:s,duration:c,delay:l=0,timing:u})=>{let d=a-r-l;if(d<c&&(o=!1),d<0)return;let f=s.length-1,p=u(Math.min(d/c,1))*f,m=t(Math.floor(p),0,f-1);e[i]=n(s[m],s[m+1],p-m)}),o}function u(e,t){i=void 0,r={startTime:e,tracks:t}}function d(t){let n=a.pop();a.length||(a=s(B));let{turn:r,tilt:i}=e;switch(n){case`pull`:{let e=Math.floor(Math.random()*U);if(!e){u(t,[{axis:`tilt`,values:[i,H],duration:2300,timing:Y},{axis:`tilt`,values:[H,0],duration:500,delay:2300,timing:X}]);break}let n=e===1?-485:V;u(t,[{axis:`turn`,values:[r,n],duration:3e3,timing:Y},{axis:`turn`,values:[n,0],duration:1e3,delay:3e3,timing:X}]);break}case`spin`:u(t,[{axis:`turn`,values:[r,R],duration:8e3,timing:J}]);break;case`back`:u(t,[{axis:`turn`,values:[r,184],duration:600,timing:q},{axis:`tilt`,values:[i,50],duration:600,timing:q},{axis:`lift`,values:ie,duration:W,timing:o.linear},{axis:`turn`,values:[180,0],duration:800,delay:W,timing:X},{axis:`tilt`,values:[60,0],duration:800,delay:W,timing:X}]);break;case`halfTurns`:u(t,[{axis:`turn`,values:[r,180],duration:600,timing:J},{axis:`turn`,values:[180,R],duration:600,delay:2e3,timing:J}])}}function f(){r=void 0,i=void 0}function p(t,n){e.turn-=t*ce,e.tilt-=n*le}function m(t){r={startTime:t,tracks:[`turn`,`tilt`,`lift`].map(t=>({axis:t,values:[e[t],0],duration:G,timing:X}))},i=t+z}function h(t,n,r){if(Math.abs(e.turn)>se){m(t);return}let{turn:i,tilt:a,lift:o}=e,s=-n*ve(),c=-r*ve();u(t,[{axis:`turn`,values:[i,s],duration:K,timing:Y},{axis:`tilt`,values:[a,c],duration:K,timing:Y},{axis:`turn`,values:[s,0],duration:G,delay:K,timing:X},{axis:`tilt`,values:[c,0],duration:G,delay:K,timing:X},{axis:`lift`,values:[o,0],duration:G,timing:X}])}return{pose:e,update:c,press:f,drag:p,release:m,tap:h}}function _e(e){let n=Math.max(0,e-pe)%fe;return 2*(1.6*q(t((n-me)/he,0,1))-.13)}function ve(){return ae+Math.random()*oe}function Z(e,t,n,r){let i=3*e,a=3*(n-e)-i,o=1-i-a,s=3*t,c=3*(r-t)-s,l=1-s-c;return e=>{let t=e;for(let n=0;n<ue;n++){let n=t*(i+t*(a+t*o))-e;if(Math.abs(n)<de)break;t-=n/(i+t*(2*a+3*o*t))}return t*(s+t*(c+t*l))}}var ye=`precision highp float;

uniform mat4 u_world;
uniform sampler2D u_mask;
uniform sampler2D u_flecks;
uniform float u_flecksOffset;
uniform float u_shine;
uniform vec3 u_gradientStart;
uniform vec3 u_gradientEnd;

varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_uv;

const vec3 WHITE = vec3(1.0);
const vec3 DIFFUSE_LIGHT = vec3(-3.0, -3.0, 20.0);
const vec3 FLECKS_LIGHT = vec3(1.2, -0.2, 0.5);
const float FLECKS_SPEED = 0.7;
const float SHINE_WIDTH = 0.144;

float getReflection(vec3 position, vec3 normal, vec3 light, float power) {
  vec3 reflected = reflect(-normalize(light - position), normal);
  float cosine = max(dot(normalize(-position), reflected), 0.0);
  return clamp(power * cosine * cosine, 0.0, 1.0);
}

void main() {
  vec3 position = v_position / 100.0 + 0.5;
  vec3 normal = normalize((u_world * vec4(v_normal, 0.0)).xyz);
  float mask = texture2D(u_mask, v_uv).g * clamp(v_normal.z, 0.0, 1.0);

  float gradientProgress = clamp(distance(position.xy, vec2(1.0)) - 0.05 * mask, 0.0, 1.0);
  vec3 color = mix(u_gradientStart, u_gradientEnd, gradientProgress);
  color *= 0.8 + 0.3 * max(dot(normal, normalize(DIFFUSE_LIGHT - position)), 0.0);

  float light = mask * getReflection(position, normal, vec3(-1.0, 0.7, 0.2), 2.0) / 6.0
    + mask * getReflection(position, normal, vec3(8.0, 0.7, 0.5), 2.0) / 6.0
    + getReflection(position, normal, vec3(-3.0, -3.0, 0.5), 2.0) / 4.0
    + getReflection(position, normal, vec3(4.0, 3.0, 2.5), 1.5) / 6.0
    + getReflection(position, normal, vec3(-33.0, 0.5, 30.0), 2.0) / 12.0;
  float edgeLight = getReflection(position, normal, vec3(10.0, 0.5, 3.3), 2.0)
    + getReflection(position, normal, vec3(-10.0, 0.5, 3.7), 2.0)
    + getReflection(position, normal, vec3(0.5, 12.0, 1.5), 2.0);
  light = min(min(light, 0.7) + mix(0.8, 1.0, mask) * edgeLight / 8.0, 0.9);

  vec3 lightColor = mix(1.8, 2.0, mask) * u_gradientStart;
  color = mix(color, lightColor, light);

  vec2 flecksUv = (v_uv + FLECKS_SPEED * vec2(-u_flecksOffset, u_flecksOffset)) * 2.0;
  float flecks = normalize(1.0 - texture2D(u_flecks, flecksUv).xyz).z;
  float flecksLight = getReflection(position, normal, FLECKS_LIGHT, 2.0) * abs(v_normal.z) * flecks;
  color = mix(color, lightColor, clamp(flecksLight, 0.2, 0.3) - 0.2);

  float shineDistance = (v_uv.x + v_uv.y - u_shine) / SHINE_WIDTH;
  color = mix(color, WHITE, 0.5 * exp(-shineDistance * shineDistance));

  gl_FragColor = vec4(color, 1.0);
}
`,be=`precision highp float;

uniform mat4 u_world;
uniform sampler2D u_mask;
uniform sampler2D u_flecks;
uniform float u_flecksOffset;
uniform float u_shine;
uniform vec3 u_gradientStart;
uniform vec3 u_gradientEnd;
uniform vec3 u_background;
uniform float u_sideLight;
uniform float u_restLight;
uniform float u_turnLight;

varying vec3 v_normal;
varying vec2 v_uv;

const vec3 WHITE = vec3(1.0);
const vec3 VIEW = vec3(0.0, 0.0, 1.0);
const vec3 TOP_LEFT_LIGHT = vec3(-400.0, 400.0, 400.0);
const vec3 BOTTOM_RIGHT_LIGHT = vec3(100.0, -200.0, 400.0);
const vec3 REST_LIGHT = vec3(-0.265, 0.265, 0.927);
const vec3 LEFT_TURN_LIGHT = vec3(-0.77, 0.17, 0.62);
const vec3 RIGHT_TURN_LIGHT = vec3(0.77, 0.17, 0.62);
const vec3 GLINT_COLOR = vec3(0.749, 0.871, 1.0);
const float FRONT_LIGHT = 0.3;
const float FLECKS_LIGHT = 0.2;
const float SHINE_WIDTH = 0.144;

float getLight(vec3 normal, vec3 direction, float power) {
  return pow(max(dot(normal, normalize(direction)), 0.0), power);
}

void main() {
  vec3 normal = normalize((u_world * vec4(v_normal, 0.0)).xyz);
  vec2 flecksUv = (v_uv + vec2(-u_flecksOffset, u_flecksOffset)) * 2.0;
  vec3 flecksNormal = normalize(normal + normalize(texture2D(u_flecks, flecksUv).xyz * 2.0 - 1.0));

  vec3 color = mix(u_gradientStart, u_gradientEnd, distance(v_uv, vec2(1.0, 0.0)));

  float maskLight = getLight(normal, VIEW + TOP_LEFT_LIGHT, 128.0) * u_sideLight
    + getLight(normal, VIEW, 20.0) * FRONT_LIGHT;
  color += texture2D(u_mask, v_uv).rgb * maskLight;

  float flecksLight = getLight(flecksNormal, VIEW + BOTTOM_RIGHT_LIGHT, 128.0)
    + getLight(flecksNormal, VIEW + TOP_LEFT_LIGHT, 128.0);
  color += flecksLight * FLECKS_LIGHT;

  color = mix(u_background, color, max(normal.z, 0.0));

  float shineDistance = (v_uv.x + v_uv.y - u_shine) / SHINE_WIDTH;
  color = mix(color, WHITE, 0.5 * exp(-shineDistance * shineDistance));

  color = mix(color, WHITE, u_restLight * getLight(normal, REST_LIGHT, 16.0));

  float turned = 1.0 - smoothstep(0.94, 0.985, abs(u_world[2].z));
  float turnLight = u_turnLight * turned
    * (getLight(normal, LEFT_TURN_LIGHT, 14.0) + getLight(normal, RIGHT_TURN_LIGHT, 14.0));
  // The turn lights the edges in full and the faces by a third, so the faces keep their gradient
  float faceShare = smoothstep(0.8, 0.95, abs(v_normal.z));
  vec3 glint = mix(GLINT_COLOR, WHITE, 0.7 * clamp(turnLight - 1.0, 0.0, 1.0));
  color = mix(color, glint, clamp(turnLight, 0.0, 1.0) * (1.0 - 0.7 * faceShare));

  gl_FragColor = vec4(color, 1.0);
}
`,xe=`uniform mat4 u_projectedWorld;

attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;

varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_uv;

void main() {
  v_position = a_position;
  v_normal = a_normal;
  v_uv = a_uv;
  gl_Position = u_projectedWorld * vec4(a_position, 1.0);
}
`,Se={gradientStart:$(4680403),gradientEnd:$(0xb740a4),background:$(7693025),sideLight:2,restLight:.1,turnLight:2.2},Ce={gradientStart:$(0xe46ace),gradientEnd:$(7050239),background:$(6838980),sideLight:1,restLight:.9,turnLight:0},we={gradientStart:$(0xfec846),gradientEnd:$(0xec920a)},Te=53.13,Ee=100,Q=240,De=1024,Oe=`M242.441,1023.967C484.761,868.195,619.565,780.153,646.854,759.84C738.268,691.796,863.983,585.092,1024,439.728L1024,363.977C810.351,332.877,639.684,317.327,512,317.327C384.316,317.327,213.649,332.877,0,363.977L0,1023.967Z`;function ke(e,{mesh:t,flecks:n},r){let i=e.getExtension(`KHR_parallel_shader_compile`),a=e.createProgram();Ae(e,a,e.VERTEX_SHADER,xe),Ae(e,a,e.FRAGMENT_SHADER,r===`gold`?ye:be),e.linkProgram(a);let o;function s(){return i&&!e.getProgramParameter(a,i.COMPLETION_STATUS_KHR)?!1:!!e.getProgramParameter(a,e.LINK_STATUS)}function c(){return e.useProgram(a),e.enable(e.DEPTH_TEST),je(e,a,`a_position`,t.positions,3),je(e,a,`a_normal`,t.normals,3),je(e,a,`a_uv`,t.uvs,2),e.bindBuffer(e.ELEMENT_ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ELEMENT_ARRAY_BUFFER,t.indices,e.STATIC_DRAW),e.pixelStorei(e.UNPACK_COLORSPACE_CONVERSION_WEBGL,e.NONE),Me(e,0,Ne(),e.CLAMP_TO_EDGE),Me(e,1,n,e.REPEAT),e.uniform1i(e.getUniformLocation(a,`u_mask`),0),e.uniform1i(e.getUniformLocation(a,`u_flecks`),1),{projectedWorld:e.getUniformLocation(a,`u_projectedWorld`),world:e.getUniformLocation(a,`u_world`),flecksOffset:e.getUniformLocation(a,`u_flecksOffset`),shine:e.getUniformLocation(a,`u_shine`),gradientStart:e.getUniformLocation(a,`u_gradientStart`),gradientEnd:e.getUniformLocation(a,`u_gradientEnd`),background:e.getUniformLocation(a,`u_background`),sideLight:e.getUniformLocation(a,`u_sideLight`),restLight:e.getUniformLocation(a,`u_restLight`),turnLight:e.getUniformLocation(a,`u_turnLight`)}}function l(n,i,a,s){o??=c();let l=Pe(n);e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.clear(e.COLOR_BUFFER_BIT|e.DEPTH_BUFFER_BIT),e.uniformMatrix4fv(o.world,!1,l),e.uniformMatrix4fv(o.projectedWorld,!1,Fe(l)),e.uniform1f(o.flecksOffset,i),e.uniform1f(o.shine,a),r===`gold`?d(we):u(s?Ce:Se),e.drawElements(e.TRIANGLES,t.indices.length,e.UNSIGNED_SHORT,0)}function u(t){d(t),e.uniform3fv(o.background,t.background),e.uniform1f(o.sideLight,t.sideLight),e.uniform1f(o.restLight,t.restLight),e.uniform1f(o.turnLight,t.turnLight)}function d({gradientStart:t,gradientEnd:n}){e.uniform3fv(o.gradientStart,t),e.uniform3fv(o.gradientEnd,n)}return{getIsReady:s,draw:l}}function Ae(e,t,n,r){let i=e.createShader(n);e.shaderSource(i,r),e.compileShader(i),e.attachShader(t,i)}function je(e,t,n,r,i){let a=e.getAttribLocation(t,n);e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,r,e.STATIC_DRAW),e.enableVertexAttribArray(a),e.vertexAttribPointer(a,i,e.FLOAT,!1,0,0)}function Me(e,t,n,r){e.activeTexture(e.TEXTURE0+t),e.bindTexture(e.TEXTURE_2D,e.createTexture()),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,r),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,r),e.texImage2D(e.TEXTURE_2D,0,e.RGB,e.RGB,e.UNSIGNED_BYTE,n)}function Ne(){let e=document.createElement(`canvas`);e.width=Q,e.height=Q;let t=e.getContext(`2d`);return t.fillStyle=`black`,t.fillRect(0,0,Q,Q),t.scale(Q/De,Q/De),t.fillStyle=`white`,t.fill(new Path2D(Oe)),e}function Pe({turn:e,tilt:t,lift:n}){let r=Math.cos(c(-t)),i=Math.sin(c(-t)),a=Math.cos(c(-e)),o=Math.sin(c(-e));return new Float32Array([a,i*o,-r*o,0,0,r,i,0,o,-i*a,r*a,0,0,n,0,1])}function Fe(e){let t=1/Math.tan(c(Te)/2),n=201/-199,r=400/-199-n*Ee,i=new Float32Array(16);for(let a=0;a<i.length;a+=4){let o=e[a+3];i[a]=t*e[a],i[a+1]=t*e[a+1],i[a+2]=n*e[a+2]+r*o,i[a+3]=Ee*o-e[a+2]}return i}function $(e){return[(e>>16)/255,(e>>8&255)/255,(e&255)/255]}var Ie=16,Le=4,Re=8;function ze(e){let t=new DataView(e,0,Ie),n=t.getUint32(Le,!0),r=t.getUint32(Re,!0),i=Ie;function a(t,n){let r=new Uint8Array(e,i,t*n),a=new Uint8Array(t*n);i+=r.length;for(let e=0;e<n;e++)for(let i=0;i<t;i++)a[i*n+e]=r[e*t+i];return a.buffer}let o=new Float32Array(a(n*3,Float32Array.BYTES_PER_ELEMENT)),s=new Float32Array(a(n*2,Float32Array.BYTES_PER_ELEMENT)),c=new Float32Array(a(n*3,Float32Array.BYTES_PER_ELEMENT)),l=new Uint16Array(a(r,Uint16Array.BYTES_PER_ELEMENT)),u=0;for(let e=0;e<r;e++){let t=l[e];l[e]=u-t,t||u++}return{positions:o,uvs:s,normals:c,indices:l}}var Be=new URL(`flecks-Dw9A6qq_.png`,import.meta.url).href,Ve=new URL(`star-BoAP7JKu.bin`,import.meta.url).href,He;async function Ue(){if(!He)try{let[e,t]=await Promise.all([We(),i(Be)]);He={mesh:e,flecks:t}}catch{return}return He}async function We(){return ze(await(await fetch(Ve)).arrayBuffer())}var Ge=9.5,Ke=100,qe=360,Je=.03,Ye=14,Xe=10,Ze=200,Qe=8,$e=400,et=1500;function tt(e){let t=!1,n;return a(()=>{t||(n=nt(e))}),()=>{t=!0,n?.()}}function nt({gl:n,canvas:r,fieldCanvas:i,hoverElement:a,color:o,starSize:s,getIsDark:c,onReady:d,onLost:f,onTap:p}){let m=u(),h=L(i,s,o),g=ge(),_={x:0,y:0},v={x:0,y:0},y,b=!1,x=!1,S=!1,C,w=0,T=0,E,D=!1,O=0,k=0,A=0,ee=0;Ue().then(e=>{e&&!b&&(y=ke(n,e,o))});function te(e){C=requestAnimationFrame(te);let t=Math.min(e-w,Ke);t<Ge||(w=e,h.draw(t,x?ne(t):0),!x&&y?.getIsReady()&&(x=!0,ne(0),d()))}function ne(e){T+=e,g.update(T);let t=1-Math.exp(-e/Ze);_.x+=(v.x-_.x)*t,_.y+=(v.y-_.y)*t;let{turn:n,tilt:r,lift:i}=g.pose,a=T/1e3;y.draw({turn:n-_.x*Ye,tilt:r-_.y*Xe,lift:i},a*Je%1,_e(a),c());let o=it(n-A);return A=n,!e||!E&&T>ee?0:o*1e3/e}function j(e){e.button!==0||E||(E=e,D=!1,O=e.clientX,k=e.clientY,r.setPointerCapture(e.pointerId),g.press())}function M(e){e.pointerId===E?.pointerId&&(e.buttons?(D||=Math.hypot(e.clientX-E.clientX,e.clientY-E.clientY)>Qe,D&&(g.drag((e.clientX-O)*window.devicePixelRatio,(e.clientY-k)*window.devicePixelRatio),O=e.clientX,k=e.clientY)):N(e))}function N(e){if(e.pointerId!==E?.pointerId)return;let t=e.type===`pointerup`&&!D&&e.timeStamp-E.timeStamp<$e;if(E=void 0,ee=T+et,I(),g.release(T),t){let{x:t,y:n}=rt(r,e);g.tap(T,t,n),p()}}function P(e){let{x:n,y:r}=rt(a,e);v.x=t(n,-1,1),v.y=t(r,-1,1)}function F(){E||I()}function I(){v.x=0,v.y=0}function re(){y=void 0,x=!1,f()}function R(){let t=S&&!l()&&!e()&&u()<=m;t&&C===void 0?(w=performance.now(),C=requestAnimationFrame(te)):t||z()}function z(){C!==void 0&&(cancelAnimationFrame(C),C=void 0)}let B=l.subscribe(R),V=e.subscribe(R),H=u.subscribe(R),U=new IntersectionObserver(([e])=>{S=e.isIntersecting,R()});return U.observe(i),r.addEventListener(`pointerdown`,j),r.addEventListener(`pointermove`,M),r.addEventListener(`pointerup`,N),r.addEventListener(`pointercancel`,N),r.addEventListener(`webglcontextlost`,re),a.addEventListener(`pointermove`,P),a.addEventListener(`pointerleave`,F),()=>{b=!0,z(),B(),V(),H(),U.disconnect(),r.removeEventListener(`pointerdown`,j),r.removeEventListener(`pointermove`,M),r.removeEventListener(`pointerup`,N),r.removeEventListener(`pointercancel`,N),r.removeEventListener(`webglcontextlost`,re),a.removeEventListener(`pointermove`,P),a.removeEventListener(`pointerleave`,F),h.destroy()}}function rt(e,{clientX:t,clientY:n}){let{left:r,top:i,width:a,height:o}=e.getBoundingClientRect();return{x:(t-r-a/2)/(a/2),y:(n-i-o/2)/(a/2)}}function it(e){return e-Math.round(e/qe)*qe}export{tt as setupStar3d};
//# sourceMappingURL=star3d-DB_vXHUG.js.map