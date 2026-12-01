import{$h as e,Ag as t,Fr as n,Hu as r,On as i,P as a,Rn as o,S as s,Wc as c,bg as l,ih as u,jt as d,mp as f,pg as p,qc as m,ru as ee,tl as te,vg as h,yg as g,yu as ne}from"./animatedAssets-BRpbufWo.js";import{E as re,Gt as _,Kr as ie,Rt as v,Yt as y,fi as ae,jt as oe,nr as se,to as ce,va as le,x as b}from"./teact-_7FFU68I.js";import{_ as ue,ct as de,gt as fe,x as pe,y as x}from"./colors-BFVDgc-q.js";import{i as me}from"./useBackgroundMode-BYIjdBxG.js";import{I as he}from"./AnimatedIcon-By8RaBAR.js";import{l as S,u as ge}from"./gpuCanvas-DddLVVdB.js";import{t as _e}from"./systemFilesDialog-B_CrSwEi.js";import{r as ve}from"./captureEscKeyListener-D_qr4D0i.js";import{B as ye,C as be,D as xe,I as Se,L as Ce,R as we,_ as Te,a as C,c as Ee,g as De,h as Oe,k as ke,o as Ae,t as je,v as Me,w as Ne,z as Pe}from"./imageResize--TBSBOeu.js";var Fe=19,Ie=9223372036854775807n,Le=3,w,T,E=``,D,O=!1;Re();function Re(){let e=new URL(window.location.href),t=e.hash.slice(1),n=t.indexOf(`?`),r=t.includes(`=`)||t.startsWith(`tgWebAuth`)||t.includes(`&`),i=n>=0?t.slice(0,n):r?``:t,a=new URLSearchParams(n>=0?t.slice(n+1):r?t:``),o=[...a.keys()].some(e=>e.startsWith(`tgWebAuth`)),s=[...a.keys()].some(e=>e.startsWith(`tgWebAuth`)&&a.getAll(e).length!==1),c=Object.fromEntries(a);for(let e of[...a.keys()])e.startsWith(`tgWebAuth`)&&a.delete(e);if(e.hash=i+(a.size?`${i?`?`:``}${a}`:``),E=e.hash,e.hash=i,(o||a.size)&&window.history.replaceState(window.history.state,``,e),T=i,w=a.size?Object.fromEntries(a):void 0,!o)return;let{tgWebAuthToken:l,tgWebAuthUserId:u,tgWebAuthDcId:d,tgWebAuthTest:f}=c,p=Number(d),m=f===`1`;!l||!/^[A-Za-z0-9_-]+={0,2}$/.test(l)||!u||!/^[1-9]\d*$/.test(u)||u.length>Fe||BigInt(u)>Ie||!/^[1-5]$/.test(d)||!ie.some(e=>e===p)||m&&p>Le||f!==void 0&&f!==`0`&&f!==`1`||s?(O=!0,T=void 0,w=void 0):(D={token:l,userId:u,dcId:p,isTest:m,messageHash:T,parameters:w},T=void 0,w=void 0)}function ze(){return D}function Be(e){D=e}function Ve(){let e=O;return O=!1,e}function He(){T=D.messageHash,w=D.parameters,D=void 0}function Ue(){D=void 0,T=void 0,w=void 0,E=``}function We(){window.location.hash=``}var k=(e,t,n)=>{let r=t===`thread`?void 0:t;return(n===-1?[e,r]:[e,n,r]).filter(Boolean).join(`_`)};function Ge(e){if(!T)return;let t=T.split(`_`),n,r,i;if(t.length===1)n=t[0];else if(t.length===2){let e=[`thread`,`pinned`,`scheduled`].includes(t[1]);n=t[0],r=e?t[1]:`thread`,i=e?void 0:t[1]}else t.length>=3&&([n,i,r]=t);if(!n?.match(/^-?\d+$/))return;let a=[`thread`,`pinned`,`scheduled`].includes(r),o=(n===e?i:Number(i))||-1;return{chatId:n,type:r&&a?r:`thread`,threadId:o}}var Ke=(e,t,n)=>{let r=new URL(window.location.href);return r.hash=k(e,t,n),r.href};function qe(){return w}function Je(){return E}var Ye=`#version 300 es
in vec2 aPosition;
out vec2 vTexCoord;

void main() {
  vTexCoord = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`,Xe=`#version 300 es
precision highp float;

in vec2 vTexCoord;
out vec4 outColor;

uniform sampler2D uImage;
uniform sampler2D uCurves;
uniform vec2 uImageSize;
uniform bool uHasCurves;
uniform float uSharpen;
uniform float uShadows;
uniform float uHighlights;
uniform float uContrast;
uniform float uFade;
uniform float uSaturation;
uniform vec3 uShadowsTintColor;
uniform float uShadowsTintIntensity;
uniform vec3 uHighlightsTintColor;
uniform float uHighlightsTintIntensity;
uniform float uExposure;
uniform float uWarmth;
uniform float uGrain;
uniform float uVignette;

const float TOOL_EPSILON = 0.005;
const vec3 HS_LUMINANCE_WEIGHTING = vec3(0.3);
const vec3 SAT_LUMINANCE_WEIGHTING = vec3(0.2126, 0.7152, 0.0722);
const float PERM_TEX_UNIT = 1.0 / 256.0;
const float PERM_TEX_UNIT_HALF = 0.5 / 256.0;
const float GRAIN_SIZE = 2.3;

float getLuma(vec3 rgb) {
  return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
}

vec3 rgbToHsl(vec3 color) {
  vec3 hsl;
  float fmin = min(min(color.r, color.g), color.b);
  float fmax = max(max(color.r, color.g), color.b);
  float delta = fmax - fmin;
  hsl.z = (fmax + fmin) / 2.0;
  if (delta == 0.0) {
    hsl.xy = vec2(0.0);
    return hsl;
  }

  hsl.y = hsl.z < 0.5 ? delta / (fmax + fmin) : delta / (2.0 - fmax - fmin);
  float deltaR = (((fmax - color.r) / 6.0) + (delta / 2.0)) / delta;
  float deltaG = (((fmax - color.g) / 6.0) + (delta / 2.0)) / delta;
  float deltaB = (((fmax - color.b) / 6.0) + (delta / 2.0)) / delta;
  if (color.r == fmax) {
    hsl.x = deltaB - deltaG;
  } else if (color.g == fmax) {
    hsl.x = (1.0 / 3.0) + deltaR - deltaB;
  } else {
    hsl.x = (2.0 / 3.0) + deltaG - deltaR;
  }
  hsl.x = fract(hsl.x + 1.0);
  return hsl;
}

float hueToRgb(float f1, float f2, float hue) {
  hue = fract(hue + 1.0);
  if (6.0 * hue < 1.0) return f1 + (f2 - f1) * 6.0 * hue;
  if (2.0 * hue < 1.0) return f2;
  if (3.0 * hue < 2.0) return f1 + (f2 - f1) * ((2.0 / 3.0) - hue) * 6.0;
  return f1;
}

vec3 hslToRgb(vec3 hsl) {
  if (hsl.y == 0.0) return vec3(hsl.z);
  float f2 = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : (hsl.z + hsl.y) - (hsl.y * hsl.z);
  float f1 = 2.0 * hsl.z - f2;
  return vec3(hueToRgb(f1, f2, hsl.x + (1.0 / 3.0)), hueToRgb(f1, f2, hsl.x), hueToRgb(f1, f2, hsl.x - (1.0 / 3.0)));
}

vec3 rgbToYuv(vec3 rgb) {
  float luma = getLuma(rgb);
  return vec3(luma, (1.0 / 1.772) * (rgb.b - luma), (1.0 / 1.402) * (rgb.r - luma));
}

vec3 yuvToRgb(vec3 yuv) {
  return vec3(
    1.402 * yuv.b + yuv.r,
    yuv.r - (0.299 * 1.402 / 0.587) * yuv.b - (0.114 * 1.772 / 0.587) * yuv.g,
    1.772 * yuv.g + yuv.r
  );
}

float easeInOutSigmoid(float value, float strength) {
  if (value > 0.5) return 1.0 - pow(2.0 - 2.0 * value, 1.0 / (1.0 - strength)) * 0.5;
  return pow(2.0 * value, 1.0 / (1.0 - strength)) * 0.5;
}

vec4 lookupCurves(float value) {
  return texelFetch(uCurves, ivec2(int(clamp(value, 0.0, 1.0) * 255.0 + 0.5), 0), 0);
}

vec3 applyLuminanceCurve(vec3 hsl) {
  hsl.y = mix(0.0, hsl.y, smoothstep(0.0, 0.1, hsl.z) * (1.0 - smoothstep(0.8, 1.0, hsl.z)));
  hsl.z = lookupCurves(hsl.z).a;
  return hsl;
}

vec3 applyRgbCurve(vec3 rgb) {
  return vec3(lookupCurves(rgb.r).r, lookupCurves(rgb.g).g, lookupCurves(rgb.b).b);
}

vec3 fadeAdjust(vec3 color, float amount) {
  vec3 faded = color + (vec3(-0.9772) * pow(color, vec3(3.0)) + vec3(1.708) * pow(color, vec3(2.0))
    + vec3(-0.1603) * color + vec3(0.2878) - color * vec3(0.9));
  return color * (1.0 - amount) + faded * amount;
}

vec3 tintRaiseShadowsCurve(vec3 color) {
  return vec3(-0.003671) * pow(color, vec3(3.0)) + vec3(0.3842) * pow(color, vec3(2.0))
    + vec3(0.3764) * color + vec3(0.2515);
}

vec3 tintShadows(vec3 texel, vec3 tintColor, float amount) {
  return clamp(mix(texel, mix(texel, tintRaiseShadowsCurve(texel), tintColor), amount), 0.0, 1.0);
}

vec3 tintHighlights(vec3 texel, vec3 tintColor, float amount) {
  vec3 raised = vec3(1.0) - tintRaiseShadowsCurve(vec3(1.0) - texel);
  return clamp(mix(texel, mix(texel, raised, vec3(1.0) - tintColor), amount), 0.0, 1.0);
}

vec4 rnm(vec2 tc) {
  float noise = sin(dot(tc, vec2(12.9898, 78.233))) * 43758.5453;
  return vec4(fract(noise), fract(noise * 1.2154), fract(noise * 1.3453), fract(noise * 1.3647)) * 2.0 - 1.0;
}

float fadeCurve(float t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float pnoise3D(vec3 p) {
  vec3 pi = PERM_TEX_UNIT * floor(p) + PERM_TEX_UNIT_HALF;
  vec3 pf = fract(p);
  float perm = rnm(pi.xy).a;
  float n000 = dot(rnm(vec2(perm, pi.z)).rgb * 4.0 - 1.0, pf);
  float n001 = dot(rnm(vec2(perm, pi.z + PERM_TEX_UNIT)).rgb * 4.0 - 1.0, pf - vec3(0.0, 0.0, 1.0));
  perm = rnm(pi.xy + vec2(0.0, PERM_TEX_UNIT)).a;
  float n010 = dot(rnm(vec2(perm, pi.z)).rgb * 4.0 - 1.0, pf - vec3(0.0, 1.0, 0.0));
  float n011 = dot(rnm(vec2(perm, pi.z + PERM_TEX_UNIT)).rgb * 4.0 - 1.0, pf - vec3(0.0, 1.0, 1.0));
  perm = rnm(pi.xy + vec2(PERM_TEX_UNIT, 0.0)).a;
  float n100 = dot(rnm(vec2(perm, pi.z)).rgb * 4.0 - 1.0, pf - vec3(1.0, 0.0, 0.0));
  float n101 = dot(rnm(vec2(perm, pi.z + PERM_TEX_UNIT)).rgb * 4.0 - 1.0, pf - vec3(1.0, 0.0, 1.0));
  perm = rnm(pi.xy + vec2(PERM_TEX_UNIT, PERM_TEX_UNIT)).a;
  float n110 = dot(rnm(vec2(perm, pi.z)).rgb * 4.0 - 1.0, pf - vec3(1.0, 1.0, 0.0));
  float n111 = dot(rnm(vec2(perm, pi.z + PERM_TEX_UNIT)).rgb * 4.0 - 1.0, pf - vec3(1.0, 1.0, 1.0));
  vec4 nx = mix(vec4(n000, n001, n010, n011), vec4(n100, n101, n110, n111), fadeCurve(pf.x));
  vec2 nxy = mix(nx.xy, nx.zw, fadeCurve(pf.y));
  return mix(nxy.x, nxy.y, fadeCurve(pf.z));
}

vec2 coordRot(vec2 tc, float angle) {
  return vec2(
    ((tc.x * 2.0 - 1.0) * cos(angle) - (tc.y * 2.0 - 1.0) * sin(angle)) * 0.5 + 0.5,
    ((tc.y * 2.0 - 1.0) * cos(angle) + (tc.x * 2.0 - 1.0) * sin(angle)) * 0.5 + 0.5
  );
}

vec4 sharpen(vec4 center, float amount) {
  vec2 step = 1.5 / uImageSize;
  vec3 around = texture(uImage, vTexCoord + vec2(-step.x, -step.y)).rgb
    + texture(uImage, vTexCoord + vec2(step.x, -step.y)).rgb
    + texture(uImage, vTexCoord + vec2(-step.x, step.y)).rgb
    + texture(uImage, vTexCoord + vec2(step.x, step.y)).rgb;
  return vec4(clamp(center.rgb * (1.0 + 4.0 * amount) - around * amount, 0.0, 1.0), center.a);
}

void main() {
  vec4 result = texture(uImage, vTexCoord);

  if (uSharpen > TOOL_EPSILON) {
    result = sharpen(result, uSharpen);
  }

  if (uHasCurves) {
    result.rgb = applyRgbCurve(hslToRgb(applyLuminanceCurve(rgbToHsl(result.rgb))));
  }

  float hsLuminance = dot(result.rgb, HS_LUMINANCE_WEIGHTING);
  float shadow = clamp(
    (pow(hsLuminance, 1.0 / uShadows) + (-0.76) * pow(hsLuminance, 2.0 / uShadows)) - hsLuminance, 0.0, 1.0
  );
  float highlight = clamp(
    (1.0 - (pow(1.0 - hsLuminance, 1.0 / (2.0 - uHighlights))
      + (-0.8) * pow(1.0 - hsLuminance, 2.0 / (2.0 - uHighlights)))) - hsLuminance,
    -1.0,
    0.0
  );
  vec3 hsResult = (hsLuminance + shadow + highlight) * (result.rgb / max(hsLuminance, 1e-5));
  float contrastedLuminance = ((hsLuminance - 0.5) * 1.5) + 0.5;
  float whiteInterp = contrastedLuminance * contrastedLuminance * contrastedLuminance;
  float whiteTarget = clamp(uHighlights, 1.0, 2.0) - 1.0;
  hsResult = mix(hsResult, vec3(1.0), clamp(whiteInterp * whiteTarget, 0.0, 1.0));
  float invContrastedLuminance = 1.0 - contrastedLuminance;
  float blackInterp = invContrastedLuminance * invContrastedLuminance * invContrastedLuminance;
  float blackTarget = 1.0 - clamp(uShadows, 0.0, 1.0);
  hsResult = mix(hsResult, vec3(0.0), clamp(blackInterp * blackTarget, 0.0, 1.0));
  result.rgb = hsResult;

  result.rgb = clamp((result.rgb - vec3(0.5)) * uContrast + vec3(0.5), 0.0, 1.0);

  if (abs(uFade) > TOOL_EPSILON) {
    result.rgb = fadeAdjust(result.rgb, uFade);
  }

  float satLuminance = dot(result.rgb, SAT_LUMINANCE_WEIGHTING);
  result.rgb = clamp(mix(vec3(satLuminance), result.rgb, uSaturation), 0.0, 1.0);

  if (uShadowsTintIntensity > TOOL_EPSILON) {
    result.rgb = tintShadows(result.rgb, uShadowsTintColor, uShadowsTintIntensity * 2.0);
  }

  if (uHighlightsTintIntensity > TOOL_EPSILON) {
    result.rgb = tintHighlights(result.rgb, uHighlightsTintColor, uHighlightsTintIntensity * 2.0);
  }

  if (abs(uExposure) > TOOL_EPSILON) {
    float mag = uExposure * 1.045;
    float expPower = 1.0 + abs(mag);
    if (mag < 0.0) expPower = 1.0 / expPower;
    result.rgb = vec3(1.0) - pow(max(vec3(1.0) - result.rgb, 0.0), vec3(expPower));
  }

  if (abs(uWarmth) > TOOL_EPSILON) {
    vec3 yuvVec = uWarmth > 0.0 ? vec3(0.1765, -0.1255, 0.0902) : -vec3(0.0588, 0.1569, -0.1255);
    vec3 yuvColor = rgbToYuv(result.rgb);
    yuvColor += 0.375 * uWarmth * sin(yuvColor.r * 3.14159) * yuvVec;
    result.rgb = clamp(yuvToRgb(yuvColor), 0.0, 1.0);
  }

  if (uGrain > TOOL_EPSILON) {
    vec2 rotCoords = coordRot(vTexCoord, 1.425);
    vec3 noise = vec3(pnoise3D(vec3(rotCoords * (uImageSize / GRAIN_SIZE), 0.0)));
    float luminance = getLuma(result.rgb);
    float lum = smoothstep(0.2, 0.0, luminance) + luminance;
    noise = mix(noise, vec3(0.0), pow(lum, 4.0));
    result.rgb = clamp(result.rgb + noise * uGrain, 0.0, 1.0);
  }

  if (uVignette > TOOL_EPSILON) {
    float radDist = length(vTexCoord - 0.5) / sqrt(0.5);
    float mag = easeInOutSigmoid(radDist * 0.7, 0.62) * uVignette * 0.645;
    result.rgb = mix(pow(result.rgb, vec3(1.0 / (1.0 - mag))), vec3(0.0), mag * mag);
  }

  outColor = result;
}
`,Ze=new Float32Array([-1,-1,1,-1,-1,1,1,1]),A;function Qe(){return A??=typeof OffscreenCanvas<`u`&&!!new OffscreenCanvas(1,1).getContext(`webgl2`),A}function $e(){let e=new OffscreenCanvas(1,1),t=e.getContext(`webgl2`,{premultipliedAlpha:!1,preserveDrawingBuffer:!0});if(!t)return;let n=nt(t);if(n)return et(e,t,n)}function et(e,t,n){let r=e=>t.getUniformLocation(n,e),i,a;t.useProgram(n);let o=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,o),t.bufferData(t.ARRAY_BUFFER,Ze,t.STATIC_DRAW);let s=t.getAttribLocation(n,`aPosition`);t.enableVertexAttribArray(s),t.vertexAttribPointer(s,2,t.FLOAT,!1,0,0),t.activeTexture(t.TEXTURE1),M(t,t.NEAREST),c({}),t.activeTexture(t.TEXTURE0),M(t,t.LINEAR),t.uniform1i(r(`uImage`),0),t.uniform1i(r(`uCurves`),1);function c(e){t.texImage2D(t.TEXTURE_2D,0,t.RGBA,256,1,0,t.RGBA,t.UNSIGNED_BYTE,xe(e)),i=e}function l(n,{width:o,height:s},l){(e.width!==o||e.height!==s)&&(e.width=o,e.height=s),t.viewport(0,0,o,s),n!==a&&(t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,n),a=tt(n)?n:void 0);let{curves:u}=l,d=!(!u||ke(u));d&&u!==i&&(t.activeTexture(t.TEXTURE1),c(u),t.activeTexture(t.TEXTURE0));let f=be(l);return t.uniform2f(r(`uImageSize`),o,s),t.uniform1i(r(`uHasCurves`),Number(d)),t.uniform1f(r(`uSharpen`),f.sharpen),t.uniform1f(r(`uShadows`),f.shadows),t.uniform1f(r(`uHighlights`),f.highlights),t.uniform1f(r(`uContrast`),f.contrast),t.uniform1f(r(`uFade`),f.fade),t.uniform1f(r(`uSaturation`),f.saturation),t.uniform3fv(r(`uShadowsTintColor`),f.shadowsTintColor),t.uniform1f(r(`uShadowsTintIntensity`),f.shadowsTintIntensity),t.uniform3fv(r(`uHighlightsTintColor`),f.highlightsTintColor),t.uniform1f(r(`uHighlightsTintIntensity`),f.highlightsTintIntensity),t.uniform1f(r(`uExposure`),f.exposure),t.uniform1f(r(`uWarmth`),f.warmth),t.uniform1f(r(`uGrain`),f.grain),t.uniform1f(r(`uVignette`),f.vignette),t.drawArrays(t.TRIANGLE_STRIP,0,4),e}function u(){t.getExtension(`WEBGL_lose_context`)?.loseContext()}return{render:l,dispose:u}}function tt(e){return typeof HTMLImageElement<`u`&&e instanceof HTMLImageElement||typeof ImageBitmap<`u`&&e instanceof ImageBitmap}function nt(e){let t=e.createProgram(),n=j(e,e.VERTEX_SHADER,Ye),r=j(e,e.FRAGMENT_SHADER,Xe);if(n&&r)return e.attachShader(t,n),e.attachShader(t,r),e.linkProgram(t),e.getProgramParameter(t,e.LINK_STATUS)?t:void 0}function j(e,t,n){let r=e.createShader(t);if(r)return e.shaderSource(r,n),e.compileShader(r),e.getShaderParameter(r,e.COMPILE_STATUS)?r:void 0}function M(e,t){let n=e.createTexture();return e.bindTexture(e.TEXTURE_2D,n),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,t),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,t),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),n}function N(e,t,n,r=!0){t.points.length<2||(e.save(),t.tool===`eraser`?(e.globalCompositeOperation=`destination-out`,e.strokeStyle=`rgba(0,0,0,1)`,e.lineWidth=t.brushSize*2):t.tool===`neon`?(e.shadowColor=t.color,e.shadowBlur=t.brushSize*2*n,e.strokeStyle=t.color,e.lineWidth=t.brushSize*.5):t.tool===`brush`?(e.globalAlpha=.4,e.strokeStyle=t.color,e.lineWidth=t.brushSize*2):(e.strokeStyle=t.color,e.lineWidth=t.brushSize),e.lineCap=`round`,e.lineJoin=`round`,t.tool===`arrow`?rt(e,t,r):P(e,t),e.restore())}function rt(e,t,n){if(t.points.length<2)return;let r=t.points[t.points.length-1];if(P(e,t),!n)return;let i=t.points.findLast(e=>Math.hypot(r.x-e.x,r.y-e.y)>t.brushSize/2)??t.points[0],a=Math.atan2(r.y-i.y,r.x-i.x),o=t.completedAt?Date.now()-t.completedAt:200,s=1-(1-Math.min(o/200,1))**3,c=t.brushSize*3*s;e.beginPath(),e.moveTo(r.x,r.y),e.lineTo(r.x-c*Math.cos(a-Math.PI/6),r.y-c*Math.sin(a-Math.PI/6)),e.moveTo(r.x,r.y),e.lineTo(r.x-c*Math.cos(a+Math.PI/6),r.y-c*Math.sin(a+Math.PI/6)),e.stroke()}function P(e,t){let{points:n}=t,r=n.length-1;e.beginPath(),e.moveTo(n[0].x,n[0].y);for(let t=1;t<r-1;t++){let r=n[t],i=n[t+1];e.quadraticCurveTo(r.x,r.y,(r.x+i.x)/2,(r.y+i.y)/2)}let i=n[r-1];e.quadraticCurveTo(i.x,i.y,n[r].x,n[r].y),e.stroke()}function it(e,t,n,r,i){let a=i&&!n.includes(i);if(n.length===0&&!a)return;let{width:o,height:s}=e.canvas;(t.width!==o||t.height!==s)&&(t.width=o,t.height=s);let c=t.getContext(`2d`);c.resetTransform(),c.clearRect(0,0,o,s),c.setTransform(r);let l=Math.hypot(r.a,r.b);n.forEach(e=>{N(c,e,l)}),a&&N(c,i,l,!1),e.drawImage(t,0,0)}function F(){return{paint:new OffscreenCanvas(1,1)}}function at(e){e.adjustments&&e.adjustments.dispose(),e.adjustments=void 0}function I({ctx:e,frame:t,sourceSize:n,doc:r,scratch:i,isCropMode:a,shouldRequireAdjustments:o,currentAction:s,layerFrames:c,time:l}){let{width:u,height:d}=e.canvas,f=ct(t,n,r,i,o);e.clearRect(0,0,u,d),r.background&&ot(e,r.background),e.imageSmoothingQuality=`high`,e.save(),st(e,n,r,a),e.drawImage(f,0,0);let p=e.getTransform();e.restore(),it(e,i.paint,r.paint,p,s),c&&r.layers?.length&&Ae(e,r.layers,{width:u,height:d},{frames:c,time:l})}function ot(e,{top:t,bottom:n}){let{width:r,height:i}=e.canvas,a=e.createLinearGradient(0,0,0,i);a.addColorStop(0,t),a.addColorStop(1,n),e.fillStyle=a,e.fillRect(0,0,r,i)}function st(e,t,n,r){let{crop:i}=n,{quarterTurns:a,flipH:o}=i,{width:s,height:c}=ye(t.width,t.height,a),{width:l,height:u}=e.canvas;r?e.scale(l/s,u/c):(e.scale(l/i.cropperWidth,u/i.cropperHeight),e.translate(-i.cropperX,-i.cropperY));let d=Se(i,t,!!n.background);we(e,t,Ce(i),o,a,d)}function ct(e,t,n,r,i){if(!Ne(n))return e;if(r.adjustments===void 0&&(r.adjustments=$e()||!1),!r.adjustments){if(i)throw Error(`adjustmentsUnavailable`);return e}return r.adjustments.render(e,t,n)}var lt=1e3;async function ut(e,{time:t,doc:n,sourceSize:r,maxSide:i,mimeType:a,quality:o,layerFrames:s}){let c=document.createElement(`video`);c.muted=!0,c.src=e;try{await L(c,t);let e=Pe(n.crop,i),l=new OffscreenCanvas(e.width,e.height),u=t-(n.trim?.start??0);return I({ctx:l.getContext(`2d`),frame:c,sourceSize:r,doc:n,scratch:F(),layerFrames:s,time:u}),{blob:await l.convertToBlob({type:a,quality:o}),...e,time:u}}finally{c.removeAttribute(`src`),c.load()}}function L(e,t){return new Promise((n,r)=>{e.addEventListener(`error`,r,{once:!0}),e.addEventListener(`loadeddata`,()=>{t?(e.addEventListener(`seeked`,()=>n(),{once:!0}),e.currentTime=t):n()},{once:!0})})}function dt(e,t){return new Promise(n=>{let r=window.setTimeout(n,lt);e.addEventListener(`seeked`,()=>{clearTimeout(r),n()},{once:!0}),e.currentTime=t})}var R=30,ft=3;async function z(e,t,{shouldRenderText:n,isFirstFrameOnly:r}={}){let i={};if(!e?.length)return i;await Oe(e);let a=(await Promise.allSettled(e.map(async a=>{if(a.type===`photo`){let e=await createImageBitmap(await x(a.photo.dataUrl));i[a.id]={frames:[e],frameRate:1};return}if(a.type!==`sticker`){if(n&&Ee(a)){let e=a.type===`widget`?Me(a,t):Te(a,t);i[a.id]={frames:[e],frameRate:1,frameWidth:t.width}}return}let o=a.sticker;if(i[o.id])return;let s=Math.max(...e.map(e=>e.sticker?.id===o.id?De(e,t).width:0)),c=Math.min(Math.ceil(s),512);i[o.id]={frames:[],frameRate:R},i[o.id]=await ht(o,c,!!r).catch(()=>({frames:[],frameRate:R}))}))).find(e=>e.status===`rejected`);if(a)throw C(i),a.reason;return i}function B(e,t){return!!e?.some(({sticker:e})=>e&&!t[e.id]?.frames.length)}function pt(e){return!!e?.some(({sticker:e})=>e&&V(e))}function V(e){return!!(e.isLottie||e.isVideo&&de)}function mt(e){return Math.max(0,...Object.values(e).map(({frames:e,frameRate:t})=>e.length>1?e.length/t:0))}async function ht(e,r,i){let a=e.isVideo&&!de,o=n(e,a?`preview`:`inline`),s=await ee(o,t.BlobUrl);return e.isLottie?gt(s,r,i):e.isVideo&&!a?_t(s,r,i):{frames:[await createImageBitmap(await(await fetch(s)).blob())],frameRate:R}}async function gt(e,t,n){let r=fe(),i=R,a=0;await S({name:`tlottie:init`,args:[r,e,t,!0,void 0,void 0,(e,t,n)=>{i=1e3/t,a=n}]},0);let o=[],s=n?1:a;try{for(let e=0;e<s;e++)await S({name:`tlottie:renderFrames`,args:[r,e,void 0,(e,t)=>{o[e]=t}]},0)}finally{S({name:`tlottie:destroy`,args:[r]},0)}return{frames:o.filter(Boolean),frameRate:i}}async function _t(e,t,n){let r=document.createElement(`video`);r.muted=!0,r.src=e,await new Promise(e=>{r.addEventListener(`loadeddata`,e,{once:!0}),r.addEventListener(`error`,e,{once:!0})});let i=Math.min(r.duration||0,ft),a=n?1:Math.max(1,Math.floor(i*R)),{videoWidth:o,videoHeight:s}=r,c=Math.min(t/Math.max(o,s),1),l={resizeWidth:Math.ceil(o*c),resizeHeight:Math.ceil(s*c),resizeQuality:`high`},u=[];for(let e=0;e<a;e++)await dt(r,e/R),u.push(await createImageBitmap(r,l));return r.removeAttribute(`src`),r.load(),{frames:u,frameRate:R}}var H;function U(){if(!H){let e=new Worker(new URL(new URL(`../videoProcessing.worker-C2HqUkAt.js`,import.meta.url).href,``+import.meta.url),{type:`module`});H=ge(e,void 0,`videoProcessing`)}return H}function W(e){return U().request(e)}function G(e){U().cancelCallback(e)}var vt=/\.[^/.]+$/,K=[],q;function yt(e,t,n){return new Promise((r,i)=>{K.push({key:e,attachment:t,onProgress:n,resolve:r,reject:i}),K.length===1&&!q&&window.addEventListener(`beforeunload`,St),J()})}function bt(e){if(q?.key===e){q.progressCallback&&G(q.progressCallback);return}let t=K.findIndex(t=>t.key===e);if(t!==-1){let[e]=K.splice(t,1);e.resolve(void 0)}}async function J(){if(q)return;if(q=K.shift(),!q){window.removeEventListener(`beforeunload`,St);return}let e=q;try{e.resolve(await xt(e))}catch(t){e.reject(t)}finally{q=void 0,J()}}async function xt(e){let{attachment:t,onProgress:n}=e,{videoProcessing:r,editState:i}=t;if(!r||!i)return t;let a=e=>n(e);e.progressCallback=a,n(0);let o=ce.has(t.mimeType),s=await Y(o?await ue(t.sourceBlobUrl):t.blob||await ue(t.blobUrl),i.document,r,a,o);if(!s||a.isCanceled)return;let c=s.duration??t.quick?.duration,l={...t,blob:s.blob,blobUrl:URL.createObjectURL(s.blob),mimeType:`video/mp4`,filename:t.filename.replace(vt,`.mp4`),size:s.blob.size,quick:{width:s.width,height:s.height,duration:c},sourceBlobUrl:void 0,editState:void 0,videoProcessing:void 0};return ve(t,[l]),l}async function Y(e,t,n,r,i){let a=await z(t.layers,n.outputSize,{shouldRenderText:!0});if(r.isCanceled){C(a);return}if(B(t.layers,a))throw C(a),Error(`decodeFailed`);let o={...n,doc:t,layerFrames:a},{audio:s}=n,c=i?s?s.end-s.start:mt(a):void 0,l=await W(i?{name:`exportAnimation`,args:[e,{...o,duration:c},r]}:{name:`exportVideo`,args:[e,{...o,trim:t.trim,isMuted:t.isMuted,volume:t.volume},r]}).finally(()=>{C(a)});if(!l||!s)return l&&{...l,duration:c};let{blob:u,...d}=s,f=await W({name:`addMusic`,args:[l.blob,{musicFile:u,...d,volume:t.musicVolume},r]});return f&&{...l,...f,duration:c}}function St(e){e.preventDefault()}var X=new Map,Z=new Map,Q=new Set;function Ct(e,t,n){return`${e}:${n?`${n}:`:``}${t}`}function wt(e){return Q.add(e),()=>{Q.delete(e)}}function Tt(){Q.forEach(({flush:e})=>e())}function Et(){X.clear(),Z.clear(),Q.forEach(({reset:e})=>e())}function Dt(e,t){[X,Z].forEach(n=>{let r=n.get(e);r&&(n.delete(e),n.set(t,r))})}var Ot=`image/jpeg`,kt=[[p.Main,`WalletMenuItem`,`openWallet`],[p.Main,`TelegramPremium`,`openPremium`],[p.Main,`MenuStars`,`openStars`],[p.Main,`GramEarnings`,`openTon`],[p.Main,`MenuSendGift`,`sendGift`],[p.Main,`AskAQuestion`,`askQuestion`],[p.Main,`MenuTelegramFaq`,`openFaq`],[p.Main,`MenuPrivacyPolicy`,`openPrivacyPolicy`],[p.Main,`LogOutTitle`,`logOut`],[p.EditProfile,`SettingsBirthday`,`setBirthday`],[p.GeneralChatBackground,`UploadImage`,`uploadWallpaper`],[p.GeneralChatBackground,`ThemeResetToDefaults`,`resetWallpaper`],[p.ActiveSessions,`TerminateAllSessions`,`terminateAllSessions`],[p.ActiveWebsites,`AuthSessionsLogOutApplications`,`terminateAllWebSessions`],[p.Privacy,`SettingsItemPrivacyPasskeys`,`openPasskeys`],[p.Privacy,`DeleteAccountIfAwayFor`,`setAccountTtl`]];function At(e,t){return kt.find(([n,r])=>n===e&&r===t)?.[2]}function jt(e,t=oe()){let n=h();switch(e){case`openWallet`:n.openWalletModal({tabId:t});break;case`openPremium`:n.openPremiumModal({tabId:t});break;case`openStars`:n.openStarsBalanceModal({tabId:t});break;case`openTon`:n.openStarsBalanceModal({currency:`TON`,tabId:t});break;case`sendGift`:n.openGiftRecipientPicker({tabId:t});break;case`openFaq`:n.openUrl({url:ae,tabId:t});break;case`openPrivacyPolicy`:n.openUrl({url:le,tabId:t});break;case`uploadWallpaper`:Mt(t);break;case`resetWallpaper`:Pt();break;case`openPasskeys`:g().settings.passkeys?Lt(t):It(t,()=>l().loadPasskeys(),()=>Lt(t));break;case`setBirthday`:Rt(t);break;case`setAccountTtl`:It(t,()=>l().loadAccountDaysTtl(),()=>zt(t));break;default:n.openSettingsConfirmation({confirmation:e,tabId:t})}}function Mt(e){h().openSettingsScreen({screen:p.GeneralChatBackground,tabId:e}),!m(g())&&Nt()}function Nt(){_e(Ot,e=>{let t=pe(e.target.files);t?.length&&h().uploadWallpaper(t[0])},!0)}function Pt(){let e=o(g());h().setThemeSettings({theme:e,...u(e)})}function Ft(e){ne(),Et(),h().clearMessageWidgetStorage(),h().showNotification({message:{key:`SettingsDataClearMediaDone`},tabId:e})}async function It(t,n,r){let{contentKey:i,settingsScreen:a}=e(g(),t).leftColumn;await n();let{leftColumn:o}=e(g(),t);o.contentKey===i&&o.settingsScreen===a&&r()}function Lt(e){let{openPasskeyModal:t,openSettingsScreen:n}=h(),{passkeys:r}=g().settings;r?r.length?n({screen:p.Passkeys,tabId:e}):t({tabId:e}):n({screen:p.Privacy,highlight:{langKey:`SettingsItemPrivacyPasskeys`},tabId:e})}function Rt(e){let t=g(),n=t.currentUserId?r(t,t.currentUserId)?.birthday:void 0;h().openBirthdaySetupModal({currentBirthday:n,tabId:e})}function zt(e){let{accountDaysTtl:t}=g().settings;t&&h().openDeleteAccountModal({days:t,tabId:e})}var Bt=`tg://settings/`,$=`/`,Vt=new Map([[`search`,[p.Search]],[`edit`,[p.EditProfile]],[`edit/first-name`,[p.EditProfile,`FirstName`]],[`edit/last-name`,[p.EditProfile,`LastName`]],[`edit/bio`,[p.EditProfile,`UserBio`]],[`edit/birthday`,[p.EditProfile,`SettingsBirthday`]],[`edit/username`,[p.EditProfile,`Username`]],[`edit/channel`,[p.EditProfile,`PersonalChannelTitle`]],[`edit/log-out`,[p.Main,`LogOutTitle`]],[`premium`,[p.Main,`TelegramPremium`]],[`stars`,[p.Main,`MenuStars`]],[`ton`,[p.Main,`GramEarnings`]],[`send-gift`,[p.Main,`MenuSendGift`]],[`devices`,[p.ActiveSessions]],[`devices/terminate-sessions`,[p.ActiveSessions,`TerminateAllSessions`,{requires:`hasOtherSessions`}]],[`devices/auto-terminate`,[p.ActiveSessions,`IfInactiveFor`]],[`folders`,[p.Folders]],[`folders/tab-view`,[p.Folders,`TabsPosition`]],[`folders/show-tags`,[p.Folders,`ShowFolderTags`]],[`folders/create`,[p.Folders,`CreateNewFilter`,{requires:`canCreateFolder`}]],[`notifications`,[p.Notifications]],[`notifications/private-chats`,[p.Notifications,`AutodownloadPrivateChats`]],[`notifications/private-chats/show`,[p.Notifications,`NotificationsForPrivateChats`]],[`notifications/groups`,[p.Notifications,`FilterGroups`]],[`notifications/groups/show`,[p.Notifications,`NotificationsForGroups`]],[`notifications/channels`,[p.Notifications,`FilterChannels`]],[`notifications/channels/show`,[p.Notifications,`NotificationsForChannels`]],[`notifications/new-contacts`,[p.Notifications,`ContactJoined`]],[`notifications/pinned-messages`,[p.Notifications,`PinnedMessagesNotifications`]],[`privacy`,[p.Privacy]],[`privacy/blocked`,[p.PrivacyBlockedUsers]],[`privacy/active-websites`,[p.ActiveWebsites]],[`privacy/active-websites/disconnect-all`,[p.ActiveWebsites,`AuthSessionsLogOutApplications`]],[`privacy/passcode`,[p.PasscodeDisabled]],[`privacy/passcode/disable`,[p.PasscodeEnabled,`PasscodeTurnOff`]],[`privacy/passcode/change`,[p.PasscodeEnabled,`PasscodeChange`]],[`privacy/passcode/auto-lock`,[p.PasscodeEnabled,`PasscodeAutoLockTitle`]],[`privacy/2sv`,[p.TwoFaDisabled]],[`privacy/2sv/change`,[p.TwoFaEnabled,`ChangePassword`]],[`privacy/2sv/disable`,[p.TwoFaEnabled,`TurnPasswordOff`]],[`privacy/2sv/change-email`,[p.TwoFaEnabled,`SetRecoveryEmail`]],[`privacy/passkey`,[p.Privacy,`SettingsItemPrivacyPasskeys`,{requires:`arePasskeysAvailable`}]],[`privacy/auto-delete`,[p.AutoDeleteMessages]],[`privacy/auto-delete/set-custom`,[p.AutoDeleteMessages,`SetCustomTime`]],[`privacy/phone-number`,[p.PrivacyPhoneNumber]],[`privacy/last-seen`,[p.PrivacyLastSeen]],[`privacy/last-seen/hide-read-time`,[p.PrivacyLastSeen,`HideReadTime`]],[`privacy/profile-photos`,[p.PrivacyProfilePhoto]],[`privacy/bio`,[p.PrivacyBio]],[`privacy/birthday`,[p.PrivacyBirthday]],[`privacy/gifts`,[p.PrivacyGifts]],[`privacy/gifts/show-icon`,[p.PrivacyGifts,`PrivacyDisplayGiftsButton`]],[`privacy/gifts/accepted-types`,[p.PrivacyGifts,`PrivacyAcceptedGiftTitle`]],[`privacy/saved-music`,[p.PrivacySavedMusic]],[`privacy/forwards`,[p.PrivacyForwarding]],[`privacy/calls`,[p.PrivacyPhoneCall]],[`privacy/calls/p2p`,[p.PrivacyPhoneCall,`PrivacyP2P`]],[`privacy/voice`,[p.PrivacyVoiceMessages]],[`privacy/messages`,[p.PrivacyMessages]],[`privacy/invites`,[p.PrivacyGroupChats]],[`privacy/archive-and-mute`,[p.Privacy,`ArchiveAndMute`,{requires:`canDisplayAutoarchiveSetting`}]],[`privacy/self-destruct`,[p.Privacy,`DeleteAccountIfAwayFor`]],[`data`,[p.DataStorage]],[`data/auto-download/wifi/photos`,[p.DataStorage,`AutoDownloadPhotosTitle`]],[`data/auto-download/wifi/videos`,[p.DataStorage,`AutoDownloadVideosTitle`]],[`data/auto-download/wifi/files`,[p.DataStorage,`AutoDownloadFilesTitle`]],[`data/storage/clear-cache`,[p.DataStorage,`SettingsDataClearMediaCache`]],[`data/show-18-content`,[p.Privacy,`SettingsSensitiveDisableFiltering`,{requires:`canChangeSensitive`}]],[`appearance`,[p.General]],[`appearance/themes`,[p.General,`ColorTheme`]],[`appearance/night-mode`,[p.General,`EmptyChatAppearanceDark`]],[`appearance/auto-night-mode`,[p.General,`EmptyChatAppearanceSystem`]],[`appearance/text-size`,[p.General,`TextSize`]],[`appearance/wallpapers`,[p.GeneralChatBackground]],[`appearance/wallpapers/set`,[p.GeneralChatBackgroundColor]],[`appearance/wallpapers/choose-photo`,[p.GeneralChatBackground,`UploadImage`]],[`appearance/stickers-and-emoji`,[p.Stickers]],[`appearance/stickers-and-emoji/emoji`,[p.CustomEmoji]],[`appearance/stickers-and-emoji/emoji/suggest`,[p.CustomEmoji,`SuggestAnimatedEmoji`,{requires:`areCustomEmojiSetsLoaded`}]],[`appearance/stickers-and-emoji/emoji/quick-reaction`,[p.QuickReaction]],[`appearance/stickers-and-emoji/suggest-by-emoji`,[p.Stickers,`SuggestStickers`]],[`appearance/stickers-and-emoji/dynamic-order`,[p.Stickers,`InstalledStickersDynamicPackOrder`]],[`power-saving`,[p.Performance]],[`power-saving/videos`,[p.Performance,`SettingsPerformanceAutoplayVideo`]],[`power-saving/gifs`,[p.Performance,`SettingsPerformanceAutoplayGif`]],[`power-saving/stickers`,[p.Performance,`SettingsPerformanceStickers`]],[`power-saving/emoji`,[p.Performance,`SettingsPerformanceAnimatedEmoji`]],[`power-saving/transitions`,[p.Performance,`SettingsPerformanceInterfaceAnimations`]],[`language`,[p.Language]],[`language/show-button`,[p.Language,`ShowTranslateButton`]],[`language/translate-chats`,[p.Language,`ShowTranslateChatButton`]],[`language/do-not-translate`,[p.DoNotTranslate]]]),Ht=new Map([[`edit_profile`,`edit`],[`my-profile/edit`,`edit`],[`auto_delete`,`privacy/auto-delete`],[`phone_privacy`,`privacy/phone-number`],[`theme`,`appearance`],[`themes`,`appearance`],[`appearance/animations`,`power-saving`],[`appearance/stickers-and-emoji/emoji/dynamic-order`,`appearance/stickers-and-emoji/dynamic-order`]]);function Ut(e,t){for(let[n,[r,i]]of Vt)if(r===e&&i===t)return`${Bt}${n}`}function Wt(e,t){let n=t.split($);for(;n.length;){let t=n.join($),r=Vt.get(Ht.get(t)||t),i=r&&Gt(e,r);if(i)return i;n.pop()}}function Gt(e,[t,n,r]){let i=c(e,t);if(!(i===void 0||n&&i!==t)&&(!r?.requires||te(e)[r.requires]))return{screen:i,highlight:n?{langKey:n}:void 0,action:n?At(t,n):void 0}}var Kt={CHAT_RESTRICTED:`ErrorChatRestricted`,CHAT_SEND_POLL_FORBIDDEN:`ErrorChatSendPollForbidden`,CHAT_SEND_STICKERS_FORBIDDEN:`ErrorChatSendStickersForbidden`,CHAT_SEND_GIFS_FORBIDDEN:`ErrorChatSendGifsForbidden`,CHAT_SEND_MEDIA_FORBIDDEN:`ErrorChatSendMediaForbidden`,CHAT_LINK_EXISTS:`ErrorChatLinkExists`,SLOWMODE_WAIT_X:`ErrorSlowmodeWaitX`,USER_BANNED_IN_CHANNEL:`ErrorUserBannedInChannel`,USER_IS_BLOCKED:`ErrorUserIsBlocked`,YOU_BLOCKED_USER:`ErrorYouBlockedUser`,IMAGE_PROCESS_FAILED:`ErrorImageProcessFailed`,MEDIA_EMPTY:`ErrorMediaEmpty`,MEDIA_GROUPED_INVALID:`ErrorMediaGroupedInvalid`,MEDIA_NEW_INVALID:`ErrorMediaNewInvalid`,MESSAGE_NOT_MODIFIED:`ErrorMessageNotModified`,MEDIA_INVALID:`ErrorMediaInvalid`,PASSWORD_HASH_INVALID:`ErrorIncorrectPassword`,PHOTO_EXT_INVALID:`ErrorPhotoExtInvalid`,PHOTO_INVALID_DIMENSIONS:`ErrorPhotoInvalidDimensions`,PHOTO_SAVE_FILE_INVALID:`ErrorPhotoSaveFileInvalid`,MESSAGE_DELETE_FORBIDDEN:`ErrorMessageDeleteForbidden`,MESSAGE_POLL_CLOSED:`ErrorMessagePollClosed`,MESSAGE_EDIT_TIME_EXPIRED:`ErrorMessageEditTimeExpired`,PINNED_DIALOGS_TOO_MUCH:`ErrorPinnedDialogsTooMuch`,CHANNEL_PRIVATE:`ErrorChannelPrivate`,MEDIA_CAPTION_TOO_LONG:`ErrorMediaCaptionTooLong`,ADDRESS_STREET_LINE1_INVALID:`ErrorAddressStreetInvalid`,ADDRESS_STREET_LINE2_INVALID:`ErrorAddressStreetInvalid`,ADDRESS_CITY_INVALID:`ErrorAddressCityInvalid`,ADDRESS_COUNTRY_INVALID:`ErrorAddressCountryInvalid`,ADDRESS_POSTCODE_INVALID:`ErrorAddressPostcodeInvalid`,ADDRESS_STATE_INVALID:`ErrorAddressStateInvalid`,REQ_INFO_NAME_INVALID:`ErrorReqInfoNameInvalid`,REQ_INFO_PHONE_INVALID:`ErrorReqInfoPhoneInvalid`,REQ_INFO_EMAIL_INVALID:`ErrorReqInfoEmailInvalid`,LINK_NOT_MODIFIED:`ErrorLinkNotModified`,MESSAGE_TOO_LONG:`ErrorMessageTooLongText`,SERVICE_WORKER_DISABLED:`ErrorServiceWorkerDisabled`,FRESH_RESET_AUTHORISATION_FORBIDDEN:`ErrorFreshSessionLogout`,BOTS_TOO_MUCH:`ErrorBotsTooMuch`,BOT_GROUPS_BLOCKED:`ErrorBotGroupsBlocked`,USERS_TOO_MUCH:`ErrorUsersTooMuch`,USER_CHANNELS_TOO_MUCH:`ErrorUserChannelsTooMuch`,USER_KICKED:`ErrorUserKicked`,USER_NOT_MUTUAL_CONTACT:`ErrorUserNotMutualContact`,USER_PRIVACY_RESTRICTED:`ErrorUserPrivacyRestricted`,INVITE_HASH_EMPTY:`ErrorInviteHashEmpty`,INVITE_HASH_EXPIRED:`ErrorInviteHashExpired`,INVITE_HASH_INVALID:`ErrorInviteHashInvalid`,CHANNELS_TOO_MUCH:`ErrorChannelsTooMuch`,USER_ALREADY_PARTICIPANT:`ErrorUserAlreadyParticipant`,SCHEDULE_DATE_INVALID:`ErrorScheduleDateInvalid`,WALLPAPER_DIMENSIONS_INVALID:`ErrorWallpaperDimensionsInvalid`,ADMINS_TOO_MUCH:`ErrorAdminsTooMuch`,ADMIN_RANK_EMOJI_NOT_ALLOWED:`ErrorAdminRankEmojiNotAllowed`,ADMIN_RANK_INVALID:`ErrorAdminRankInvalid`,FRESH_CHANGE_ADMINS_FORBIDDEN:`ErrorFreshAdmin`,SESSION_TOO_FRESH:`ErrorSessionTooFresh`,SESSION_IS_FRESH:`ErrorSessionTooFresh`,INPUT_USER_DEACTIVATED:`ErrorInputUserDeactivated`,BOT_PRECHECKOUT_TIMEOUT:`ErrorBotPrecheckoutTimeout`,PROVIDER_ACCOUNT_TIMEOUT:`ErrorProviderAccountTimeout`,STARGIFT_CONVERT_TOO_OLD:`ErrorStargiftConvertTooOld`,SUBSCRIPTION_ALREADY_ACTIVE:`ErrorSubscriptionAlreadyActive`,PEERS_LIST_EMPTY:`ErrorPeersListEmpty`,PAID_MEDIA_FORBIDDEN:`ErrorPaidMediaForbidden`,USER_DISALLOWED_STARGIFTS:`SendDisallowError`,STARGIFT_NOT_FOUND:`GiftWasNotFound`,STARGIFT_ONCHAIN_NOT_FOR_SALE:`ErrorStarGiftOnchainNotForSale`,STARGIFT_ONCHAIN_ITEM_NOT_FOUND:`ErrorStarGiftOnchainNotForSale`,STARGIFT_ONCHAIN_SALE_ACTIVE:`ErrorStarGiftOnchainSaleActive`,STARGIFT_ONCHAIN_PRICE_INVALID:`ErrorStarGiftOnchainPrice`,STARGIFT_ONCHAIN_SALE_INACTIVE:`ErrorStarGiftOnchainInactive`,STARGIFT_ONCHAIN_SALE_DISABLED:`ErrorStarGiftOnchainDisabled`,STARGIFT_ONCHAIN_NOT_OWNER:`ErrorStarGiftOnchainNotOwner`,STARGIFT_ONCHAIN_PRICE_CHANGED:`GiftOnchainErrorPriceChanged`,STARGIFT_ONCHAIN_SELF_PURCHASE:`ErrorStarGiftOnchainSelfBuy`,STARGIFT_ONCHAIN_NOT_MINTED:`WalletCollectibleNotReady`,WALLET_UNAVAILABLE:`WalletUnavailable`,WALLET_CREATING:`ErrorWalletCreating`,WALLET_INSUFFICIENT_BALANCE:`WalletSendInsufficientFunds`,TRANSACTION_CREATION_FAILED:`ErrorTransactionCreation`},qt={ADDRESS_STREET_LINE1_INVALID:{field:`streetLine1`,messageKey:{key:`PaymentIncorrectStreet`}},ADDRESS_STREET_LINE2_INVALID:{field:`streetLine2`,messageKey:{key:`PaymentIncorrectStreet`}},ADDRESS_CITY_INVALID:{field:`city`,messageKey:{key:`PaymentIncorrectCity`}},ADDRESS_COUNTRY_INVALID:{field:`countryIso2`,messageKey:{key:`PaymentIncorrectCountry`}},ADDRESS_POSTCODE_INVALID:{field:`postCode`,messageKey:{key:`PaymentIncorrectPostCode`}},ADDRESS_STATE_INVALID:{field:`state`,messageKey:{key:`PaymentIncorrectState`}},REQ_INFO_NAME_INVALID:{field:`fullName`,messageKey:{key:`PaymentIncorrectName`}},REQ_INFO_PHONE_INVALID:{field:`phone`,messageKey:{key:`PaymentIncorrectPhone`}},REQ_INFO_EMAIL_INVALID:{field:`email`,messageKey:{key:`PaymentIncorrectEmail`}}},Jt=new Set([`BOT_PRECHECKOUT_FAILED`,`PAYMENT_FAILED`]),Yt=new Set([406]);function Xt(e,t){let{message:n,isSlowMode:r,textParams:i}=t;if(r){let e=n.indexOf(` (caused by`);return e>0?n.substring(0,e):n}if(n===`MESSAGE_TOO_LONG_PLEASE_REMOVE_CHARACTERS`){let t=Number(i?.[`{EXTRA_CHARS_COUNT}`]??i?.EXTRA_CHARS_COUNT);return Number.isFinite(t)&&t>=0?e(`ErrorMessageTooLong`,{count:t},{pluralValue:t}):e(`ErrorMessageTooLongText`)}let a=Zt(n);return a?e(a):void 0}function Zt(e){return Kt[e]}function Qt(e){return qt[e.message]}function $t(e){return Jt.has(e.message)}function en(e){return!(e.code&&Yt.has(e.code)||e.hasErrorKey&&!e.isSlowMode&&!Kt[e.message]&&e.message!==`MESSAGE_TOO_LONG_PLEASE_REMOVE_CHARACTERS`)}var tn=1e3,nn=6e4,rn=72;function an(e){let t=!!e&&g().auth.rememberMe,n=d(i),[r,o]=re(()=>_()),c=e&&f(e),l=a(c,!t),u=s(()=>{o(_())},[],tn);b(()=>{if(!t||!n)return;let r=e.color?.type===`regular`?e.color.color:void 0;y(v,{userId:e.id,firstName:e.firstName,lastName:e.lastName,emojiStatusId:e.emojiStatus?.documentId,color:r,isPremium:e.isPremium,phone:e.phoneNumber}),u()},[t,e?.emojiStatus?.documentId,e?.firstName,e?.id,e?.lastName,e?.color,e?.isPremium,e?.phoneNumber,u,n]);let p=me(async(e,t)=>{let n=await je(e,rn,rn),r=await x(n);if(t?.aborted)return;let i=document.createElement(`canvas`),a=i.getContext(`2d`);i.width=r.width,i.height=r.height,a.drawImage(r,0,0);let o=i.toDataURL(`image/png`);y(v,{avatarUri:o}),u()});return b(()=>{if(!l||!t||!n)return;let e=new AbortController;return p(l,e.signal),()=>{e.abort()}},[l,n,t]),he(u,nn),b(()=>{function e(e){e.key?.startsWith(`account`)&&u()}return window.addEventListener(`storage`,e),()=>{window.removeEventListener(`storage`,e)}},[u]),b(()=>se(u),[u]),r}export{I as A,qe as B,W as C,z as D,V as E,Ve as F,Ue as H,k as I,Ke as L,at as M,Qe as N,ut as O,He as P,Je as R,G as S,B as T,We as U,Ge as V,Be as W,X as _,en as a,Y as b,Ft as c,Pt as d,jt as f,Dt as g,Ct as h,$t as i,F as j,L as k,At as l,Tt as m,Xt as n,Ut as o,wt as p,Qt as r,Wt as s,an as t,Nt as u,Z as v,pt as w,yt as x,bt as y,ze as z};
//# sourceMappingURL=useMultiaccountInfo-C8bEdx1O.js.map