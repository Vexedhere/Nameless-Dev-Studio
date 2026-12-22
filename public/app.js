const $=id=>document.getElementById(id);
let busy=false,history=[],names={gpt:'GPT',gemini:'Gemini'};
try{names={...names,...JSON.parse(localStorage.getItem('nameless-agent-names')||'{}')};}catch{}
function labels(){for(const [id,key,role] of [['glabel','gpt','Backend engineer'],['mlabel','gemini','Frontend engineer']]){const el=$(id);el.replaceChildren(document.createTextNode(names[key]));const small=document.createElement('small');small.textContent=role;el.append(small);} $('target').options[1].textContent=names.gpt+' · Backend';$('target').options[2].textContent=names.gemini+' · Frontend';}
labels();
async function api(data){const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});let d;try{d=await r.json();}catch{throw Error('Server unavailable.');}if(!r.ok)throw Error(d.error||'Request failed');return d;}
api({agent:'status'}).then(s=>{$('status').textContent=s.openai&&s.gemini?'● Team online':'● API keys required';}).catch(()=>{$('status').textContent='● Offline';});
function bubble(speaker,content,kind='user'){const el=document.createElement('article');el.className='bubble '+kind;const head=document.createElement('div');head.className='speaker';head.textContent=speaker;const body=document.createElement('div');body.className='message';body.textContent=content;el.append(head,body);$('thread').append(el);$('thread').scrollTop=$('thread').scrollHeight;return el;}
function setBusy(v){busy=v;for(const id of ['send','new','settings','target'])$(id).disabled=v;}
$('composer').onsubmit=async e=>{e.preventDefault();const msg=$('message').value.trim();if(!msg||busy)return;const target=$('target').value;$('message').value='';if($('welcome'))$('welcome').remove();history.push({speaker:'You',text:msg});bubble('You',msg);setBusy(true);
try{for(const agent of target==='both'?['gpt','gemini']:[target]){const pending=bubble(names[agent],'Thinking…',agent+' pending');try{const d=await api({agent,names,messages:history.slice(-50)});pending.remove();bubble(names[agent],d.reply,agent);history.push({speaker:names[agent],text:d.reply});}catch(err){pending.remove();bubble(names[agent],err.message,'error');}}}finally{setBusy(false);$('message').focus();}};
$('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}};
const welcome=$('welcome').cloneNode(true);
function bindSuggestions(){document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('message').value=b.dataset.prompt;$('message').focus();});}
bindSuggestions();
$('new').onclick=()=>{history=[];$('thread').replaceChildren(welcome.cloneNode(true));$('message').value='';bindSuggestions();$('sidebar').classList.remove('open');};
$('settings').onclick=()=>{$('gname').value=names.gpt;$('mname').value=names.gemini;$('dialog').showModal();};
$('close').onclick=()=>$('dialog').close();
$('names').onsubmit=e=>{e.preventDefault();names={gpt:$('gname').value.trim()||'GPT',gemini:$('mname').value.trim()||'Gemini'};localStorage.setItem('nameless-agent-names',JSON.stringify(names));labels();$('dialog').close();};
$('menu').onclick=()=>$('sidebar').classList.toggle('open');
