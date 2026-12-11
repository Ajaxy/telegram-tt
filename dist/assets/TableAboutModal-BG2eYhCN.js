const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./diamond-BpXCvwjS.js","./index-CIsmt3QM.js","./rolldown-runtime-BLXQ4ufn.js","./index-DFlvvryr.css","./FullNameTitle-EI9cTS7f.js","./FullNameTitle-DmS8-xz2.css","./gpu-C71eb-gL.js","./model-BqmsWJcI.js","./WalletAppIcon-_93ovQCP.js","./useTimeout-3-3juXm1.js","./Modal-DXcmvOxx.js","./Modal-Com1ybXA.css","./WalletAppIcon-DFfXB7SE.css"])))=>i.map(i=>d[i]);
import{AE as e,Bi as t,DE as n,DO as r,Gl as i,Jp as a,Nf as o,OO as s,Pf as c,Ta as l,VO as u,Zi as d,_O as f,_i as p,c as m,cO as h,f as g,gC as _,gO as v,hO as y,jA as b,jO as x,kO as S,m as C,pC as w,s as T,wO as E,yO as D,zO as ee}from"./index-CIsmt3QM.js";import{l as te}from"./FullNameTitle-EI9cTS7f.js";import{t as O}from"./ListItem-Dg3cNRZB.js";import{b as k,v as A}from"./Modal-DXcmvOxx.js";import{w as j}from"./WalletAppIcon-_93ovQCP.js";var M=E(({ref:t,id:n,className:i,value:a,label:o,error:s,success:c,disabled:d,readOnly:p,placeholder:m,autoComplete:h,inputMode:y,maxLength:C,maxLengthIndicator:w,hasLengthIndicator:T,tabIndex:E,onChange:D,onInput:te,onKeyPress:O,onKeyDown:k,onBlur:A,onPaste:j,noReplaceNewlines:M})=>{let N=x();t&&(N=t);let P=l(),F=s||c||o,I=e(`input-group`,a&&`touched`,s?`error`:c&&`success`,d&&`disabled`,p&&`disabled`,F&&`with-label`,i),L=x(),R=_(e=>{L.current=e.value,u(()=>{e.style.height=`0`,ee(()=>{let t=e.scrollHeight;return()=>{e.style.height=`${t}px`}})})});S(()=>{let e=N.current;e&&e.value!==L.current&&R(e)},[a]);let z=r(e=>{let t=e.currentTarget;if(!M){let e=t.selectionEnd;t.value=t.value.replace(/\n/g,` `),t.selectionEnd=e}R(t),D?.(e)},[M,D]);return f(`div`,{className:I,dir:P.isRtl?`rtl`:void 0,children:[v(`textarea`,{ref:N,className:`form-control`,id:n,dir:`auto`,value:a||``,tabIndex:E,placeholder:m,maxLength:C,autoComplete:h,spellCheck:!b&&void 0,inputMode:y,disabled:d,readOnly:p,onChange:z,onInput:te,onKeyPress:O,onKeyDown:k,onBlur:A,onPaste:j,"aria-label":F}),F&&v(`label`,{htmlFor:n,children:F}),(w||T&&C!==void 0)&&v(`div`,{className:`max-length-indicator`,children:v(g,{text:w||Math.max(0,C-(a||``).length).toString()})})]})}),N=n(`#0098EA`),P={blue:N,blueGradient:[n(`#0158AF`),n(`#67D0FF`)],purple:n(`#966FFE`),purpleGradient:[n(`#6B93FF`),n(`#E46ACE`)],gold:n(`#FFBF0A`),goldGradient:[n(`#FDEB32`),n(`#D75902`)]},F={particleCount:5,distanceLimit:1,fadeInTime:.05,minLifetime:3,maxLifetime:3,maxStartTimeDelay:0,selfDestroyTime:3,minSpawnRadius:5,maxSpawnRadius:50},I={width:350,height:230,particleCount:100,color:N,speed:18,baseSize:6,minSpawnRadius:35,maxSpawnRadius:70,distanceLimit:.7,fadeInTime:.25,fadeOutTime:1,minLifetime:4,maxLifetime:6,maxStartTimeDelay:3,edgeFadeZone:50,centerShift:[0,0],accelerationFactor:3,selfDestroyTime:0},L=.67,R=1.33,z=2.2,B=new Map;function V(e,t){let n=B.get(e);return n||(n=ne(e),B.set(e,n)),n.addSystem(t)}function ne(e){let t=e.getContext(`webgl`,{alpha:!0,antialias:!1,preserveDrawingBuffer:!1});if(!t)throw Error(`WebGL not supported`);let n=H(t,t.VERTEX_SHADER,re),r=H(t,t.FRAGMENT_SHADER,ie);if(!n||!r)throw Error(`Failed to create shaders`);let i=ae(t,n,r);if(!i)throw Error(`Failed to create shader program`);let a=window.devicePixelRatio||1,o=new Map,s={attributes:{startPosition:t.getAttribLocation(i,`a_startPosition`),velocity:t.getAttribLocation(i,`a_velocity`),startTime:t.getAttribLocation(i,`a_startTime`),lifetime:t.getAttribLocation(i,`a_lifetime`),size:t.getAttribLocation(i,`a_size`),baseOpacity:t.getAttribLocation(i,`a_baseOpacity`),color:t.getAttribLocation(i,`a_color`)},uniforms:{resolution:t.getUniformLocation(i,`u_resolution`),time:t.getUniformLocation(i,`u_time`),canvasWidth:t.getUniformLocation(i,`u_canvasWidth`),canvasHeight:t.getUniformLocation(i,`u_canvasHeight`),accelerationFactor:t.getUniformLocation(i,`u_accelerationFactor`),fadeInTime:t.getUniformLocation(i,`u_fadeInTime`),fadeOutTime:t.getUniformLocation(i,`u_fadeOutTime`),edgeFadeZone:t.getUniformLocation(i,`u_edgeFadeZone`),rotationMatrices:t.getUniformLocation(i,`u_rotationMatrices`),spawnCenter:t.getUniformLocation(i,`u_spawnCenter`)}},c,l;function u(e){let n=new oe(e.seed),{config:r}=e,i=new Float32Array(r.particleCount*2),o=new Float32Array(r.particleCount*2),s=new Float32Array(r.particleCount),c=new Float32Array(r.particleCount),l=new Float32Array(r.particleCount),u=new Float32Array(r.particleCount),d=new Float32Array(r.particleCount*3);for(let t=0;t<r.particleCount;t++){let f=n.next()*Math.PI*2,p=n.nextBetween(r.minSpawnRadius,r.maxSpawnRadius),m=Math.cos(f),h=Math.sin(f),g=e.centerX+m*p,_=e.centerY+h*p;i[t*2]=g*a,i[t*2+1]=_*a,c[t]=n.nextBetween(r.minLifetime,r.maxLifetime),s[t]=n.next()*r.maxStartTimeDelay;let v=n.nextBetween(e.avgDistance*r.distanceLimit*.5,e.avgDistance*r.distanceLimit)/c[t]*a;o[t*2]=m*v,o[t*2+1]=h*v;let y=n.next();y<.3?l[t]=r.baseSize*L*a:y<.7?l[t]=r.baseSize*R*a:l[t]=r.baseSize*z*a,u[t]=n.nextBetween(.3,.8);let[b,x,S]=ce(r.color,n).coords;d[t*3]=b||0,d[t*3+1]=x||0,d[t*3+2]=S||0}t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startPosition),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.velocity),t.bufferData(t.ARRAY_BUFFER,o,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.startTime),t.bufferData(t.ARRAY_BUFFER,s,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.lifetime),t.bufferData(t.ARRAY_BUFFER,c,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.size),t.bufferData(t.ARRAY_BUFFER,l,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.baseOpacity),t.bufferData(t.ARRAY_BUFFER,u,t.STATIC_DRAW),t.bindBuffer(t.ARRAY_BUFFER,e.buffers.color),t.bufferData(t.ARRAY_BUFFER,d,t.STATIC_DRAW)}function f(){let n=0,r=0;o.forEach(e=>{n=Math.max(n,e.config.width),r=Math.max(r,e.config.height)}),o.size===0&&(n=I.width,r=I.height),(e.width!==n*a||e.height!==r*a)&&(e.width=n*a,e.height=r*a,e.style.width=n+`px`,e.style.height=r+`px`),t.viewport(0,0,e.width,e.height)}function p(){t.useProgram(i),t.uniform2f(s.uniforms.resolution,e.width,e.height),t.uniformMatrix2fv(s.uniforms.rotationMatrices,!1,se()),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.clearColor(0,0,0,0)}function m(e){c&&=(t.clear(t.COLOR_BUFFER_BIT),o.forEach(n=>{let r=(e-n.startTime)/1e3;t.uniform1f(s.uniforms.time,r),t.uniform1f(s.uniforms.canvasWidth,n.config.width*a),t.uniform1f(s.uniforms.canvasHeight,n.config.height*a),t.uniform1f(s.uniforms.accelerationFactor,n.config.accelerationFactor),t.uniform1f(s.uniforms.fadeInTime,n.config.fadeInTime),t.uniform1f(s.uniforms.fadeOutTime,n.config.fadeOutTime),t.uniform1f(s.uniforms.edgeFadeZone,n.config.edgeFadeZone*a),t.uniform2f(s.uniforms.spawnCenter,n.centerX*a,n.centerY*a),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startPosition),t.enableVertexAttribArray(s.attributes.startPosition),t.vertexAttribPointer(s.attributes.startPosition,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.velocity),t.enableVertexAttribArray(s.attributes.velocity),t.vertexAttribPointer(s.attributes.velocity,2,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.startTime),t.enableVertexAttribArray(s.attributes.startTime),t.vertexAttribPointer(s.attributes.startTime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.lifetime),t.enableVertexAttribArray(s.attributes.lifetime),t.vertexAttribPointer(s.attributes.lifetime,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.size),t.enableVertexAttribArray(s.attributes.size),t.vertexAttribPointer(s.attributes.size,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.baseOpacity),t.enableVertexAttribArray(s.attributes.baseOpacity),t.vertexAttribPointer(s.attributes.baseOpacity,1,t.FLOAT,!1,0,0),t.bindBuffer(t.ARRAY_BUFFER,n.buffers.color),t.enableVertexAttribArray(s.attributes.color),t.vertexAttribPointer(s.attributes.color,3,t.FLOAT,!1,0,0),t.drawArrays(t.POINTS,0,n.config.particleCount)}),requestAnimationFrame(m))}function h(e){let n=D(),r={...I,...e},i={id:n,config:r,buffers:{startPosition:t.createBuffer(),velocity:t.createBuffer(),startTime:t.createBuffer(),lifetime:t.createBuffer(),size:t.createBuffer(),baseOpacity:t.createBuffer(),color:t.createBuffer()},startTime:performance.now(),seed:Math.floor(Math.random()*1e6),centerX:r.width/2+r.centerShift[0],centerY:r.height/2+r.centerShift[1],avgDistance:(r.width/2+r.height/2)/2};return o.set(n,i),u(i),f(),r.selfDestroyTime&&(i.selfDestroyTimeout=window.setTimeout(()=>{g(n)},r.selfDestroyTime*1e3)),o.size===1&&(p(),l=d.subscribe(()=>{let e=!d();e&&!c?c=requestAnimationFrame(m):!e&&c&&(cancelAnimationFrame(c),c=void 0)}),c=requestAnimationFrame(m)),()=>g(n)}function g(e){let n=o.get(e);n&&(n.selfDestroyTimeout&&clearTimeout(n.selfDestroyTimeout),Object.values(n.buffers).forEach(e=>{e&&t.deleteBuffer(e)}),o.delete(e),o.size===0&&_())}function _(){c!==void 0&&(cancelAnimationFrame(c),c=void 0),l?.(),o.clear(),t.deleteProgram(i),t.deleteShader(n),t.deleteShader(r),B.delete(e)}return{addSystem:h}}var re=`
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
`;function H(e,t,n){let r=e.createShader(t);if(r){if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))e.deleteShader(r);else return r}}function ae(e,t,n){let r=e.createProgram();if(r){if(e.attachShader(r,t),e.attachShader(r,n),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))e.deleteProgram(r);else return r}}var oe=class{seed;constructor(e){this.seed=e}next(){return this.seed=(this.seed*9301+49297)%233280,this.seed/233280}nextBetween(e,t){return e+(t-e)*this.next()}},U;function se(){if(!U){U=new Float32Array(72);for(let e=0;e<18;e++){let t=220*Math.PI/180*e,n=Math.cos(t),r=Math.sin(t);U[e*4]=n,U[e*4+1]=r,U[e*4+2]=-r,U[e*4+3]=n}}return U}function ce(e,t){if(`coords`in e)return e;let[r,i]=e,[a,o,s]=r.coords,[c,l,u]=i.coords;return n({space:`srgb`,coords:[t.nextBetween(a||0,c||0),t.nextBetween(o||0,l||0),t.nextBetween(s||0,u||0)]})}var le={sparkles:`JxY8hVTW`},ue={centerShift:[0,-36]},de=15,W=E(({color:t=`purple`,centerShift:n=ue.centerShift,isDisabled:r,className:i,onRequestAnimation:a})=>{let o=x(),c=x(0);return S(()=>{if(!r)return V(o.current,{color:P[`${t}Gradient`],centerShift:n})},[n,t,r]),s(()=>{a&&a(()=>{if(r)return;let e=Date.now();e-c.current<de||(c.current=e,V(o.current,{color:P[`${t}Gradient`],centerShift:n,...F}))})},[n,t,r,a]),v(`canvas`,{ref:o,className:e(le.sparkles,i)})}),G={root:`woZWPU7X`,preview:`-moeQylm`,previewHidden:`mGT1XdIL`,canvas:`fDA6MU2y`,ready:`UbJiz6U-`},K=E(({size:n})=>{let r=x(),i=c(a),[o,l]=t(),[u,d]=t(),p=i&&!u;if(s(()=>{if(!p)return;let e=r.current,t,n=!1;return w(async()=>{let{setupDiamond:e}=await import(`./diamond-BpXCvwjS.js`);return{setupDiamond:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12]),import.meta.url).then(({setupDiamond:r})=>{n||(t=r(e,l,d))},d),()=>{n=!0,t?.()}},[p]),!p)return v(k,{tgsUrl:m.BlueDiamond,previewUrl:T.BlueDiamond,size:n,play:i,nonInteractive:!i});let h=Math.round(n*(window.devicePixelRatio||1));return f(`div`,{className:G.root,style:`width: ${n}px; height: ${n}px`,children:[v(`img`,{src:T.BlueDiamond3d,alt:``,draggable:!1,className:e(G.preview,o&&G.previewHidden)}),v(`canvas`,{ref:r,className:e(G.canvas,o&&G.ready),width:h,height:h,style:`width: ${n}px; height: ${n}px`})]})}),q={root:`QcfrGLdX`,star:`nDPg-zs5`,star_purple:`-f2S1Tk6`,starPurple:`-f2S1Tk6`},J=50;function fe({className:t,color:n,centerShift:r,onMouseMove:i}){let a=l(),o=x(),s=_(e=>{let t=e.currentTarget.getBoundingClientRect(),n=t.left+t.width/2+r[0],a=t.top+t.height/2+r[1],s=e.clientX-n,c=e.clientY-a,l=Math.max(-1,Math.min(1,s/J)),d=Math.max(-1,Math.min(1,c/J)),f=l*40,p=-d*40;u(()=>{o.current.style.transform=`scale(1.1) rotateX(${p}deg) rotateY(${f}deg)`}),i()}),c=_(()=>{u(()=>{o.current.style.transform=``})});return v(`div`,{className:e(q.root,t),onMouseMove:s,onMouseLeave:c,children:v(`div`,{ref:o,className:e(q.star,q[`star_${n}`]),role:`img`,"aria-label":a(`TelegramStars`)})})}var pe=E(fe),Y={root:`cK6KQXnQ`,"ai-egg":`ZP86O9Hy`,aiEgg:`ZP86O9Hy`,title:`xRm-Im3m`,description:`IQdQ9MU9`,particles:`_8ooQ3s8b`,stickerWrapper:`hHs2sTV-`,diamond3d:`tPAJ2-tU`,diamond3D:`tPAJ2-tU`,cocoon:`Rlhm9gZk`},me=new URL(`cocoon-BF0OzgfP.avif`,import.meta.url).href,X=8*i,he=130,Z={centerShift:[0,-36]};function ge({model:t,sticker:n,color:r,title:i,description:a,isDisabled:o,className:s,modelClassName:c,titleClassName:l}){let u=x(),d=x(),m=_(()=>{d.current?.()}),h=_(e=>{d.current=e});return f(`div`,{className:e(Y.root,Y[t],s),children:[v(W,{color:r,centerShift:Z.centerShift,isDisabled:o,className:Y.particles,onRequestAnimation:h}),t===`swaying-star`?v(pe,{className:c,color:r,centerShift:Z.centerShift,onMouseMove:m}):t===`ai-egg`?v(`img`,{src:me,alt:``,role:`presentation`,"aria-hidden":`true`,className:e(Y.cocoon,c),draggable:!1,onMouseMove:m}):t===`diamond-3d`?v(`div`,{className:e(Y.diamond3d,c),onMouseMove:m,children:v(K,{size:he})}):t===`sticker`&&n&&v(`div`,{ref:u,className:e(Y.stickerWrapper,c),style:`width: ${X}px; height: ${X}px`,onMouseMove:m,children:v(p,{containerRef:u,sticker:n,size:X,shouldPreloadPreview:!0,shouldLoop:!0})}),v(`h2`,{className:e(Y.title,l),children:i}),v(`div`,{className:Y.description,children:a})]})}var _e=E(ge),Q={table:`RMEi5Sgb`,cell:`AEl8NMjg`,title:`IypKoG1m`,value:`ZO-KCUSl`,fullWidth:`_1WIqSuNB`,chatItem:`J6it2-iy`,customPeerItem:`hCQ8wSNV`},ve=E(({tableData:t,className:n,onChatClick:r})=>{let{openChat:i}=h(),a=_(e=>{r?r(e):i({id:e})});if(!t?.length)return;function o(t){return typeof t==`object`&&`chatId`in t?v(A,{peerId:t.chatId,className:Q.chatItem,forceShowSelf:!0,withEmojiStatus:t.withEmojiStatus,clickArg:t.chatId,onClick:a}):typeof t==`object`&&`customPeer`in t?v(A,{customPeer:t.customPeer,className:e(Q.chatItem,Q.customPeerItem)}):t}return v(`div`,{className:e(Q.table,n),children:t.map(([t,n])=>f(y,{children:[!!t&&v(`div`,{className:e(Q.cell,Q.title),children:t}),v(`div`,{className:e(Q.cell,Q.value,!t&&Q.fullWidth),children:o(n)})]}))})}),$={root:`FEEwg5rl`,secondary:`_51eeI1vd`,topIcon:`_0fVPMdEi`,premiumGradient:`oEaPoig5`,content:`_7xJ2IMc7`,listItems:`_4Smlf3-h`,listItemTitle:`lPVHA-w3`,separator:`V6iMhrLh`},ye=E(({className:t,isOpen:n,listItemData:r,headerIconName:i,headerIconPremiumGradient:a,header:s,footer:c,buttonText:l,hasBackdrop:u,absoluteCloseButtonColor:d,withSeparator:p,isNativeDialog:m,contentClassName:h,onClose:g,onButtonClick:_})=>f(te,{isOpen:n,className:e($.root,t),contentClassName:e($.content,h),hasAbsoluteCloseButton:!0,isNativeDialog:m,absoluteCloseButtonColor:d||(u?`translucent-white`:void 0),onClose:g,children:[i&&v(`div`,{className:e($.topIcon,a&&$.premiumGradient),children:v(o,{name:i})}),s,v(`div`,{className:$.listItems,children:r?.map(([t,n,r])=>f(O,{isStatic:!0,multiline:!0,icon:t,className:$.listItem,children:[v(`span`,{className:e(`title`,$.listItemTitle),children:n}),v(`span`,{className:`subtitle`,children:r})]}))}),p&&v(j,{className:$.separator}),c,!!l&&v(C,{onClick:_||g,children:l})]}));export{W as a,K as i,ve as n,M as o,_e as r,ye as t};
//# sourceMappingURL=TableAboutModal-BG2eYhCN.js.map