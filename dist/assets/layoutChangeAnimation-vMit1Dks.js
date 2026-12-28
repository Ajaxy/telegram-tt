const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./diamond-bJA36Qnm.js","./index-Cl-bBys7.js","./rolldown-runtime-BLXQ4ufn.js","./index-Dvpkw9YL.css","./FullNameTitle-BadlXGpi.js","./FullNameTitle-5_7lCvuV.css","./gpu-bVUfv5br.js","./model-FjVuGg-J.js","./WalletAppIcon-5txNeeuw.js","./useTimeout-CI8gdwpb.js","./Modal-m_RwDuJ2.js","./Modal-Br4d8sYx.css","./WalletAppIcon-DFfXB7SE.css","./star3d-DB_vXHUG.js"])))=>i.map(i=>d[i]);
import{CD as e,Ck as t,Fk as n,Hd as r,Mu as i,Ng as a,Nu as o,Ri as s,Sk as c,Tk as l,Zi as u,aw as d,bD as f,c as p,dk as m,hd as h,iw as g,jw as _,lk as v,m as y,nk as b,pk as x,qa as S,rk as C,s as w,sa as T,uk as E,vk as D,ya as O,zd as k}from"./index-Cl-bBys7.js";import{d as ee,l as te}from"./FullNameTitle-BadlXGpi.js";import{t as ne}from"./ListItem-wYnc84u8.js";import{b as re,v as A}from"./Modal-m_RwDuJ2.js";import{T as ie}from"./WalletAppIcon-5txNeeuw.js";var j=f(`#0098EA`),M={blue:j,blueGradient:[f(`#0158AF`),f(`#67D0FF`)],purple:f(`#966FFE`),purpleGradient:[f(`#6B93FF`),f(`#E46ACE`)],gold:f(`#FFBF0A`),goldGradient:[f(`#FDEB32`),f(`#D75902`)]},ae={particleCount:5,distanceLimit:1,fadeInTime:.05,minLifetime:3,maxLifetime:3,maxStartTimeDelay:0,selfDestroyTime:3,minSpawnRadius:5,maxSpawnRadius:50},N={width:350,height:230,particleCount:100,color:j,speed:18,baseSize:6,minSpawnRadius:35,maxSpawnRadius:70,distanceLimit:.7,fadeInTime:.25,fadeOutTime:1,minLifetime:4,maxLifetime:6,maxStartTimeDelay:3,edgeFadeZone:50,centerShift:[0,0],accelerationFactor:3,selfDestroyTime:0},oe=.67,se=1.33,ce=2.2,P=new Map;function F(e,t){let n=P.get(e);if(!n){let t=e.getContext(`webgl`,{alpha:!0,antialias:!1,preserveDrawingBuffer:!1});if(!t)return;n=le(e,t),P.set(e,n)}return n.addSystem(t)}function le(e,t){let n=I(t,t.VERTEX_SHADER,ue),r=I(t,t.FRAGMENT_SHADER,de);if(!n||!r)throw Error(`Failed to create shaders`);let i=fe(t,n,r);if(!i)throw Error(`Failed to create shader program`);let a=window.devicePixelRatio||1,o=new Map,s={attributes:{startPosition:t.getAttribLocation(i,`a_startPosition`),velocity:t.getAttribLocation(i,`a_velocity`),startTime:t.getAttribLocation(i,`a_startTime`),lifetime:t.getAttribLocation(i,`a_lifetime`),size:t.getAttribLocation(i,`a_size`),baseOpacity:t.getAttribLocation(i,`a_baseOpacity`),color:t.getAttribLocation(i,`a_color`)},uniforms:{resolution:t.getUniformLocation(i,`u_resolution`),time:t.getUniformLocation(i,`u_time`),canvasWidth:t.getUniformLocation(i,`u_canvasWidth`),canvasHeight:t.getUniformLocation(i,`u_canvasHeight`),accelerationFactor:t.getUniformLocation(i,`u_accelerationFactor`),fadeInTime:t.getUniformLocation(i,`u_fadeInTime`),fadeOutTime:t.getUniformLocation(i,`u_fadeOutTime`),edgeFadeZone:t.getUniformLocation(i,`u_edgeFadeZone`),rotationMatrices:t.getUniformLocation(i,`u_rotationMatrices`),spawnCenter:t.getUniformLocation(i,`u_spawnCenter`)}},c,l;function u(e){let n=new pe(e.seed),{config:r}=e,i=new Float32Array(r.particleCount*2),o=new Float32Array(r.particleCount*2),s=new Float32Array(r.particleCount),c=new Float32Array(r.particleCount),l=new Float32Array(r.particleCount),u=new Float32Array(r.particleCount),d=new Float32Array(r.particleCount*3);for(let t=0;t<r.particleCount;t++){let f=n.next()*Math.PI*2,p=n.nextBetween(r.minSpawnRadius,r.maxSpawnRadius),m=Math.cos(f),h=Math.sin(f),g=e.centerX+m*p,_=e.centerY+h*p;i[t*2]=g*a,i[t*2+1]=_*a,c[t]=n.nextBetween(r.minLifetime,r.maxLifetime),s[t]=n.next()*r.maxStartTimeDelay;let v=n.nextBetween(e.avgDistance*r.distanceLimit*.5,e.avgDistance*r.distanceLimit)/c[t]*a;o[t*2]=m*v,o[t*2+1]=h*v;let y=n.next();y<.3?l[t]=r.baseSize*oe*a:y<.7?l[t]=r.baseSize*se*a:l[t]=r.baseSize*ce*a,u[t]=n.nextBetween(.3,.8);let[b,x,S]=R(r.color,n).coords;d[t*3]=b||0,d[t*3+1]=x||0,d[t*3+2]=S||0}t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startPosition),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.velocity),t.bufferData(t.ARRAY_BUFFER,o,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startTime),t.bufferData(t.ARRAY_BUFFER,s,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.lifetime),t.bufferData(t.ARRAY_BUFFER,c,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.size),t.bufferData(t.ARRAY_BUFFER,l,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.baseOpacity),t.bufferData(t.ARRAY_BUFFER,u,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.color),t.bufferData(t.ARRAY_BUFFER,d,t.STATIC_DRAW)}function d(){let n=0,r=0;o.forEach(e=>{n=Math.max(n,e.config.width),r=Math.max(r,e.config.height)}),o.size===0&&(n=N.width,r=N.height),(e.width!==n*a||e.height!==r*a)&&(e.width=n*a,e.height=r*a,e.style.width=n+`px`,e.style.height=r+`px`),t.viewport(0,0,e.width,e.height)}function f(){t.useProgram(i),t.uniform2f(s.uniforms.resolution,e.width,e.height),t.uniformMatrix2fv(s.uniforms.rotationMatrices,!1,me()),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.clearColor(0,0,0,0)}function p(e){c&&=(t.clear(t.COLOR_BUFFER_BIT),o.forEach(n=>{let r=(e-n.startTime)/1e3;t.uniform1f(s.uniforms.time,r),t.uniform1f(s.uniforms.canvasWidth,n.config.width*a),t.uniform1f(s.uniforms.canvasHeight,n.config.height*a),t.uniform1f(s.uniforms.accelerationFactor,n.config.accelerationFactor),t.uniform1f(s.uniforms.fadeInTime,n.config.fadeInTime),t.uniform1f(s.uniforms.fadeOutTime,n.config.fadeOutTime),t.uniform1f(s.uniforms.edgeFadeZone,n.config.edgeFadeZone*a),t.uniform2f(s.uniforms.spawnCenter,n.centerX*a,n.centerY*a),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startPosition),t.enableVertexAttribArray(s.attributes.startPosition),t.vertexAttribPointer(s.attributes.startPosition,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.velocity),t.enableVertexAttribArray(s.attributes.velocity),t.vertexAttribPointer(s.attributes.velocity,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startTime),t.enableVertexAttribArray(s.attributes.startTime),t.vertexAttribPointer(s.attributes.startTime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.lifetime),t.enableVertexAttribArray(s.attributes.lifetime),t.vertexAttribPointer(s.attributes.lifetime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.size),t.enableVertexAttribArray(s.attributes.size),t.vertexAttribPointer(s.attributes.size,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.baseOpacity),t.enableVertexAttribArray(s.attributes.baseOpacity),t.vertexAttribPointer(s.attributes.baseOpacity,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.color),t.enableVertexAttribArray(s.attributes.color),t.vertexAttribPointer(s.attributes.color,3,t.FLOAT,!1,0,0),t.drawArrays(t.POINTS,0,n.config.particleCount)}),requestAnimationFrame(p))}function m(e){let n=x(),r={...N,...e},i={id:n,config:r,buffers:{startPosition:t.createBuffer(),velocity:t.createBuffer(),startTime:t.createBuffer(),lifetime:t.createBuffer(),size:t.createBuffer(),baseOpacity:t.createBuffer(),color:t.createBuffer()},startTime:performance.now(),seed:Math.floor(Math.random()*1e6),centerX:r.width/2+r.centerShift[0],centerY:r.height/2+r.centerShift[1],avgDistance:(r.width/2+r.height/2)/2};return o.set(n,i),u(i),d(),r.selfDestroyTime&&(i.selfDestroyTimeout=window.setTimeout(()=>{h(n)},r.selfDestroyTime*1e3)),o.size===1&&(f(),l=O.subscribe(()=>{let e=!O();e&&!c?c=requestAnimationFrame(p):!e&&c&&(cancelAnimationFrame(c),c=void 0)}),c=requestAnimationFrame(p)),()=>h(n)}function h(e){let n=o.get(e);n&&(n.selfDestroyTimeout&&clearTimeout(n.selfDestroyTimeout),Object.values(n.buffers).forEach(e=>{e&&t.deleteBuffer(e)}),o.delete(e),o.size===0&&g())}function g(){c!==void 0&&(cancelAnimationFrame(c),c=void 0),l?.(),o.clear(),t.deleteProgram(i),t.deleteShader(n),t.deleteShader(r),P.delete(e)}return{addSystem:m}}var ue=`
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
`,de=`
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
`;function I(e,t,n){let r=e.createShader(t);if(r){if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))e.deleteShader(r);else return r}}function fe(e,t,n){let r=e.createProgram();if(r){if(e.attachShader(r,t),e.attachShader(r,n),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))e.deleteProgram(r);else return r}}var pe=class{seed;constructor(e){this.seed=e}next(){return this.seed=(this.seed*9301+49297)%233280,this.seed/233280}nextBetween(e,t){return e+(t-e)*this.next()}},L;function me(){if(!L){L=new Float32Array(72);for(let e=0;e<18;e++){let t=220*Math.PI/180*e,n=Math.cos(t),r=Math.sin(t);L[e*4]=n,L[e*4+1]=r,L[e*4+2]=-r,L[e*4+3]=n}}return L}function R(e,t){if(`coords`in e)return e;let[n,r]=e,[i,a,o]=n.coords,[s,c,l]=r.coords;return f({space:`srgb`,coords:[t.nextBetween(i||0,s||0),t.nextBetween(a||0,c||0),t.nextBetween(o||0,l||0)]})}var z={sparkles:`JxY8hVTW`},he={centerShift:[0,-36]},ge=15,B=D(({color:n=`purple`,centerShift:r=he.centerShift,isDisabled:i,className:a,onRequestAnimation:o})=>{let s=l(),u=l(0),[d,f]=T();if(t(()=>{if(i||d)return;let e=s.current,t=F(e,{color:M[`${n}Gradient`],centerShift:r});if(!t)f();else return e.addEventListener(`webglcontextlost`,f),()=>{e.removeEventListener(`webglcontextlost`,f),t()}},[r,n,i,d]),c(()=>{o&&o(()=>{let e=s.current;if(i||!e)return;let t=Date.now();t-u.current<ge||(u.current=t,F(e,{color:M[`${n}Gradient`],centerShift:r,...ae}))})},[r,n,i,o]),!d)return E(`canvas`,{ref:s,className:e(z.sparkles,a)})}),V={root:`woZWPU7X`,preview:`-moeQylm`,previewHidden:`mGT1XdIL`,canvas:`fDA6MU2y`,ready:`UbJiz6U-`},H=D(({size:t})=>{let n=l(),r=o(k),[i,a]=T(),[s,u]=T(),d=r&&!s;if(c(()=>{if(!d)return;let e=n.current,t,r=!1;return _(async()=>{let{setupDiamond:e}=await import(`./diamond-bJA36Qnm.js`);return{setupDiamond:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12]),import.meta.url).then(({setupDiamond:n})=>{r||(t=n(e,a,u))},u),()=>{r=!0,t?.()}},[d]),!d)return E(re,{tgsUrl:p.BlueDiamond,previewUrl:w.BlueDiamond,size:t,play:r,nonInteractive:!r});let f=Math.round(t*(window.devicePixelRatio||1));return m(`div`,{className:V.root,style:`width: ${t}px; height: ${t}px`,children:[E(`img`,{src:w.BlueDiamond3d,alt:``,draggable:!1,className:e(V.preview,i&&V.previewHidden)}),E(`canvas`,{ref:n,className:e(V.canvas,i&&V.ready),width:f,height:f,style:`width: ${t}px; height: ${t}px`})]})}),U={root:`_6e5GEsvk`,field:`_3PvCqIGs`,glow:`CXKE33sx`,glowDark:`hLaOp2ES`,glowGold:`Bf3rHqdj`,star:`gpujLnnC`,preview:`EXE5rSdh`,previewHidden:`_8cfFbG1N`,canvas:`huVgB2Jn`,canvasReady:`IQ-RYu-p`},W=new URL(`gold-vtfdQP8Z.webp`,import.meta.url).href,_e=new URL(`purpleDark-BxtopZpO.webp`,import.meta.url).href,ve=new URL(`purpleLight-DjBDqWpE.webp`,import.meta.url).href,G=8.5*a,ye=1.5*G,be=560,xe={powerPreference:`low-power`,failIfMajorPerformanceCaveat:!0},Se=({color:n,className:i,onUnavailable:a})=>{let s=l(),c=l(),f=l(),p=l(),h=o(k),g=o(r),v=ee(!0)||g===`dark`,y=d(v),b=u(),[x,S,C]=T();t(()=>{if(!h)return;let e=p.current,t=e.getContext(`webgl`,xe);if(!t){a();return}let r,i=!1;return _(async()=>{let{setupStar3d:e}=await import(`./star3d-DB_vXHUG.js`);return{setupStar3d:e}},__vite__mapDeps([13,1,2,3,4,5]),import.meta.url).then(({setupStar3d:a})=>{i||(r=a({gl:t,canvas:e,fieldCanvas:c.current,hoverElement:s.current,color:n,starSize:G,getIsDark:()=>y.current,onReady:S,onLost:C,onTap:()=>Ce(f.current)}))},a),()=>{i=!0,r?.(),t.getExtension(`WEBGL_lose_context`)?.loseContext(),C()}},[h,n,y,a]);let w=Math.round(ye*b);return m(`div`,{ref:s,className:e(U.root,i),"aria-hidden":`true`,children:[h&&E(`canvas`,{ref:c,className:U.field}),E(`div`,{ref:f,className:e(U.glow,v&&U.glowDark,n===`gold`&&U.glowGold)}),E(`img`,{src:n===`gold`?W:v?_e:ve,alt:``,draggable:!1,className:e(U.star,U.preview,x&&U.previewHidden)}),h&&E(`canvas`,{ref:p,width:w,height:w,className:e(U.star,U.canvas,x&&U.canvasReady)})]})};function Ce(e){e.animate([{opacity:getComputedStyle(e).opacity,easing:`cubic-bezier(0.25, 1, 0.5, 1)`},{opacity:1,offset:.25,easing:`cubic-bezier(0.45, 0, 0.55, 1)`},{opacity:0}],{duration:be})}var we=D(Se),K={root:`QcfrGLdX`,star:`nDPg-zs5`,star_purple:`-f2S1Tk6`,starPurple:`-f2S1Tk6`},q=50;function Te({className:t,color:r,centerShift:i,onMouseMove:a}){let o=S(),s=l(),c=g(e=>{let t=e.currentTarget.getBoundingClientRect(),r=t.left+t.width/2+i[0],o=t.top+t.height/2+i[1],c=e.clientX-r,l=e.clientY-o,u=Math.max(-1,Math.min(1,c/q)),d=Math.max(-1,Math.min(1,l/q)),f=u*40,p=-d*40;n(()=>{s.current.style.transform=`scale(1.1) rotateX(${p}deg) rotateY(${f}deg)`}),a()}),u=g(()=>{n(()=>{s.current.style.transform=``})});return E(`div`,{className:e(K.root,t),onMouseMove:c,onMouseLeave:u,children:E(`div`,{ref:s,className:e(K.star,K[`star_${r}`]),role:`img`,"aria-label":o(`TelegramStars`)})})}var Ee=D(Te),J={root:`cK6KQXnQ`,sticker:`-ZCsZQ8Q`,"star-3d":`wGF6QakR`,star3D:`wGF6QakR`,"ai-egg":`ZP86O9Hy`,aiEgg:`ZP86O9Hy`,title:`xRm-Im3m`,description:`IQdQ9MU9`,particles:`_8ooQ3s8b`,stickerWrapper:`hHs2sTV-`,diamond3d:`tPAJ2-tU`,diamond3D:`tPAJ2-tU`,cocoon:`Rlhm9gZk`},De=new URL(`cocoon-BF0OzgfP.avif`,import.meta.url).href,Y=8*a,Oe=130,X={centerShift:[0,-36]};function ke({model:t,sticker:n,color:r,title:i,description:a,isDisabled:o,className:c,modelClassName:u,titleClassName:d}){let f=l(),p=l(),[h,_]=T(),v=t===`star-3d`&&h?`swaying-star`:t,y=g(()=>{p.current?.()}),b=g(e=>{p.current=e});return m(`div`,{className:e(J.root,J[v],c),children:[v!==`star-3d`&&E(B,{color:r,centerShift:X.centerShift,isDisabled:o,className:J.particles,onRequestAnimation:b}),v===`star-3d`?E(we,{color:r,className:u,onUnavailable:_}):v===`swaying-star`?E(Ee,{className:u,color:r,centerShift:X.centerShift,onMouseMove:y}):v===`ai-egg`?E(`img`,{src:De,alt:``,role:`presentation`,"aria-hidden":`true`,className:e(J.cocoon,u),draggable:!1,onMouseMove:y}):v===`diamond-3d`?E(`div`,{className:e(J.diamond3d,u),onMouseMove:y,children:E(H,{size:Oe})}):v===`sticker`&&n&&E(`div`,{ref:f,className:e(J.stickerWrapper,u),style:`width: ${Y}px; height: ${Y}px`,onMouseMove:y,children:E(s,{containerRef:f,sticker:n,size:Y,shouldPreloadPreview:!0,shouldLoop:!0})}),E(`h2`,{className:e(J.title,d),children:i}),E(`div`,{className:J.description,children:a})]})}var Ae=D(ke),Z={table:`RMEi5Sgb`,cell:`AEl8NMjg`,title:`IypKoG1m`,value:`ZO-KCUSl`,fullWidth:`_1WIqSuNB`,chatItem:`J6it2-iy`,customPeerItem:`hCQ8wSNV`},je=D(({tableData:t,className:n,onChatClick:r})=>{let{openChat:i}=b(),a=g(e=>{r?r(e):i({id:e})});if(!t?.length)return;function o(t){return typeof t==`object`&&`chatId`in t?E(A,{peerId:t.chatId,className:Z.chatItem,forceShowSelf:!0,withEmojiStatus:t.withEmojiStatus,clickArg:t.chatId,onClick:a}):typeof t==`object`&&`customPeer`in t?E(A,{customPeer:t.customPeer,className:e(Z.chatItem,Z.customPeerItem)}):t}return E(`div`,{className:e(Z.table,n),children:t.map(([t,n])=>m(v,{children:[!!t&&E(`div`,{className:e(Z.cell,Z.title),children:t}),E(`div`,{className:e(Z.cell,Z.value,!t&&Z.fullWidth),children:o(n)})]}))})}),Q={root:`FEEwg5rl`,secondary:`_51eeI1vd`,topIcon:`_0fVPMdEi`,premiumGradient:`oEaPoig5`,content:`_7xJ2IMc7`,listItems:`_4Smlf3-h`,listItemTitle:`lPVHA-w3`,separator:`V6iMhrLh`},Me=D(({className:t,isOpen:n,listItemData:r,headerIconName:a,headerIconPremiumGradient:o,header:s,footer:c,buttonText:l,hasBackdrop:u,absoluteCloseButtonColor:d,withSeparator:f,isNativeDialog:p,contentClassName:h,onClose:g,onButtonClick:_})=>m(te,{isOpen:n,className:e(Q.root,t),contentClassName:e(Q.content,h),hasAbsoluteCloseButton:!0,isNativeDialog:p,absoluteCloseButtonColor:d||(u?`translucent-white`:void 0),onClose:g,children:[a&&E(`div`,{className:e(Q.topIcon,o&&Q.premiumGradient),children:E(i,{name:a})}),s,E(`div`,{className:Q.listItems,children:r?.map(([t,n,r])=>m(ne,{isStatic:!0,multiline:!0,icon:t,className:Q.listItem,children:[E(`span`,{className:e(`title`,Q.listItemTitle),children:n}),E(`span`,{className:`subtitle`,children:r})]}))}),f&&E(ie,{className:Q.separator}),c,!!l&&E(y,{onClick:_||g,children:l})]}));function Ne(e,t,n,r,i){if($())return;let a={duration:i,easing:`ease`};e.animate([{height:`${n}px`},{height:`${r}px`}],{...a,pseudoElement:`::before`}),t.animate([{clipPath:`inset(0 0 ${r-n}px)`},{clipPath:`inset(0)`}],a)}function Pe(e,t,n,r,i=`ease`){t===n||$()||e.animate([{height:`${t}px`,overflow:`hidden`},{height:`${n}px`,overflow:`hidden`}],{duration:r,easing:i})}function Fe(e,t,n,r,i=`ease`){$()||e.animate([{transform:`translate(${t}px, ${n}px)`},{transform:`none`}],{duration:r,easing:i,composite:`add`,fill:`backwards`})}function $(){return!h(C())}export{je as a,B as c,Me as i,Ne as n,Ae as o,Fe as r,H as s,Pe as t};
//# sourceMappingURL=layoutChangeAnimation-vMit1Dks.js.map