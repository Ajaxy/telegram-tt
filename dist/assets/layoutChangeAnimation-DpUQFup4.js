const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./diamond-Dd3BKKhl.js","./index-ChKtXge7.js","./rolldown-runtime-BLXQ4ufn.js","./index-Dvpkw9YL.css","./FullNameTitle-C1MFg_Fa.js","./FullNameTitle-DmS8-xz2.css","./gpu-B81OIA93.js","./model-CL73neir.js","./WalletAppIcon-CO3xXomH.js","./useTimeout-BmYAUcrH.js","./Modal-Bcuju74b.js","./Modal-Br4d8sYx.css","./WalletAppIcon-DFfXB7SE.css"])))=>i.map(i=>d[i]);
import{$O as e,Ag as t,Dw as n,Mu as r,Nu as i,QO as a,Ri as o,ak as s,c,ew as l,gD as u,hd as d,jk as f,lk as p,m,mk as h,ok as g,qa as _,s as v,sa as y,sk as b,vk as x,xk as S,yD as C,ya as w,yk as ee,zd as T}from"./index-ChKtXge7.js";import{l as E}from"./FullNameTitle-C1MFg_Fa.js";import{t as te}from"./ListItem-D4oUO5s2.js";import{b as ne,v as D}from"./Modal-Bcuju74b.js";import{T as re}from"./WalletAppIcon-CO3xXomH.js";var O=u(`#0098EA`),k={blue:O,blueGradient:[u(`#0158AF`),u(`#67D0FF`)],purple:u(`#966FFE`),purpleGradient:[u(`#6B93FF`),u(`#E46ACE`)],gold:u(`#FFBF0A`),goldGradient:[u(`#FDEB32`),u(`#D75902`)]},ie={particleCount:5,distanceLimit:1,fadeInTime:.05,minLifetime:3,maxLifetime:3,maxStartTimeDelay:0,selfDestroyTime:3,minSpawnRadius:5,maxSpawnRadius:50},A={width:350,height:230,particleCount:100,color:O,speed:18,baseSize:6,minSpawnRadius:35,maxSpawnRadius:70,distanceLimit:.7,fadeInTime:.25,fadeOutTime:1,minLifetime:4,maxLifetime:6,maxStartTimeDelay:3,edgeFadeZone:50,centerShift:[0,0],accelerationFactor:3,selfDestroyTime:0},ae=.67,oe=1.33,se=2.2,j=new Map;function M(e,t){let n=j.get(e);return n||(n=ce(e),j.set(e,n)),n.addSystem(t)}function ce(e){let t=e.getContext(`webgl`,{alpha:!0,antialias:!1,preserveDrawingBuffer:!1});if(!t)throw Error(`WebGL not supported`);let n=N(t,t.VERTEX_SHADER,le),r=N(t,t.FRAGMENT_SHADER,ue);if(!n||!r)throw Error(`Failed to create shaders`);let i=P(t,n,r);if(!i)throw Error(`Failed to create shader program`);let a=window.devicePixelRatio||1,o=new Map,s={attributes:{startPosition:t.getAttribLocation(i,`a_startPosition`),velocity:t.getAttribLocation(i,`a_velocity`),startTime:t.getAttribLocation(i,`a_startTime`),lifetime:t.getAttribLocation(i,`a_lifetime`),size:t.getAttribLocation(i,`a_size`),baseOpacity:t.getAttribLocation(i,`a_baseOpacity`),color:t.getAttribLocation(i,`a_color`)},uniforms:{resolution:t.getUniformLocation(i,`u_resolution`),time:t.getUniformLocation(i,`u_time`),canvasWidth:t.getUniformLocation(i,`u_canvasWidth`),canvasHeight:t.getUniformLocation(i,`u_canvasHeight`),accelerationFactor:t.getUniformLocation(i,`u_accelerationFactor`),fadeInTime:t.getUniformLocation(i,`u_fadeInTime`),fadeOutTime:t.getUniformLocation(i,`u_fadeOutTime`),edgeFadeZone:t.getUniformLocation(i,`u_edgeFadeZone`),rotationMatrices:t.getUniformLocation(i,`u_rotationMatrices`),spawnCenter:t.getUniformLocation(i,`u_spawnCenter`)}},c,l;function u(e){let n=new F(e.seed),{config:r}=e,i=new Float32Array(r.particleCount*2),o=new Float32Array(r.particleCount*2),s=new Float32Array(r.particleCount),c=new Float32Array(r.particleCount),l=new Float32Array(r.particleCount),u=new Float32Array(r.particleCount),d=new Float32Array(r.particleCount*3);for(let t=0;t<r.particleCount;t++){let f=n.next()*Math.PI*2,p=n.nextBetween(r.minSpawnRadius,r.maxSpawnRadius),m=Math.cos(f),h=Math.sin(f),g=e.centerX+m*p,_=e.centerY+h*p;i[t*2]=g*a,i[t*2+1]=_*a,c[t]=n.nextBetween(r.minLifetime,r.maxLifetime),s[t]=n.next()*r.maxStartTimeDelay;let v=n.nextBetween(e.avgDistance*r.distanceLimit*.5,e.avgDistance*r.distanceLimit)/c[t]*a;o[t*2]=m*v,o[t*2+1]=h*v;let y=n.next();y<.3?l[t]=r.baseSize*ae*a:y<.7?l[t]=r.baseSize*oe*a:l[t]=r.baseSize*se*a,u[t]=n.nextBetween(.3,.8);let[b,x,S]=R(r.color,n).coords;d[t*3]=b||0,d[t*3+1]=x||0,d[t*3+2]=S||0}t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startPosition),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.velocity),t.bufferData(t.ARRAY_BUFFER,o,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startTime),t.bufferData(t.ARRAY_BUFFER,s,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.lifetime),t.bufferData(t.ARRAY_BUFFER,c,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.size),t.bufferData(t.ARRAY_BUFFER,l,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.baseOpacity),t.bufferData(t.ARRAY_BUFFER,u,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.color),t.bufferData(t.ARRAY_BUFFER,d,t.STATIC_DRAW)}function d(){let n=0,r=0;o.forEach(e=>{n=Math.max(n,e.config.width),r=Math.max(r,e.config.height)}),o.size===0&&(n=A.width,r=A.height),(e.width!==n*a||e.height!==r*a)&&(e.width=n*a,e.height=r*a,e.style.width=n+`px`,e.style.height=r+`px`),t.viewport(0,0,e.width,e.height)}function f(){t.useProgram(i),t.uniform2f(s.uniforms.resolution,e.width,e.height),t.uniformMatrix2fv(s.uniforms.rotationMatrices,!1,L()),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.clearColor(0,0,0,0)}function m(e){c&&=(t.clear(t.COLOR_BUFFER_BIT),o.forEach(n=>{let r=(e-n.startTime)/1e3;t.uniform1f(s.uniforms.time,r),t.uniform1f(s.uniforms.canvasWidth,n.config.width*a),t.uniform1f(s.uniforms.canvasHeight,n.config.height*a),t.uniform1f(s.uniforms.accelerationFactor,n.config.accelerationFactor),t.uniform1f(s.uniforms.fadeInTime,n.config.fadeInTime),t.uniform1f(s.uniforms.fadeOutTime,n.config.fadeOutTime),t.uniform1f(s.uniforms.edgeFadeZone,n.config.edgeFadeZone*a),t.uniform2f(s.uniforms.spawnCenter,n.centerX*a,n.centerY*a),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startPosition),t.enableVertexAttribArray(s.attributes.startPosition),t.vertexAttribPointer(s.attributes.startPosition,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.velocity),t.enableVertexAttribArray(s.attributes.velocity),t.vertexAttribPointer(s.attributes.velocity,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startTime),t.enableVertexAttribArray(s.attributes.startTime),t.vertexAttribPointer(s.attributes.startTime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.lifetime),t.enableVertexAttribArray(s.attributes.lifetime),t.vertexAttribPointer(s.attributes.lifetime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.size),t.enableVertexAttribArray(s.attributes.size),t.vertexAttribPointer(s.attributes.size,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.baseOpacity),t.enableVertexAttribArray(s.attributes.baseOpacity),t.vertexAttribPointer(s.attributes.baseOpacity,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.color),t.enableVertexAttribArray(s.attributes.color),t.vertexAttribPointer(s.attributes.color,3,t.FLOAT,!1,0,0),t.drawArrays(t.POINTS,0,n.config.particleCount)}),requestAnimationFrame(m))}function h(e){let n=p(),r={...A,...e},i={id:n,config:r,buffers:{startPosition:t.createBuffer(),velocity:t.createBuffer(),startTime:t.createBuffer(),lifetime:t.createBuffer(),size:t.createBuffer(),baseOpacity:t.createBuffer(),color:t.createBuffer()},startTime:performance.now(),seed:Math.floor(Math.random()*1e6),centerX:r.width/2+r.centerShift[0],centerY:r.height/2+r.centerShift[1],avgDistance:(r.width/2+r.height/2)/2};return o.set(n,i),u(i),d(),r.selfDestroyTime&&(i.selfDestroyTimeout=window.setTimeout(()=>{g(n)},r.selfDestroyTime*1e3)),o.size===1&&(f(),l=w.subscribe(()=>{let e=!w();e&&!c?c=requestAnimationFrame(m):!e&&c&&(cancelAnimationFrame(c),c=void 0)}),c=requestAnimationFrame(m)),()=>g(n)}function g(e){let n=o.get(e);n&&(n.selfDestroyTimeout&&clearTimeout(n.selfDestroyTimeout),Object.values(n.buffers).forEach(e=>{e&&t.deleteBuffer(e)}),o.delete(e),o.size===0&&_())}function _(){c!==void 0&&(cancelAnimationFrame(c),c=void 0),l?.(),o.clear(),t.deleteProgram(i),t.deleteShader(n),t.deleteShader(r),j.delete(e)}return{addSystem:h}}var le=`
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
`,ue=`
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
`;function N(e,t,n){let r=e.createShader(t);if(r){if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))e.deleteShader(r);else return r}}function P(e,t,n){let r=e.createProgram();if(r){if(e.attachShader(r,t),e.attachShader(r,n),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))e.deleteProgram(r);else return r}}var F=class{seed;constructor(e){this.seed=e}next(){return this.seed=(this.seed*9301+49297)%233280,this.seed/233280}nextBetween(e,t){return e+(t-e)*this.next()}},I;function L(){if(!I){I=new Float32Array(72);for(let e=0;e<18;e++){let t=220*Math.PI/180*e,n=Math.cos(t),r=Math.sin(t);I[e*4]=n,I[e*4+1]=r,I[e*4+2]=-r,I[e*4+3]=n}}return I}function R(e,t){if(`coords`in e)return e;let[n,r]=e,[i,a,o]=n.coords,[s,c,l]=r.coords;return u({space:`srgb`,coords:[t.nextBetween(i||0,s||0),t.nextBetween(a||0,c||0),t.nextBetween(o||0,l||0)]})}var z={sparkles:`JxY8hVTW`},B={centerShift:[0,-36]},V=15,H=h(({color:e=`purple`,centerShift:t=B.centerShift,isDisabled:n,className:r,onRequestAnimation:i})=>{let a=S(),o=S(0);return ee(()=>{if(!n)return M(a.current,{color:k[`${e}Gradient`],centerShift:t})},[t,e,n]),x(()=>{i&&i(()=>{if(n)return;let r=Date.now();r-o.current<V||(o.current=r,M(a.current,{color:k[`${e}Gradient`],centerShift:t,...ie}))})},[t,e,n,i]),g(`canvas`,{ref:a,className:C(z.sparkles,r)})}),U={root:`woZWPU7X`,preview:`-moeQylm`,previewHidden:`mGT1XdIL`,canvas:`fDA6MU2y`,ready:`UbJiz6U-`},W=h(({size:e})=>{let t=S(),r=i(T),[a,o]=y(),[s,l]=y(),u=r&&!s;if(x(()=>{if(!u)return;let e=t.current,r,i=!1;return n(async()=>{let{setupDiamond:e}=await import(`./diamond-Dd3BKKhl.js`);return{setupDiamond:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12]),import.meta.url).then(({setupDiamond:t})=>{i||(r=t(e,o,l))},l),()=>{i=!0,r?.()}},[u]),!u)return g(ne,{tgsUrl:c.BlueDiamond,previewUrl:v.BlueDiamond,size:e,play:r,nonInteractive:!r});let d=Math.round(e*(window.devicePixelRatio||1));return b(`div`,{className:U.root,style:`width: ${e}px; height: ${e}px`,children:[g(`img`,{src:v.BlueDiamond3d,alt:``,draggable:!1,className:C(U.preview,a&&U.previewHidden)}),g(`canvas`,{ref:t,className:C(U.canvas,a&&U.ready),width:d,height:d,style:`width: ${e}px; height: ${e}px`})]})}),G={root:`QcfrGLdX`,star:`nDPg-zs5`,star_purple:`-f2S1Tk6`,starPurple:`-f2S1Tk6`},K=50;function de({className:e,color:t,centerShift:n,onMouseMove:r}){let i=_(),a=S(),o=l(e=>{let t=e.currentTarget.getBoundingClientRect(),i=t.left+t.width/2+n[0],o=t.top+t.height/2+n[1],s=e.clientX-i,c=e.clientY-o,l=Math.max(-1,Math.min(1,s/K)),u=Math.max(-1,Math.min(1,c/K)),d=l*40,p=-u*40;f(()=>{a.current.style.transform=`scale(1.1) rotateX(${p}deg) rotateY(${d}deg)`}),r()}),s=l(()=>{f(()=>{a.current.style.transform=``})});return g(`div`,{className:C(G.root,e),onMouseMove:o,onMouseLeave:s,children:g(`div`,{ref:a,className:C(G.star,G[`star_${t}`]),role:`img`,"aria-label":i(`TelegramStars`)})})}var fe=h(de),q={root:`cK6KQXnQ`,"ai-egg":`ZP86O9Hy`,aiEgg:`ZP86O9Hy`,title:`xRm-Im3m`,description:`IQdQ9MU9`,particles:`_8ooQ3s8b`,stickerWrapper:`hHs2sTV-`,diamond3d:`tPAJ2-tU`,diamond3D:`tPAJ2-tU`,cocoon:`Rlhm9gZk`},pe=new URL(`cocoon-BF0OzgfP.avif`,import.meta.url).href,J=8*t,me=130,Y={centerShift:[0,-36]};function he({model:e,sticker:t,color:n,title:r,description:i,isDisabled:a,className:s,modelClassName:c,titleClassName:u}){let d=S(),f=S(),p=l(()=>{f.current?.()}),m=l(e=>{f.current=e});return b(`div`,{className:C(q.root,q[e],s),children:[g(H,{color:n,centerShift:Y.centerShift,isDisabled:a,className:q.particles,onRequestAnimation:m}),e===`swaying-star`?g(fe,{className:c,color:n,centerShift:Y.centerShift,onMouseMove:p}):e===`ai-egg`?g(`img`,{src:pe,alt:``,role:`presentation`,"aria-hidden":`true`,className:C(q.cocoon,c),draggable:!1,onMouseMove:p}):e===`diamond-3d`?g(`div`,{className:C(q.diamond3d,c),onMouseMove:p,children:g(W,{size:me})}):e===`sticker`&&t&&g(`div`,{ref:d,className:C(q.stickerWrapper,c),style:`width: ${J}px; height: ${J}px`,onMouseMove:p,children:g(o,{containerRef:d,sticker:t,size:J,shouldPreloadPreview:!0,shouldLoop:!0})}),g(`h2`,{className:C(q.title,u),children:r}),g(`div`,{className:q.description,children:i})]})}var ge=h(he),X={table:`RMEi5Sgb`,cell:`AEl8NMjg`,title:`IypKoG1m`,value:`ZO-KCUSl`,fullWidth:`_1WIqSuNB`,chatItem:`J6it2-iy`,customPeerItem:`hCQ8wSNV`},_e=h(({tableData:e,className:t,onChatClick:n})=>{let{openChat:r}=a(),i=l(e=>{n?n(e):r({id:e})});if(!e?.length)return;function o(e){return typeof e==`object`&&`chatId`in e?g(D,{peerId:e.chatId,className:X.chatItem,forceShowSelf:!0,withEmojiStatus:e.withEmojiStatus,clickArg:e.chatId,onClick:i}):typeof e==`object`&&`customPeer`in e?g(D,{customPeer:e.customPeer,className:C(X.chatItem,X.customPeerItem)}):e}return g(`div`,{className:C(X.table,t),children:e.map(([e,t])=>b(s,{children:[!!e&&g(`div`,{className:C(X.cell,X.title),children:e}),g(`div`,{className:C(X.cell,X.value,!e&&X.fullWidth),children:o(t)})]}))})}),Z={root:`FEEwg5rl`,secondary:`_51eeI1vd`,topIcon:`_0fVPMdEi`,premiumGradient:`oEaPoig5`,content:`_7xJ2IMc7`,listItems:`_4Smlf3-h`,listItemTitle:`lPVHA-w3`,separator:`V6iMhrLh`},Q=h(({className:e,isOpen:t,listItemData:n,headerIconName:i,headerIconPremiumGradient:a,header:o,footer:s,buttonText:c,hasBackdrop:l,absoluteCloseButtonColor:u,withSeparator:d,isNativeDialog:f,contentClassName:p,onClose:h,onButtonClick:_})=>b(E,{isOpen:t,className:C(Z.root,e),contentClassName:C(Z.content,p),hasAbsoluteCloseButton:!0,isNativeDialog:f,absoluteCloseButtonColor:u||(l?`translucent-white`:void 0),onClose:h,children:[i&&g(`div`,{className:C(Z.topIcon,a&&Z.premiumGradient),children:g(r,{name:i})}),o,g(`div`,{className:Z.listItems,children:n?.map(([e,t,n])=>b(te,{isStatic:!0,multiline:!0,icon:e,className:Z.listItem,children:[g(`span`,{className:C(`title`,Z.listItemTitle),children:t}),g(`span`,{className:`subtitle`,children:n})]}))}),d&&g(re,{className:Z.separator}),s,!!c&&g(m,{onClick:_||h,children:c})]}));function ve(e,t,n,r,i){if($())return;let a={duration:i,easing:`ease`};e.animate([{height:`${n}px`},{height:`${r}px`}],{...a,pseudoElement:`::before`}),t.animate([{clipPath:`inset(0 0 ${r-n}px)`},{clipPath:`inset(0)`}],a)}function ye(e,t,n,r,i=`ease`){t===n||$()||e.animate([{height:`${t}px`,overflow:`hidden`},{height:`${n}px`,overflow:`hidden`}],{duration:r,easing:i})}function be(e,t,n,r,i=`ease`){$()||e.animate([{transform:`translate(${t}px, ${n}px)`},{transform:`none`}],{duration:r,easing:i,composite:`add`,fill:`backwards`})}function $(){return!d(e())}export{_e as a,H as c,Q as i,ve as n,ge as o,be as r,W as s,ye as t};
//# sourceMappingURL=layoutChangeAnimation-DpUQFup4.js.map