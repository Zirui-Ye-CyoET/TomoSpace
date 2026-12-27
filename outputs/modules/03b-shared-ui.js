/* === TomoSpace Shared UI & Rendering Core (Navigate + View) ===
 * Single source of truth for:
 *  - SharedScaleBar: unit spec validation, canvas drawing, and panel UI sync
 *  - SharedImageUI: unified tone-mapping curve and 256-bin sqrt-count histogram renderer
 *  - NavStore: structured facade & centralized reset contract for Navigate state
 */
(() => {
  const clampVal = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  const SharedScaleBar = {
    units: {
      px: ["px", 0],
      nm: ["nm", 10],
      um: ["µm", 10000],
      A: ["Å", 1],
    },

    computeSpec({ on, size, unitKey, spacingA, maxWidthPx, axisLabel = "voxel" }) {
      if (!on) return {};
      const entry = this.units[unitKey] || this.units.px;
      const [unit, factor] = entry;
      if (!(size > 0)) return { error: "Enter a positive length." };
      if (factor && !(Number.isFinite(spacingA) && spacingA > 0)) {
        return { error: "Set " + axisLabel + " voxel size or use pixels." };
      }
      if (!factor && !Number.isInteger(size)) {
        return { error: "Use a whole number of pixels." };
      }
      const pixels = factor ? (size * factor) / spacingA : size;
      if (Number.isFinite(maxWidthPx) && maxWidthPx > 0 && pixels > maxWidthPx) {
        return { error: "Bar exceeds image width." };
      }
      return { pixels, label: size + " " + unit };
    },

    renderOnCanvas(g, { pixels, label, left = 0, bottom, w, h, zoom = 1, screen = true, outline = true, showText = true }) {
      if (!pixels || !w || !h) return null;
      const margin = Math.min(12, w * 0.04, h * 0.06);
      let px = pixels;
      let lbl = label;
      // Keep a true, labelled length even if the requested bar exceeds the viewport.
      if (screen && px * zoom > w - 2 * margin && showText) {
        const factor = 2 ** Math.ceil(Math.log2((px * zoom) / (w - 2 * margin)));
        px /= factor;
        const parts = String(lbl).split(" ");
        lbl = +(parseFloat(parts[0]) / factor).toPrecision(5) + (parts[1] ? " " + parts[1] : "");
      }
      const length = px * zoom;
      const pad = screen ? margin : Math.min(margin, (w - length) / 2);
      if (screen && length > w - 2 * pad) return null;
      const right = left + w - pad;
      const y = bottom - pad;
      g.save();
      g.font = "600 " + Math.min(16, h * 0.22, w * 0.12) + "px Segoe UI, sans-serif";
      if(screen)g.font="600 "+Math.min(13,h*.22,w*.12)+"px Consolas, monospace";
      g.textAlign = "right";
      g.textBaseline = "bottom";
      const thick = Math.min(4, h * 0.06);
      if(screen){
        const width=Math.max(length,showText?Math.min(w-2*pad,g.measureText(lbl).width):0);
        const height=thick+(showText?Math.ceil(parseFloat(g.font.split(' ')[1]))+4:0);
        g.beginPath();g.roundRect(right-width-6,y-height-4,width+12,height+8,7);
        g.fillStyle="rgba(9,15,24,.72)";g.fill();
      }
      g.strokeStyle = "#000";
      g.lineWidth = 3;
      g.lineJoin = "round";
      if (showText) {
        if (outline) g.strokeText(lbl, right, y - thick - 2, w - 2 * pad);
        g.fillStyle = "#fff";
        g.fillText(lbl, right, y - thick - 2, w - 2 * pad);
      }
      if (outline) {
        g.fillStyle = "#000";
        g.fillRect(right - length - 1, y - thick - 1, length + 2, thick + 2);
      }
      g.fillStyle = "#fff";
      g.fillRect(right - length, y - thick, length, thick);
      g.restore();
      return { pixels: length, label: lbl };
    },

    syncPanelControls(getEl, errorText = "") {
      const barOn = getEl("barOn");
      const barUnit = getEl("barUnit");
      const barOptions = getEl("barOptions");
      const barLabel = getEl("barLabel");
      const barNote = getEl("barNote");
      if (!barOn || !barUnit) return;
      if (barOptions) barOptions.hidden = !barOn.checked;
      if (barLabel) {
        const unitName = (this.units[barUnit.value] || this.units.px)[0];
        barLabel.textContent = "Length (" + unitName + ")";
      }
      if (barNote) barNote.textContent = errorText || "";
    },
  };

  const SharedImageUI = {
    mapGray(v, black, white, gamma, bright, invert) {
      const span = white - black;
      let f = clampVal(span ? (v - black) / span : 0, 0, 1);
      const power = 1 / (gamma || 1);
      if (power !== 1) f = Math.pow(f, power);
      return clampVal((bright || 0) + 255 * (invert ? 1 - f : f), 0, 255);
    },

    drawHistogramCanvas(canvas, { bins, min, max, lo, hi, black, white, mapFn }) {
      const g = canvas.getContext("2d");
      const span = hi - lo || 1;
      const X = (n) => 12 + (424 * (n - lo)) / span;
      g.clearRect(0, 0, 448, 166);
      const peak = Math.sqrt(Math.max(1, ...bins));
      g.fillStyle = "#557889";
      for (let n = 0; n < 256; n++) {
        const h = (108 * Math.sqrt(bins[n])) / peak;
        g.fillRect(X(min + ((max - min) * n) / 255), 124 - h, 2, h);
      }
      g.beginPath();
      for (let x = 0; x <= 424; x++) {
        const value = mapFn(lo + (span * x) / 424);
        g.fillStyle = "rgb(" + value + "," + value + "," + value + ")";
        g.fillRect(12 + x, 130, 1, 16);
        g.lineTo(12 + x, 123 - (value * 105) / 255);
      }
      g.strokeStyle = "#67dcc6";
      g.lineWidth = 2;
      g.stroke();
      for (const [val, color] of [
        [black, "#ffb669"],
        [white, "#f6f9ff"],
      ]) {
        const x = X(val);
        g.fillStyle = color;
        g.fillRect(x - 1, 8, 2, 139);
        g.beginPath();
        g.moveTo(x, 141);
        g.lineTo(x - 10, 160);
        g.lineTo(x + 10, 160);
        g.fill();
      }
    },
  };

  // === Phase 3A: Single-context offscreen WebGL2 2D tone-mapping accelerator ===
  // Uses ONE shared WebGL2 context across all 2D views (XY/XZ/YZ/Slicer) so dragging
  // contrast/gamma/brightness/invert runs on GPU without exceeding context limits.
  let _gpuTone = null;
  let _gpuToneDisabled = false;
  function getGpuTone() {
    if (_gpuToneDisabled) return null;
    if (_gpuTone) return _gpuTone;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
      });
      if (!gl) { _gpuToneDisabled = true; return null; }
      const vsSrc = `#version 300 es
        const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
        out vec2 vUv;
        void main() {
          vec2 p = P[gl_VertexID];
          gl_Position = vec4(p, 0.0, 1.0);
          vUv = vec2((p.x + 1.0) * 0.5, 1.0 - (p.y + 1.0) * 0.5);
        }`;
      const fsSrc = `#version 300 es
        precision highp float;
        in vec2 vUv;
        uniform sampler2D uTex;
        uniform float uBlack, uSpan, uInvGamma, uBright, uInvert, uGain, uBias;
        out vec4 oCol;
        void main() {
          float raw = texture(uTex, vUv).r;
          if (isnan(raw) || isinf(raw)) { oCol = vec4(0.0, 0.0, 0.0, 1.0); return; }
          float val = raw * uGain + uBias;
          float f = uSpan != 0.0 ? clamp((val - uBlack) / uSpan, 0.0, 1.0) : 0.0;
          if (uInvGamma != 1.0) f = pow(f, uInvGamma);
          if (uInvert > 0.5) f = 1.0 - f;
          float g = clamp(uBright / 255.0 + f, 0.0, 1.0);
          oCol = vec4(g, g, g, 1.0);
        }`;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || "shader");
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog) || "link");
      gl.useProgram(prog);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const u = {};
      for (const k of ["uBlack", "uSpan", "uInvGamma", "uBright", "uInvert", "uGain", "uBias"]) {
        u[k] = gl.getUniformLocation(prog, k);
      }
      const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); _gpuTone = null; });
      _gpuTone = { canvas, gl, prog, tex, u, maxTex, lastRef: null, lastW: 0, lastH: 0 };
      return _gpuTone;
    } catch {
      _gpuToneDisabled = true;
      return null;
    }
  }

  SharedImageUI.gpuMapPlane = function (targetCanvas, pixels, w, h, { black, white, gamma, bright, invert, gain = 1, bias = 0 }) {
    const gpu = getGpuTone();
    if (!gpu || !pixels || w <= 0 || h <= 0 || w > gpu.maxTex || h > gpu.maxTex) return false;
    const { gl, canvas, tex, u } = gpu;
    if (gl.isContextLost()) { _gpuTone = null; return false; }
    try {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (gpu.lastRef !== pixels || gpu.lastW !== w || gpu.lastH !== h) {
        const src = pixels instanceof Float32Array ? pixels : new Float32Array(pixels);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, src);
        if (gl.getError() !== gl.NO_ERROR) { _gpuToneDisabled = true; return false; }
        gpu.lastRef = pixels;
        gpu.lastW = w;
        gpu.lastH = h;
      }
      gl.uniform1f(u.uBlack, black);
      gl.uniform1f(u.uSpan, white - black);
      gl.uniform1f(u.uInvGamma, 1 / (gamma || 1));
      gl.uniform1f(u.uBright, bright || 0);
      gl.uniform1f(u.uInvert, invert ? 1 : 0);
      gl.uniform1f(u.uGain, gain);
      gl.uniform1f(u.uBias, bias);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (targetCanvas.width !== w) targetCanvas.width = w;
      if (targetCanvas.height !== h) targetCanvas.height = h;
      const ctx2d = targetCanvas.getContext("2d");
      ctx2d.globalCompositeOperation = "copy";
      ctx2d.drawImage(canvas, 0, 0);
      ctx2d.globalCompositeOperation = "source-over";
      return true;
    } catch {
      _gpuToneDisabled = true;
      return false;
    }
  };

  // === Phase 3B: Web Worker offload for spatial/FFT filters (low/high/band/gaussian/wiener) ===
  let _filterWorker = null;
  let _filterWorkerDisabled = false;
  let _filterSeq = 0;
  const _filterPending = new Map();
  function getFilterWorker() {
    if (_filterWorkerDisabled || typeof Worker === "undefined" || typeof Blob === "undefined") return null;
    if (_filterWorker) return _filterWorker;
    try {
      const code = `
        function lowPlane(src,w,h,params,gaussian){
          const px=Array.isArray(params)?params[0]:params, py=Array.isArray(params)?params[1]:params;
          const radiusFor=f=>gaussian?Math.ceil(3*f):Math.min(192,Math.max(24,Math.ceil(1.5/f)));
          const out=new Float32Array(src.length), line=new Float64Array(Math.max(w,h)+2*Math.max(radiusFor(px),radiusFor(py)));
          function pass(input,length,rows,stride,step,param){
            if(!gaussian&&param>=0.5){if(input!==out)out.set(input);return;}
            const radius=radiusFor(param), kernel=new Float64Array(radius+1);
            let sum=0;
            for(let i=0;i<=radius;i++){
              const x=Math.PI*i;
              kernel[i]=gaussian?Math.exp(-0.5*(i/param)*(i/param)):(i?Math.sin(2*param*x)/x*(0.5+0.5*Math.cos(x/(radius+1))):2*param);
              sum+=kernel[i]*(i?2:1);
            }
            for(let i=0;i<=radius;i++)kernel[i]/=sum;
            for(let r=0;r<rows;r++){
              const base=r*step;
              for(let x=0;x<length;x++)line[x+radius]=input[base+x*stride];
              for(let k=1;k<=radius;k++){
                line[radius-k]=line[radius+k-1];
                line[radius+length+k-1]=line[radius+length-k];
              }
              for(let x=0;x<length;x++){
                const center=x+radius;
                let y=kernel[0]*line[center];
                for(let k=1;k<=radius;k++)y+=kernel[k]*(line[center-k]+line[center+k]);
                out[base+x*stride]=y;
              }
            }
          }
          pass(src,w,h,1,w,px); pass(out,h,w,w,1,py);
          return out;
        }
        function wienerPlane(src,w,h,win,strength){
          const r=win>>1, mean=new Float32Array(src.length), variance=new Float32Array(src.length);
          const sums=new Float64Array(w), squares=new Float64Array(w);
          function row(y,sign){for(let x=0;x<w;x++){const a=src[y*w+x];sums[x]+=sign*a;squares[x]+=sign*a*a;}}
          let noise=0;
          for(let y=0;y<Math.min(r,h);y++)row(y,1);
          for(let y=0;y<h;y++){
            if(y+r<h)row(y+r,1);
            if(y>r)row(y-r-1,-1);
            const rows=Math.min(y+r+1,h)-Math.max(0,y-r);
            let total=0,total2=0;
            for(let x=0;x<Math.min(r,w);x++){total+=sums[x];total2+=squares[x];}
            for(let x=0;x<w;x++){
              if(x+r<w){total+=sums[x+r];total2+=squares[x+r];}
              if(x>r){total-=sums[x-r-1];total2-=squares[x-r-1];}
              const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r)), i=y*w+x, m=total/n;
              mean[i]=m; variance[i]=Math.max(0,total2/n-m*m); noise+=variance[i];
            }
          }
          noise=noise/src.length*strength/100;
          for(let i=0;i<src.length;i++)mean[i]=src[i]+(mean[i]-src[i])*(variance[i]?Math.min(1,noise/variance[i]):0);
          return mean;
        }
        self.onmessage = function(e){
          const {id, buf, w, h, mode, a, b} = e.data;
          let src = new Float32Array(buf);
          for(let i=0;i<src.length;i++)if(!Number.isFinite(src[i]))src[i]=0;
          let out;
          if(mode==='wiener') out = wienerPlane(src,w,h,a,b);
          else {
            const low = lowPlane(src,w,h,a,mode==='gaussian');
            if(mode==='low'||mode==='gaussian') out = low;
            else {
              const upper = mode==='band'?lowPlane(src,w,h,b,false):src;
              for(let i=0;i<low.length;i++)low[i]=upper[i]-low[i];
              out = low;
            }
          }
          self.postMessage({id, buf: out.buffer}, [out.buffer]);
        };
      `;
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const w = new Worker(url);
      w.onmessage = (e) => {
        const { id, buf } = e.data;
        const cb = _filterPending.get(id);
        if (cb) {
          _filterPending.delete(id);
          cb(new Float32Array(buf));
        }
      };
      w.onerror = () => {
        _filterWorkerDisabled = true;
        _filterWorker = null;
        _filterPending.clear();
      };
      _filterWorker = w;
      return w;
    } catch {
      _filterWorkerDisabled = true;
      return null;
    }
  }

  SharedImageUI.runFilterAsync = function (src, w, h, { mode, a, b }, onDone) {
    const worker = getFilterWorker();
    if (!worker) return 0;
    const id = ++_filterSeq;
    const copy = new Float32Array(src);
    _filterPending.set(id, onDone);
    worker.postMessage({ id, buf: copy.buffer, w, h, mode, a, b }, [copy.buffer]);
    return id;
  };

  window.SharedScaleBar = SharedScaleBar;
  window.SharedImageUI = SharedImageUI;
})();

