{
const $=i=>document.getElementById(i),items=new Map(),rows=new Map();
let ready=false,timer,editing=null,sending=false;
// Send to all: state of each GC in the current run (waiting, sending, or the failure reason).
const live=new Map();
// Photos and files to attach with Send to all. Kept only while the page is open.
let files=[];
// Reading GC names with Edge: state of each GC (waiting, working, or the failure reason).
const naming=new Map();let server=false;
const LS='lgu-gc-sender';
const say=t=>{$('msg').textContent=t};
// Accept only Messenger and Facebook https links.
const okLink=s=>{try{const u=new URL(s);return u.protocol==='https:'&&/(^|\.)(facebook\.com|messenger\.com|m\.me)$/.test(u.hostname)&&u.pathname.length>1?u.href:null}catch{return null}};
const sorted=()=>[...items].map(([id,v])=>({id,...v})).sort((a,b)=>(a.at||0)-(b.at||0));
// Save everything in this browser.
const local=()=>{try{localStorage.setItem(LS,JSON.stringify({text:$('text').value,items:[...items]}))}catch{say('Your change was not saved. Try again.')}};
function save(id,v){
  if(v)items.set(id,v);else items.delete(id);
  draw();
  local();
}
const patch=(id,p)=>{const v=items.get(id);if(v)save(id,{...v,...p})};
// Replace @LGU (or the older {LGU}) with the GC name.
const TAG=/(?<![\w.])@LGU\b|\{LGU\}/gi,hasTag=t=>new RegExp(TAG.source,'i').test(t);
const fill=n=>$('text').value.replace(TAG,()=>n);
// Copy text; falls back to the clipboard API.
function copyText(t){
  const old=()=>{const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();let ok=false;try{ok=document.execCommand('copy')}catch{}a.remove();return ok};
  if(old())return Promise.resolve(true);
  try{return navigator.clipboard.writeText(t).then(()=>true,()=>false)}catch{return Promise.resolve(false)}
}
// Runs when a GC link is clicked: copy the message, mark the GC as opened.
// Each GC is sent once per round: Undo or New round allows it again.
let busy=0;
function go(e,id){
  const v=items.get(id);
  if(!v)return;
  if(sending){e.preventDefault();say('Wait until Send to all finishes, or press Stop.');return}
  if(v.done||Date.now()-busy<1500){e.preventDefault();if(v.done)say((v.name||'This GC')+' was already opened. Use Undo to send it again.');return}
  if(!$('text').value.trim()){e.preventDefault();say('Write the announcement first.');$('text').focus();return}
  if(!v.name&&hasTag($('text').value)){e.preventDefault();say('Type the LGU name for this GC first.');rows.get(id)?.querySelector('.lgu').focus();return}
  copyText(fill(v.name)).then(ok=>say(ok?'Opened '+(v.name||'the GC')+'. Press Ctrl+V, then Enter to send.'+(files.length?' Attach your files in the GC too.':''):'Opened '+(v.name||'the GC')+', but the message was not copied. Copy the announcement above, then paste it in the GC.'));
  busy=Date.now();
  setTimeout(()=>patch(id,{done:Date.now()}),0);
}
// Build one row of the GC list.
function mk(id){
  const li=document.createElement('li');
  li.innerHTML='<input type="checkbox"><div class="who"><input class="lgu" type="text" placeholder="Type the LGU name" autocomplete="off"><span class="mute"></span></div><div class="row"><a class="btn" target="_blank" rel="noopener">Send</a><button class="icon" data-a="undo" aria-label="Undo" title="Undo"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.6-6.4L3 9.5"/></svg></button><button class="icon" data-a="edit" aria-label="Edit link" title="Edit link"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button><button class="icon" data-a="del" aria-label="Remove" title="Remove"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>';
  li.querySelector('input').id='pick-'+id;
  li.querySelector('input').onchange=e=>patch(id,{on:e.target.checked});
  li.querySelector('a').onclick=e=>go(e,id);
  // LGU name: saved when you leave the field or press Enter.
  const ni=li.querySelector('.lgu');
  ni.onchange=()=>patch(id,{name:ni.value.trim()});
  ni.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ni.blur()}};
  li.onclick=e=>{const t=e.target.closest('[data-a]'),a=t&&t.dataset.a,v=items.get(id);if(!a||!v)return;
    if(a==='undo'){live.delete(id);patch(id,{done:null,sent:null})}
    if(a==='edit'){editing=id;$('bulk').value=v.name?v.name+', '+v.link:v.link;$('addbtn').textContent='Save changes';numberLines();$('bulk').focus()}
    if(a==='del'){const b=t;if(b.dataset.sure){if(editing===id)endEdit();save(id,null)}else{b.dataset.sure=1;b.title='Click again to remove';b.setAttribute('aria-label','Click again to remove');say('Click the red bin again to remove '+(v.name||'this GC')+'.');setTimeout(()=>{delete b.dataset.sure;b.title='Remove';b.setAttribute('aria-label','Remove')},4000)}}};
  return li;
}
// Refresh the list, the counter and the red button.
function draw(){
  const L=sorted();
  for(const [id,el] of rows)if(!items.has(id)){el.remove();rows.delete(id)}
  L.forEach((v,i)=>{
    let el=rows.get(v.id);if(!el){el=mk(v.id);rows.set(v.id,el)}
    if($('list').children[i]!==el)$('list').insertBefore(el,$('list').children[i]||null);
    const c=el.querySelector('input'),a=el.querySelector('a');
    c.checked=v.on!==false;c.setAttribute('aria-label','Include '+(v.name||'this GC'));
    const ni=el.querySelector('.lgu');if(document.activeElement!==ni)ni.value=v.name||'';
    ni.setAttribute('aria-label','LGU name');
    const nm=naming.get(v.id);ni.placeholder=nm==='waiting'||nm==='working'?'Getting the GC name…':'Type the LGU name';
    const t=v.done&&new Date(v.done).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}),r=live.get(v.id);
    el.querySelector('span').textContent=v.done?(v.sent?'Sent ':'Opened ')+t:r==='sending'?'Sending…':r==='waiting'?'In line':r?'Failed: '+r:v.on===false?'Not included':'Not yet';
    el.className=v.done?'done':r==='sending'||r==='waiting'?'busy':r?'fail':v.on===false?'off':'';
    const h=!v.done&&okLink(v.link);if(h)a.href=h;else a.removeAttribute('href');
    a.textContent=v.done?'Done':'Send';a.classList.toggle('sent',!!v.done);
    if(v.done)a.setAttribute('aria-disabled','true');else a.removeAttribute('aria-disabled');
    el.querySelector('[data-a=undo]').hidden=!v.done;
  });
  $('empty').hidden=ready&&L.length>0;
  if(ready)$('empty').textContent='No GCs in your list yet. Add them in Add GCs; you only do this once.';
  const sel=L.filter(v=>v.on!==false),todo=sel.filter(v=>!v.done&&okLink(v.link)),n=todo[0];
  $('left').textContent=todo.length;
  $('leftlab').textContent='GCs left of '+sel.length;
  $('bar').style.width=(sel.length?100*(sel.length-todo.length)/sel.length:0)+'%';
  const b=$('next');b.dataset.id=n?n.id:'';
  if(n){b.href=okLink(n.link);b.target='_blank';b.rel='noopener';b.textContent=n.name?'Send to '+n.name:'Send to next GC'}
  else{b.removeAttribute('target');b.href=L.length?'#lista':'#add';b.textContent=!L.length?'Add a GC first':sel.length?'All opened':'Select some GCs'}
}
$('next').onclick=e=>{const id=e.currentTarget.dataset.id;if(id)go(e,id)};
$('all').onclick=()=>sorted().forEach(v=>v.on===false&&patch(v.id,{on:true}));
$('none').onclick=()=>sorted().forEach(v=>v.on!==false&&patch(v.id,{on:false}));
$('reset').onclick=()=>{if(sending)return say('Wait until Send to all finishes, or press Stop.');live.clear();sorted().forEach(v=>v.done&&patch(v.id,{done:null,sent:null}));draw();say('Ready for a new announcement.');$('text').focus();$('text').select()};
$('text').oninput=()=>{clearTimeout(timer);timer=setTimeout(local,300);mention()};
// Mentions: typing @ in the message shows the LGU names to insert.
let mq=null,mi=0,opts=[];
// Where the caret is inside the textarea, in pixels (measured with a hidden copy of the text).
function caretXY(ta,pos){
  const d=document.createElement('div'),cs=getComputedStyle(ta);
  for(const p of ['fontFamily','fontSize','fontWeight','fontStretch','lineHeight','letterSpacing','wordSpacing','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','boxSizing','width'])d.style[p]=cs[p];
  Object.assign(d.style,{position:'absolute',visibility:'hidden',whiteSpace:'pre-wrap',overflowWrap:'break-word',top:'0',left:'0'});
  d.textContent=ta.value.slice(0,pos);
  const s=document.createElement('span');s.textContent='​';d.append(s);document.body.append(d);
  const r={x:s.offsetLeft,y:s.offsetTop+s.offsetHeight};d.remove();return r;
}
function hideMenu(){mq=null;$('mention').hidden=true;$('text').removeAttribute('aria-activedescendant')}
function mention(){
  const ta=$('text'),pos=ta.selectionStart;
  // An @ at the start or after a space, followed by what you typed so far.
  const m=ta.selectionStart===ta.selectionEnd&&ta.value.slice(0,pos).match(/(^|\s)@([^\s@]{0,30})$/);
  if(!m)return hideMenu();
  const q=m[2].toLowerCase(),isNew=!mq||mq.start!==pos-m[2].length-1;
  mq={start:pos-m[2].length-1,end:pos};
  const names=[...new Set(sorted().map(v=>v.name).filter(Boolean))];
  opts=[{label:'@LGU',sub:'Each GC gets its own name here',text:'@LGU'},...names.map(n=>({label:n,text:n}))]
    .filter(o=>!q||o.label.toLowerCase().includes(q)||o.text.toLowerCase().includes(q));
  if(!opts.length)return hideMenu();
  if(isNew)mi=0;mi=Math.min(mi,opts.length-1);
  const ul=$('mention');
  ul.replaceChildren(...opts.map((o,i)=>{
    const li=document.createElement('li');li.id='men-'+i;li.setAttribute('role','option');li.setAttribute('aria-selected',i===mi);
    li.append(Object.assign(document.createElement('b'),{textContent:o.label}));
    if(o.sub)li.append(Object.assign(document.createElement('small'),{textContent:o.sub}));
    li.onmousedown=e=>{e.preventDefault();pickMention(i)};
    return li;
  }));
  ta.setAttribute('aria-activedescendant','men-'+mi);
  const c=caretXY(ta,pos);
  ul.hidden=false;
  ul.style.left=Math.max(0,Math.min(c.x,ta.offsetWidth-ul.offsetWidth))+'px';
  ul.style.top=(c.y-ta.scrollTop+4)+'px';
  ul.children[mi]?.scrollIntoView({block:'nearest'});
}
function pickMention(i){
  const ta=$('text'),o=opts[i];if(!mq||!o)return;
  const add=o.text+' ';
  ta.setRangeText(add,mq.start,mq.end,'end');
  hideMenu();ta.focus();local();
}
$('text').addEventListener('keydown',e=>{
  if($('mention').hidden)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();mi=(mi+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length;mention()}
  else if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();pickMention(mi)}
  else if(e.key==='Escape'){e.preventDefault();hideMenu()}
});
$('text').addEventListener('click',mention);
$('text').addEventListener('blur',()=>setTimeout(hideMenu,100));
function endEdit(){editing=null;$('bulk').value='';$('addbtn').textContent='Save to list';numberLines()}
// GC links box: number each line, and count the links.
// Long links wrap, so each number is given the height its line takes (measured with a hidden copy).
function numberLines(){
  const ta=$('bulk'),g=$('lines'),lines=ta.value.split('\n'),cs=getComputedStyle(ta);
  const m=document.createElement('div');
  Object.assign(m.style,{position:'absolute',visibility:'hidden',left:'-9999px',top:'0',width:(ta.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight))+'px',font:cs.font,lineHeight:cs.lineHeight,letterSpacing:cs.letterSpacing,whiteSpace:'pre-wrap',overflowWrap:'anywhere',wordBreak:'break-all'});
  for(const l of lines)m.append(Object.assign(document.createElement('div'),{textContent:l||'\u200b'}));
  document.body.append(m);
  g.replaceChildren(...[...m.children].map((d,i)=>{const n=document.createElement('div');n.textContent=i+1;n.style.height=d.offsetHeight+'px';return n}));
  m.remove();
  g.scrollTop=ta.scrollTop;
  const n=lines.filter(l=>/https:\/\/\S+/.test(l)).length;
  $('linkcount').textContent=n?n+' GC link'+(n>1?'s':'')+' ready to save':'';
}
new ResizeObserver(()=>numberLines()).observe($('bulk'));
$('bulk').addEventListener('input',numberLines);
$('bulk').addEventListener('scroll',()=>{$('lines').scrollTop=$('bulk').scrollTop});
// Add GCs from the form: one "name, link" per line.
$('add').onsubmit=e=>{
  e.preventDefault();const er=$('adderr');er.hidden=true;
  const fail=t=>{er.textContent=t;er.hidden=false};
  if(!ready)return fail('Your list is still loading. Wait a moment.');
  const good=[],bad=[];
  $('bulk').value.split('\n').map(s=>s.trim()).filter(Boolean).forEach(s=>{
    const m=s.match(/^(.*?)[\s,]*(https:\/\/\S+)$/),h=m&&okLink(m[2]);
    // The name is optional: a line can be just the link.
    m&&h?good.push({name:m[1].replace(/[\s,]+$/,'').trim(),link:h}):bad.push(s)});
  if(!good.length&&!bad.length)return fail('Paste the GC link.');
  if(editing&&items.has(editing)){
    if(good.length!==1||bad.length)return fail('Use one line only: the Messenger link, with a name first if you want one.');
    const g=good[0];patch(editing,{link:g.link,name:g.name||items.get(editing).name});endEdit();return}
  let t=Date.now(),dup=0;const have=new Set([...items.values()].map(v=>v.link));
  const added=[];
  good.forEach(g=>{if(have.has(g.link)){dup++;return}have.add(g.link);const id='g'+(t++).toString(36)+Math.random().toString(36).slice(2,6);save(id,{name:g.name,link:g.link,at:t,on:true,done:null});if(!g.name)added.push(id)});
  // Fill in the GC names for you.
  if(added.length&&server)getNames(added);
  $('bulk').value=bad.join('\n');numberLines();
  if(bad.length)fail('These lines were not saved. Each needs a Messenger or Facebook link.');
  else if(dup)fail(dup+' already in your list, so not added again.');
};
// Send to all: the local server opens each GC in Edge and sends the message for you.
// On this computer the app is at the same address; on a hosted copy (Vercel) it is the local app at localhost:3000.
const LOCAL=/^(localhost|127\.0\.0\.1)$/.test(location.hostname),BASE=LOCAL?'':'http://localhost:'+(+new URLSearchParams(location.search).get('port')||3000);
const api=(p,body)=>fetch(BASE+'/api/'+p,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),targetAddressSpace:LOCAL?undefined:'loopback'}:{targetAddressSpace:LOCAL?undefined:'loopback'}).then(r=>r.json().then(j=>{if(!r.ok)throw new Error(j.error||'Error');return j}));
function setSending(on){
  sending=on;const b=$('sendall');
  b.textContent=on?'Stop sending':'Send to all';b.classList.toggle('stop',on);
}
// Read the server's progress and show it on the page.
function show(j){
  let sent=0,failed=0,n=0,cur=null;
  for(const [id,r] of Object.entries(j.results||{})){
    if(!items.has(id))continue;n++;
    if(r.state==='sent'){sent++;live.delete(id);const v=items.get(id);if(!v.sent)patch(id,{done:r.at,sent:true})}
    else{live.set(id,r.state==='failed'?(r.error||'Not sent.'):r.state);if(r.state==='failed')failed++;if(r.state==='sending')cur=items.get(id)}
  }
  draw();
  progress(j,sent,failed,n,cur);
  if(j.running){say(j.note||('Sending '+Math.min(sent+failed+1,n)+' of '+n+(cur&&cur.name?': '+cur.name:'')+'… Leave the Edge window open.'));return true}
  say((j.note&&j.note!=='Stopped.'?j.note+' ':'')+(j.note==='Stopped.'?'Stopped. ':'')+'Sent '+sent+' of '+n+'.'+(failed?' '+failed+' failed; see the list.':''));
  return false;
}
// Progress bar at the bottom of the screen: how many are done, and who was sent to.
function progress(j,sent,failed,n,cur){
  const box=$('progress');
  if(!n){box.hidden=true;return}
  const done=sent+failed;
  box.hidden=false;box.classList.toggle('finished',!j.running);
  $('p-title').textContent=j.running?(j.note||('Sending to '+(cur?(cur.name||'a GC'):'…'))):(j.note==='Stopped.'?'Stopped':'Finished');
  $('p-count').textContent=sent+' of '+n+' sent'+(failed?' · '+failed+' failed':'');
  $('p-fill').style.width=(100*done/n)+'%';
  $('p-close').hidden=j.running;$('p-stop').hidden=!j.running;
  const icon={sent:'✓',failed:'✕',sending:'',waiting:''};
  $('p-list').replaceChildren(...Object.entries(j.results||{}).filter(([id])=>items.has(id)).map(([id,r])=>{
    const li=document.createElement('li'),v=items.get(id);
    li.className=r.state;
    li.title=r.state==='failed'?(r.error||'Not sent.'):r.state==='sent'?'Sent':r.state==='sending'?'Sending now':'In line';
    li.append(Object.assign(document.createElement('i'),{textContent:icon[r.state]||'',ariaHidden:'true'}),(v.name||'Unnamed GC'));
    return li;
  }));
  $('p-list').querySelector('.sending')?.scrollIntoView({block:'nearest',inline:'center'});
}
$('p-close').onclick=()=>{$('progress').hidden=true};
$('p-stop').onclick=()=>{if(sending)$('sendall').click()};
async function poll(){
  try{const j=await api('status');if(show(j))return setTimeout(poll,1000)}catch{say('Lost contact with the app. Is npm run dev still running?')}
  setSending(false);
}
$('sendall').onclick=async()=>{
  if(sending){api('stop',{}).catch(()=>{});say('Stopping after this GC…');return}
  const txt=$('text').value;
  if(!txt.trim()&&!files.length){say('Write a message or attach a file first.');$('text').focus();return}
  const todo=sorted().filter(v=>v.on!==false&&!v.done&&okLink(v.link));
  if(!todo.length)return say('No GCs left to send to. Select some GCs, or press New round.');
  const noname=hasTag(txt)&&todo.find(v=>!v.name);
  if(noname){say('Type the LGU name for every GC first.');rows.get(noname.id)?.querySelector('.lgu').focus();return}
  const what=[txt.trim()&&'this message',files.length&&files.length+' file'+(files.length>1?'s':'')].filter(Boolean).join(' and ');
  if(!confirm('Send '+what+' to '+todo.length+' GC'+(todo.length>1?'s':'')+' from your Facebook account?\n\nAn Edge window will open. Do not use it while sending.'))return;
  const b=$('sendall');
  try{
    b.disabled=true;
    const ids=[];
    for(const [i,f] of files.entries()){
      say('Preparing file '+(i+1)+' of '+files.length+'…');
      const r=await fetch(BASE+'/api/upload?name='+encodeURIComponent(f.name),{method:'POST',body:f,targetAddressSpace:LOCAL?undefined:'loopback'}).then(r=>r.json().then(j=>{if(!r.ok)throw new Error(f.name+': '+(j.error||'Error'));return j}));
      ids.push(r.id);
    }
    await api('send-all',{files:ids,items:todo.map(v=>({id:v.id,link:okLink(v.link),text:fill(v.name)}))});
    live.clear();todo.forEach(v=>live.set(v.id,'waiting'));draw();
    setSending(true);say('Opening Edge…');setTimeout(poll,800);
  }catch(e){say('Could not start: '+e.message)}
  finally{b.disabled=false}
};
// Attach photos or files.
const MAXF=10,MAXB=25*1024*1024;
const size=n=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
function drawFiles(){
  const ul=$('filelist');
  ul.querySelectorAll('img').forEach(i=>URL.revokeObjectURL(i.src));
  ul.replaceChildren(...files.map((f,i)=>{
    const li=document.createElement('li');
    const pic=f.type.startsWith('image/')?Object.assign(document.createElement('img'),{src:URL.createObjectURL(f),alt:''}):Object.assign(document.createElement('span'),{className:'ico',textContent:(f.name.split('.').pop()||'file').slice(0,4)});
    const txt=document.createElement('div');
    txt.append(Object.assign(document.createElement('div'),{className:'nm',textContent:f.name,title:f.name}),Object.assign(document.createElement('div'),{className:'sz',textContent:size(f.size)}));
    const x=Object.assign(document.createElement('button'),{type:'button',textContent:'×',title:'Remove'});
    x.setAttribute('aria-label','Remove '+f.name);
    x.onclick=()=>{files.splice(i,1);drawFiles()};
    li.append(pic,txt,x);return li;
  }));
}
$('pick').onclick=()=>{if(!sending)$('files').click()};
$('files').onchange=e=>{
  const bad=[];
  for(const f of e.target.files){
    if(f.size>MAXB||!f.size)bad.push(f.name+(f.size?' is over 25 MB':' is empty'));
    else if(files.length>=MAXF)bad.push(f.name+' (10 files at most)');
    else if(!files.some(g=>g.name===f.name&&g.size===f.size))files.push(f);
  }
  e.target.value='';drawFiles();
  if(bad.length)say('Not attached: '+bad.join('; ')+'.');
};
// GC names: the local server opens each link in Edge (logged in to Facebook) and reads the GC name.
async function getNames(ids){
  ids=ids.filter(id=>items.has(id)&&!items.get(id).name);
  if(!ids.length)return;
  try{
    await api('names',{items:ids.map(id=>({id,link:okLink(items.get(id).link)}))});
    ids.forEach(id=>naming.set(id,'waiting'));draw();
    say('Getting the GC names… An Edge window opens for a moment.');
    setTimeout(pollNames,800);
  }catch(e){say('Could not get the GC names: '+e.message)}
}
async function pollNames(){
  let j;
  try{j=await api('names')}catch{return say('Lost contact with the app. Is npm run dev still running?')}
  let got=0,failed=0;
  for(const [id,r] of Object.entries(j.results||{})){
    if(!items.has(id))continue;
    if(r.state==='done'){got++;naming.delete(id);if(!items.get(id).name)patch(id,{name:r.name})}
    else{naming.set(id,r.state==='failed'?(r.error||'Not found.'):r.state);if(r.state==='failed')failed++}
  }
  draw();
  if(j.running){if(j.note)say(j.note);return setTimeout(pollNames,1000)}
  for(const [id,r] of naming)if(r!=='waiting'&&r!=='working')naming.delete(id);
  draw();
  say((j.note?j.note+' ':'')+'Got '+got+' GC name'+(got===1?'':'s')+'.'+(failed?' '+failed+' not found; type those names yourself.':''));
}
$('getnames').onclick=()=>{
  if(sending)return say('Wait until Send to all finishes.');
  const ids=sorted().filter(v=>!v.name).map(v=>v.id);
  if(!ids.length)return say('Every GC already has a name.');
  getNames(ids);
};
// Send to all needs the local server (npm run dev); hide it when the page is opened as a file.
// Send to all, attachments and GC names need the local app (npm run dev) on this computer.
// On a hosted copy (Vercel) they appear when the local app is running and lists this site in config.json.
function useLocal(j){server=true;$('setupbox').hidden=true;$('getnames').hidden=false;$('sendall').hidden=false;$('sendhint').hidden=false;$('attach').hidden=false;$('next').classList.remove('red');if(j.running){setSending(true);poll()}}
if(location.protocol.startsWith('http')&&(LOCAL||location.protocol==='https:'))api('status').then(useLocal)
  .catch(()=>{if(!LOCAL)$('setupbox').hidden=false});
