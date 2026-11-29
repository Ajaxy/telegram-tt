import{Fr as e,Kc as t,Og as n,On as r,P as i,Rn as a,S as o,Uc as s,Vu as c,Zh as l,_g as u,dg as d,el as f,fp as p,gg as m,jt as ee,nh as te,nu as ne,vg as h,vu as re}from"./animatedAssets-DaPV45iT.js";import{E as ie,Gt as g,Kr as ae,Rt as _,Yt as v,fi as oe,jt as se,nr as ce,to as le,va as ue,x as y}from"./teact-DjD5_gJa.js";import{_ as de,ct as fe,gt as pe,x as me,y as b}from"./colors-CwjQLn6s.js";import{i as he}from"./useBackgroundMode-CCDGCpmn.js";import{I as ge}from"./AnimatedIcon-LQGDQ7S9.js";import{l as x,u as _e}from"./gpuCanvas-CGNZx5B3.js";import{t as ve}from"./systemFilesDialog-DYlwwobi.js";import{r as ye}from"./captureEscKeyListener-C-j_SqJM.js";import{B as be,C as xe,D as Se,I as Ce,L as we,R as Te,_ as Ee,a as S,c as De,g as Oe,h as ke,k as Ae,o as je,t as Me,v as Ne,w as Pe,z as Fe}from"./imageResize-BuxYfbEA.js";var Ie=19,Le=9223372036854775807n,Re=3,C,w,T=``,E,D=!1;ze();function ze(){let e=new URL(window.location.href),t=e.hash.slice(1),n=t.indexOf(`?`),r=t.includes(`=`)||t.startsWith(`tgWebAuth`)||t.includes(`&`),i=n>=0?t.slice(0,n):r?``:t,a=new URLSearchParams(n>=0?t.slice(n+1):r?t:``),o=[...a.keys()].some(e=>e.startsWith(`tgWebAuth`)),s=[...a.keys()].some(e=>e.startsWith(`tgWebAuth`)&&a.getAll(e).length!==1),c=Object.fromEntries(a);for(let e of[...a.keys()])e.startsWith(`tgWebAuth`)&&a.delete(e);if(e.hash=i+(a.size?`${i?`?`:``}${a}`:``),T=e.hash,e.hash=i,(o||a.size)&&window.history.replaceState(window.history.state,``,e),w=i,C=a.size?Object.fromEntries(a):void 0,!o)return;let{tgWebAuthToken:l,tgWebAuthUserId:u,tgWebAuthDcId:d,tgWebAuthTest:f}=c,p=Number(d),m=f===`1`;!l||!/^[A-Za-z0-9_-]+={0,2}$/.test(l)||!u||!/^[1-9]\d*$/.test(u)||u.length>Ie||BigInt(u)>Le||!/^[1-5]$/.test(d)||!ae.some(e=>e===p)||m&&p>Re||f!==void 0&&f!==`0`&&f!==`1`||s?(D=!0,w=void 0,C=void 0):(E={token:l,userId:u,dcId:p,isTest:m,messageHash:w,parameters:C},w=void 0,C=void 0)}function Be(){return E}function Ve(e){E=e}function He(){let e=D;return D=!1,e}function Ue(){w=E.messageHash,C=E.parameters,E=void 0}function We(){E=void 0,w=void 0,C=void 0,T=``}function Ge(){window.location.hash=``}var O=(e,t,n)=>{let r=t===`thread`?void 0:t;return(n===-1?[e,r]:[e,n,r]).filter(Boolean).join(`_`)};function Ke(e){if(!w)return;let t=w.split(`_`),n,r,i;if(t.length===1)n=t[0];else if(t.length===2){let e=[`thread`,`pinned`,`scheduled`].includes(t[1]);n=t[0],r=e?t[1]:`thread`,i=e?void 0:t[1]}else t.length>=3&&([n,i,r]=t);if(!n?.match(/^-?\d+$/))return;let a=[`thread`,`pinned`,`scheduled`].includes(r),o=(n===e?i:Number(i))||-1;return{chatId:n,type:r&&a?r:`thread`,threadId:o}}var qe=(e,t,n)=>{let r=new URL(window.location.href);return r.hash=O(e,t,n),r.href};function Je(){return C}function Ye(){return T}var Xe=`#version 300 es
in vec2 aPosition;
out vec2 vTexCoord;

void main() {
  vTexCoord = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`,Ze=`#version 300 es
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
`,Qe=new Float32Array([-1,-1,1,-1,-1,1,1,1]),k;function $e(){return k??=typeof OffscreenCanvas<`u`&&!!new OffscreenCanvas(1,1).getContext(`webgl2`),k}function et(){let e=new OffscreenCanvas(1,1),t=e.getContext(`webgl2`,{premultipliedAlpha:!1,preserveDrawingBuffer:!0});if(!t)return;let n=rt(t);if(n)return tt(e,t,n)}function tt(e,t,n){let r=e=>t.getUniformLocation(n,e),i,a;t.useProgram(n);let o=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,o),t.bufferData(t.ARRAY_BUFFER,Qe,t.STATIC_DRAW);let s=t.getAttribLocation(n,`aPosition`);t.enableVertexAttribArray(s),t.vertexAttribPointer(s,2,t.FLOAT,!1,0,0),t.activeTexture(t.TEXTURE1),j(t,t.NEAREST),c({}),t.activeTexture(t.TEXTURE0),j(t,t.LINEAR),t.uniform1i(r(`uImage`),0),t.uniform1i(r(`uCurves`),1);function c(e){t.texImage2D(t.TEXTURE_2D,0,t.RGBA,256,1,0,t.RGBA,t.UNSIGNED_BYTE,Se(e)),i=e}function l(n,{width:o,height:s},l){(e.width!==o||e.height!==s)&&(e.width=o,e.height=s),t.viewport(0,0,o,s),n!==a&&(t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,n),a=nt(n)?n:void 0);let{curves:u}=l,d=!(!u||Ae(u));d&&u!==i&&(t.activeTexture(t.TEXTURE1),c(u),t.activeTexture(t.TEXTURE0));let f=xe(l);return t.uniform2f(r(`uImageSize`),o,s),t.uniform1i(r(`uHasCurves`),Number(d)),t.uniform1f(r(`uSharpen`),f.sharpen),t.uniform1f(r(`uShadows`),f.shadows),t.uniform1f(r(`uHighlights`),f.highlights),t.uniform1f(r(`uContrast`),f.contrast),t.uniform1f(r(`uFade`),f.fade),t.uniform1f(r(`uSaturation`),f.saturation),t.uniform3fv(r(`uShadowsTintColor`),f.shadowsTintColor),t.uniform1f(r(`uShadowsTintIntensity`),f.shadowsTintIntensity),t.uniform3fv(r(`uHighlightsTintColor`),f.highlightsTintColor),t.uniform1f(r(`uHighlightsTintIntensity`),f.highlightsTintIntensity),t.uniform1f(r(`uExposure`),f.exposure),t.uniform1f(r(`uWarmth`),f.warmth),t.uniform1f(r(`uGrain`),f.grain),t.uniform1f(r(`uVignette`),f.vignette),t.drawArrays(t.TRIANGLE_STRIP,0,4),e}function u(){t.getExtension(`WEBGL_lose_context`)?.loseContext()}return{render:l,dispose:u}}function nt(e){return typeof HTMLImageElement<`u`&&e instanceof HTMLImageElement||typeof ImageBitmap<`u`&&e instanceof ImageBitmap}function rt(e){let t=e.createProgram(),n=A(e,e.VERTEX_SHADER,Xe),r=A(e,e.FRAGMENT_SHADER,Ze);if(n&&r)return e.attachShader(t,n),e.attachShader(t,r),e.linkProgram(t),e.getProgramParameter(t,e.LINK_STATUS)?t:void 0}function A(e,t,n){let r=e.createShader(t);if(r)return e.shaderSource(r,n),e.compileShader(r),e.getShaderParameter(r,e.COMPILE_STATUS)?r:void 0}function j(e,t){let n=e.createTexture();return e.bindTexture(e.TEXTURE_2D,n),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,t),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,t),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),n}function M(e,t,n,r=!0){t.points.length<2||(e.save(),t.tool===`eraser`?(e.globalCompositeOperation=`destination-out`,e.strokeStyle=`rgba(0,0,0,1)`,e.lineWidth=t.brushSize*2):t.tool===`neon`?(e.shadowColor=t.color,e.shadowBlur=t.brushSize*2*n,e.strokeStyle=t.color,e.lineWidth=t.brushSize*.5):t.tool===`brush`?(e.globalAlpha=.4,e.strokeStyle=t.color,e.lineWidth=t.brushSize*2):(e.strokeStyle=t.color,e.lineWidth=t.brushSize),e.lineCap=`round`,e.lineJoin=`round`,t.tool===`arrow`?it(e,t,r):N(e,t),e.restore())}function it(e,t,n){if(t.points.length<2)return;let r=t.points[t.points.length-1];if(N(e,t),!n)return;let i=t.points.findLast(e=>Math.hypot(r.x-e.x,r.y-e.y)>t.brushSize/2)??t.points[0],a=Math.atan2(r.y-i.y,r.x-i.x),o=t.completedAt?Date.now()-t.completedAt:200,s=1-(1-Math.min(o/200,1))**3,c=t.brushSize*3*s;e.beginPath(),e.moveTo(r.x,r.y),e.lineTo(r.x-c*Math.cos(a-Math.PI/6),r.y-c*Math.sin(a-Math.PI/6)),e.moveTo(r.x,r.y),e.lineTo(r.x-c*Math.cos(a+Math.PI/6),r.y-c*Math.sin(a+Math.PI/6)),e.stroke()}function N(e,t){let{points:n}=t,r=n.length-1;e.beginPath(),e.moveTo(n[0].x,n[0].y);for(let t=1;t<r-1;t++){let r=n[t],i=n[t+1];e.quadraticCurveTo(r.x,r.y,(r.x+i.x)/2,(r.y+i.y)/2)}let i=n[r-1];e.quadraticCurveTo(i.x,i.y,n[r].x,n[r].y),e.stroke()}function at(e,t,n,r,i){let a=i&&!n.includes(i);if(n.length===0&&!a)return;let{width:o,height:s}=e.canvas;(t.width!==o||t.height!==s)&&(t.width=o,t.height=s);let c=t.getContext(`2d`);c.resetTransform(),c.clearRect(0,0,o,s),c.setTransform(r);let l=Math.hypot(r.a,r.b);n.forEach(e=>{M(c,e,l)}),a&&M(c,i,l,!1),e.drawImage(t,0,0)}function P(){return{paint:new OffscreenCanvas(1,1)}}function ot(e){e.adjustments&&e.adjustments.dispose(),e.adjustments=void 0}function F({ctx:e,frame:t,sourceSize:n,doc:r,scratch:i,isCropMode:a,shouldRequireAdjustments:o,currentAction:s,layerFrames:c,time:l}){let{width:u,height:d}=e.canvas,f=lt(t,n,r,i,o);e.clearRect(0,0,u,d),r.background&&st(e,r.background),e.imageSmoothingQuality=`high`,e.save(),ct(e,n,r,a),e.drawImage(f,0,0);let p=e.getTransform();e.restore(),at(e,i.paint,r.paint,p,s),c&&r.layers?.length&&je(e,r.layers,{width:u,height:d},{frames:c,time:l})}function st(e,{top:t,bottom:n}){let{width:r,height:i}=e.canvas,a=e.createLinearGradient(0,0,0,i);a.addColorStop(0,t),a.addColorStop(1,n),e.fillStyle=a,e.fillRect(0,0,r,i)}function ct(e,t,n,r){let{crop:i}=n,{quarterTurns:a,flipH:o}=i,{width:s,height:c}=be(t.width,t.height,a),{width:l,height:u}=e.canvas;r?e.scale(l/s,u/c):(e.scale(l/i.cropperWidth,u/i.cropperHeight),e.translate(-i.cropperX,-i.cropperY));let d=Ce(i,t,!!n.background);Te(e,t,we(i),o,a,d)}function lt(e,t,n,r,i){if(!Pe(n))return e;if(r.adjustments===void 0&&(r.adjustments=et()||!1),!r.adjustments){if(i)throw Error(`adjustmentsUnavailable`);return e}return r.adjustments.render(e,t,n)}var ut=1e3;async function dt(e,{time:t,doc:n,sourceSize:r,maxSide:i,mimeType:a,quality:o,layerFrames:s}){let c=document.createElement(`video`);c.muted=!0,c.src=e;try{await I(c,t);let e=Fe(n.crop,i),l=new OffscreenCanvas(e.width,e.height),u=t-(n.trim?.start??0);return F({ctx:l.getContext(`2d`),frame:c,sourceSize:r,doc:n,scratch:P(),layerFrames:s,time:u}),{blob:await l.convertToBlob({type:a,quality:o}),...e,time:u}}finally{c.removeAttribute(`src`),c.load()}}function I(e,t){return new Promise((n,r)=>{e.addEventListener(`error`,r,{once:!0}),e.addEventListener(`loadeddata`,()=>{t?(e.addEventListener(`seeked`,()=>n(),{once:!0}),e.currentTime=t):n()},{once:!0})})}function ft(e,t){return new Promise(n=>{let r=window.setTimeout(n,ut);e.addEventListener(`seeked`,()=>{clearTimeout(r),n()},{once:!0}),e.currentTime=t})}var L=30,pt=3;async function R(e,t,{shouldRenderText:n,isFirstFrameOnly:r}={}){let i={};if(!e?.length)return i;await ke(e);let a=(await Promise.allSettled(e.map(async a=>{if(a.type===`photo`){let e=await createImageBitmap(await b(a.photo.dataUrl));i[a.id]={frames:[e],frameRate:1};return}if(a.type!==`sticker`){if(n&&De(a)){let e=a.type===`widget`?Ne(a,t):Ee(a,t);i[a.id]={frames:[e],frameRate:1,frameWidth:t.width}}return}let o=a.sticker;if(i[o.id])return;let s=Math.max(...e.map(e=>e.sticker?.id===o.id?Oe(e,t).width:0)),c=Math.min(Math.ceil(s),512);i[o.id]={frames:[],frameRate:L},i[o.id]=await gt(o,c,!!r).catch(()=>({frames:[],frameRate:L}))}))).find(e=>e.status===`rejected`);if(a)throw S(i),a.reason;return i}function z(e,t){return!!e?.some(({sticker:e})=>e&&!t[e.id]?.frames.length)}function mt(e){return!!e?.some(({sticker:e})=>e&&B(e))}function B(e){return!!(e.isLottie||e.isVideo&&fe)}function ht(e){return Math.max(0,...Object.values(e).map(({frames:e,frameRate:t})=>e.length>1?e.length/t:0))}async function gt(t,r,i){let a=t.isVideo&&!fe,o=e(t,a?`preview`:`inline`),s=await ne(o,n.BlobUrl);return t.isLottie?_t(s,r,i):t.isVideo&&!a?vt(s,r,i):{frames:[await createImageBitmap(await(await fetch(s)).blob())],frameRate:L}}async function _t(e,t,n){let r=pe(),i=L,a=0;await x({name:`tlottie:init`,args:[r,e,t,!0,void 0,void 0,(e,t,n)=>{i=1e3/t,a=n}]},0);let o=[],s=n?1:a;try{for(let e=0;e<s;e++)await x({name:`tlottie:renderFrames`,args:[r,e,void 0,(e,t)=>{o[e]=t}]},0)}finally{x({name:`tlottie:destroy`,args:[r]},0)}return{frames:o.filter(Boolean),frameRate:i}}async function vt(e,t,n){let r=document.createElement(`video`);r.muted=!0,r.src=e,await new Promise(e=>{r.addEventListener(`loadeddata`,e,{once:!0}),r.addEventListener(`error`,e,{once:!0})});let i=Math.min(r.duration||0,pt),a=n?1:Math.max(1,Math.floor(i*L)),{videoWidth:o,videoHeight:s}=r,c=Math.min(t/Math.max(o,s),1),l={resizeWidth:Math.ceil(o*c),resizeHeight:Math.ceil(s*c),resizeQuality:`high`},u=[];for(let e=0;e<a;e++)await ft(r,e/L),u.push(await createImageBitmap(r,l));return r.removeAttribute(`src`),r.load(),{frames:u,frameRate:L}}var V;function H(){if(!V){let e=new Worker(new URL(new URL(`../videoProcessing.worker-C2HqUkAt.js`,import.meta.url).href,``+import.meta.url),{type:`module`});V=_e(e,void 0,`videoProcessing`)}return V}function U(e){return H().request(e)}function W(e){H().cancelCallback(e)}var yt=/\.[^/.]+$/,G=[],K;function bt(e,t,n){return new Promise((r,i)=>{G.push({key:e,attachment:t,onProgress:n,resolve:r,reject:i}),G.length===1&&!K&&window.addEventListener(`beforeunload`,Ct),q()})}function xt(e){if(K?.key===e){K.progressCallback&&W(K.progressCallback);return}let t=G.findIndex(t=>t.key===e);if(t!==-1){let[e]=G.splice(t,1);e.resolve(void 0)}}async function q(){if(K)return;if(K=G.shift(),!K){window.removeEventListener(`beforeunload`,Ct);return}let e=K;try{e.resolve(await St(e))}catch(t){e.reject(t)}finally{K=void 0,q()}}async function St(e){let{attachment:t,onProgress:n}=e,{videoProcessing:r,editState:i}=t;if(!r||!i)return t;let a=e=>n(e);e.progressCallback=a,n(0);let o=le.has(t.mimeType),s=await J(o?await de(t.sourceBlobUrl):t.blob||await de(t.blobUrl),i.document,r,a,o);if(!s||a.isCanceled)return;let c=s.duration??t.quick?.duration,l={...t,blob:s.blob,blobUrl:URL.createObjectURL(s.blob),mimeType:`video/mp4`,filename:t.filename.replace(yt,`.mp4`),size:s.blob.size,quick:{width:s.width,height:s.height,duration:c},sourceBlobUrl:void 0,editState:void 0,videoProcessing:void 0};return ye(t,[l]),l}async function J(e,t,n,r,i){let a=await R(t.layers,n.outputSize,{shouldRenderText:!0});if(r.isCanceled){S(a);return}if(z(t.layers,a))throw S(a),Error(`decodeFailed`);let o={...n,doc:t,layerFrames:a},{audio:s}=n,c=i?s?s.end-s.start:ht(a):void 0,l=await U(i?{name:`exportAnimation`,args:[e,{...o,duration:c},r]}:{name:`exportVideo`,args:[e,{...o,trim:t.trim,isMuted:t.isMuted,volume:t.volume},r]}).finally(()=>{S(a)});if(!l||!s)return l&&{...l,duration:c};let{blob:u,...d}=s,f=await U({name:`addMusic`,args:[l.blob,{musicFile:u,...d,volume:t.musicVolume},r]});return f&&{...l,...f,duration:c}}function Ct(e){e.preventDefault()}var Y=new Map,X=new Map,Z=new Set;function wt(e,t,n){return`${e}:${n?`${n}:`:``}${t}`}function Tt(e){return Z.add(e),()=>{Z.delete(e)}}function Et(){Z.forEach(({flush:e})=>e())}function Dt(){Y.clear(),X.clear(),Z.forEach(({reset:e})=>e())}function Ot(e,t){[Y,X].forEach(n=>{let r=n.get(e);r&&(n.delete(e),n.set(t,r))})}var kt=`image/jpeg`,At=[[d.Main,`WalletMenuItem`,`openWallet`],[d.Main,`TelegramPremium`,`openPremium`],[d.Main,`MenuStars`,`openStars`],[d.Main,`GramEarnings`,`openTon`],[d.Main,`MenuSendGift`,`sendGift`],[d.Main,`AskAQuestion`,`askQuestion`],[d.Main,`MenuTelegramFaq`,`openFaq`],[d.Main,`MenuPrivacyPolicy`,`openPrivacyPolicy`],[d.Main,`LogOutTitle`,`logOut`],[d.EditProfile,`SettingsBirthday`,`setBirthday`],[d.GeneralChatBackground,`UploadImage`,`uploadWallpaper`],[d.GeneralChatBackground,`ThemeResetToDefaults`,`resetWallpaper`],[d.ActiveSessions,`TerminateAllSessions`,`terminateAllSessions`],[d.ActiveWebsites,`AuthSessionsLogOutApplications`,`terminateAllWebSessions`],[d.Privacy,`SettingsItemPrivacyPasskeys`,`openPasskeys`],[d.Privacy,`DeleteAccountIfAwayFor`,`setAccountTtl`]];function jt(e,t){return At.find(([n,r])=>n===e&&r===t)?.[2]}function Mt(e,t=se()){let n=m();switch(e){case`openWallet`:n.openWalletModal({tabId:t});break;case`openPremium`:n.openPremiumModal({tabId:t});break;case`openStars`:n.openStarsBalanceModal({tabId:t});break;case`openTon`:n.openStarsBalanceModal({currency:`TON`,tabId:t});break;case`sendGift`:n.openGiftRecipientPicker({tabId:t});break;case`openFaq`:n.openUrl({url:oe,tabId:t});break;case`openPrivacyPolicy`:n.openUrl({url:ue,tabId:t});break;case`uploadWallpaper`:Nt(t);break;case`resetWallpaper`:Ft();break;case`openPasskeys`:u().settings.passkeys?Rt(t):Lt(t,()=>h().loadPasskeys(),()=>Rt(t));break;case`setBirthday`:zt(t);break;case`setAccountTtl`:Lt(t,()=>h().loadAccountDaysTtl(),()=>Bt(t));break;default:n.openSettingsConfirmation({confirmation:e,tabId:t})}}function Nt(e){m().openSettingsScreen({screen:d.GeneralChatBackground,tabId:e}),!t(u())&&Pt()}function Pt(){ve(kt,e=>{let t=me(e.target.files);t?.length&&m().uploadWallpaper(t[0])},!0)}function Ft(){let e=a(u());m().setThemeSettings({theme:e,...te(e)})}function It(e){re(),Dt(),m().clearMessageWidgetStorage(),m().showNotification({message:{key:`SettingsDataClearMediaDone`},tabId:e})}async function Lt(e,t,n){let{contentKey:r,settingsScreen:i}=l(u(),e).leftColumn;await t();let{leftColumn:a}=l(u(),e);a.contentKey===r&&a.settingsScreen===i&&n()}function Rt(e){let{openPasskeyModal:t,openSettingsScreen:n}=m(),{passkeys:r}=u().settings;r?r.length?n({screen:d.Passkeys,tabId:e}):t({tabId:e}):n({screen:d.Privacy,highlight:{langKey:`SettingsItemPrivacyPasskeys`},tabId:e})}function zt(e){let t=u(),n=t.currentUserId?c(t,t.currentUserId)?.birthday:void 0;m().openBirthdaySetupModal({currentBirthday:n,tabId:e})}function Bt(e){let{accountDaysTtl:t}=u().settings;t&&m().openDeleteAccountModal({days:t,tabId:e})}var Vt=`tg://settings/`,Q=`/`,Ht=new Map([[`search`,[d.Search]],[`edit`,[d.EditProfile]],[`edit/first-name`,[d.EditProfile,`FirstName`]],[`edit/last-name`,[d.EditProfile,`LastName`]],[`edit/bio`,[d.EditProfile,`UserBio`]],[`edit/birthday`,[d.EditProfile,`SettingsBirthday`]],[`edit/username`,[d.EditProfile,`Username`]],[`edit/channel`,[d.EditProfile,`PersonalChannelTitle`]],[`edit/log-out`,[d.Main,`LogOutTitle`]],[`premium`,[d.Main,`TelegramPremium`]],[`stars`,[d.Main,`MenuStars`]],[`ton`,[d.Main,`GramEarnings`]],[`send-gift`,[d.Main,`MenuSendGift`]],[`devices`,[d.ActiveSessions]],[`devices/terminate-sessions`,[d.ActiveSessions,`TerminateAllSessions`,{requires:`hasOtherSessions`}]],[`devices/auto-terminate`,[d.ActiveSessions,`IfInactiveFor`]],[`folders`,[d.Folders]],[`folders/tab-view`,[d.Folders,`TabsPosition`]],[`folders/show-tags`,[d.Folders,`ShowFolderTags`]],[`folders/create`,[d.Folders,`CreateNewFilter`,{requires:`canCreateFolder`}]],[`notifications`,[d.Notifications]],[`notifications/private-chats`,[d.Notifications,`AutodownloadPrivateChats`]],[`notifications/private-chats/show`,[d.Notifications,`NotificationsForPrivateChats`]],[`notifications/groups`,[d.Notifications,`FilterGroups`]],[`notifications/groups/show`,[d.Notifications,`NotificationsForGroups`]],[`notifications/channels`,[d.Notifications,`FilterChannels`]],[`notifications/channels/show`,[d.Notifications,`NotificationsForChannels`]],[`notifications/new-contacts`,[d.Notifications,`ContactJoined`]],[`notifications/pinned-messages`,[d.Notifications,`PinnedMessagesNotifications`]],[`privacy`,[d.Privacy]],[`privacy/blocked`,[d.PrivacyBlockedUsers]],[`privacy/active-websites`,[d.ActiveWebsites]],[`privacy/active-websites/disconnect-all`,[d.ActiveWebsites,`AuthSessionsLogOutApplications`]],[`privacy/passcode`,[d.PasscodeDisabled]],[`privacy/passcode/disable`,[d.PasscodeEnabled,`PasscodeTurnOff`]],[`privacy/passcode/change`,[d.PasscodeEnabled,`PasscodeChange`]],[`privacy/passcode/auto-lock`,[d.PasscodeEnabled,`PasscodeAutoLockTitle`]],[`privacy/2sv`,[d.TwoFaDisabled]],[`privacy/2sv/change`,[d.TwoFaEnabled,`ChangePassword`]],[`privacy/2sv/disable`,[d.TwoFaEnabled,`TurnPasswordOff`]],[`privacy/2sv/change-email`,[d.TwoFaEnabled,`SetRecoveryEmail`]],[`privacy/passkey`,[d.Privacy,`SettingsItemPrivacyPasskeys`,{requires:`arePasskeysAvailable`}]],[`privacy/auto-delete`,[d.AutoDeleteMessages]],[`privacy/auto-delete/set-custom`,[d.AutoDeleteMessages,`SetCustomTime`]],[`privacy/phone-number`,[d.PrivacyPhoneNumber]],[`privacy/last-seen`,[d.PrivacyLastSeen]],[`privacy/last-seen/hide-read-time`,[d.PrivacyLastSeen,`HideReadTime`]],[`privacy/profile-photos`,[d.PrivacyProfilePhoto]],[`privacy/bio`,[d.PrivacyBio]],[`privacy/birthday`,[d.PrivacyBirthday]],[`privacy/gifts`,[d.PrivacyGifts]],[`privacy/gifts/show-icon`,[d.PrivacyGifts,`PrivacyDisplayGiftsButton`]],[`privacy/gifts/accepted-types`,[d.PrivacyGifts,`PrivacyAcceptedGiftTitle`]],[`privacy/saved-music`,[d.PrivacySavedMusic]],[`privacy/forwards`,[d.PrivacyForwarding]],[`privacy/calls`,[d.PrivacyPhoneCall]],[`privacy/calls/p2p`,[d.PrivacyPhoneCall,`PrivacyP2P`]],[`privacy/voice`,[d.PrivacyVoiceMessages]],[`privacy/messages`,[d.PrivacyMessages]],[`privacy/invites`,[d.PrivacyGroupChats]],[`privacy/archive-and-mute`,[d.Privacy,`ArchiveAndMute`,{requires:`canDisplayAutoarchiveSetting`}]],[`privacy/self-destruct`,[d.Privacy,`DeleteAccountIfAwayFor`]],[`data`,[d.DataStorage]],[`data/auto-download/wifi/photos`,[d.DataStorage,`AutoDownloadPhotosTitle`]],[`data/auto-download/wifi/videos`,[d.DataStorage,`AutoDownloadVideosTitle`]],[`data/auto-download/wifi/files`,[d.DataStorage,`AutoDownloadFilesTitle`]],[`data/storage/clear-cache`,[d.DataStorage,`SettingsDataClearMediaCache`]],[`data/show-18-content`,[d.Privacy,`SettingsSensitiveDisableFiltering`,{requires:`canChangeSensitive`}]],[`appearance`,[d.General]],[`appearance/themes`,[d.General,`ColorTheme`]],[`appearance/night-mode`,[d.General,`EmptyChatAppearanceDark`]],[`appearance/auto-night-mode`,[d.General,`EmptyChatAppearanceSystem`]],[`appearance/text-size`,[d.General,`TextSize`]],[`appearance/wallpapers`,[d.GeneralChatBackground]],[`appearance/wallpapers/set`,[d.GeneralChatBackgroundColor]],[`appearance/wallpapers/choose-photo`,[d.GeneralChatBackground,`UploadImage`]],[`appearance/stickers-and-emoji`,[d.Stickers]],[`appearance/stickers-and-emoji/emoji`,[d.CustomEmoji]],[`appearance/stickers-and-emoji/emoji/suggest`,[d.CustomEmoji,`SuggestAnimatedEmoji`,{requires:`areCustomEmojiSetsLoaded`}]],[`appearance/stickers-and-emoji/emoji/quick-reaction`,[d.QuickReaction]],[`appearance/stickers-and-emoji/suggest-by-emoji`,[d.Stickers,`SuggestStickers`]],[`appearance/stickers-and-emoji/dynamic-order`,[d.Stickers,`InstalledStickersDynamicPackOrder`]],[`power-saving`,[d.Performance]],[`power-saving/videos`,[d.Performance,`SettingsPerformanceAutoplayVideo`]],[`power-saving/gifs`,[d.Performance,`SettingsPerformanceAutoplayGif`]],[`power-saving/stickers`,[d.Performance,`SettingsPerformanceStickers`]],[`power-saving/emoji`,[d.Performance,`SettingsPerformanceAnimatedEmoji`]],[`power-saving/transitions`,[d.Performance,`SettingsPerformanceInterfaceAnimations`]],[`language`,[d.Language]],[`language/show-button`,[d.Language,`ShowTranslateButton`]],[`language/translate-chats`,[d.Language,`ShowTranslateChatButton`]],[`language/do-not-translate`,[d.DoNotTranslate]]]),Ut=new Map([[`edit_profile`,`edit`],[`my-profile/edit`,`edit`],[`auto_delete`,`privacy/auto-delete`],[`phone_privacy`,`privacy/phone-number`],[`theme`,`appearance`],[`themes`,`appearance`],[`appearance/animations`,`power-saving`],[`appearance/stickers-and-emoji/emoji/dynamic-order`,`appearance/stickers-and-emoji/dynamic-order`]]);function Wt(e,t){for(let[n,[r,i]]of Ht)if(r===e&&i===t)return`${Vt}${n}`}function Gt(e,t){let n=t.split(Q);for(;n.length;){let t=n.join(Q),r=Ht.get(Ut.get(t)||t),i=r&&Kt(e,r);if(i)return i;n.pop()}}function Kt(e,[t,n,r]){let i=s(e,t);if(!(i===void 0||n&&i!==t)&&(!r?.requires||f(e)[r.requires]))return{screen:i,highlight:n?{langKey:n}:void 0,action:n?jt(t,n):void 0}}var qt={CHAT_RESTRICTED:`ErrorChatRestricted`,CHAT_SEND_POLL_FORBIDDEN:`ErrorChatSendPollForbidden`,CHAT_SEND_STICKERS_FORBIDDEN:`ErrorChatSendStickersForbidden`,CHAT_SEND_GIFS_FORBIDDEN:`ErrorChatSendGifsForbidden`,CHAT_SEND_MEDIA_FORBIDDEN:`ErrorChatSendMediaForbidden`,CHAT_LINK_EXISTS:`ErrorChatLinkExists`,SLOWMODE_WAIT_X:`ErrorSlowmodeWaitX`,USER_BANNED_IN_CHANNEL:`ErrorUserBannedInChannel`,USER_IS_BLOCKED:`ErrorUserIsBlocked`,YOU_BLOCKED_USER:`ErrorYouBlockedUser`,IMAGE_PROCESS_FAILED:`ErrorImageProcessFailed`,MEDIA_EMPTY:`ErrorMediaEmpty`,MEDIA_GROUPED_INVALID:`ErrorMediaGroupedInvalid`,MEDIA_NEW_INVALID:`ErrorMediaNewInvalid`,MESSAGE_NOT_MODIFIED:`ErrorMessageNotModified`,MEDIA_INVALID:`ErrorMediaInvalid`,PASSWORD_HASH_INVALID:`ErrorIncorrectPassword`,PHOTO_EXT_INVALID:`ErrorPhotoExtInvalid`,PHOTO_INVALID_DIMENSIONS:`ErrorPhotoInvalidDimensions`,PHOTO_SAVE_FILE_INVALID:`ErrorPhotoSaveFileInvalid`,MESSAGE_DELETE_FORBIDDEN:`ErrorMessageDeleteForbidden`,MESSAGE_POLL_CLOSED:`ErrorMessagePollClosed`,MESSAGE_EDIT_TIME_EXPIRED:`ErrorMessageEditTimeExpired`,PINNED_DIALOGS_TOO_MUCH:`ErrorPinnedDialogsTooMuch`,CHANNEL_PRIVATE:`ErrorChannelPrivate`,MEDIA_CAPTION_TOO_LONG:`ErrorMediaCaptionTooLong`,ADDRESS_STREET_LINE1_INVALID:`ErrorAddressStreetInvalid`,ADDRESS_STREET_LINE2_INVALID:`ErrorAddressStreetInvalid`,ADDRESS_CITY_INVALID:`ErrorAddressCityInvalid`,ADDRESS_COUNTRY_INVALID:`ErrorAddressCountryInvalid`,ADDRESS_POSTCODE_INVALID:`ErrorAddressPostcodeInvalid`,ADDRESS_STATE_INVALID:`ErrorAddressStateInvalid`,REQ_INFO_NAME_INVALID:`ErrorReqInfoNameInvalid`,REQ_INFO_PHONE_INVALID:`ErrorReqInfoPhoneInvalid`,REQ_INFO_EMAIL_INVALID:`ErrorReqInfoEmailInvalid`,LINK_NOT_MODIFIED:`ErrorLinkNotModified`,MESSAGE_TOO_LONG:`ErrorMessageTooLongText`,SERVICE_WORKER_DISABLED:`ErrorServiceWorkerDisabled`,FRESH_RESET_AUTHORISATION_FORBIDDEN:`ErrorFreshSessionLogout`,BOTS_TOO_MUCH:`ErrorBotsTooMuch`,BOT_GROUPS_BLOCKED:`ErrorBotGroupsBlocked`,USERS_TOO_MUCH:`ErrorUsersTooMuch`,USER_CHANNELS_TOO_MUCH:`ErrorUserChannelsTooMuch`,USER_KICKED:`ErrorUserKicked`,USER_NOT_MUTUAL_CONTACT:`ErrorUserNotMutualContact`,USER_PRIVACY_RESTRICTED:`ErrorUserPrivacyRestricted`,INVITE_HASH_EMPTY:`ErrorInviteHashEmpty`,INVITE_HASH_EXPIRED:`ErrorInviteHashExpired`,INVITE_HASH_INVALID:`ErrorInviteHashInvalid`,CHANNELS_TOO_MUCH:`ErrorChannelsTooMuch`,USER_ALREADY_PARTICIPANT:`ErrorUserAlreadyParticipant`,SCHEDULE_DATE_INVALID:`ErrorScheduleDateInvalid`,WALLPAPER_DIMENSIONS_INVALID:`ErrorWallpaperDimensionsInvalid`,ADMINS_TOO_MUCH:`ErrorAdminsTooMuch`,ADMIN_RANK_EMOJI_NOT_ALLOWED:`ErrorAdminRankEmojiNotAllowed`,ADMIN_RANK_INVALID:`ErrorAdminRankInvalid`,FRESH_CHANGE_ADMINS_FORBIDDEN:`ErrorFreshAdmin`,SESSION_TOO_FRESH:`ErrorSessionTooFresh`,SESSION_IS_FRESH:`ErrorSessionTooFresh`,INPUT_USER_DEACTIVATED:`ErrorInputUserDeactivated`,BOT_PRECHECKOUT_TIMEOUT:`ErrorBotPrecheckoutTimeout`,PROVIDER_ACCOUNT_TIMEOUT:`ErrorProviderAccountTimeout`,STARGIFT_CONVERT_TOO_OLD:`ErrorStargiftConvertTooOld`,SUBSCRIPTION_ALREADY_ACTIVE:`ErrorSubscriptionAlreadyActive`,PEERS_LIST_EMPTY:`ErrorPeersListEmpty`,PAID_MEDIA_FORBIDDEN:`ErrorPaidMediaForbidden`,USER_DISALLOWED_STARGIFTS:`SendDisallowError`,STARGIFT_NOT_FOUND:`GiftWasNotFound`,STARGIFT_ONCHAIN_NOT_FOR_SALE:`ErrorStarGiftOnchainNotForSale`,STARGIFT_ONCHAIN_ITEM_NOT_FOUND:`ErrorStarGiftOnchainNotForSale`,STARGIFT_ONCHAIN_SALE_ACTIVE:`ErrorStarGiftOnchainSaleActive`,STARGIFT_ONCHAIN_PRICE_INVALID:`ErrorStarGiftOnchainPrice`,STARGIFT_ONCHAIN_SALE_INACTIVE:`ErrorStarGiftOnchainInactive`,STARGIFT_ONCHAIN_SALE_DISABLED:`ErrorStarGiftOnchainDisabled`,STARGIFT_ONCHAIN_NOT_OWNER:`ErrorStarGiftOnchainNotOwner`,STARGIFT_ONCHAIN_PRICE_CHANGED:`GiftOnchainErrorPriceChanged`,STARGIFT_ONCHAIN_SELF_PURCHASE:`ErrorStarGiftOnchainSelfBuy`,STARGIFT_ONCHAIN_NOT_MINTED:`WalletCollectibleNotReady`,WALLET_UNAVAILABLE:`WalletUnavailable`,WALLET_CREATING:`ErrorWalletCreating`,WALLET_INSUFFICIENT_BALANCE:`WalletSendInsufficientFunds`,TRANSACTION_CREATION_FAILED:`ErrorTransactionCreation`},Jt={ADDRESS_STREET_LINE1_INVALID:{field:`streetLine1`,messageKey:{key:`PaymentIncorrectStreet`}},ADDRESS_STREET_LINE2_INVALID:{field:`streetLine2`,messageKey:{key:`PaymentIncorrectStreet`}},ADDRESS_CITY_INVALID:{field:`city`,messageKey:{key:`PaymentIncorrectCity`}},ADDRESS_COUNTRY_INVALID:{field:`countryIso2`,messageKey:{key:`PaymentIncorrectCountry`}},ADDRESS_POSTCODE_INVALID:{field:`postCode`,messageKey:{key:`PaymentIncorrectPostCode`}},ADDRESS_STATE_INVALID:{field:`state`,messageKey:{key:`PaymentIncorrectState`}},REQ_INFO_NAME_INVALID:{field:`fullName`,messageKey:{key:`PaymentIncorrectName`}},REQ_INFO_PHONE_INVALID:{field:`phone`,messageKey:{key:`PaymentIncorrectPhone`}},REQ_INFO_EMAIL_INVALID:{field:`email`,messageKey:{key:`PaymentIncorrectEmail`}}},Yt=new Set([`BOT_PRECHECKOUT_FAILED`,`PAYMENT_FAILED`]),Xt=new Set([406]);function Zt(e,t){let{message:n,isSlowMode:r,textParams:i}=t;if(r){let e=n.indexOf(` (caused by`);return e>0?n.substring(0,e):n}if(n===`MESSAGE_TOO_LONG_PLEASE_REMOVE_CHARACTERS`){let t=Number(i?.[`{EXTRA_CHARS_COUNT}`]??i?.EXTRA_CHARS_COUNT);return Number.isFinite(t)&&t>=0?e(`ErrorMessageTooLong`,{count:t},{pluralValue:t}):e(`ErrorMessageTooLongText`)}let a=Qt(n);return a?e(a):void 0}function Qt(e){return qt[e]}function $t(e){return Jt[e.message]}function en(e){return Yt.has(e.message)}function tn(e){return!(e.code&&Xt.has(e.code)||e.hasErrorKey&&!e.isSlowMode&&!qt[e.message]&&e.message!==`MESSAGE_TOO_LONG_PLEASE_REMOVE_CHARACTERS`)}var nn=1e3,rn=6e4,$=72;function an(e){let t=!!e&&u().auth.rememberMe,n=ee(r),[a,s]=ie(()=>g()),c=e&&p(e),l=i(c,!t),d=o(()=>{s(g())},[],nn);y(()=>{if(!t||!n)return;let r=e.color?.type===`regular`?e.color.color:void 0;v(_,{userId:e.id,firstName:e.firstName,lastName:e.lastName,emojiStatusId:e.emojiStatus?.documentId,color:r,isPremium:e.isPremium,phone:e.phoneNumber}),d()},[t,e?.emojiStatus?.documentId,e?.firstName,e?.id,e?.lastName,e?.color,e?.isPremium,e?.phoneNumber,d,n]);let f=he(async(e,t)=>{let n=await Me(e,$,$),r=await b(n);if(t?.aborted)return;let i=document.createElement(`canvas`),a=i.getContext(`2d`);i.width=r.width,i.height=r.height,a.drawImage(r,0,0);let o=i.toDataURL(`image/png`);v(_,{avatarUri:o}),d()});return y(()=>{if(!l||!t||!n)return;let e=new AbortController;return f(l,e.signal),()=>{e.abort()}},[l,n,t]),ge(d,rn),y(()=>{function e(e){e.key?.startsWith(`account`)&&d()}return window.addEventListener(`storage`,e),()=>{window.removeEventListener(`storage`,e)}},[d]),y(()=>ce(d),[d]),a}export{F as A,Je as B,U as C,R as D,B as E,He as F,We as H,O as I,qe as L,ot as M,$e as N,dt as O,Ue as P,Ye as R,W as S,z as T,Ge as U,Ke as V,Ve as W,Y as _,tn as a,J as b,It as c,Ft as d,Mt as f,Ot as g,wt as h,en as i,P as j,I as k,jt as l,Et as m,Zt as n,Wt as o,Tt as p,$t as r,Gt as s,an as t,Pt as u,X as v,mt as w,bt as x,xt as y,Be as z};
//# sourceMappingURL=useMultiaccountInfo-DHlGD0KJ.js.map