// Keep voxel transforms, hit testing and exports in the original CSS-pixel space.
const SliceHUD=(()=>{
  const axes=['#E06C75','#56B6C2','#61AFEF'];
  function begin(v){
    if(!v.hud){
      const host=document.createElement('div'),layer=document.createElement('canvas');
      host.className='sliceHUD';
      host.setAttribute('aria-hidden','true');
      host.attachShadow({mode:'closed'}).append(layer);
      layer.style.cssText='display:block;width:100%;height:100%';
      v.c.after(host);
      v.hud=layer.getContext('2d');
    }
    const g=v.hud,c=g.canvas,d=window.devicePixelRatio||1;
    const w=Math.round(v.c.width*d),h=Math.round(v.c.height*d);
    if(c.width!==w)c.width=w;
    if(c.height!==h)c.height=h;
    g.setTransform(d,0,0,d,0,0);
    g.clearRect(0,0,v.c.width+1,v.c.height+1);
    return g;
  }
  function cross(g,x,y,w,h,i,j,span=Infinity){
    const d=g.getTransform().a,offset=(Math.round(d)%2)*.5;
    const snap=n=>(Math.round(n*d-offset)+offset)/d;
    x=snap(x);y=snap(y);
    g.save();
    g.lineCap='butt';
    for(const vertical of [false,true]){
      const line=(a,b)=>{
        if(a>=b)return;
        if(vertical){g.moveTo(x,a);g.lineTo(x,b)}
        else{g.moveTo(a,y);g.lineTo(b,y)}
      };
      const center=vertical?y:x;
      g.beginPath();
      line(Math.max(0,center-span),center-6);
      line(center+6,Math.min(vertical?h:w,center+span));
      g.lineWidth=2;g.strokeStyle='rgba(0,0,0,.35)';g.stroke();
      g.lineWidth=1;g.strokeStyle=axes[vertical?j:i]+'6B';g.stroke();
    }
    g.restore();
  }
  return {begin,cross,axes};
})();