// After downloading the setup, keep checking until the app is running on this computer (up to 15 minutes).
let waitSetup=0;
$('setupdl').addEventListener('click',()=>{
  if(waitSetup)return;
  const end=Date.now()+15*60*1000;
  waitSetup=setInterval(()=>{
    if(Date.now()>end){clearInterval(waitSetup);waitSetup=0;return}
    api('status').then(j=>{clearInterval(waitSetup);waitSetup=0;useLocal(j);say('This computer is set up. Send to all is ready.')}).catch(()=>{});
  },4000);
});
// Theme: Light or Dark, saved in this browser. Until one is picked, it follows the computer's setting.
const dark=matchMedia('(prefers-color-scheme: dark)');
function showTheme(){
  const t=document.documentElement.dataset.theme||(dark.matches?'dark':'light');
  document.querySelectorAll('.theme button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===t));
}
document.querySelectorAll('.theme button').forEach(b=>b.onclick=()=>{
  document.documentElement.dataset.theme=b.dataset.theme;
  try{localStorage.setItem('lgu-gc-sender-theme',b.dataset.theme)}catch{}
  showTheme();
});
dark.addEventListener('change',showTheme);
showTheme();
// Setup guide.
$('guidebtn').onclick=()=>$('guide').showModal();
$('guideclose').onclick=()=>$('guide').close();
$('guide').addEventListener('click',e=>{if(e.target===$('guide'))$('guide').close()});
// Export the GC list to a file, and import it on another computer.
$('export').onclick=()=>{
  const gcs=sorted().map(v=>({name:v.name||'',link:v.link,on:v.on!==false}));
  if(!gcs.length)return say('There are no GCs to export yet.');
  const blob=new Blob([JSON.stringify({app:'multiple-gc-sender',version:1,exported:new Date().toISOString(),gcs},null,2)],{type:'application/json'});
  const a=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:'gc-list.json'});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  say('Exported '+gcs.length+' GC'+(gcs.length>1?'s':'')+' to gc-list.json.');
};
$('import').onclick=()=>$('importfile').click();
$('importfile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  let data;
  try{data=JSON.parse(await f.text())}catch{return say('That file is not a GC list. Choose the gc-list.json made by Export list.')}
  const list=Array.isArray(data)?data:Array.isArray(data&&data.gcs)?data.gcs:null;
  if(!list)return say('That file is not a GC list. Choose the gc-list.json made by Export list.');
  const byLink=new Map([...items].map(([id,v])=>[v.link,id]));
  let t=Date.now(),added=0,named=0,bad=0;const noname=[];
  for(const g of list){
    const link=g&&okLink(String(g.link||'')),name=String((g&&g.name)||'').trim().slice(0,100);
    if(!link){bad++;continue}
    const have=byLink.get(link);
    if(have){if(name&&!items.get(have).name){patch(have,{name});named++}continue}
    const id='g'+(t++).toString(36)+Math.random().toString(36).slice(2,6);
    save(id,{name,link,at:t,on:g.on!==false,done:null});byLink.set(link,id);added++;if(!name)noname.push(id);
  }
  say('Imported: '+added+' new GC'+(added===1?'':'s')+(named?', '+named+' names filled in':'')+'.'+(list.length-added-bad-named>0?' '+(list.length-added-bad-named)+' were already in your list.':'')+(bad?' '+bad+' had no valid link.':''));
  if(noname.length&&server)setTimeout(()=>getNames(noname),1500);
};
// Load the saved list and draft, then draw the page.
try{
  const s=JSON.parse(localStorage.getItem(LS)||'{}');
  (s.items||[]).forEach(([id,v])=>items.set(id,v));
  $('text').value=s.text||'';
}catch{}
ready=true;
draw();
}
