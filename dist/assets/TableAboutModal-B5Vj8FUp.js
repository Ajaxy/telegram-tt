const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./diamond-B-VMkf-C.js","./index-CK4mLUpe.js","./rolldown-runtime-BLXQ4ufn.js","./index-DyMYWG3P.css","./FullNameTitle-Dvs4vVUj.js","./FullNameTitle-DmS8-xz2.css","./gpu-CZRwC1wf.js","./model-DkwHYXeE.js","./WalletAppIcon-FA-eb_GW.js","./useTimeout-CzTW8oZV.js","./Modal-NJNhPuqu.js","./Modal-zo75AfsV.css","./WalletAppIcon-DFfXB7SE.css"])))=>i.map(i=>d[i]);
import{Du as e,FO as t,HO as n,Ha as r,Ig as i,KO as a,Ni as o,Ou as s,UO as c,Ud as l,WO as u,ZO as d,c as f,eD as p,ek as m,f as h,fk as g,fw as _,ij as v,ik as y,m as b,ma as x,mk as S,na as C,nk as ee,rD as w,s as T,tk as E,zC as D}from"./index-CK4mLUpe.js";import{l as O}from"./FullNameTitle-Dvs4vVUj.js";import{t as k}from"./ListItem-BQOko6Jr.js";import{b as A,v as j}from"./Modal-NJNhPuqu.js";import{T as M}from"./WalletAppIcon-FA-eb_GW.js";var N=d(({ref:e,id:t,className:n,value:i,label:a,error:o,success:s,disabled:l,readOnly:d,placeholder:f,autoComplete:p,inputMode:_,maxLength:b,maxLengthIndicator:x,hasLengthIndicator:C,tabIndex:T,onChange:E,onInput:O,onKeyPress:k,onKeyDown:A,onBlur:j,onPaste:M,noReplaceNewlines:N})=>{let P=y();e&&(P=e);let F=r(),I=o||s||a,L=w(`input-group`,i&&`touched`,o?`error`:s&&`success`,l&&`disabled`,d&&`disabled`,I&&`with-label`,n),R=y(),z=D(e=>{R.current=e.value,S(()=>{e.style.height=`0`,g(()=>{let t=e.scrollHeight;return()=>{e.style.height=`${t}px`}})})});ee(()=>{let e=P.current;e&&e.value!==R.current&&z(e)},[i]);let B=m(e=>{let t=e.currentTarget;if(!N){let e=t.selectionEnd;t.value=t.value.replace(/\n/g,` `),t.selectionEnd=e}z(t),E?.(e)},[N,E]);return u(`div`,{className:L,dir:F.isRtl?`rtl`:void 0,children:[c(`textarea`,{ref:P,className:`form-control`,id:t,dir:`auto`,value:i||``,tabIndex:T,placeholder:f,maxLength:b,autoComplete:p,spellCheck:!v&&void 0,inputMode:_,disabled:l,readOnly:d,onChange:B,onInput:O,onKeyPress:k,onKeyDown:A,onBlur:j,onPaste:M,"aria-label":I}),I&&c(`label`,{htmlFor:t,children:I}),(x||C&&b!==void 0)&&c(`div`,{className:`max-length-indicator`,children:c(h,{text:x||Math.max(0,b-(i||``).length).toString()})})]})}),P=p(`#0098EA`),F={blue:P,blueGradient:[p(`#0158AF`),p(`#67D0FF`)],purple:p(`#966FFE`),purpleGradient:[p(`#6B93FF`),p(`#E46ACE`)],gold:p(`#FFBF0A`),goldGradient:[p(`#FDEB32`),p(`#D75902`)]},I={particleCount:5,distanceLimit:1,fadeInTime:.05,minLifetime:3,maxLifetime:3,maxStartTimeDelay:0,selfDestroyTime:3,minSpawnRadius:5,maxSpawnRadius:50},L={width:350,height:230,particleCount:100,color:P,speed:18,baseSize:6,minSpawnRadius:35,maxSpawnRadius:70,distanceLimit:.7,fadeInTime:.25,fadeOutTime:1,minLifetime:4,maxLifetime:6,maxStartTimeDelay:3,edgeFadeZone:50,centerShift:[0,0],accelerationFactor:3,selfDestroyTime:0},R=.67,z=1.33,B=2.2,V=new Map;function H(e,t){let n=V.get(e);return n||(n=te(e),V.set(e,n)),n.addSystem(t)}function te(e){let t=e.getContext(`webgl`,{alpha:!0,antialias:!1,preserveDrawingBuffer:!1});if(!t)throw Error(`WebGL not supported`);let n=U(t,t.VERTEX_SHADER,ne),r=U(t,t.FRAGMENT_SHADER,re);if(!n||!r)throw Error(`Failed to create shaders`);let i=ie(t,n,r);if(!i)throw Error(`Failed to create shader program`);let o=window.devicePixelRatio||1,s=new Map,c={attributes:{startPosition:t.getAttribLocation(i,`a_startPosition`),velocity:t.getAttribLocation(i,`a_velocity`),startTime:t.getAttribLocation(i,`a_startTime`),lifetime:t.getAttribLocation(i,`a_lifetime`),size:t.getAttribLocation(i,`a_size`),baseOpacity:t.getAttribLocation(i,`a_baseOpacity`),color:t.getAttribLocation(i,`a_color`)},uniforms:{resolution:t.getUniformLocation(i,`u_resolution`),time:t.getUniformLocation(i,`u_time`),canvasWidth:t.getUniformLocation(i,`u_canvasWidth`),canvasHeight:t.getUniformLocation(i,`u_canvasHeight`),accelerationFactor:t.getUniformLocation(i,`u_accelerationFactor`),fadeInTime:t.getUniformLocation(i,`u_fadeInTime`),fadeOutTime:t.getUniformLocation(i,`u_fadeOutTime`),edgeFadeZone:t.getUniformLocation(i,`u_edgeFadeZone`),rotationMatrices:t.getUniformLocation(i,`u_rotationMatrices`),spawnCenter:t.getUniformLocation(i,`u_spawnCenter`)}},l,u;function d(e){let n=new ae(e.seed),{config:r}=e,i=new Float32Array(r.particleCount*2),a=new Float32Array(r.particleCount*2),s=new Float32Array(r.particleCount),c=new Float32Array(r.particleCount),l=new Float32Array(r.particleCount),u=new Float32Array(r.particleCount),d=new Float32Array(r.particleCount*3);for(let t=0;t<r.particleCount;t++){let f=n.next()*Math.PI*2,p=n.nextBetween(r.minSpawnRadius,r.maxSpawnRadius),m=Math.cos(f),h=Math.sin(f),g=e.centerX+m*p,_=e.centerY+h*p;i[t*2]=g*o,i[t*2+1]=_*o,c[t]=n.nextBetween(r.minLifetime,r.maxLifetime),s[t]=n.next()*r.maxStartTimeDelay;let v=n.nextBetween(e.avgDistance*r.distanceLimit*.5,e.avgDistance*r.distanceLimit)/c[t]*o;a[t*2]=m*v,a[t*2+1]=h*v;let y=n.next();y<.3?l[t]=r.baseSize*R*o:y<.7?l[t]=r.baseSize*z*o:l[t]=r.baseSize*B*o,u[t]=n.nextBetween(.3,.8);let[b,x,S]=se(r.color,n).coords;d[t*3]=b||0,d[t*3+1]=x||0,d[t*3+2]=S||0}t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startPosition),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.velocity),t.bufferData(t.ARRAY_BUFFER,a,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startTime),t.bufferData(t.ARRAY_BUFFER,s,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.lifetime),t.bufferData(t.ARRAY_BUFFER,c,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.size),t.bufferData(t.ARRAY_BUFFER,l,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.baseOpacity),t.bufferData(t.ARRAY_BUFFER,u,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.color),t.bufferData(t.ARRAY_BUFFER,d,t.STATIC_DRAW)}function f(){let n=0,r=0;s.forEach(e=>{n=Math.max(n,e.config.width),r=Math.max(r,e.config.height)}),s.size===0&&(n=L.width,r=L.height),(e.width!==n*o||e.height!==r*o)&&(e.width=n*o,e.height=r*o,e.style.width=n+`px`,e.style.height=r+`px`),t.viewport(0,0,e.width,e.height)}function p(){t.useProgram(i),t.uniform2f(c.uniforms.resolution,e.width,e.height),t.uniformMatrix2fv(c.uniforms.rotationMatrices,!1,oe()),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.clearColor(0,0,0,0)}function m(e){l&&=(t.clear(t.COLOR_BUFFER_BIT),s.forEach(n=>{let r=(e-n.startTime)/1e3;t.uniform1f(c.uniforms.time,r),t.uniform1f(c.uniforms.canvasWidth,n.config.width*o),t.uniform1f(c.uniforms.canvasHeight,n.config.height*o),t.uniform1f(c.uniforms.accelerationFactor,n.config.accelerationFactor),t.uniform1f(c.uniforms.fadeInTime,n.config.fadeInTime),t.uniform1f(c.uniforms.fadeOutTime,n.config.fadeOutTime),t.uniform1f(c.uniforms.edgeFadeZone,n.config.edgeFadeZone*o),t.uniform2f(c.uniforms.spawnCenter,n.centerX*o,n.centerY*o),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startPosition),t.enableVertexAttribArray(c.attributes.startPosition),t.vertexAttribPointer(c.attributes.startPosition,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.velocity),t.enableVertexAttribArray(c.attributes.velocity),t.vertexAttribPointer(c.attributes.velocity,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startTime),t.enableVertexAttribArray(c.attributes.startTime),t.vertexAttribPointer(c.attributes.startTime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.lifetime),t.enableVertexAttribArray(c.attributes.lifetime),t.vertexAttribPointer(c.attributes.lifetime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.size),t.enableVertexAttribArray(c.attributes.size),t.vertexAttribPointer(c.attributes.size,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.baseOpacity),t.enableVertexAttribArray(c.attributes.baseOpacity),t.vertexAttribPointer(c.attributes.baseOpacity,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.color),t.enableVertexAttribArray(c.attributes.color),t.vertexAttribPointer(c.attributes.color,3,t.FLOAT,!1,0,0),t.drawArrays(t.POINTS,0,n.config.particleCount)}),requestAnimationFrame(m))}function h(e){let n=a(),r={...L,...e},i={id:n,config:r,buffers:{startPosition:t.createBuffer(),velocity:t.createBuffer(),startTime:t.createBuffer(),lifetime:t.createBuffer(),size:t.createBuffer(),baseOpacity:t.createBuffer(),color:t.createBuffer()},startTime:performance.now(),seed:Math.floor(Math.random()*1e6),centerX:r.width/2+r.centerShift[0],centerY:r.height/2+r.centerShift[1],avgDistance:(r.width/2+r.height/2)/2};return s.set(n,i),d(i),f(),r.selfDestroyTime&&(i.selfDestroyTimeout=window.setTimeout(()=>{g(n)},r.selfDestroyTime*1e3)),s.size===1&&(p(),u=x.subscribe(()=>{let e=!x();e&&!l?l=requestAnimationFrame(m):!e&&l&&(cancelAnimationFrame(l),l=void 0)}),l=requestAnimationFrame(m)),()=>g(n)}function g(e){let n=s.get(e);n&&(n.selfDestroyTimeout&&clearTimeout(n.selfDestroyTimeout),Object.values(n.buffers).forEach(e=>{e&&t.deleteBuffer(e)}),s.delete(e),s.size===0&&_())}function _(){l!==void 0&&(cancelAnimationFrame(l),l=void 0),u?.(),s.clear(),t.deleteProgram(i),t.deleteShader(n),t.deleteShader(r),V.delete(e)}return{addSystem:h}}var ne=`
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
`,re=`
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
`;function U(e,t,n){let r=e.createShader(t);if(r){if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))e.deleteShader(r);else return r}}function ie(e,t,n){let r=e.createProgram();if(r){if(e.attachShader(r,t),e.attachShader(r,n),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))e.deleteProgram(r);else return r}}var ae=class{seed;constructor(e){this.seed=e}next(){return this.seed=(this.seed*9301+49297)%233280,this.seed/233280}nextBetween(e,t){return e+(t-e)*this.next()}},W;function oe(){if(!W){W=new Float32Array(72);for(let e=0;e<18;e++){let t=220*Math.PI/180*e,n=Math.cos(t),r=Math.sin(t);W[e*4]=n,W[e*4+1]=r,W[e*4+2]=-r,W[e*4+3]=n}}return W}function se(e,t){if(`coords`in e)return e;let[n,r]=e,[i,a,o]=n.coords,[s,c,l]=r.coords;return p({space:`srgb`,coords:[t.nextBetween(i||0,s||0),t.nextBetween(a||0,c||0),t.nextBetween(o||0,l||0)]})}var ce={sparkles:`JxY8hVTW`},le={centerShift:[0,-36]},ue=15,G=d(({color:e=`purple`,centerShift:t=le.centerShift,isDisabled:n,className:r,onRequestAnimation:i})=>{let a=y(),o=y(0);return ee(()=>{if(!n)return H(a.current,{color:F[`${e}Gradient`],centerShift:t})},[t,e,n]),E(()=>{i&&i(()=>{if(n)return;let r=Date.now();r-o.current<ue||(o.current=r,H(a.current,{color:F[`${e}Gradient`],centerShift:t,...I}))})},[t,e,n,i]),c(`canvas`,{ref:a,className:w(ce.sparkles,r)})}),K={root:`woZWPU7X`,preview:`-moeQylm`,previewHidden:`mGT1XdIL`,canvas:`fDA6MU2y`,ready:`UbJiz6U-`},q=d(({size:e})=>{let t=y(),n=s(l),[r,i]=C(),[a,o]=C(),d=n&&!a;if(E(()=>{if(!d)return;let e=t.current,n,r=!1;return _(async()=>{let{setupDiamond:e}=await import(`./diamond-B-VMkf-C.js`);return{setupDiamond:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12]),import.meta.url).then(({setupDiamond:t})=>{r||(n=t(e,i,o))},o),()=>{r=!0,n?.()}},[d]),!d)return c(A,{tgsUrl:f.BlueDiamond,previewUrl:T.BlueDiamond,size:e,play:n,nonInteractive:!n});let p=Math.round(e*(window.devicePixelRatio||1));return u(`div`,{className:K.root,style:`width: ${e}px; height: ${e}px`,children:[c(`img`,{src:T.BlueDiamond3d,alt:``,draggable:!1,className:w(K.preview,r&&K.previewHidden)}),c(`canvas`,{ref:t,className:w(K.canvas,r&&K.ready),width:p,height:p,style:`width: ${e}px; height: ${e}px`})]})}),J={root:`QcfrGLdX`,star:`nDPg-zs5`,star_purple:`-f2S1Tk6`,starPurple:`-f2S1Tk6`},Y=50;function de({className:e,color:t,centerShift:n,onMouseMove:i}){let a=r(),o=y(),s=D(e=>{let t=e.currentTarget.getBoundingClientRect(),r=t.left+t.width/2+n[0],a=t.top+t.height/2+n[1],s=e.clientX-r,c=e.clientY-a,l=Math.max(-1,Math.min(1,s/Y)),u=Math.max(-1,Math.min(1,c/Y)),d=l*40,f=-u*40;S(()=>{o.current.style.transform=`scale(1.1) rotateX(${f}deg) rotateY(${d}deg)`}),i()}),l=D(()=>{S(()=>{o.current.style.transform=``})});return c(`div`,{className:w(J.root,e),onMouseMove:s,onMouseLeave:l,children:c(`div`,{ref:o,className:w(J.star,J[`star_${t}`]),role:`img`,"aria-label":a(`TelegramStars`)})})}var fe=d(de),X={root:`cK6KQXnQ`,"ai-egg":`ZP86O9Hy`,aiEgg:`ZP86O9Hy`,title:`xRm-Im3m`,description:`IQdQ9MU9`,particles:`_8ooQ3s8b`,stickerWrapper:`hHs2sTV-`,diamond3d:`tPAJ2-tU`,diamond3D:`tPAJ2-tU`,cocoon:`Rlhm9gZk`},pe=new URL(`cocoon-BF0OzgfP.avif`,import.meta.url).href,Z=8*i,me=130,he={centerShift:[0,-36]};function ge({model:e,sticker:t,color:n,title:r,description:i,isDisabled:a,className:s,modelClassName:l,titleClassName:d}){let f=y(),p=y(),m=D(()=>{p.current?.()}),h=D(e=>{p.current=e});return u(`div`,{className:w(X.root,X[e],s),children:[c(G,{color:n,centerShift:he.centerShift,isDisabled:a,className:X.particles,onRequestAnimation:h}),e===`swaying-star`?c(fe,{className:l,color:n,centerShift:he.centerShift,onMouseMove:m}):e===`ai-egg`?c(`img`,{src:pe,alt:``,role:`presentation`,"aria-hidden":`true`,className:w(X.cocoon,l),draggable:!1,onMouseMove:m}):e===`diamond-3d`?c(`div`,{className:w(X.diamond3d,l),onMouseMove:m,children:c(q,{size:me})}):e===`sticker`&&t&&c(`div`,{ref:f,className:w(X.stickerWrapper,l),style:`width: ${Z}px; height: ${Z}px`,onMouseMove:m,children:c(o,{containerRef:f,sticker:t,size:Z,shouldPreloadPreview:!0,shouldLoop:!0})}),c(`h2`,{className:w(X.title,d),children:r}),c(`div`,{className:X.description,children:i})]})}var _e=d(ge),Q={table:`RMEi5Sgb`,cell:`AEl8NMjg`,title:`IypKoG1m`,value:`ZO-KCUSl`,fullWidth:`_1WIqSuNB`,chatItem:`J6it2-iy`,customPeerItem:`hCQ8wSNV`},ve=d(({tableData:e,className:r,onChatClick:i})=>{let{openChat:a}=t(),o=D(e=>{i?i(e):a({id:e})});if(!e?.length)return;function s(e){return typeof e==`object`&&`chatId`in e?c(j,{peerId:e.chatId,className:Q.chatItem,forceShowSelf:!0,withEmojiStatus:e.withEmojiStatus,clickArg:e.chatId,onClick:o}):typeof e==`object`&&`customPeer`in e?c(j,{customPeer:e.customPeer,className:w(Q.chatItem,Q.customPeerItem)}):e}return c(`div`,{className:w(Q.table,r),children:e.map(([e,t])=>u(n,{children:[!!e&&c(`div`,{className:w(Q.cell,Q.title),children:e}),c(`div`,{className:w(Q.cell,Q.value,!e&&Q.fullWidth),children:s(t)})]}))})}),$={root:`FEEwg5rl`,secondary:`_51eeI1vd`,topIcon:`_0fVPMdEi`,premiumGradient:`oEaPoig5`,content:`_7xJ2IMc7`,listItems:`_4Smlf3-h`,listItemTitle:`lPVHA-w3`,separator:`V6iMhrLh`},ye=d(({className:t,isOpen:n,listItemData:r,headerIconName:i,headerIconPremiumGradient:a,header:o,footer:s,buttonText:l,hasBackdrop:d,absoluteCloseButtonColor:f,withSeparator:p,isNativeDialog:m,contentClassName:h,onClose:g,onButtonClick:_})=>u(O,{isOpen:n,className:w($.root,t),contentClassName:w($.content,h),hasAbsoluteCloseButton:!0,isNativeDialog:m,absoluteCloseButtonColor:f||(d?`translucent-white`:void 0),onClose:g,children:[i&&c(`div`,{className:w($.topIcon,a&&$.premiumGradient),children:c(e,{name:i})}),o,c(`div`,{className:$.listItems,children:r?.map(([e,t,n])=>u(k,{isStatic:!0,multiline:!0,icon:e,className:$.listItem,children:[c(`span`,{className:w(`title`,$.listItemTitle),children:t}),c(`span`,{className:`subtitle`,children:n})]}))}),p&&c(M,{className:$.separator}),s,!!l&&c(b,{onClick:_||g,children:l})]}));export{G as a,q as i,ve as n,N as o,_e as r,ye as t};
//# sourceMappingURL=TableAboutModal-B5Vj8FUp.js.map