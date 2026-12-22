/* Same adapter for local and remote sessions. Only opaque input indices cross the API. */
(function () {
  class VolumeAPI {
    static isoDate(value){
      if(!value)return "";
      const iso=value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      const d=new Date(iso+"T00:00:00Z");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||!d.getUTCFullYear()||d.toISOString().slice(0,10)!==iso)
        throw Error("Enter a valid date in YYYY-MM-DD format.");
      return iso;
    }
    constructor(key, dir = "") {
      this.key = key;
      this.dir = dir;
    }
    async request(path, body, signal) {
      const safeRead = ["/stream/meta","/stream/stats","/stream/slice","/stream/catalog","/library/list"].includes(path) || path.startsWith("/input/");
      let res;
      for(let attempt=0;;attempt++){
        try {
          res = await fetch(path, {
        method: "POST",
        headers: { "X-TomoSpace": this.key, "X-Directory": this.dir },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
          break;
        } catch(error) {
          if(!safeRead || signal?.aborted || !(error instanceof TypeError) || attempt>=3)throw error;
          this.retries=(this.retries||0)+1;
          await new Promise(resolve=>setTimeout(resolve,250*2**attempt));
          signal?.throwIfAborted();
        }
      }
      if (!res.ok)
        throw Error((await res.text()).slice(0, 300) || String(res.status));
      return res;
    }
    range(index, a, b, signal) {
      return this.request(
        "/input/" + index + "/" + a + "/" + b,
        undefined,
        signal,
      );
    }
    full(index, signal) {
      return this.request("/input/" + index, undefined, signal);
    }
    slice(spec, signal) {
      return this.request("/stream/slice", spec, signal);
    }
    async meta(index) {
      return (await this.request("/stream/meta", { index })).json();
    }
  }
  class ReadQueue {
    constructor() {
      this.wait = [];
      this.active = 0;
      this.cancelled = 0;
    }
    schedule(run, signal, background = false) {
      return new Promise((resolve, reject) => {
        let job = { run, resolve, reject, signal, background };
        signal.addEventListener(
          "abort",
          () => {
            this.cancelled++;
            const i = this.wait.indexOf(job);
            if (i >= 0) {
              this.wait.splice(i, 1);
              reject(new DOMException("Cancelled", "AbortError"));
            }
          },
          { once: true },
        );
        this.wait.push(job);
        this.wait.sort((a, b) => Number(a.background) - Number(b.background));
        this.pump();
      });
    }
    pump() {
      while (this.wait.length && this.active < 2) {
        if (this.wait[0].background && this.active) return;
        const j = this.wait.shift();
        this.active++;
        Promise.resolve()
          .then(j.run)
          .then(j.resolve, j.reject)
          .finally(() => {
            this.active--;
            this.pump();
          });
      }
    }
  }
  window.VolumeAPI = VolumeAPI;
  window.ReadQueue = ReadQueue;
})();

// Shared startup screen. Keep styles isolated from both workbenches.
window.welcomeProject = function (cfg, enter) {
  const host = document.createElement('div');
  host.id='workspaceWelcome';
  document.body.append(host);
  const root = host.attachShadow({mode:'open'});
  const q = s => root.querySelector(s);
  root.innerHTML = `
  <style>
  *{box-sizing:border-box}
  dialog{border:0;color:#e5edf1;background:radial-gradient(ellipse at 68% 48%,#122932 0%,transparent 51%),#090f16;margin:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;font:14px/1.55 system-ui,sans-serif;color-scheme:dark}
  dialog::backdrop{background:#090f16}
  main{position:relative;min-height:100%;display:grid;align-items:center;grid-template-columns:1fr 1fr;max-width:1240px;margin:auto;padding:80px 6%}
  section{position:relative;z-index:1;max-width:440px}
  small,footer,header{font:11px ui-monospace,monospace;letter-spacing:2px;color:#84acae}
  header,footer{position:absolute;left:6%;right:6%;display:flex;align-items:center;justify-content:space-between}
  header{top:34px}footer{bottom:34px;color:#698591}
  h1{font-size:clamp(44px,6vw,82px);letter-spacing:-.06em;font-weight:550;line-height:1.1;margin:0 0 14px}
  h2{font-size:33px;letter-spacing:-1px;font-weight:500;margin:14px 0}
  b{color:#79dbc8;font-weight:400}
  p,label{display:block;color:#9baebd;margin:12px 0}
  button,input,select{font:inherit;color:inherit;border:1px solid #354755;border-radius:7px;background:#121e29;padding:12px 15px;min-width:0}
  input,select{width:100%}button{cursor:pointer;white-space:nowrap;font-weight:500}
  button:hover{border-color:#85e2d1;color:white;background:#203539}
  #go:disabled{background:#26363e;color:#9aaeb7;cursor:default}button:disabled{opacity:.55;cursor:wait}
  :focus-visible{outline:2px solid #7dd6c8;outline-offset:3px}
  .actions{display:flex;gap:12px;margin:36px 0 22px;flex-wrap:wrap}
  .primary{background:#87e1ce;color:#092122;border-color:transparent}
  .primary:hover{background:#aff9e9;color:#051717}
  .link{padding:6px 0;color:#9eb8c2;border:0;background:none;text-align:left;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .line{display:flex;align-items:center;gap:8px;margin-top:6px}
  #preview{font:12px/1.7 monospace;overflow-wrap:anywhere;color:#88b9b4}
  #error{color:#ffb593;overflow-wrap:anywhere}
  svg{width:100%;overflow:visible}
  [hidden]{display:none!important}
  @media(max-width:850px){main{grid-template-columns:1fr}svg{position:absolute;right:6%;top:12%;width:48%;opacity:.18}footer,header{letter-spacing:1px}section{max-width:100%;min-width:0}}
  #folderBrowser{margin:auto;width:min(680px,94vw);height:min(560px,92dvh);border:1px solid #37535b;border-radius:14px;background:#0e1822;padding:18px;box-shadow:0 24px 90px #0009}
  #folderBrowser[open]{display:grid;grid-template-rows:auto auto auto auto minmax(0,1fr) auto;gap:10px}
  #folderBrowser::backdrop{background:#03080eba}
  #folderBrowser button,#folderBrowser input{font-size:13px;padding:8px 12px}
  #folderBrowser button:disabled{cursor:default}
  .dirTop,#dirRoots{display:flex;align-items:center;gap:8px;justify-content:space-between}
  #dirRoots{justify-content:start;overflow:auto;flex-shrink:0}
  #dirRoots button[aria-pressed=true]{background:#163932;color:#8de6cf;border-color:#347263}
  #dirTrail{flex:1;max-height:75px;overflow:auto;color:#82a3b4;overflow-wrap:anywhere}
  #dirTrail button{border:none;background:transparent;white-space:normal;overflow-wrap:anywhere;padding:4px 6px;color:#cbe3e7}
  #dirTrail button:hover{text-decoration:underline}
  #dirBody{overflow:auto;border:1px solid #263946;border-radius:8px;background:#09121b}
  #dirList button{display:flex;gap:12px;align-items:center;text-align:left;width:100%;white-space:normal;overflow-wrap:anywhere;background:transparent;border:0;border-radius:0;padding:11px 14px}
  #dirList button:hover,#dirList button:focus-visible{background:#1b303a;outline-offset:-2px}
  #dirList button::before{content:"";width:17px;height:13px;flex:none;background:#78d6c3;clip-path:polygon(0 0,40% 0,55% 18%,100% 18%,100% 100%,0 100%)}
  #dirList button::after{content:"›";margin-left:auto;color:#87a6b9}
  #dirStatus:not(:empty){padding:24px;text-align:center;color:#a7bbc7}
  #dirPath{font:13px/1.5 monospace;max-height:72px;overflow:auto;overflow-wrap:anywhere;color:#9ddcca}
  </style>
  <dialog aria-label="Welcome to TomoSpace"><main>
    <header><span><b>◈</b> TOMOSPACE</span><span>V 0.7.7</span></header>
    <section>
      <div id="home">
        <h1>Tomo<b>Space</b></h1>
        <small>CRYO-ET  /  VOLUME EXPLORER</small>
        <div class="actions"><button class="primary" id="newProject">+ New Project</button><button id="importProject">↗ Import Project</button></div>
        <button class="link" id="resume"></button>
      </div>
      <form hidden>
        <button type="button" class="link" id="welcomeBack">← Back</button>
        <h2></h2>
        <label id="nlabel">Project name<input id="name" maxlength="64" placeholder="e.g. Zooxanthellae" autocomplete="off"></label>
        <label><span id="pathLabel"></span><span class="line"><input id="path" spellcheck="false"><button id="pick" type="button">Browse…</button></span></label>
        <div id="preview"></div>
        <div id="sources">
          <input type="file" accept=".tsp" id="welcomeFile" hidden>
          <div class="line"><button type="button" id="chooseTsp">Choose .tsp…</button><span id="fileName" style="overflow-wrap:anywhere" role="status"></span></div>
          <button type="button" class="link" id="savedList">Browse saved projects &amp; recovery →</button>
        </div>
        <button type="submit" class="primary" id="go"></button>
      </form>
      <div role="alert" id="error"></div>
    </section>
    <svg viewBox="0 0 500 500" aria-hidden="true">
      <g fill="none" stroke="#507982" stroke-width=".7" opacity=".5">
      <circle cx="250" cy="250" r="219" stroke-dasharray="1 7"/>
      <path d="M20 250H480M250 20V480M93 93L407 407" stroke-dasharray="2 7"/></g>
      <g id="shell" transform="rotate(-23 250 250)" fill="none" stroke="#7de5cb"></g>
      <path d="M34 70h18M43 61v18M445 432h18M454 423v18" stroke="#659b9e"/>
    </svg>
    <footer><span>WORKSPACE</span><span>XY / XZ / YZ</span></footer>
  </main></dialog>
  <dialog id="folderBrowser" aria-labelledby="dirHeading">
    <div class="dirTop"><strong id="dirHeading">Select folder</strong><button id="cancelFolder">Cancel</button></div>
    <div id="dirRoots" aria-label="Server locations"></div>
    <div class="dirTop"><button id="dirUp">↑ Up</button><nav id="dirTrail" aria-label="Folder path"></nav></div>
    <input id="dirFilter" type="search" placeholder="Filter folders" aria-label="Filter folders">
    <div id="dirBody"><div id="dirList"></div><div id="dirStatus" role="status"></div></div>
    <div class="dirTop"><output id="dirPath"></output><button class="primary" id="useFolder">Select Folder</button></div>
  </dialog>
`;
  // Contour stack with a highlighted central section.
  for(let i=-22;i<=22;i++){
    const z=i/23,scale=Math.sqrt(1-z*z);
    let d='';
    for(let j=0;j<192;j++){
      const t=j*Math.PI/96,r=scale*(1+.087*Math.sin(3*t+z*3)+.038*Math.cos(5*t-2*z)+.02*Math.sin(9*t+z));
      d+=(j?'L':'M')+(250+175*r*Math.cos(t)).toFixed(1)+' '+(250+158*z+67*r*Math.sin(t)).toFixed(1);
    }
    const line=document.createElementNS('http://www.w3.org/2000/svg','path');
    line.setAttribute('d',d+'Z');
    line.setAttribute('stroke-opacity',i? .47-.29*Math.abs(z):1);
    line.setAttribute('stroke-width',i? .85:2);
    if(!i)line.setAttribute('fill','#72ead918');
    q('#shell').append(line);
  }
  const dialog=q('dialog'),path=q('#path'),name=q('#name'),file=q('#welcomeFile');
  let mode,handle,busy=false,serverFile=null;
  const remote=cfg?.desktop===false;
  if(remote){
    q('#chooseTsp').textContent='Choose server .tsp…'
    const upload=document.createElement('button')
    upload.type='button';upload.className='link';upload.textContent='Import from this computer…'
    upload.onclick=()=>file.click();q('#sources').append(upload)
  }
  const resume=q('#resume');
  resume.textContent=cfg?'Continue in '+cfg.path+' →':'Continue with browser downloads →';
  resume.title=cfg?.path||'';
  if(cfg?.projectFirst)resume.hidden=true;
  const preview=()=>{
    const base=path.value.trim(),sep=base.includes('\\')?'\\':'/';
    q('#preview').textContent=mode==='new'?
      (base+(base.endsWith(sep)?'':sep)+(name.value.trim()||'Project name')+' · Creates Project, Library, Volume, Image, Measure, ROI, Model, Selection and Summary. Save a .tsp after adding data.'):'';
  };
  function screen(next){
    mode=next;
    q('#home').hidden=!!mode;q('form').hidden=!mode;
    q('#error').textContent='';
    if(!mode){q('#newProject').focus();return}
    const create=mode==='new';
    q('h2').textContent=create?'New Project':'Import Project';
    q('#nlabel').hidden=!create;q('#sources').hidden=create;
    q('#pathLabel').textContent=create?'Workspace · Choose a parent folder':'Workspace · Choose the project root';
    q('#go').textContent=create?'Create project →':'Done';
    q('#go').disabled=!create;q('#fileName').textContent='No project selected';
    path.value=cfg?.path||'';path.readOnly=!cfg;handle=null;file.value='';serverFile=null;

    preview();(create?name:path).focus();
  }
  q('#newProject').onclick=()=>screen('new');
  q('#importProject').onclick=()=>screen('import');
  q('#welcomeBack').onclick=()=>screen('');
  path.oninput=()=>{if(serverFile){serverFile=null;q('#fileName').textContent='No project selected';q('#go').disabled=true}preview()};name.oninput=preview;
  dialog.oncancel=e=>{e.preventDefault();if(!busy)screen('')};
  dialog.onkeydown=e=>e.stopPropagation();
  async function run(fn){
    if(busy)return;
    busy=true;q('#error').textContent='';
    const controls=root.querySelectorAll('button,input');
    controls.forEach(el=>el.disabled=true);
    try{await fn()}catch(e){if(e.name!=='AbortError')q('#error').textContent=e.message}
    finally{busy=false;controls.forEach(el=>el.disabled=false);q('#go').disabled=mode==='import'&&!file.files.length&&!serverFile}
  }
  q('#chooseTsp').onclick=()=>remote?window.pickServerProject(cfg,path.value.trim(),item=>{
    serverFile=item;file.value='';path.value=item.path
    q('#fileName').textContent=(item.archive?'Recovery · ':'')+item.name
    q('#go').disabled=false;q('#error').textContent='';q('#go').focus()
  }):file.click();
  file.onchange=()=>{serverFile=null;
    q('#fileName').textContent=file.files[0]?.name||'No project selected';
    q('#error').textContent='';
    q('#go').disabled=!file.files.length;
  };
  q('#savedList').onclick=()=>run(()=>start(true));
  const api=cfg&&new VolumeAPI(cfg.key,cfg.dir||cfg.directory);
  const browser=q('#folderBrowser'),list=q('#dirList'),filter=q('#dirFilter'),accept=q('#useFolder')
  let roots=[],current='',ticket=0
  function dirButton(label,action){
    const button=document.createElement('button')
    button.type='button';button.textContent=label;button.title=label;button.onclick=action
    return button
  }
  filter.oninput=()=>{
    const value=filter.value.trim().toLowerCase()
    let matches=0
    for(const item of list.children){
      item.hidden=!item.textContent.toLowerCase().includes(value)
      if(!item.hidden)matches++
    }
    q('#dirStatus').textContent=matches?'':list.children.length?'No matching folders':'No subfolders'
  }
  async function visit(index,folder){
    const id=++ticket
    current='';accept.disabled=true;filter.value='';filter.disabled=true
    list.replaceChildren();q('#dirStatus').textContent='Reading folders…'
    const base=roots[index],parts=folder?folder.split('/'):[]
    const crumbs=q('#dirTrail')
    crumbs.replaceChildren(dirButton(base,()=>visit(index,'')))
    parts.forEach((part,i)=>crumbs.append(' / ',dirButton(part,()=>visit(index,parts.slice(0,i+1).join('/')))))
    q('#dirUp').disabled=!parts.length
    q('#dirUp').onclick=()=>visit(index,parts.slice(0,-1).join('/'))
    Array.from(q('#dirRoots').children).forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
    const full=base+(folder?'/'+folder:'')
    q('#dirPath').textContent=full
    try{
      const data=await (await api.request('/stream/browse',{root:index,folder,foldersOnly:true})).json()
      if(id!==ticket)return
      const nodes=document.createDocumentFragment()
      for(const entry of data)if(entry.dir)
        nodes.append(dirButton(entry.name,()=>visit(index,folder?folder+'/'+entry.name:entry.name)))
      list.replaceChildren(nodes);list.scrollTop=0
      current=full;filter.disabled=false;accept.disabled=false;filter.oninput()
    }catch(err){
      if(id===ticket)q('#dirStatus').textContent=err.message
    }
  }
  browser.onkeydown=e=>e.stopPropagation()
  browser.onclose=()=>{ticket++;current='';q('#pick').focus()}
  q('#cancelFolder').onclick=()=>browser.close()
  accept.onclick=()=>{
    if(!current)return
    path.value=current;path.oninput();browser.close()
  }
  async function showFolders(){
    const id=++ticket
    current='';accept.disabled=filter.disabled=q('#dirUp').disabled=true
    filter.value='';list.replaceChildren();q('#dirRoots').replaceChildren();q('#dirTrail').replaceChildren()
    q('#dirPath').textContent='';q('#dirStatus').textContent='Loading locations…'
    q('#dirHeading').textContent=mode==='new'?'Select parent folder':'Select project folder'
    browser.showModal()
    try{
      const locations=await (await api.request('/stream/roots',{})).json()
      if(id!==ticket)return
      roots=locations
      if(!roots.length)throw Error('No configured locations. Cancel and enter an absolute path.')
      const start=path.value.trim().replace(/\/+$/,'')
      let index=-1
      roots.forEach((base,i)=>{
        q('#dirRoots').append(dirButton(base,()=>visit(i,'')))
        if((start===base||start.startsWith(base+'/'))&&(index<0||base.length>roots[index].length))index=i
      })
      await visit(Math.max(index,0),index<0?'':start.slice(roots[index].length+1))
    }catch(err){if(id===ticket)q('#dirStatus').textContent=err.message}
  }
  q('#pick').onclick=()=>cfg?.desktop===false?showFolders():run(async()=>{
    if(cfg){
      const res=await fetch('/pick/output',{method:'POST',headers:{'X-TomoSpace':cfg.key,'X-Directory':api.dir},body:''});
      if(!res.ok)throw Error('Folder picker unavailable. Enter the full path.');
      const value=await res.text();if(value)path.value=value;
    }else{
      if(!window.showDirectoryPicker)throw Error('Use the desktop launcher, Chrome or Edge to select a folder.');
      handle=await showDirectoryPicker({mode:'readwrite'});path.value=handle.name;
    }
    preview();
  });
  async function start(browse=false){
    if(mode==='import'&&!browse&&serverFile){
      const ws=await window.openServerProject(cfg,serverFile)
      if(!/^TSP2[a-f0-9]{32}\n$/.test(await ws.source.slice(0,37).text()))throw Error('Invalid server project header.')
      await enter({...ws,title:'',importing:true});dialog.close();host.remove();return
    }
    const title=mode==='new'?name.value.trim():'',source=mode==='import'&&!browse?file.files[0]:null;
    if(mode==='import'&&!browse&&!source)throw Error('Choose a .tsp file first.');
    if(mode==='new'&&(!/^[\p{L}\p{N}_(). -]{1,64}$/u.test(title)||title.endsWith('.')||title.startsWith('.')))throw Error('Enter a valid project name.');
    if(source&&!/^TSP2[a-f0-9]{32}\n$/.test(await source.slice(0,37).text()))throw Error('Choose a valid TomoSpace .tsp file.');
    let dest={};
    if(cfg){
      dest=await (await api.request('/workspace/prepare',{path:mode?path.value.trim():cfg.path,name:title,remember:!!mode})).json();
    }else if(mode){
      if(!handle)throw Error('Choose a workspace first.');
      let dir=handle;
      if(title){
        for await(const key of dir.keys())if(key.toLowerCase()===title.toLowerCase())throw Error('Folder already exists.');
        dir=await dir.getDirectoryHandle(title,{create:true});
      }
      for(const key of 'Project Library Volume Image Measure ROI Model Selection Summary'.split(' '))await dir.getDirectoryHandle(key,{create:true});
      dest.handle=dir;
    }
    await enter({...dest,title,source,importing:mode==='import'});
    dialog.close();host.remove();
  }
  q('form').onsubmit=e=>{e.preventDefault();run(start)};
  resume.onclick=()=>run(start);
  dialog.showModal();
};
// Shared between the outer launcher and the analysis frame. Only explicit
// server selections are sent to the workspace and project APIs.
window.pickServerProject = function(cfg, initial, selected) {
  const api=new VolumeAPI(cfg.key,cfg.dir||cfg.directory)
  const host=document.createElement('div')
  host.id='serverProjects'
  const shadow=host.attachShadow({mode:'open'})
  shadow.innerHTML=`<style>
    dialog{background:#101922;color:#dbe8f1;border:1px solid #36485a;width:min(660px,88vw);padding:22px;border-radius:14px;font:14px/1.5 system-ui;color-scheme:dark}
    dialog::backdrop{background:#020811d9}header,section,nav{display:flex;align-items:center;gap:9px;margin-bottom:12px}
    header{justify-content:space-between}button,input{font:inherit;border:1px solid #36485a;background:#192733;color:inherit;padding:7px 12px;border-radius:6px}
    button{cursor:pointer}button:hover{background:#20454a}input{flex:1;min-width:0}nav{overflow:auto}
    nav button{white-space:nowrap}main{height:min(48vh,420px);overflow:auto}main button{width:100%;display:block;text-align:left;margin:4px 0;overflow-wrap:anywhere}
    output{display:block;color:#99acc0;margin-bottom:8px;overflow-wrap:anywhere}.file{color:#78ebd1}.backup{color:#f7c080}
  </style><dialog aria-label="Open server project"><header><strong>Open project · Linux server</strong><button id="cancel">Cancel</button></header>
  <section><button id="up">Up</button><input id="where" aria-label="Server workspace"><button id="go">Go</button></section>
  <nav></nav><output role="status"></output><main></main></dialog>`
  document.body.append(host)
  const q=s=>shadow.querySelector(s), box=q('dialog'), list=q('main'), where=q('#where'),status=q('output')
  let ticket=0
  function button(text,fn,cls=''){
    const b=document.createElement('button')
    b.textContent=text;b.onclick=fn;b.className=cls
    return b
  }
  async function visit(path){
    const id=++ticket
    list.replaceChildren();where.value=path;status.textContent='Reading server folder…'
    q('#up').disabled=true
    try{
      const result=await (await api.request('/workspace/projects',{path})).json()
      if(id!==ticket)return
      where.value=result.path
      q('#up').disabled=!result.up;q('#up').onclick=()=>visit(result.up)
      q('nav').replaceChildren(...result.roots.map(p=>button(p,()=>visit(p))))
      status.textContent=result.files.length?'Saved projects · '+result.path+'/Project/':'No saved projects here. Open a workspace folder below.'
      for(const f of result.files){
        list.append(button((f.archive?'Recovery · ':'')+f.name+'   ·   '+new Date(f.time).toLocaleString('en-GB'),()=>{
          box.close();selected({...f,path:result.path})
        },f.archive?'backup':'file'))
      }
      for(const name of result.folders)list.append(button('›  '+name+'/',()=>visit(result.path+'/'+name)))
      list.scrollTop=0
    }catch(e){if(id===ticket)status.textContent=e.message}
  }
  q('#cancel').onclick=()=>box.close()
  q('#go').onclick=()=>visit(where.value.trim())
  where.onkeydown=e=>{if(e.key==='Enter')q('#go').click()}
  box.onclose=()=>{ticket++;host.remove()}
  box.showModal();visit(initial||cfg.path)
}
window.openServerProject = async function(cfg,selection){
  const api=new VolumeAPI(cfg.key,cfg.dir||cfg.directory)
  const dest=await (await api.request('/workspace/prepare',{path:selection.path,remember:false})).json()
  const res=await fetch('/project/open',{method:'POST',headers:{'X-TomoSpace':cfg.key,'X-Directory':dest.key},
    body:(selection.archive?'archive:':'')+selection.name})
  if(!res.ok)throw Error((await res.text()).slice(0,300)||'Unable to open server project')
  return {...dest,source:await res.blob()}
}
