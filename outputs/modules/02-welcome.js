// Shared 5-theme palette for Shadow-DOM popups (Welcome, FolderBrowser, ServerPickers)
const _TS_THEMES = {
  classic: { bg:'#0a0d11', panel:'#191f27', raised:'#262f3a', surface:'#0e151f', line:'#394452', text:'#dce2ea', soft:'#99a9bb', accent:'#64dec8', active:'#173939', ink:'#091d1d', warn:'#f7c080', backdrop:'rgba(3,8,16,0.82)', scheme:'dark' },
  polar:   { bg:'#080f22', panel:'#121e36', raised:'#203355', surface:'#0b152a', line:'#385178', text:'#e1efff', soft:'#a4beda', accent:'#80caff', active:'#173e63', ink:'#082034', warn:'#ffd27d', backdrop:'rgba(4,9,22,0.82)', scheme:'dark' },
  iris:    { bg:'#14111e', panel:'#231e31', raised:'#372e4a', surface:'#191426', line:'#52466f', text:'#f5ecff', soft:'#c4b5da', accent:'#c7a6ff', active:'#493862', ink:'#26163a', warn:'#f7c080', backdrop:'rgba(12,9,20,0.82)', scheme:'dark' },
  ember:   { bg:'#161411', panel:'#24211e', raised:'#38322d', surface:'#1c1915', line:'#524941', text:'#f8f0df', soft:'#cdbda9', accent:'#ffd078', active:'#514129', ink:'#271b09', warn:'#ffb593', backdrop:'rgba(14,11,8,0.82)', scheme:'dark' },
  paper:   { bg:'#c2cedb', panel:'#edf2f7', raised:'#ffffff', surface:'#f7fafc', line:'#acbccd', text:'#172e48', soft:'#455c72', accent:'#005e75', active:'#c7e6ea', ink:'#ffffff', warn:'#a86408', backdrop:'rgba(23,46,72,0.45)', scheme:'light' }
};
function _tsApplyTheme(host, forceId) {
  let id = forceId || document.documentElement.dataset.theme;
  if (!id) { try { id = localStorage.getItem('TomoSpace.theme') || 'classic'; } catch { id = 'classic'; } }
  if (!_TS_THEMES[id]) id = 'classic';
  if (document.documentElement.dataset.theme !== id) document.documentElement.dataset.theme = id;
  const pal = _TS_THEMES[id];
  if (!host) return;
  host.style.setProperty('--ui-bg', pal.bg);
  host.style.setProperty('--ui-panel', pal.panel);
  host.style.setProperty('--ui-raised', pal.raised);
  host.style.setProperty('--ui-surface', pal.surface);
  host.style.setProperty('--ui-line', pal.line);
  host.style.setProperty('--ui-text', pal.text);
  host.style.setProperty('--ui-soft', pal.soft);
  host.style.setProperty('--ui-accent', pal.accent);
  host.style.setProperty('--ui-active', pal.active);
  host.style.setProperty('--ui-ink', pal.ink);
  host.style.setProperty('--ui-warn', pal.warn);
  host.style.setProperty('--ui-backdrop', pal.backdrop);
  host.style.setProperty('--ui-scheme', pal.scheme);
}
window._tsApplyTheme = _tsApplyTheme;
(function _tsSyncServerThemeOnBoot() {
  try {
    const saved = localStorage.getItem('TomoSpace.theme');
    if (saved && _TS_THEMES[saved]) document.documentElement.dataset.theme = saved;
  } catch {}
  if (location.protocol.startsWith('http')) {
    fetch('/prefs', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(p => {
      if (p && p.theme && _TS_THEMES[p.theme]) {
        try { localStorage.setItem('TomoSpace.theme', p.theme); } catch {}
        document.documentElement.dataset.theme = p.theme;
        const tm = document.getElementById('themeMenu');
        if (tm && tm.value !== p.theme) tm.value = p.theme;
        const w = document.getElementById('workspaceWelcome');
        if (w) _tsApplyTheme(w, p.theme);
      }
    }).catch(() => {});
  }
})();

// A visual revision can ship on the unchanged server version.
const uiRevision=document.documentElement.dataset.uiRevision||'';
document.title+=uiRevision;
const demoStatus=document.getElementById('status');
if(demoStatus?.textContent.startsWith('Demo ·'))demoStatus.textContent+=uiRevision;

// Shared startup screen. Keep styles isolated from both workbenches.
window.welcomeProject = function (cfg, enter) {
  const host = document.createElement('div');
  host.id='workspaceWelcome';
  _tsApplyTheme(host);
  document.body.append(host);
  const root = host.attachShadow({mode:'open'});
  const q = s => root.querySelector(s);
  root.innerHTML = `
  <style>
  *{box-sizing:border-box}
  dialog{border:0;color:var(--ui-text);background:radial-gradient(ellipse at 68% 48%,color-mix(in srgb,var(--ui-accent) 12%,transparent) 0%,transparent 52%),var(--ui-bg);margin:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;font:14px/1.55 system-ui,sans-serif;color-scheme:var(--ui-scheme,dark)}
  dialog::backdrop{background:var(--ui-bg)}
  main{position:relative;min-height:100%;display:grid;align-items:center;grid-template-columns:1fr 1fr;max-width:1240px;margin:auto;padding:80px 6%}
  section{position:relative;z-index:1;max-width:440px}
  small,footer,header{font:11px ui-monospace,monospace;letter-spacing:2px;color:var(--ui-soft)}
  header,footer{position:absolute;left:6%;right:6%;display:flex;align-items:center;justify-content:space-between}
  header{top:34px}footer{bottom:34px;color:var(--ui-soft)}
  h1{font-size:clamp(44px,6vw,82px);letter-spacing:-.06em;font-weight:550;line-height:1.1;margin:0 0 14px;color:var(--ui-text)}
  h2{font-size:33px;letter-spacing:-1px;font-weight:500;margin:14px 0;color:var(--ui-text)}
  b{color:var(--ui-accent);font-weight:500}
  p,label{display:block;color:var(--ui-soft);margin:12px 0}
  button,input,select{font:inherit;color:var(--ui-text);border:1px solid var(--ui-line);border-radius:7px;background:var(--ui-raised);padding:12px 15px;min-width:0}
  input,select{width:100%;background:var(--ui-surface)}button{cursor:pointer;white-space:nowrap;font-weight:500}
  button:hover:not(:disabled){border-color:var(--ui-accent);color:var(--ui-accent);background:var(--ui-active)}
  #go:disabled{background:var(--ui-raised);color:var(--ui-soft);cursor:default;opacity:.55}button:disabled{opacity:.55;cursor:wait}
  :focus-visible{outline:2px solid var(--ui-accent);outline-offset:3px}
  .actions{display:flex;gap:12px;margin:36px 0 22px;flex-wrap:wrap}
  .primary{background:var(--ui-accent);color:var(--ui-ink);border-color:var(--ui-accent);font-weight:600}
  .primary:hover:not(:disabled){filter:brightness(1.08);background:var(--ui-accent);color:var(--ui-ink)}
  .link{padding:6px 0;color:var(--ui-soft);border:0;background:none;text-align:left;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .link:hover:not(:disabled){background:none;color:var(--ui-accent)}
  .line{display:flex;align-items:center;gap:8px;margin-top:6px}
  #preview{font:12px/1.7 monospace;overflow-wrap:anywhere;color:var(--ui-accent)}
  #error{color:var(--ui-warn);overflow-wrap:anywhere}
  svg{width:100%;overflow:visible}
  [hidden]{display:none!important}
  @media(max-width:850px){main{grid-template-columns:1fr}svg{position:absolute;right:6%;top:12%;width:48%;opacity:.18}footer,header{letter-spacing:1px}section{max-width:100%;min-width:0}}
  #folderBrowser{margin:auto;width:min(680px,94vw);height:min(560px,92dvh);border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel);color:var(--ui-text);padding:18px;box-shadow:0 24px 90px rgba(0,0,0,.45)}
  #folderBrowser[open]{display:grid;grid-template-rows:auto auto auto auto minmax(0,1fr) auto;gap:10px}
  #folderBrowser::backdrop{background:var(--ui-backdrop)}
  #folderBrowser button,#folderBrowser input{font-size:13px;padding:8px 12px}
  #folderBrowser button:disabled{cursor:default}
  .dirTop,#dirRoots{display:flex;align-items:center;gap:8px;justify-content:space-between}
  #dirRoots{justify-content:start;overflow:auto;flex-shrink:0}
  #dirRoots button[aria-pressed=true]{background:var(--ui-active);color:var(--ui-accent);border-color:var(--ui-accent);font-weight:600}
  #dirTrail{flex:1;max-height:75px;overflow:auto;color:var(--ui-soft);overflow-wrap:anywhere}
  #dirTrail button{border:none;background:transparent;white-space:normal;overflow-wrap:anywhere;padding:4px 6px;color:var(--ui-text)}
  #dirTrail button:hover{text-decoration:underline;background:transparent;color:var(--ui-accent)}
  #dirBody{overflow:auto;border:1px solid var(--ui-line);border-radius:8px;background:var(--ui-surface)}
  #dirList button{display:flex;gap:12px;align-items:center;text-align:left;width:100%;white-space:normal;overflow-wrap:anywhere;background:transparent;border:0;border-radius:0;padding:11px 14px;color:var(--ui-text)}
  #dirList button:hover,#dirList button:focus-visible{background:var(--ui-active);color:var(--ui-accent);outline-offset:-2px}
  #dirList button::before{content:"";width:17px;height:13px;flex:none;background:var(--ui-accent);clip-path:polygon(0 0,40% 0,55% 18%,100% 18%,100% 100%,0 100%)}
  #dirList button::after{content:"›";margin-left:auto;color:var(--ui-soft)}
  #dirStatus:not(:empty){padding:24px;text-align:center;color:var(--ui-soft)}
  #dirPath{font:13px/1.5 monospace;max-height:72px;overflow:auto;overflow-wrap:anywhere;color:var(--ui-accent)}
  .stepTag{font:600 10.5px/1 system-ui;letter-spacing:.12em;text-transform:uppercase;color:var(--ui-accent);margin-right:6px}
  .chipRow{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;max-height:92px;overflow:auto}
  .chipBtn{padding:5px 10px;font-size:12px;border-radius:999px;background:var(--ui-raised);border:1px solid var(--ui-line);color:var(--ui-text);cursor:pointer}
  .chipBtn:hover{border-color:var(--ui-accent);color:var(--ui-accent);background:var(--ui-active)}
  .chipBtn.active{background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent);font-weight:600}
  .chipBtn.newDate{border-style:dashed;color:var(--ui-accent)}
  #dateHint{font-size:11.5px;color:var(--ui-soft);min-height:1.3em}
  #managedRows,#recentSessions{max-height:130px;overflow:auto}#manageScope select{color:inherit;background:var(--ui-surface);padding:9px;border:1px solid var(--ui-line);border-radius:6px;width:100%} #manageScope .line{margin:4px 0} form{max-height:74vh;overflow:auto;padding-right:6px}
  .stepRow{display:grid;grid-template-columns:1fr 165px;gap:10px;align-items:end}
  </style>
  <dialog aria-label="Welcome to TomoSpace"><main>
    <header><span><b>◈</b> TOMOSPACE</span><span>V 0.11.1${uiRevision}</span></header>
    <section>
      <div id="home">
        <h1>Tomo<b>Space</b></h1>
        <small>CRYO-ET  /  VOLUME EXPLORER</small>
        <div class="actions"><button class="primary" id="newProject">+ New Session</button><button id="importProject">↗ Open Session</button></div>
        <div id="recentSessions" class="chipRow"></div>
        <button class="link" id="welcomeConvert">Particle Converter</button><button class="link" id="resume"></button>
      </div>
      <form hidden>
        <button type="button" class="link" id="welcomeBack">← Back</button>
        <h2></h2>
        <label><span id="pathLabel"></span><span class="line"><input id="path" spellcheck="false"><button id="pick" type="button">Browse…</button></span></label>
        <div class="stepRow" id="sessionStepRow">
          <label id="nlabel"><span><b class="stepTag">Step 1</b>Project</span><input id="name" maxlength="64" autocomplete="off"></label>
          <label id="dlabel"><span><b class="stepTag">Step 2</b>Date</span><input id="sessionDate" type="date"></label>
        </div>
        <div id="sessionChips" class="chipRow" hidden></div>
        <div id="dateChips" class="chipRow" hidden></div>
        <div id="manageScope">
          <div class="stepRow"><label>Session name<input id="sessionLabel" maxlength="64" placeholder="New label for Rename / Duplicate"></label>
          <label>Scope<select id="sessionScope"><option value="date">One date</option><option value="project">All dates</option></select></label></div>
          <label id="sourceSelect">Data source<select id="sessionSource"><option value="empty">Import new tomograms</option><option value="reuse">Use existing tomograms</option><option value="library">Select from Library</option></select></label>
          <div id="managedRows"></div>
        </div>
        <div id="dateHint"></div>
        <div id="preview"></div>
        <div id="sources">
          <input type="file" accept=".tsp" id="welcomeFile" hidden>
          <div class="line"><button type="button" id="chooseTsp">Choose .tsp…</button><span id="fileName" style="overflow-wrap:anywhere" role="status"></span></div>
          <button type="button" class="link" id="savedList">Browse saved sessions &amp; recovery →</button>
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
    <div class="dirTop"><input id="dirDirect" type="text" spellcheck="false" placeholder="Type or paste full path, then press Enter…" style="flex:1;min-width:0"><button id="dirDirectGo" type="button">Go</button></div>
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
  q('#welcomeConvert').onclick=()=>{
    if(document.getElementById('particleConverter'))document.getElementById('particleConverter').showModal()
    else{const u=new URL(location.href);u.searchParams.set('full','1');u.hash='converter';window.open(u,'_blank','noopener')}
  };
  const resume=q('#resume');
  resume.textContent=cfg?'Continue in '+cfg.path+' →':'Continue with browser downloads →';
  resume.title=cfg?.path||'';
  if(cfg?.projectFirst)resume.hidden=true;
  const dateEl=q('#sessionDate'),sessionChips=q('#sessionChips'),dateChips=q('#dateChips'),dateHint=q('#dateHint');
  const _pad2 = n => String(n).padStart(2, '0');
  const _sessionTitle = (nm, dt) => {
    const now = new Date();
    const ymd = (dt ? String(dt).replaceAll('-', '') : (now.getFullYear() + _pad2(now.getMonth() + 1) + _pad2(now.getDate())));
    const hhmm = _pad2(now.getHours()) + _pad2(now.getMinutes());
    return nm ? (nm + '_' + ymd + '_' + hhmm) : (ymd + '_' + hhmm);
  };
  const todayIso=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  let knownDates=[],dateFetchTicket=0;
  const scope=q('#sessionScope'),titleField=q('#sessionLabel'),managed=q('#managedRows')
  const recentKey='TS.recent.'+(cfg?.path||'')
  const recent=()=>{try{return JSON.parse(localStorage.getItem(recentKey))||[]}catch{return []}}
  const remember=rec=>{
    try{localStorage.setItem(recentKey,JSON.stringify([rec,...recent().filter(x=>x.path!==rec.path)].slice(0,5)))}catch{}
  }
  const sessionCall=async(action,extra={})=>(await api.request('/workspace/sessions',{
    action,path:path.value,project:name.value.trim(),date:scope.value==='project'?'':dateEl.value,...extra
  })).json()
  let serial=0
  async function showSessions(){
    const id=++serial
    managed.replaceChildren()
    if(!cfg||!mode||!name.value.trim()||mode!=='import')return
    try{
      const rows=await sessionCall('list')
      if(serial!==id)return
      for(const row of rows){
        const line=document.createElement('div');line.className='line'
        const option=(text,fn)=>{
          const b=dirButton(text,fn);b.type='button';b.className='chipBtn';line.append(b);return b
        }
        const choose=option(row.label,()=>{
          serverFile=row;file.value='';q('#fileName').textContent=row.label;syncGoState()
        })
        choose.disabled=row.archived;choose.title=row.path
        for(const action of row.archived?['restore']:['duplicate','rename','archive']){
          option(action[0].toUpperCase()+action.slice(1),()=>run(async()=>{
            if(action==='archive'&&!confirm('Archive this session? It can be restored later.'))return
            const label=titleField.value.trim()
            if(['duplicate','rename'].includes(action)&&!label)throw Error('Enter the new label in Session name first.')
            await sessionCall(action,{id:row.id,label})
            serverFile=null;q('#fileName').textContent='Choose a session';await showSessions()
          }))
        }
        managed.append(line)
      }
    }catch(e){if(id===serial)q('#error').textContent=e.message}
  }
  q('#manageScope').hidden=!cfg
  titleField.oninput=()=>preview()
  scope.onchange=()=>{dateEl.disabled=scope.value==='project';serverFile=null;preview();showSessions()}
  if(cfg)for(const row of recent()){
    const b=dirButton(row.project+' · '+row.label,()=>run(async()=>{
      const ws=await window.openServerProject(cfg,row)
      await enter({...ws,title:'',importing:true});dialog.close();host.remove()
    }))
    b.className='chipBtn';q('#recentSessions').append(b)
  }

  const syncGoState=()=>{
    if(mode==='new'){
      q('#go').textContent='Create session →';
      q('#go').disabled=!name.value.trim()||!dateEl.value||!!(cfg&&!titleField.value.trim());
      return;
    }
    if(mode==='import'){
      if(cfg&&managed.children.length&&!file.files.length&&!serverFile){q('#go').textContent='Choose a session';q('#go').disabled=true;return}
      if(file.files.length){q('#go').textContent='Open local .tsp →';q('#go').disabled=false;return;}
      if(serverFile){q('#go').textContent='Open session →';q('#go').disabled=false;return;}
      const nm=name.value.trim(),dt=dateEl.value.trim();
      if(nm&&dt){
        const hit=knownDates.find(d=>d.date===dt);
        if(hit&&hit.hasTsp){
          q('#go').textContent='Open '+nm+' ('+dt+') →';
          dateHint.textContent='Restores saved session from '+dt+'.';
        }else if(hit){
          q('#go').textContent='Open '+nm+' ('+dt+') →';
          dateHint.textContent='Opens existing empty workspace for '+dt+'.';
        }else{
          q('#go').textContent='Create empty workspace ('+dt+') →';
          dateHint.textContent='New date under “'+nm+'” · creates a clean empty workspace without loading older dates.';
        }
        q('#go').disabled=false;
      }else{
        q('#go').textContent='Open session →';
        q('#go').disabled=true;
        if(!dateHint.textContent)dateHint.textContent='Step 1: pick or enter a project · Step 2: choose an existing date or a new date.';
      }
    }
  };
  const preview=()=>{
    const base=path.value.trim(),sep=base.includes('\\')?'\\':'/';
    const nm=name.value.trim()||'Session',dt=dateEl.value.trim()||todayIso();
    q('#preview').textContent=mode?
      (base+(base.endsWith(sep)?'':sep)+nm+sep+dt+' · Shared Library across dates under '+nm+'/Library.'):'';
    if(cfg&&mode==='new')q('#preview').textContent=[base,nm,scope.value==='date'?dt:'','Sessions',titleField.value].filter(Boolean).join(sep);
    syncGoState();
  };
  async function refreshSessionDates(){
    if(!cfg||!mode)return;
    showSessions();const myTicket=++dateFetchTicket;
    const basePath=path.value.trim()||cfg.path||'';
    const nm=name.value.trim();
    try{
      const info=await (await api.request('/workspace/session-dates',{path:basePath,name:nm})).json();
      if(myTicket!==dateFetchTicket)return;
      knownDates=info.dates||[];
      if(mode){
        sessionChips.replaceChildren();
        const sessList=info.sessions||[];
        sessionChips.hidden=!sessList.length;
        for(const s of sessList){
          const b=document.createElement('button');
          b.type='button';b.className='chipBtn'+(s===nm?' active':'');
          b.textContent=s;
          b.onclick=()=>{name.value=s;serverFile=null;refreshSessionDates();preview();};
          sessionChips.append(b);
        }
        dateChips.replaceChildren();
        dateChips.hidden=!nm;
        if(nm){
          for(const d of knownDates){
            const b=document.createElement('button');
            b.type='button';b.className='chipBtn'+(d.date===dateEl.value?' active':'');
            b.textContent=d.date+(d.hasTsp?' · saved':'');
            b.onclick=()=>{dateEl.value=d.date;serverFile=null;preview();refreshDateChipActive();showSessions();};
            dateChips.append(b);
          }
          const td=todayIso();
          if(!knownDates.some(d=>d.date===td)){
            const nb=document.createElement('button');
            nb.type='button';nb.className='chipBtn newDate'+(dateEl.value===td?' active':'');
            nb.textContent='+ New empty ('+td+')';
            nb.onclick=()=>{dateEl.value=td;serverFile=null;preview();refreshDateChipActive();showSessions();};
            dateChips.append(nb);
          }
        }
      }else{
        sessionChips.hidden=true;dateChips.hidden=true;dateHint.textContent='';
      }
      syncGoState();
    }catch{
      if(myTicket===dateFetchTicket){knownDates=[];sessionChips.hidden=true;dateChips.hidden=true;syncGoState();}
    }
  }
  function refreshDateChipActive(){
    for(const b of dateChips.children)b.classList.toggle('active',b.textContent.includes(dateEl.value));
  }
  function screen(next){
    mode=next;
    q('#home').hidden=!!mode;q('form').hidden=!mode;
    q('#error').textContent='';dateHint.textContent='';
    if(!mode){q('#newProject').focus();return}
    const create=mode==='new';
    q('h2').textContent=create?'New Session':'Open Session';
    q('#sessionStepRow').hidden=false;
    q('#nlabel').hidden=false;q('#sources').hidden=create;
    q('#pathLabel').textContent=create?'Workspace root · Choose parent folder':'Workspace root · Sessions parent folder';
    q('#fileName').textContent='No session selected';
    path.value=cfg?.path||'';path.readOnly=!cfg;handle=null;file.value='';serverFile=null;
    const last=recent()[0]
    name.value=last?.project||'';dateEl.value=last?.date||todayIso();knownDates=[]
    titleField.value=create?'Main':'';scope.value='date';dateEl.disabled=false;q('#sourceSelect').hidden=!create;managed.replaceChildren()
    sessionChips.hidden=true;dateChips.hidden=true;
    preview();refreshSessionDates();name.focus();
  }
  if(window.signOutTomoSpace){
    const logout=document.createElement('button')
    logout.textContent='Sign out'
    logout.onclick=window.signOutTomoSpace
    q('#importProject').after(logout)
  }
  q('#newProject').onclick=()=>screen('new');
  q('#importProject').onclick=()=>screen('import');
  q('#welcomeBack').onclick=()=>screen('');
  path.oninput=()=>{if(serverFile){serverFile=null;q('#fileName').textContent='No session selected';}preview();refreshSessionDates()};
  name.oninput=()=>{if(serverFile){serverFile=null;q('#fileName').textContent='No session selected';}preview();refreshSessionDates()};
  dateEl.oninput=()=>{serverFile=null;refreshDateChipActive();preview();showSessions()};
  name.onkeydown=e=>{if(e.key==='Enter'&&name.value.trim()&&dateEl.value){e.preventDefault();q('#go').click()}};
  dialog.oncancel=e=>{e.preventDefault();if(!busy)screen('')};
  dialog.onkeydown=e=>e.stopPropagation();
  async function run(fn){
    if(busy)return;
    busy=true;q('#error').textContent='';
    const controls=root.querySelectorAll('button,input');
    controls.forEach(el=>el.disabled=true);
    try{await fn()}catch(e){if(e.name!=='AbortError')q('#error').textContent=e.message}
    finally{busy=false;controls.forEach(el=>el.disabled=false);syncGoState()}
  }
  q('#chooseTsp').onclick=()=>remote?window.pickServerProject(cfg,path.value.trim(),item=>{
    serverFile=item;file.value='';path.value=item.path
    q('#fileName').textContent=(item.archive?'Recovery · ':'')+item.name
    q('#go').disabled=false;q('#error').textContent='';q('#go').focus()
  }):file.click();
  file.onchange=()=>{serverFile=null;
    q('#fileName').textContent=file.files[0]?.name||'No session selected';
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
    if(q('#dirDirect'))q('#dirDirect').value=full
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
  async function jumpDirectPath(){
    const raw=(q('#dirDirect')?.value||'').trim().replace(/\/+$/,'');
    if(!raw)return;
    let best=-1;
    roots.forEach((base,i)=>{
      const b=base.replace(/\/+$/,'');
      if((raw===b||raw.startsWith(b+'/'))&&(best<0||b.length>roots[best].length))best=i;
    });
    if(best>=0){
      const b=roots[best].replace(/\/+$/,'');
      await visit(best,raw===b?'':raw.slice(b.length+1));
    }else{
      // Allow jumping directly via /stream/browse with absolute path
      const id=++ticket;
      current='';accept.disabled=true;list.replaceChildren();q('#dirStatus').textContent='Opening path…';
      try{
        const data=await (await api.request('/stream/browse',{root:0,folder:raw,directPath:raw,foldersOnly:true})).json();
        if(id!==ticket)return;
        const nodes=document.createDocumentFragment();
        for(const entry of data)if(entry.dir)
          nodes.append(dirButton(entry.name,()=>{q('#dirDirect').value=raw+'/'+entry.name;jumpDirectPath()}));
        list.replaceChildren(nodes);list.scrollTop=0;
        current=raw;q('#dirPath').textContent=raw;filter.disabled=false;accept.disabled=false;filter.oninput();
      }catch(err){if(id===ticket)q('#dirStatus').textContent=err.message}
    }
  }
  if(q('#dirDirectGo'))q('#dirDirectGo').onclick=jumpDirectPath;
  if(q('#dirDirect'))q('#dirDirect').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jumpDirectPath()}};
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
      if(serverFile.label)remember({...serverFile,project:name.value.trim(),date:dateEl.value})
      if(!/^TSP2[a-f0-9]{32}\n$/.test(await ws.source.slice(0,37).text()))throw Error('Invalid server session header.')
      await enter({...ws,title:'',importing:true});dialog.close();host.remove();return
    }
    const nm=name.value.trim(),dt=dateEl.value.trim();
    if(cfg&&mode==='new'){
      const label=titleField.value.trim(),d=scope.value==='project'?'':dt
      const data=await sessionCall('create',{label})
      const dest=await (await api.request('/workspace/prepare',{path:data.path,remember:false})).json()
      remember({...data,project:nm,date:d})
      await enter({...dest,initial:data,title:label,sessionName:nm,sessionDate:d,source:null,importing:false})
      dialog.close();host.remove()
      const sourceMode=q('#sessionSource').value
      if(sourceMode!=='empty'){
        const inner=document.querySelector('iframe[src*="full=1"]')?.contentDocument
        if(sourceMode==='library')inner?.querySelector('#openLibrary')?.click()
        else if(inner){
          const app=inner.defaultView
          const a=new VolumeAPI(cfg.key,dest.key)
          const records=await(await a.request('/library/list',{lazy:true})).json()
          const selected=records.filter(x=>!d||x.date===d.replaceAll('-',''))
          await app.analysisSession.addRecords(async()=>Promise.all(selected.map(async r=>({...r,...await(await a.request('/library/open',{id:r.id})).json()}))))
        }
      }
      return
    }
    const source=mode==='import'&&!browse?file.files[0]:null;
    if(mode==='import'&&!browse&&!source){
      if(!nm)throw Error('Enter or select a session name (Step 1), or choose a .tsp file.');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(dt))throw Error('Select a valid date (Step 2).');
      if(cfg){
        const hit=knownDates.find(d=>d.date===dt);
        if(hit&&hit.hasTsp&&hit.file){
          const ws=await window.openServerProject(cfg,{path:hit.path,name:hit.file,direct:!!hit.direct,archive:!!hit.archive});
          if(!/^TSP2[a-f0-9]{32}\n$/.test(await ws.source.slice(0,37).text()))throw Error('Invalid server session header.');
          await enter({...ws,title:'',importing:true});dialog.close();host.remove();return;
        }
        const dest=await (await api.request('/workspace/prepare',{path:path.value.trim()||cfg.path,name:nm,date:dt,allowExistingSession:true,remember:true})).json();
        await enter({...dest,title:_sessionTitle(nm,dt),source:null,importing:false});dialog.close();host.remove();return;
      }
    }
    const title=mode==='new'?nm:'',dateArg=mode==='new'?dt:'';
    if(mode==='new'&&(!/^[\p{L}\p{N}_(). -]{1,64}$/u.test(title)||title.endsWith('.')||title.startsWith('.')))throw Error('Enter a valid session name.');
    if(mode==='new'&&!/^\d{4}-\d{2}-\d{2}$/.test(dateArg))throw Error('Select a valid date.');
    if(source&&!/^TSP2[a-f0-9]{32}\n$/.test(await source.slice(0,37).text()))throw Error('Choose a valid TomoSpace .tsp file.');
    let dest={};
    if(cfg){
      dest=await (await api.request('/workspace/prepare',{path:mode?path.value.trim():cfg.path,name:title,date:dateArg,allowExistingSession:false,remember:!!mode})).json();
    }else if(mode){
      if(!handle)throw Error('Choose a workspace first.');
      let dir=handle;
      if(title){
        dir=await dir.getDirectoryHandle(title,{create:true});
        if(dateArg)dir=await dir.getDirectoryHandle(dateArg,{create:true});
      }
      for(const key of 'Project Library Volume Image Measure ROI Model Selection Summary'.split(' '))await dir.getDirectoryHandle(key,{create:true});
      dest.handle=dir;
    }
    await enter({...dest,title:title&&dateArg?_sessionTitle(title,dateArg):title,source,importing:mode==='import'});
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
  _tsApplyTheme(host)
  const shadow=host.attachShadow({mode:'open'})
  shadow.innerHTML=`<style>
    dialog{background:var(--ui-panel);color:var(--ui-text);border:1px solid var(--ui-line);width:min(660px,88vw);padding:22px;border-radius:14px;font:14px/1.5 system-ui;color-scheme:var(--ui-scheme,dark);box-shadow:0 20px 60px rgba(0,0,0,.35)}
    dialog::backdrop{background:var(--ui-backdrop)}header,section,nav{display:flex;align-items:center;gap:9px;margin-bottom:12px}
    header{justify-content:space-between}button,input{font:inherit;border:1px solid var(--ui-line);background:var(--ui-raised);color:var(--ui-text);padding:7px 12px;border-radius:6px}
    input{flex:1;min-width:0;background:var(--ui-surface)}input:focus{outline:none;border-color:var(--ui-accent)}
    button{cursor:pointer}button:hover:not(:disabled){background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}nav{overflow:auto;flex-wrap:wrap}
    nav button{white-space:nowrap;font-size:12px;padding:4px 9px}main{height:min(48vh,420px);overflow:auto;border:1px solid var(--ui-line);border-radius:8px;padding:6px;background:var(--ui-surface)}
    main button{width:100%;display:block;text-align:left;margin:3px 0;overflow-wrap:anywhere;border-color:transparent;background:transparent}
    main button:hover{background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}
    output{display:block;color:var(--ui-soft);margin-bottom:8px;overflow-wrap:anywhere;font-size:12px}.file{color:var(--ui-accent)}.backup{color:var(--ui-warn)}
  </style><dialog aria-label="Open server session"><header><strong>Open session · Linux server</strong><button id="cancel">Cancel</button></header>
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
      status.textContent=result.files.length?'Saved sessions · '+result.path+'/Project/':'No saved sessions here. Open a workspace folder below.'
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
window.pickServerFolder = function(cfg, initial, selected) {
  const api = new VolumeAPI(cfg.key, cfg.dir || cfg.directory)
  const host = document.createElement('div')
  host.id = 'serverFolderPicker'
  _tsApplyTheme(host)
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>
    dialog{background:var(--ui-panel);color:var(--ui-text);border:1px solid var(--ui-line);width:min(660px,88vw);padding:20px;border-radius:14px;font:13.5px/1.5 system-ui;color-scheme:var(--ui-scheme,dark);box-shadow:0 20px 60px rgba(0,0,0,.35)}
    dialog::backdrop{background:var(--ui-backdrop)}
    header,section,nav,footer{display:flex;align-items:center;gap:8px;margin-bottom:10px}
    header,footer{justify-content:space-between}footer{margin:12px 0 0}
    button,input{font:inherit;border:1px solid var(--ui-line);background:var(--ui-raised);color:var(--ui-text);padding:6px 12px;border-radius:6px}
    button{cursor:pointer}button:hover:not(:disabled){background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}
    button.primary{background:var(--ui-accent);border-color:var(--ui-accent);color:var(--ui-ink);font-weight:600}
    button.primary:hover{filter:brightness(1.08);background:var(--ui-accent);color:var(--ui-ink)}
    input{flex:1;min-width:0;font-family:Consolas,monospace;font-size:12.5px;background:var(--ui-surface)}
    input:focus{outline:none;border-color:var(--ui-accent)}
    nav{overflow:auto;flex-wrap:wrap}nav button{white-space:nowrap;font-size:12px;padding:4px 9px}
    main{height:min(44vh,380px);overflow:auto;border:1px solid var(--ui-line);border-radius:8px;padding:6px;background:var(--ui-surface)}
    main button{width:100%;display:block;text-align:left;margin:3px 0;overflow-wrap:anywhere;border-color:transparent;background:transparent}
    main button:hover{background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}
    output{display:block;color:var(--ui-soft);margin-bottom:8px;font-size:12px;overflow-wrap:anywhere}
  </style><dialog aria-label="Choose working directory">
    <header><strong>Working Directory · Linux server</strong><button id="cancel">Cancel</button></header>
    <section><button id="up">Up</button><input id="where" aria-label="Server directory path"><button id="go">Go</button></section>
    <nav></nav><output role="status"></output><main></main>
    <footer><span id="curPath" style="font-size:12px;color:var(--ui-soft);overflow-wrap:anywhere"></span><button id="choose" class="primary">Use this folder</button></footer>
  </dialog>`
  document.body.append(host)
  const q = s => shadow.querySelector(s), box = q('dialog'), list = q('main'), where = q('#where'), status = q('output'), curPath = q('#curPath')
  let ticket = 0, currentDir = initial || cfg.path || '/'
  function mkBtn(text, fn) { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; return b }
  async function visit(path) {
    const id = ++ticket
    list.replaceChildren(); where.value = path; status.textContent = 'Reading server folder…'; q('#up').disabled = true
    try {
      const result = await (await api.request('/workspace/projects', { path })).json()
      if (id !== ticket) return
      currentDir = result.path; where.value = result.path; curPath.textContent = result.path
      q('#up').disabled = !result.up; q('#up').onclick = () => visit(result.up)
      q('nav').replaceChildren(...(result.roots || []).map(p => mkBtn(p, () => visit(p))))
      const folders = result.folders || []
      status.textContent = folders.length ? folders.length + ' subfolder(s) · click to enter or press "Use this folder"' : 'No subfolders here · press "Use this folder" to select this directory'
      for (const name of folders) list.append(mkBtn('›  ' + name + '/', () => visit(result.path.replace(/\/+$/, '') + '/' + name)))
      list.scrollTop = 0
    } catch (e) { if (id === ticket) status.textContent = e.message }
  }
  q('#cancel').onclick = () => box.close()
  q('#go').onclick = () => visit(where.value.trim())
  where.onkeydown = e => { if (e.key === 'Enter') q('#go').click() }
  q('#choose').onclick = () => { const p = (where.value.trim() || currentDir); box.close(); selected(p) }
  box.onclose = () => { ticket++; host.remove() }
  box.showModal(); visit(currentDir)
}
window.pickServerMask = function(cfg, linkedMasks, selected) {
  const api = new VolumeAPI(cfg.key, cfg.dir || cfg.directory)
  const host = document.createElement('div')
  host.id = 'serverMaskPicker'
  _tsApplyTheme(host)
  const shadow = host.attachShadow({mode:'open'})
  shadow.innerHTML = `<style>
    dialog{background:var(--ui-panel);color:var(--ui-text);border:1px solid var(--ui-line);width:min(680px,90vw);padding:20px;border-radius:14px;font:13px/1.5 system-ui;color-scheme:var(--ui-scheme,dark);box-shadow:0 20px 60px rgba(0,0,0,.35)}
    dialog::backdrop{background:var(--ui-backdrop)}
    header,section,nav{display:flex;align-items:center;gap:8px;margin-bottom:10px}
    header{justify-content:space-between}
    button,input{font:inherit;border:1px solid var(--ui-line);background:var(--ui-raised);color:var(--ui-text);padding:6px 11px;border-radius:6px}
    button{cursor:pointer}button:hover:not(:disabled){background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}
    input{flex:1;min-width:0;font-family:Consolas,monospace;font-size:12px;background:var(--ui-surface)}
    input:focus{outline:none;border-color:var(--ui-accent)}
    nav{overflow:auto;flex-wrap:wrap}nav button{white-space:nowrap;font-size:12px;padding:4px 9px}
    .linked{margin-bottom:12px;padding:10px;border:1px solid var(--ui-line);background:var(--ui-surface);border-radius:8px}
    .linked strong{display:block;font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:var(--ui-accent);margin-bottom:6px}
    .linked button{width:100%;display:flex;justify-content:space-between;align-items:center;margin:3px 0;background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent);text-align:left;font-weight:500}
    .linked button:hover{filter:brightness(1.08)}
    main{height:min(46vh,380px);overflow:auto;border:1px solid var(--ui-line);border-radius:8px;padding:6px;background:var(--ui-surface)}
    main button{width:100%;display:block;text-align:left;margin:3px 0;overflow-wrap:anywhere;border-color:transparent;background:transparent;padding:6px 9px}
    main button:hover{background:var(--ui-active);border-color:var(--ui-accent);color:var(--ui-accent)}
    .dir{color:var(--ui-soft)}.mrc{color:var(--ui-accent);font-family:Consolas,monospace}
    output{display:block;color:var(--ui-soft);margin-bottom:8px;font-size:12px;overflow-wrap:anywhere}
  </style><dialog aria-label="Open mask from Linux server">
    <header><strong>Open mask · Linux server</strong><button id="cancel">Cancel</button></header>
    <div id="linkedBox" class="linked" hidden><strong>Linked masks for this tomogram</strong><div id="linkedList"></div></div>
    <section><button id="up">Up</button><input id="where" aria-label="Linux folder path" placeholder="/path/to/masks"><button id="go">Go</button></section>
    <nav id="roots"></nav>
    <output role="status"></output>
    <main></main>
  </dialog>`
  document.body.append(host)
  const q = s => shadow.querySelector(s)
  const box = q('dialog'), list = q('main'), where = q('#where'), status = q('output'), rootsNav = q('#roots')
  let ticket = 0, roots = [], curRoot = 0, curFolder = '', curDirect = null

  if (Array.isArray(linkedMasks) && linkedMasks.length) {
    q('#linkedBox').hidden = false
    const ll = q('#linkedList')
    for (const a of linkedMasks) {
      const b = document.createElement('button')
      b.textContent = '★  ' + (a.name || 'Linked mask')
      b.onclick = () => { box.close(); selected({ linked: a }) }
      ll.append(b)
    }
  }

  function makeBtn(text, fn, cls = '') {
    const b = document.createElement('button')
    b.textContent = text; b.onclick = fn; b.className = cls
    return b
  }

  function parentPath(p) {
    const clean = (p || '').replace(/\/+$/, '')
    if (!clean || clean === '/') return null
    const idx = clean.lastIndexOf('/')
    return idx <= 0 ? '/' : clean.slice(0, idx)
  }

  async function visit(opts) {
    const id = ++ticket
    list.replaceChildren()
    status.textContent = 'Reading Linux folder…'
    q('#up').disabled = true
    try {
      let body, displayPath
      if (opts.directPath) {
        curDirect = opts.directPath
        curFolder = ''
        body = { root: 0, folder: opts.directPath, directPath: opts.directPath, foldersOnly: false }
        displayPath = opts.directPath
      } else {
        curDirect = null
        curRoot = opts.root ?? 0
        curFolder = opts.folder || ''
        body = { root: curRoot, folder: curFolder, foldersOnly: false }
        const base = (roots[curRoot] || '').replace(/\/+$/, '')
        displayPath = curFolder ? base + '/' + curFolder : base
      }
      where.value = displayPath
      const entries = await (await api.request('/stream/browse', body)).json()
      if (id !== ticket) return
      const upTarget = curDirect
        ? parentPath(curDirect)
        : (curFolder ? curFolder.split('/').slice(0, -1).join('/') : null)
      q('#up').disabled = upTarget === null
      q('#up').onclick = () => {
        if (curDirect) visit({ directPath: upTarget })
        else visit({ root: curRoot, folder: upTarget })
      }
      const files = entries.filter(e => !e.dir)
      const dirs = entries.filter(e => e.dir)
      status.textContent = files.length
        ? `${files.length} mask/volume file${files.length > 1 ? 's' : ''} · ${displayPath}`
        : `No .mrc/.map/.rec files in ${displayPath}`
      for (const f of files) {
        list.append(makeBtn('▣  ' + f.name, async () => {
          status.textContent = 'Opening ' + f.name + '…'
          try {
            const relBody = curDirect
              ? { root: 0, directPath: curDirect, files: [f.name], folders: [] }
              : { root: curRoot, files: [curFolder ? curFolder + '/' + f.name : f.name], folders: [] }
            const res = await (await api.request('/stream/relink', relBody)).json()
            if (!res || !res[0]) throw Error('Unable to access file on Linux server')
            box.close()
            selected({ serverEntry: res[0] })
          } catch (err) {
            status.textContent = err.message
          }
        }, 'mrc'))
      }
      for (const d of dirs) {
        list.append(makeBtn('›  ' + d.name + '/', () => {
          if (curDirect) visit({ directPath: curDirect.replace(/\/+$/, '') + '/' + d.name })
          else visit({ root: curRoot, folder: curFolder ? curFolder + '/' + d.name : d.name })
        }, 'dir'))
      }
      list.scrollTop = 0
    } catch (e) {
      if (id === ticket) status.textContent = e.message
    }
  }

  q('#cancel').onclick = () => box.close()
  q('#go').onclick = () => {
    const raw = where.value.trim()
    if (raw) visit({ directPath: raw })
  }
  where.onkeydown = e => { if (e.key === 'Enter') q('#go').click() }
  box.onclose = () => { ticket++; host.remove() }
  box.showModal()

  ;(async () => {
    try {
      roots = await (await api.request('/stream/roots', {})).json()
      rootsNav.replaceChildren(...roots.map((r, idx) => makeBtn(r, () => visit({ root: idx, folder: '' }))))
      if (roots.length) visit({ root: 0, folder: '' })
      else if (cfg.path) visit({ directPath: cfg.path })
      else status.textContent = 'Enter a Linux directory path above and click Go.'
    } catch (e) {
      if (cfg.path) visit({ directPath: cfg.path })
      else status.textContent = e.message
    }
  })()
}
window.openServerProject = async function(cfg,selection){
  const api=new VolumeAPI(cfg.key,cfg.dir||cfg.directory)
  const dest=await (await api.request('/workspace/prepare',{path:selection.path,remember:false})).json()
  const res=await fetch('/project/open',{method:'POST',headers:{'X-TomoSpace':cfg.key,'X-Directory':dest.key},
    body:(selection.archive?'archive:':'')+selection.name})
  if(!res.ok)throw Error((await res.text()).slice(0,300)||'Unable to open server project')
  return {...dest,source:await serverSessionBlob(res,(selection.archive?'archive:':'')+selection.name,dest.key)}
}
async function serverSessionBlob(res,file,directory){
  const blob=await res.blob()
  blob.originInfo={file,directory,managed:res.headers.get('X-Managed-Session')==='1',token:res.headers.get('X-Revision'),newer:decodeURIComponent(res.headers.get('X-Recovery')||'')}
  return blob
}
