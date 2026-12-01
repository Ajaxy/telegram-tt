const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./diamond-DQ4xF4Tf.js","./teact-_7FFU68I.js","./core-wqAUrhUS.js","./rolldown-runtime-hePW80VL.js","./useBackgroundMode-BYIjdBxG.js","./math-BFWfKrQs.js","./animation-BG4QhfDe.js","./FullNameTitle-BFzkTq38.js","./animatedAssets-BRpbufWo.js","./colors-BFVDgc-q.js","./buffer-CJ4aTzVB.js","./base64-NShRejUv.js","./preload-helper-CRzLMJPS.js","./usePriorityPlaybackCheck-C-NQtNRx.js","./animatedAssets-wE5SkoqJ.css","./AnimatedIcon-By8RaBAR.js","./gpuCanvas-DddLVVdB.js","./device-DtUaxcTW.js","./AnimatedIcon-CfAgdjNr.css","./FullNameTitle-DmS8-xz2.css","./WalletAppIcon-DeORBsAH.js","./useTimeout-CsXe6pj5.js","./Modal-BIxTwiQT.js","./index-eySxOLF-.js","./useMultiaccountInfo-C8bEdx1O.js","./systemFilesDialog-B_CrSwEi.js","./captureEscKeyListener-D_qr4D0i.js","./imageResize--TBSBOeu.js","./cycleRestrict-Bb2qNUJe.js","./reducers-BxTOTYxn.js","./aiComposeTones-DQ4Diswb.js","./Checkbox-CIZ4hdPx.js","./codeLanguages-CQGpvknJ.js","./useModuleLoader-UiQd1QW9.js","./Checkbox-BJgxzhPZ.css","./folderManager-1NxZWekh.js","./index-BAEE2GT8.css","./Modal-Com1ybXA.css","./WalletAppIcon-DFfXB7SE.css","./model-X_FhpqS2.js","./gpu-CsrlN-ge.js"])))=>i.map(i=>d[i]);
import{At as e,Dg as t,Eg as n,Eh as r,Fn as i,K as a,L as o,Tg as s,c,jt as l,n as u,s as d,t as f,vg as p}from"./animatedAssets-BRpbufWo.js";import{Cr as m,M as h,P as g,S as _,p as v,w as y,x as b,y as x}from"./teact-_7FFU68I.js";import{D as S,gt as C}from"./colors-BFVDgc-q.js";import{i as w,t as T}from"./useBackgroundMode-BYIjdBxG.js";import{t as E}from"./preload-helper-CRzLMJPS.js";import{B as D,xt as O}from"./AnimatedIcon-By8RaBAR.js";import{l as ee}from"./FullNameTitle-BFzkTq38.js";import{t as k}from"./ListItem-BgmA7mX3.js";import{_ as A,y as j}from"./Modal-BIxTwiQT.js";import{w as M}from"./WalletAppIcon-DeORBsAH.js";var N=v(({ref:e,id:i,className:o,value:s,label:c,error:l,success:u,disabled:f,readOnly:p,placeholder:v,autoComplete:b,inputMode:S,maxLength:C,maxLengthIndicator:T,hasLengthIndicator:E,tabIndex:D,onChange:O,onInput:ee,onKeyPress:k,onKeyDown:A,onBlur:j,onPaste:M,noReplaceNewlines:N})=>{let P=y();e&&(P=e);let F=a(),I=l||u||c,L=r(`input-group`,s&&`touched`,l?`error`:u&&`success`,f&&`disabled`,p&&`disabled`,I&&`with-label`,o),R=y(),z=w(e=>{R.current=e.value,g(()=>{e.style.height=`0`,h(()=>{let t=e.scrollHeight;return()=>{e.style.height=`${t}px`}})})});_(()=>{let e=P.current;e&&e.value!==R.current&&z(e)},[s]);let te=x(e=>{let t=e.currentTarget;if(!N){let e=t.selectionEnd;t.value=t.value.replace(/\n/g,` `),t.selectionEnd=e}z(t),O?.(e)},[N,O]);return t(`div`,{className:L,dir:F.isRtl?`rtl`:void 0,children:[n(`textarea`,{ref:P,className:`form-control`,id:i,dir:`auto`,value:s||``,tabIndex:D,placeholder:v,maxLength:C,autoComplete:b,spellCheck:!m&&void 0,inputMode:S,disabled:f,readOnly:p,onChange:te,onInput:ee,onKeyPress:k,onKeyDown:A,onBlur:j,onPaste:M,"aria-label":I}),I&&n(`label`,{htmlFor:i,children:I}),(T||E&&C!==void 0)&&n(`div`,{className:`max-length-indicator`,children:n(d,{text:T||Math.max(0,C-(s||``).length).toString()})})]})}),P=S(`#0098EA`),F={blue:P,blueGradient:[S(`#0158AF`),S(`#67D0FF`)],purple:S(`#966FFE`),purpleGradient:[S(`#6B93FF`),S(`#E46ACE`)],gold:S(`#FFBF0A`),goldGradient:[S(`#FDEB32`),S(`#D75902`)]},I={particleCount:5,distanceLimit:1,fadeInTime:.05,minLifetime:3,maxLifetime:3,maxStartTimeDelay:0,selfDestroyTime:3,minSpawnRadius:5,maxSpawnRadius:50},L={width:350,height:230,particleCount:100,color:P,speed:18,baseSize:6,minSpawnRadius:35,maxSpawnRadius:70,distanceLimit:.7,fadeInTime:.25,fadeOutTime:1,minLifetime:4,maxLifetime:6,maxStartTimeDelay:3,edgeFadeZone:50,centerShift:[0,0],accelerationFactor:3,selfDestroyTime:0},R=.67,z=1.33,te=2.2,B=new Map;function V(e,t){let n=B.get(e);return n||(n=ne(e),B.set(e,n)),n.addSystem(t)}function ne(e){let t=e.getContext(`webgl`,{alpha:!0,antialias:!1,preserveDrawingBuffer:!1});if(!t)throw Error(`WebGL not supported`);let n=H(t,t.VERTEX_SHADER,re),r=H(t,t.FRAGMENT_SHADER,ie);if(!n||!r)throw Error(`Failed to create shaders`);let i=ae(t,n,r);if(!i)throw Error(`Failed to create shader program`);let a=window.devicePixelRatio||1,o=new Map,s={attributes:{startPosition:t.getAttribLocation(i,`a_startPosition`),velocity:t.getAttribLocation(i,`a_velocity`),startTime:t.getAttribLocation(i,`a_startTime`),lifetime:t.getAttribLocation(i,`a_lifetime`),size:t.getAttribLocation(i,`a_size`),baseOpacity:t.getAttribLocation(i,`a_baseOpacity`),color:t.getAttribLocation(i,`a_color`)},uniforms:{resolution:t.getUniformLocation(i,`u_resolution`),time:t.getUniformLocation(i,`u_time`),canvasWidth:t.getUniformLocation(i,`u_canvasWidth`),canvasHeight:t.getUniformLocation(i,`u_canvasHeight`),accelerationFactor:t.getUniformLocation(i,`u_accelerationFactor`),fadeInTime:t.getUniformLocation(i,`u_fadeInTime`),fadeOutTime:t.getUniformLocation(i,`u_fadeOutTime`),edgeFadeZone:t.getUniformLocation(i,`u_edgeFadeZone`),rotationMatrices:t.getUniformLocation(i,`u_rotationMatrices`),spawnCenter:t.getUniformLocation(i,`u_spawnCenter`)}},c,l;function u(e){let n=new oe(e.seed),{config:r}=e,i=new Float32Array(r.particleCount*2),o=new Float32Array(r.particleCount*2),s=new Float32Array(r.particleCount),c=new Float32Array(r.particleCount),l=new Float32Array(r.particleCount),u=new Float32Array(r.particleCount),d=new Float32Array(r.particleCount*3);for(let t=0;t<r.particleCount;t++){let f=n.next()*Math.PI*2,p=n.nextBetween(r.minSpawnRadius,r.maxSpawnRadius),m=Math.cos(f),h=Math.sin(f),g=e.centerX+m*p,_=e.centerY+h*p;i[t*2]=g*a,i[t*2+1]=_*a,c[t]=n.nextBetween(r.minLifetime,r.maxLifetime),s[t]=n.next()*r.maxStartTimeDelay;let v=n.nextBetween(e.avgDistance*r.distanceLimit*.5,e.avgDistance*r.distanceLimit)/c[t]*a;o[t*2]=m*v,o[t*2+1]=h*v;let y=n.next();y<.3?l[t]=r.baseSize*R*a:y<.7?l[t]=r.baseSize*z*a:l[t]=r.baseSize*te*a,u[t]=n.nextBetween(.3,.8);let[b,x,S]=ce(r.color,n).coords;d[t*3]=b||0,d[t*3+1]=x||0,d[t*3+2]=S||0}t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startPosition),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.velocity),t.bufferData(t.ARRAY_BUFFER,o,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startTime),t.bufferData(t.ARRAY_BUFFER,s,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.lifetime),t.bufferData(t.ARRAY_BUFFER,c,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.size),t.bufferData(t.ARRAY_BUFFER,l,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.baseOpacity),t.bufferData(t.ARRAY_BUFFER,u,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.color),t.bufferData(t.ARRAY_BUFFER,d,t.STATIC_DRAW)}function d(){let n=0,r=0;o.forEach(e=>{n=Math.max(n,e.config.width),r=Math.max(r,e.config.height)}),o.size===0&&(n=L.width,r=L.height),(e.width!==n*a||e.height!==r*a)&&(e.width=n*a,e.height=r*a,e.style.width=n+`px`,e.style.height=r+`px`),t.viewport(0,0,e.width,e.height)}function f(){t.useProgram(i),t.uniform2f(s.uniforms.resolution,e.width,e.height),t.uniformMatrix2fv(s.uniforms.rotationMatrices,!1,se()),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.clearColor(0,0,0,0)}function p(e){c&&=(t.clear(t.COLOR_BUFFER_BIT),o.forEach(n=>{let r=(e-n.startTime)/1e3;t.uniform1f(s.uniforms.time,r),t.uniform1f(s.uniforms.canvasWidth,n.config.width*a),t.uniform1f(s.uniforms.canvasHeight,n.config.height*a),t.uniform1f(s.uniforms.accelerationFactor,n.config.accelerationFactor),t.uniform1f(s.uniforms.fadeInTime,n.config.fadeInTime),t.uniform1f(s.uniforms.fadeOutTime,n.config.fadeOutTime),t.uniform1f(s.uniforms.edgeFadeZone,n.config.edgeFadeZone*a),t.uniform2f(s.uniforms.spawnCenter,n.centerX*a,n.centerY*a),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startPosition),t.enableVertexAttribArray(s.attributes.startPosition),t.vertexAttribPointer(s.attributes.startPosition,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.velocity),t.enableVertexAttribArray(s.attributes.velocity),t.vertexAttribPointer(s.attributes.velocity,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startTime),t.enableVertexAttribArray(s.attributes.startTime),t.vertexAttribPointer(s.attributes.startTime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.lifetime),t.enableVertexAttribArray(s.attributes.lifetime),t.vertexAttribPointer(s.attributes.lifetime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.size),t.enableVertexAttribArray(s.attributes.size),t.vertexAttribPointer(s.attributes.size,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.baseOpacity),t.enableVertexAttribArray(s.attributes.baseOpacity),t.vertexAttribPointer(s.attributes.baseOpacity,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.color),t.enableVertexAttribArray(s.attributes.color),t.vertexAttribPointer(s.attributes.color,3,t.FLOAT,!1,0,0),t.drawArrays(t.POINTS,0,n.config.particleCount)}),requestAnimationFrame(p))}function m(e){let n=C(),r={...L,...e},i={id:n,config:r,buffers:{startPosition:t.createBuffer(),velocity:t.createBuffer(),startTime:t.createBuffer(),lifetime:t.createBuffer(),size:t.createBuffer(),baseOpacity:t.createBuffer(),color:t.createBuffer()},startTime:performance.now(),seed:Math.floor(Math.random()*1e6),centerX:r.width/2+r.centerShift[0],centerY:r.height/2+r.centerShift[1],avgDistance:(r.width/2+r.height/2)/2};return o.set(n,i),u(i),d(),r.selfDestroyTime&&(i.selfDestroyTimeout=window.setTimeout(()=>{h(n)},r.selfDestroyTime*1e3)),o.size===1&&(f(),l=T.subscribe(()=>{let e=!T();e&&!c?c=requestAnimationFrame(p):!e&&c&&(cancelAnimationFrame(c),c=void 0)}),c=requestAnimationFrame(p)),()=>h(n)}function h(e){let n=o.get(e);n&&(n.selfDestroyTimeout&&clearTimeout(n.selfDestroyTimeout),Object.values(n.buffers).forEach(e=>{e&&t.deleteBuffer(e)}),o.delete(e),o.size===0&&g())}function g(){c!==void 0&&(cancelAnimationFrame(c),c=void 0),l?.(),o.clear(),t.deleteProgram(i),t.deleteShader(n),t.deleteShader(r),B.delete(e)}return{addSystem:m}}var re=`
    attribute vec2 a_startPosition;
    attribute vec2 a_velocity;
    attribute float a_startTime;
    attribute float a_lifetime;
    attribute float a_size;
    attribute float a_baseOpacity;
    attribute vec3 a_color;

    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_canvasWidth;
    uniform float u_canvasHeight;
    uniform float u_accelerationFactor;
    uniform float u_fadeInTime;
    uniform float u_fadeOutTime;
    uniform float u_edgeFadeZone;
    uniform mat2 u_rotationMatrices[18];
    uniform vec2 u_spawnCenter;

    varying float v_opacity;
    varying vec3 v_color;

    void main() {
        float totalAge = u_time - a_startTime;
        float age = mod(totalAge, a_lifetime);

        // For the initial animation, fade in all particles
        float globalFadeIn = min(u_time / u_fadeInTime, 1.0);

        float lifeRatio = age / a_lifetime;

        // Calculate rotation based on completed lifecycles
        float lifecycleCount = floor(totalAge / a_lifetime);
        int rotationIndex = int(mod(lifecycleCount, 18.0));

        // Get rotation matrix
        mat2 rotationMatrix = u_rotationMatrices[rotationIndex];

        // Rotate start position around spawn center
        vec2 startOffset = a_startPosition - u_spawnCenter;
        vec2 rotatedStartOffset = rotationMatrix * startOffset;
        vec2 rotatedStartPosition = u_spawnCenter + rotatedStartOffset;

        // Apply rotation matrix to velocity
        vec2 rotatedVelocity = rotationMatrix * a_velocity;

        // Apply shoot-out effect: fast initial speed that slows down
        float speedMultiplier = 1.0 + u_accelerationFactor * exp(-3.0 * lifeRatio);

        vec2 position = rotatedStartPosition + rotatedVelocity * age * speedMultiplier;

        float opacity = 1.0;
        if (lifeRatio < u_fadeInTime / a_lifetime) {
            opacity = (lifeRatio * a_lifetime) / u_fadeInTime;
        } else if (lifeRatio > 1.0 - u_fadeOutTime / a_lifetime) {
            opacity = (1.0 - lifeRatio) * a_lifetime / u_fadeOutTime;
        }
        opacity *= a_baseOpacity * globalFadeIn;

        float distToLeft = position.x;
        float distToRight = u_canvasWidth - position.x;
        float distToTop = position.y;
        float distToBottom = u_canvasHeight - position.y;
        float distToEdge = min(min(distToLeft, distToRight), min(distToTop, distToBottom));

        if (distToEdge < u_edgeFadeZone) {
            opacity *= distToEdge / u_edgeFadeZone;
        }

        vec2 clipSpace = ((position / u_resolution) * 2.0 - 1.0) * vec2(1, -1);
        gl_Position = vec4(clipSpace, 0, 1);
        gl_PointSize = a_size;
        v_opacity = opacity;
        v_color = a_color;
    }
`,ie=`
    precision mediump float;

    varying float v_opacity;
    varying vec3 v_color;

    void main() {
        vec2 coord = gl_PointCoord - vec2(0.5);

        // Create a four-pointed star
        float absX = abs(coord.x);
        float absY = abs(coord.y);

        // Star parameters
        float innerSize = 0.12;    // Size of center square
        float armLength = 0.45;    // Length of star arms
        float armWidth = 0.08;     // Half-width of star arms at base

        float dist = 1.0; // Default to outside

        // Center square
        if (absX <= innerSize && absY <= innerSize) {
            dist = max(absX, absY) - innerSize;
        }
        // Horizontal arms (left and right points)
        else if (absY <= armWidth && absX <= armLength) {
            // Taper the arms - they get narrower toward the tips
            float normalizedX = (absX - innerSize) / (armLength - innerSize);
            float taperFactor = 1.0 - normalizedX * 0.8; // Taper to 20% of original width
            float currentArmWidth = armWidth * taperFactor;
            dist = absY - currentArmWidth;
        }
        // Vertical arms (top and bottom points)
        else if (absX <= armWidth && absY <= armLength) {
            // Taper the arms - they get narrower toward the tips
            float normalizedY = (absY - innerSize) / (armLength - innerSize);
            float taperFactor = 1.0 - normalizedY * 0.8; // Taper to 20% of original width
            float currentArmWidth = armWidth * taperFactor;
            dist = absX - currentArmWidth;
        }

        // Use smoothstep for anti-aliasing to reduce subpixel artifacts
        float alpha = 1.0 - smoothstep(-0.01, 0.01, dist);

        if (alpha <= 0.0) {
            discard;
        }

        gl_FragColor = vec4(v_color * v_opacity * alpha, v_opacity * alpha);
    }
`;function H(e,t,n){let r=e.createShader(t);if(r){if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))e.deleteShader(r);else return r}}function ae(e,t,n){let r=e.createProgram();if(r){if(e.attachShader(r,t),e.attachShader(r,n),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))e.deleteProgram(r);else return r}}var oe=class{seed;constructor(e){this.seed=e}next(){return this.seed=(this.seed*9301+49297)%233280,this.seed/233280}nextBetween(e,t){return e+(t-e)*this.next()}},U;function se(){if(!U){U=new Float32Array(72);for(let e=0;e<18;e++){let t=220*Math.PI/180*e,n=Math.cos(t),r=Math.sin(t);U[e*4]=n,U[e*4+1]=r,U[e*4+2]=-r,U[e*4+3]=n}}return U}function ce(e,t){if(`coords`in e)return e;let[n,r]=e,[i,a,o]=n.coords,[s,c,l]=r.coords;return S({space:`srgb`,coords:[t.nextBetween(i||0,s||0),t.nextBetween(a||0,c||0),t.nextBetween(o||0,l||0)]})}var le={sparkles:`JxY8hVTW`},ue={centerShift:[0,-36]},de=15,W=v(({color:e=`purple`,centerShift:t=ue.centerShift,isDisabled:i,className:a,onRequestAnimation:o})=>{let s=y(),c=y(0);return _(()=>{if(!i)return V(s.current,{color:F[`${e}Gradient`],centerShift:t})},[t,e,i]),b(()=>{o&&o(()=>{if(i)return;let n=Date.now();n-c.current<de||(c.current=n,V(s.current,{color:F[`${e}Gradient`],centerShift:t,...I}))})},[t,e,i,o]),n(`canvas`,{ref:s,className:r(le.sparkles,a)})}),G={root:`woZWPU7X`,preview:`-moeQylm`,previewHidden:`mGT1XdIL`,canvas:`fDA6MU2y`,ready:`UbJiz6U-`},K=v(({size:e})=>{let a=y(),s=l(i),[c,d]=o(),[p,m]=o(),h=s&&!p;if(b(()=>{if(!h)return;let e=a.current,t,n=!1;return E(async()=>{let{setupDiamond:e}=await import(`./diamond-DQ4xF4Tf.js`);return{setupDiamond:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40]),import.meta.url).then(({setupDiamond:r})=>{n||(t=r(e,d,m))},m),()=>{n=!0,t?.()}},[h]),!h)return n(j,{tgsUrl:u.BlueDiamond,previewUrl:f.BlueDiamond,size:e,play:s,nonInteractive:!s});let g=Math.round(e*(window.devicePixelRatio||1));return t(`div`,{className:G.root,style:`width: ${e}px; height: ${e}px`,children:[n(`img`,{src:f.BlueDiamond3d,alt:``,draggable:!1,className:r(G.preview,c&&G.previewHidden)}),n(`canvas`,{ref:a,className:r(G.canvas,c&&G.ready),width:g,height:g,style:`width: ${e}px; height: ${e}px`})]})}),q={root:`QcfrGLdX`,star:`nDPg-zs5`,star_purple:`-f2S1Tk6`,starPurple:`-f2S1Tk6`},J=50;function fe({className:e,color:t,centerShift:i,onMouseMove:o}){let s=a(),c=y(),l=w(e=>{let t=e.currentTarget.getBoundingClientRect(),n=t.left+t.width/2+i[0],r=t.top+t.height/2+i[1],a=e.clientX-n,s=e.clientY-r,l=Math.max(-1,Math.min(1,a/J)),u=Math.max(-1,Math.min(1,s/J)),d=l*40,f=-u*40;g(()=>{c.current.style.transform=`scale(1.1) rotateX(${f}deg) rotateY(${d}deg)`}),o()}),u=w(()=>{g(()=>{c.current.style.transform=``})});return n(`div`,{className:r(q.root,e),onMouseMove:l,onMouseLeave:u,children:n(`div`,{ref:c,className:r(q.star,q[`star_${t}`]),role:`img`,"aria-label":s(`TelegramStars`)})})}var pe=v(fe),Y={root:`cK6KQXnQ`,"ai-egg":`ZP86O9Hy`,aiEgg:`ZP86O9Hy`,title:`xRm-Im3m`,description:`IQdQ9MU9`,particles:`_8ooQ3s8b`,stickerWrapper:`hHs2sTV-`,diamond3d:`tPAJ2-tU`,diamond3D:`tPAJ2-tU`,cocoon:`Rlhm9gZk`},me=new URL(`cocoon-BF0OzgfP.avif`,import.meta.url).href,X=8*O,he=130,Z={centerShift:[0,-36]};function ge({model:e,sticker:i,color:a,title:o,description:s,isDisabled:c,className:l,modelClassName:u,titleClassName:d}){let f=y(),p=y(),m=w(()=>{p.current?.()}),h=w(e=>{p.current=e});return t(`div`,{className:r(Y.root,Y[e],l),children:[n(W,{color:a,centerShift:Z.centerShift,isDisabled:c,className:Y.particles,onRequestAnimation:h}),e===`swaying-star`?n(pe,{className:u,color:a,centerShift:Z.centerShift,onMouseMove:m}):e===`ai-egg`?n(`img`,{src:me,alt:``,role:`presentation`,"aria-hidden":`true`,className:r(Y.cocoon,u),draggable:!1,onMouseMove:m}):e===`diamond-3d`?n(`div`,{className:r(Y.diamond3d,u),onMouseMove:m,children:n(K,{size:he})}):e===`sticker`&&i&&n(`div`,{ref:f,className:r(Y.stickerWrapper,u),style:`width: ${X}px; height: ${X}px`,onMouseMove:m,children:n(D,{containerRef:f,sticker:i,size:X,shouldPreloadPreview:!0,shouldLoop:!0})}),n(`h2`,{className:r(Y.title,d),children:o}),n(`div`,{className:Y.description,children:s})]})}var _e=v(ge),Q={table:`RMEi5Sgb`,cell:`AEl8NMjg`,title:`IypKoG1m`,value:`ZO-KCUSl`,fullWidth:`_1WIqSuNB`,chatItem:`J6it2-iy`,customPeerItem:`hCQ8wSNV`},ve=v(({tableData:e,className:i,onChatClick:a})=>{let{openChat:o}=p(),c=w(e=>{a?a(e):o({id:e})});if(!e?.length)return;function l(e){return typeof e==`object`&&`chatId`in e?n(A,{peerId:e.chatId,className:Q.chatItem,forceShowSelf:!0,withEmojiStatus:e.withEmojiStatus,clickArg:e.chatId,onClick:c}):typeof e==`object`&&`customPeer`in e?n(A,{customPeer:e.customPeer,className:r(Q.chatItem,Q.customPeerItem)}):e}return n(`div`,{className:r(Q.table,i),children:e.map(([e,i])=>t(s,{children:[!!e&&n(`div`,{className:r(Q.cell,Q.title),children:e}),n(`div`,{className:r(Q.cell,Q.value,!e&&Q.fullWidth),children:l(i)})]}))})}),$={root:`FEEwg5rl`,secondary:`_51eeI1vd`,topIcon:`_0fVPMdEi`,premiumGradient:`oEaPoig5`,content:`_7xJ2IMc7`,listItems:`_4Smlf3-h`,listItemTitle:`lPVHA-w3`,separator:`V6iMhrLh`},ye=v(({className:i,isOpen:a,listItemData:o,headerIconName:s,headerIconPremiumGradient:l,header:u,footer:d,buttonText:f,hasBackdrop:p,absoluteCloseButtonColor:m,withSeparator:h,isNativeDialog:g,contentClassName:_,onClose:v,onButtonClick:y})=>t(ee,{isOpen:a,className:r($.root,i),contentClassName:r($.content,_),hasAbsoluteCloseButton:!0,isNativeDialog:g,absoluteCloseButtonColor:m||(p?`translucent-white`:void 0),onClose:v,children:[s&&n(`div`,{className:r($.topIcon,l&&$.premiumGradient),children:n(e,{name:s})}),u,n(`div`,{className:$.listItems,children:o?.map(([e,i,a])=>t(k,{isStatic:!0,multiline:!0,icon:e,className:$.listItem,children:[n(`span`,{className:r(`title`,$.listItemTitle),children:i}),n(`span`,{className:`subtitle`,children:a})]}))}),h&&n(M,{className:$.separator}),d,!!f&&n(c,{onClick:y||v,children:f})]}));export{W as a,K as i,ve as n,N as o,_e as r,ye as t};
//# sourceMappingURL=TableAboutModal-BhfoCkEM.js.map