// Screen-space sprites only. Neither selection nor projection reads this cache.
const ParticleInk=(()=>{
  const tones={keep:'#4ADE80',exclude:'#F87171',flip:'#FBBF24',uncertain:'#C084FC'};
  const sprites=new Map(),turn=2*Math.PI;
  let pixels=0;
  function stroke(g,color,width){
    g.lineWidth=width+1.5;g.strokeStyle='rgba(0,0,0,.45)';g.stroke();
    g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  function ring(g,x,y,r,color,dash,dot){
    g.beginPath();g.arc(x,y,r,0,turn);
    if(dash)g.setLineDash(dash===2?[1,3]:[4,3]);
    stroke(g,color,1.35);
    if(dash)g.setLineDash([]);
    if(dot){g.beginPath();g.arc(x,y,1.05,0,turn);g.fillStyle=color;g.fill()}
  }
  function reticle(g,x,y,r,color){
    g.beginPath();
    for(let i=0;i<4;i++){
      const angle=turn*(i+.5)/4;
      g.moveTo(x+r*Math.cos(angle-.34),y+r*Math.sin(angle-.34));
      g.arc(x,y,r,angle-.34,angle+.34);
    }
    stroke(g,color,2.25);
  }
  // Fixed-size tips stay legible under zoom. Cache their ink independently of radius.
  const tips=new Map();
  const makeTile=half=>{
    const c=document.createElement('canvas');c.width=c.height=2*half;
    return c;
  };
  // Batch small, repeated glyphs in a reusable transparent raster. Single composite
  // per pane avoids thousands of canvas source switches on software renderers.
  const layers=new WeakMap(),masks=new WeakMap();
  const lowByteFirst=new Uint8Array(new Uint32Array([1]).buffer)[0]===1;
  function batch(g){
    const {width:w,height:h}=g.canvas;
    if(!lowByteFirst||!w||!h||w*h>5000000)return null;
    let layer=layers.get(g);
    if(!layer||layer.width!==w||layer.height!==h){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ink=c.getContext('2d',{willReadFrequently:true}),image=ink.createImageData(w,h);
      layer={width:w,height:h,data:new Uint32Array(image.data.buffer),finish(){
        ink.putImageData(image,0,0);
        g.save();g.resetTransform();g.drawImage(c,0,0);g.restore();
      }};
      layers.set(g,layer);
    }else layer.data.fill(0);
    return layer;
  }
  function stamp(layer,c,x,y,alpha){
    const dst=layer.data,w=layer.width,h=layer.height,n=c.width;
    let mask=masks.get(c);
    if(!mask){
      const rgba=c.getContext('2d').getImageData(0,0,n,n).data;
      const data=new Uint32Array(rgba.buffer),spans=[];
      for(let i=0;i<data.length;i++)if(data[i]>>>24)spans.push(i);
      mask={data,offsets:new Uint32Array(spans),strides:new Map()};masks.set(c,mask);
    }
    const {data,offsets,strides}=mask;
    let jumps=strides.get(w);
    if(!jumps){
      jumps=offsets.map(k=>Math.floor(k/n)*w+k%n);
      if(strides.size>=4)strides.clear();
      strides.set(w,jumps);
    }
    // Use the strongest coverage at crossings rather than stacking translucent
    // glyphs into an opaque patch. The sprite already includes the dark stroke.
    const base=y*w+x,edge=x<0||y<0||x+n>w||y+n>h;
    for(let i=0;i<offsets.length;i++){
      const k=offsets[i],j=base+jumps[i];
      if(edge){
        const u=x+k%n;
        if(u<0||u>=w||j<0||j>=dst.length)continue;
      }
      const pixel=data[k],a=((pixel>>>24)*alpha+.5)|0;
      if(a>=(dst[j]>>>24))dst[j]=(pixel&0xffffff)|(a<<24);
    }
  }
  function chevron(g,x,y,r,dx,dy,dz,color,d=g.getTransform().a,layer=null,alpha=1){
    const len=Math.sqrt(dx*dx+dy*dy),end=len<.001;
    const a=end?1:dx/len,b=end?0:dy/len,half=Math.ceil(6*d);
    // Tip orientation cache bins cover less than 0.1 physical pixel at the glyph edge.
    const key=color+':'+d+':'+(end?'end'+(dz>0):Math.round(Math.atan2(b,a)*32*d));
    let c=tips.get(key);
    if(!c){
      if(tips.size>=2048)tips.clear();
      c=makeTile(half);
      const ink=c.getContext('2d',{willReadFrequently:true});ink.setTransform(d,0,0,d,half,half);
      ink.lineJoin='round';tip(ink,0,0,-4,end?0:a,b,dz,color);
      tips.set(key,c);
    }
    const left=Math.round((x+a*(r+4))*d)-half,top=Math.round((y+b*(r+4))*d)-half;
    if(layer)return stamp(layer,c,left,top,alpha);
    g.globalAlpha=alpha;
    g.drawImage(c,left/d,top/d,2*half/d,2*half/d);
    g.globalAlpha=1;
  }
  function tip(g,x,y,r,dx,dy,dz,color){
    const len=Math.sqrt(dx*dx+dy*dy);
    g.beginPath();
    if(len<.001){
      // End-on axes use a small polarity mark outside the ring.
      const u=x+r+5;
      g.moveTo(u-2,y);g.lineTo(u+2,y);
      if(dz>0){g.moveTo(u,y-2);g.lineTo(u,y+2)}
    }else{
      const a=dx/len,b=dy/len,u=x+a*(r+6),v=y+b*(r+6);
      g.moveTo(u-4*a+2.6*b,v-4*b-2.6*a);g.lineTo(u,v);
      g.lineTo(u-4*a-2.6*b,v-4*b+2.6*a);
    }
    stroke(g,color,color===tones.flip?1.8:1.3);
  }
  function halo(g,d,x,y,r,z,size,color,tint,selected,hover,layer=null){
    const t=Math.min(1,Math.abs(z)/Math.max(.001,size));
    const dot=Math.abs(z)<.5&&!selected&&!hover&&r>=3;
    const dash=tint===tones.uncertain?2:tint===tones.exclude||t>.45?1:0;
    const alpha=(tint===tones.exclude?.64:tint===tones.keep?.87:1)*(1-.9*t*t*(3-2*t));
    const half=Math.ceil(r*d+2*d);
    if(half<=80){
      const key=color+':'+dash+':'+Number(dot)+':'+d+':'+Math.round(r*d*4);
      let c=sprites.get(key);
      if(!c){
        c=makeTile(half);
        const ink=c.getContext('2d',{willReadFrequently:true});ink.setTransform(d,0,0,d,half,half);
        ring(ink,0,0,r,color,dash,dot);
        if(pixels+c.width*c.height>2000000||sprites.size>=384){sprites.clear();pixels=0}
        sprites.set(key,c);pixels+=c.width*c.height;
      }
      if(layer&&half<=24)return stamp(layer,c,Math.round(x*d)-c.width/2,Math.round(y*d)-c.height/2,alpha);
      g.globalAlpha=alpha;
      g.drawImage(c,(Math.round(x*d)-c.width/2)/d,(Math.round(y*d)-c.height/2)/d,c.width/d,c.height/d);
    }else{g.globalAlpha=alpha;ring(g,x,y,r,color,dash,dot)}
    g.globalAlpha=1;
    if(selected||hover)reticle(g,x,y,r+4,selected?'#F5FAFF':'#9DD8ED');
  }
  for(const label of document.querySelectorAll('#cpLegend span'))
    label.style.setProperty('--ink',tones[label.dataset.state]);
  return {tones,halo,stroke,chevron,batch};
})();

// Display-only copy of the last tone-mapped plane, before masks or annotations.
// The covered source keeps painting normally, so release needs no I/O or re-render.
const RawPeek=(()=>{
  let held=false;
  const surfaces=new Map();
  function present(v){
    const frame=v.peekFrame;
    if(!frame||!v.c.width||!v.c.height||!v.c.clientWidth)return;
    let c=surfaces.get(v);
    if(!c){
      const host=document.createElement('div');
      host.className='rawPeek';host.setAttribute('aria-hidden','true');
      c=document.createElement('canvas');
      c.style.cssText='display:block;width:100%;height:100%';
      host.attachShadow({mode:'closed'}).append(c);
      v.c.after(host);surfaces.set(v,c);
    }
    if(c.width!==v.c.width)c.width=v.c.width;
    if(c.height!==v.c.height)c.height=v.c.height;
    const g=c.getContext('2d');
    g.clearRect(0,0,c.width,c.height);
    g.imageSmoothingEnabled=frame.smooth;
    g.drawImage(frame.image,...frame.args);
  }
  function remember(v,image,smooth,...args){
    v.peekFrame={image,smooth,args};
    if(held)present(v);
  }
  function release(){
    if(!held)return;
    held=false;
    document.documentElement.classList.remove('peekHeld');
    for(const c of surfaces.values())c.getRootNode().host.remove();
    surfaces.clear();
  }
  const editor=e=>e.composedPath().some(t=>t.isContentEditable||t.matches?.('textarea,select,[role=textbox],input:not([type=range],[type=checkbox],[type=button],[type=radio])'));
  window.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()!=='h'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||editor(e))return;
    if(held){e.preventDefault();e.stopImmediatePropagation();return}
    if(e.repeat||document.querySelector('dialog[open]')||!document.querySelector('article canvas,#sliceCanvas'))return;
    for(const v of oblique.on?[oblique]:views.filter(t=>t.a))present(v);
    if(!surfaces.size)return;
    e.preventDefault();e.stopImmediatePropagation();
    held=true;document.documentElement.classList.add('peekHeld');
  },true);
  window.addEventListener('keyup',e=>{if(e.key.toLowerCase()==='h'||e.code==='KeyH')release()},true);
  window.addEventListener('blur',release);
  window.addEventListener('pagehide',release);
  document.addEventListener('visibilitychange',release);
  document.addEventListener('focusin',e=>{if(held&&editor(e))release()},true);
  return {remember};
})();
