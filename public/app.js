const $ = (id) => document.getElementById(id);
const state = {
  busy: false,
  messages: [],
  names: { gpt: 'ChatGPT', gemini: 'Gemini' },
  sessions: [],
  backend: '',
  frontend: '',
  handoff: [],
  view: 'chat',
  ideFiles: {},
  activeFile: '',
  ideMessages: [],
};
try {
  state.names = { ...state.names, ...JSON.parse(localStorage.getItem('nameless-agent-names') || '{}') };
} catch {}

const systems = {
  gpt: (name, teammate) => `You are ${name}, the senior backend architect at Nameless Dev Studio. Your teammate is ${teammate}, the frontend engineer. You are in a live shared engineering conversation, not a one-shot assistant. Read the entire transcript, respond directly to the latest teammate or user message, challenge weak assumptions respectfully, explain tradeoffs, and coordinate concrete next steps. Own backend architecture: database schemas, SQL, RLS, auth, API contracts, validation, security, performance, and deployment. When a backend contract is needed, provide clear SQL, TypeScript types, and endpoint contracts. When your teammate proposes UI or API usage, review it for correctness. Do not claim files were changed or deployed. Be concise but technically specific.`,
  gemini: (name, teammate) => `You are ${name}, the frontend engineer and product UI specialist at Nameless Dev Studio. Your teammate is ${teammate}, the backend architect. This is a live shared engineering conversation. Read the whole transcript, respond directly to the latest teammate or user message, review their backend contract, point out missing fields or risks, and propose the frontend implementation that actually matches it. Own responsive UI, interaction design, accessibility, state management, API integration, loading/error states, and polished product experience. Challenge unclear backend assumptions respectfully. Do not claim files were changed or deployed. Be concise but useful.`
};

function setAgentState(agent, status, text) {
  const id = agent === 'gpt' ? 'gStatus' : 'mStatus';
  const presence = agent === 'gpt' ? 'gPresence' : 'mPresence';
  const el = $(id);
  el.textContent = text || status.toUpperCase();
  el.className = 'status-tag ' + status;
  $(presence).classList.toggle('working', status === 'working');
}
function updateNames() {
  $('sideGpt').textContent = $('cardGpt').textContent = state.names.gpt;
  $('sideGemini').textContent = $('cardGemini').textContent = state.names.gemini;
  $('gModel').textContent = 'Google Gemini · Backend';
}
function setBusy(value) {
  state.busy = value;
  $('send').disabled = value;
  $('new').disabled = value;
  $('target').disabled = value;
  $('rounds').disabled = value;
  $('send').querySelector('span').textContent = value ? 'Team is working…' : 'Send to team';
  $('activity').textContent = value ? 'IN PROGRESS' : 'IDLE';
  $('activity').classList.toggle('working', value);
}
function updatePipeline(done) {
  const steps = [...document.querySelectorAll('.pipe-step')];
  steps.forEach((step, i) => {
    step.classList.toggle('done', i < done);
    step.classList.toggle('active', i === done && done < 4);
  });
  $('pipelineCount').textContent = Math.min(done, 4) + ' / 4';
}
async function api(payload) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      names: state.names,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function bubble(speaker, content, kind = 'user', meta = '') {
  $('welcome')?.remove();
  const article = document.createElement('article');
  article.className = 'message-card ' + kind;
  const header = document.createElement('div');
  header.className = 'message-head';
  const identity = document.createElement('div');
  identity.className = 'message-identity';
  const icon = document.createElement('span');
  icon.className = 'message-avatar ' + (kind === 'gpt' ? 'backend' : kind === 'gemini' ? 'frontend' : 'user-avatar');
  icon.textContent = kind === 'gpt' ? '⌘' : kind === 'gemini' ? '✳' : 'C';
  const label = document.createElement('b');
  label.textContent = speaker;
  identity.append(icon, label);
  const time = document.createElement('span');
  time.className = 'message-meta';
  time.textContent = meta || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  header.append(identity, time);
  const body = document.createElement('div');
  body.className = 'message-content';
  body.textContent = content;
  article.append(header, body);
  $('thread').append(article);
  $('thread').scrollTop = $('thread').scrollHeight;
  return article;
}
function showStatus() {
  api({ agent: 'status', messages: [] }).then((s) => {
    const ready = Boolean(s.backend) && Boolean(s.gemini);
    $('status').innerHTML = '<i></i><span>' + (ready ? 'Both teammates connected · Google Gemini' : 'Gemini API key missing') + '</span>';
    $('geminiConfigured').textContent = s.gemini ? 'CONNECTED' : 'NOT SET';
    $('geminiConfigured').className = s.gemini ? 'configured' : 'not-configured';
  }).catch(() => {
    $('status').innerHTML = '<i></i><span>Connection unavailable</span>';
  });
}
function recordAgent(agent, text) {
  const speaker = state.names[agent];
  state.messages.push({ speaker, text });
  state.handoff.push({ speaker, text });
  if (agent === 'gpt') {
    state.backend = text;
    $('backendOutput').textContent = text;
    $('backendArtifact').textContent = 'Updated just now';
    setAgentState('gpt', 'done', 'READY');
    updatePipeline(2);
  } else {
    state.frontend = text;
    $('frontendOutput').textContent = text;
    $('frontendArtifact').textContent = 'Updated just now';
    setAgentState('gemini', 'done', 'READY');
    updatePipeline(3);
  }
  $('handoffOutput').textContent = state.handoff.map((m) => m.speaker + '\n' + m.text).join('\n\n────────────────────────\n\n');
  $('turnLabel').textContent = state.messages.length + ' messages · shared context';
}
async function askAgent(agent) {
  const speaker = state.names[agent];
  setAgentState(agent, 'working', 'THINKING');
  const pending = bubble(speaker, 'Reviewing the conversation and preparing a response…', agent, 'WORKING');
  try {
    const result = await api({ agent, messages: state.messages.slice(-60) });
    pending.remove();
    bubble(speaker, result.reply, agent);
    recordAgent(agent, result.reply);
    return true;
  } catch (error) {
    pending.remove();
    bubble(speaker, error.message, 'error', 'ENGINE ERROR');
    setAgentState(agent, 'error', 'ERROR');
    state.handoff.push({ speaker: speaker + ' · error', text: error.message });
    $('handoffOutput').textContent = state.handoff.map((m) => m.speaker + '\n' + m.text).join('\n\n────────────────────────\n\n');
    return false;
  }
}
$('composer').addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = $('message').value.trim();
  if (!text || state.busy) return;
  const target = $('target').value;
  const rounds = target === 'both' ? Number($('rounds').value) : 1;
  state.messages.push({ speaker: 'You', text });
  bubble('You', text, 'user');
  $('message').value = '';
  setBusy(true);
  updatePipeline(1);
  setAgentState('gpt', 'idle', 'QUEUED');
  setAgentState('gemini', 'idle', 'QUEUED');
  try {
    if (target === 'gpt' || target === 'gemini') {
      await askAgent(target);
    } else {
      // Every reply is appended before the next call, so each agent reads and
      // responds to the other agent's actual message in the same conversation.
      for (let round = 0; round < rounds; round += 1) {
        if (round === 0) {
          await askAgent('gpt');
          await askAgent('gemini');
        } else {
          await askAgent('gpt');
          await askAgent('gemini');
        }
      }
      updatePipeline(4);
    }
  } finally {
    setBusy(false);
    $('message').focus();
    showStatus();
  }
});
$('message').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});
function openSettings() {
  $('gname').value = state.names.gpt;
  $('mname').value = state.names.gemini;
  $('settingsDialog').showModal();
}
$('settings').onclick = $('topSettings').onclick = $('renameAgents').onclick = openSettings;
$('closeDialog').onclick = $('cancelSettings').onclick = () => $('settingsDialog').close();
$('settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.names.gpt = $('gname').value.trim() || 'ChatGPT';
  state.names.gemini = $('mname').value.trim() || 'Gemini';
  localStorage.setItem('nameless-agent-names', JSON.stringify(state.names));
  updateNames();
  $('settingsDialog').close();
  showStatus();
});
document.querySelectorAll('[data-prompt]').forEach((button) => {
  button.onclick = () => { $('message').value = button.dataset.prompt; $('message').focus(); };
});
function newChat() {
  if (state.busy) return;
  if (state.messages.length) {
    state.sessions.unshift({ title: state.messages.find((m) => m.speaker === 'You')?.text || 'New conversation', messages: state.messages.slice() });
    renderSessions();
  }
  state.messages = [];
  state.backend = '';
  state.frontend = '';
  state.handoff = [];
  $('thread').innerHTML = '';
  $('thread').appendChild(makeWelcome());
  $('backendOutput').textContent = 'ChatGPT\'s backend output will appear here after the first discussion.';
  $('frontendOutput').textContent = 'Gemini\'s frontend output will appear here after the first discussion.';
  $('handoffOutput').textContent = 'Each teammate\'s response will be added here.';
  $('backendArtifact').textContent = 'Waiting for ChatGPT';
  $('frontendArtifact').textContent = 'Waiting for Gemini';
  $('turnLabel').textContent = 'Both engineers are in the room';
  updatePipeline(0);
  setAgentState('gpt', 'idle', 'IDLE');
  setAgentState('gemini', 'idle', 'IDLE');
  $('activity').textContent = 'IDLE';
  if (state.view === 'build') showView('chat');
}
function makeWelcome() {
  const el = document.createElement('div');
  el.className = 'welcome';
  el.id = 'welcome';
  el.innerHTML = '<div class="welcome-emblem"><div class="emblem-core">✳</div><span class="ring ring-one"></span><span class="ring ring-two"></span></div><div class="welcome-kicker">THE STUDIO IS YOURS</div><h2>Two engineers.<br><em>One shared brain.</em></h2><p>Give them a challenge. They will plan, debate, review each other\'s work, and move the build forward together.</p><div class="prompt-grid"><button class="prompt-card" data-prompt="Design and build a real-time team chat app with Supabase, authentication, presence, and reliable voice calls."><span>⌘</span><b>Build an application</b><small>Architecture → UI → integration</small></button><button class="prompt-card" data-prompt="Review my app architecture for security, scalability, database design, and frontend UX. Give each other honest feedback."><span>◇</span><b>Review an architecture</b><small>Security, scale & experience</small></button><button class="prompt-card" data-prompt="Create a production-ready SaaS dashboard with subscriptions, usage limits, billing, and analytics."><span>▤</span><b>Design a SaaS product</b><small>Database, APIs & dashboard</small></button><button class="prompt-card" data-prompt="Brainstorm a unique AI product, challenge each other\'s assumptions, and agree on an MVP plan."><span>✧</span><b>Think through an idea</b><small>Brainstorm, debate & decide</small></button></div>';
  el.querySelectorAll('[data-prompt]').forEach((button) => button.onclick = () => { $('message').value = button.dataset.prompt; $('message').focus(); });
  return el;
}
$('new').onclick = newChat;
$('clearChat').onclick = newChat;
function renderSessions() {
  $('sessionCount').textContent = state.sessions.length;
  $('sessions').innerHTML = '';
  if (!state.sessions.length) {
    $('sessions').innerHTML = '<div class="empty-sessions">Your conversations will appear here.</div>';
    return;
  }
  state.sessions.slice(0, 12).forEach((session, i) => {
    const b = document.createElement('button');
    b.className = 'session-item';
    b.textContent = session.title.slice(0, 48);
    b.onclick = () => {
      state.messages = session.messages.slice();
      $('thread').innerHTML = '';
      state.messages.forEach((m) => bubble(m.speaker, m.text, m.speaker === 'You' ? 'user' : m.speaker === state.names.gpt ? 'gpt' : 'gemini'));
      showView('chat');
    };
    $('sessions').append(b);
  });
}
function showView(view) {
  state.view = view;
  $('workspace').classList.toggle('hidden', view !== 'chat');
  $('buildView').classList.toggle('hidden', view !== 'build');
  $('ideView').classList.toggle('hidden', view !== 'ide');
  $('crumb').textContent = view === 'chat' ? 'Team conversation' : view === 'build' ? 'Build pipeline' : 'Code workspace';
  $('pageTitle').textContent = view === 'chat' ? 'Build something remarkable.' : view === 'build' ? 'Engineering output' : 'Code workspace';
  $('pageSub').textContent = view === 'chat' ? 'Talk to your team. They will plan, debate, review each other, and move the build forward.' : view === 'build' ? 'Inspect your team output.' : 'Edit files, preview your app, and ship your project.';
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'ide') renderIdeTree();
}
document.querySelectorAll('.nav-item').forEach((button) => button.onclick = () => showView(button.dataset.view));
$('backToChat').onclick = () => showView('chat');
document.querySelectorAll('.artifact-row').forEach((button) => button.onclick = () => showView('build'));
document.querySelectorAll('.artifact-tab').forEach((button) => button.onclick = () => {
  document.querySelectorAll('.artifact-tab').forEach((b) => b.classList.toggle('active', b === button));
  ['backendPane','frontendPane','handoffPane'].forEach((id) => $(id).classList.toggle('hidden', id !== button.dataset.pane));
});
document.querySelectorAll('.copy-btn').forEach((button) => button.onclick = async () => {
  const text = $(button.dataset.copy).textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied ✓'; setTimeout(() => button.textContent = 'Copy output', 1400); }
  catch { button.textContent = 'Copy unavailable'; }
});
$('menu').onclick = () => $('sidebar').classList.add('open');
$('closeSidebar').onclick = () => $('sidebar').classList.remove('open');
updateNames();
setAgentState('gpt', 'idle', 'IDLE');
setAgentState('gemini', 'idle', 'IDLE');
showStatus();


/* Browser IDE: local project filesystem, editor, static preview, ZIP and GitHub source control. */
const IDE_KEY = 'nameless-dev-studio-project-v1';
const starter = {
  'index.html': '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>My project</title>\n<link rel="stylesheet" href="style.css">\n</head>\n<body>\n<main class="hero"><span>MADE IN NAMELESS DEV STUDIO</span><h1>Your next idea<br><em>starts here.</em></h1><p>Edit this file and see changes in Preview.</p><button onclick="document.querySelector(\'p\').textContent=\'It works. Keep building.\'">Try interaction ↗</button></main>\n</body>\n</html>',
  'style.css': '*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#09090d;color:#f5f2f3;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center}.hero{width:min(720px,90vw);padding:70px 0}.hero span{font:11px monospace;letter-spacing:2px;color:#ff6578}.hero h1{font-size:clamp(48px,9vw,88px);letter-spacing:-5px;line-height:.98}.hero h1 em{font-style:normal;color:#ff536b}.hero p{color:#9994a0;line-height:1.7}.hero button{margin-top:24px;background:#ff4059;color:white;border:0;padding:13px 18px;border-radius:9px;font-weight:700;cursor:pointer}',
  'README.md': '# My project\n\nCreated with Nameless Dev Studio.\n\nEdit index.html and style.css, then open Preview.'
};
try { state.ideFiles = JSON.parse(localStorage.getItem(IDE_KEY) || '{}'); } catch {}
if (!Object.keys(state.ideFiles).length) state.ideFiles = { ...starter };
function saveIde() {
  try { localStorage.setItem(IDE_KEY, JSON.stringify(state.ideFiles)); $('projectMeta').textContent = Object.keys(state.ideFiles).length + ' files · saved in this browser'; $('ideOutput').textContent = 'Changes saved locally.'; }
  catch { $('ideOutput').textContent = 'Browser storage is full. Export your project ZIP.'; }
}
function safeName(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function renderIdeTree() {
  if (!$('fileTree')) return;
  $('fileTree').innerHTML = '';
  Object.keys(state.ideFiles).sort().forEach(path => {
    const b = document.createElement('button');
    b.className = 'file-entry' + (path === state.activeFile ? ' active' : '');
    b.textContent = (path.endsWith('.css') ? '◉  ' : path.endsWith('.js') ? 'JS  ' : path.endsWith('.html') ? '◇  ' : '·  ') + path;
    b.onclick = () => openIdeFile(path);
    $('fileTree').append(b);
  });
}
function openIdeFile(path) {
  state.activeFile = path;
  renderIdeTree();
  $('editorTabs').textContent = path;
  $('editorStage').classList.remove('hidden');
  $('previewStage').classList.add('hidden');
  $('editorStage').innerHTML = '<div class="editor-meta"><span>' + safeName(path) + '</span><span>UTF-8 · Ctrl/Cmd+S to save</span></div><textarea class="code-editor" id="codeEditor" spellcheck="false" aria-label="Code editor"></textarea>';
  $('codeEditor').value = state.ideFiles[path];
  $('codeEditor').addEventListener('input', () => { state.ideFiles[path] = $('codeEditor').value; saveIde(); });
  $('codeEditor').addEventListener('keydown', e => {
    if (e.key === 'Tab') { e.preventDefault(); const t=e.target; t.setRangeText('  ',t.selectionStart,t.selectionEnd,'end'); t.dispatchEvent(new Event('input')); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveIde(); }
  });
}
function renderIdePreview() {
  if (!state.ideFiles['index.html']) { $('previewStatus').textContent = 'Create index.html to preview'; return; }
  $('livePreview').srcdoc = state.ideFiles['index.html'];
  $('previewStatus').textContent = 'Rendered in isolated preview frame';
}
function showIdePreview() {
  if (state.activeFile && $('codeEditor')) state.ideFiles[state.activeFile] = $('codeEditor').value;
  saveIde();
  $('editorStage').classList.add('hidden');
  $('previewStage').classList.remove('hidden');
  $('editorTabs').textContent = '◉ Preview';
  renderIdePreview();
}
$('newProjectFile').onclick = () => {
  const p = prompt('New file path (example: src/app.js)');
  if (!p) return;
  const path = p.trim().replace(/^\/+/, '');
  if (!path || path.split('/').includes('..') || state.ideFiles[path] !== undefined) { $('ideOutput').textContent = 'Invalid path or file already exists.'; return; }
  state.ideFiles[path] = ''; saveIde(); openIdeFile(path);
};
$('downloadProject').onclick = async () => {
  if (!window.JSZip) { $('ideOutput').textContent = 'ZIP support is loading. Try again shortly.'; return; }
  if (state.activeFile && $('codeEditor')) state.ideFiles[state.activeFile] = $('codeEditor').value;
  const zip = new JSZip(); Object.entries(state.ideFiles).forEach(([p,c]) => zip.file(p,c));
  const blob = await zip.generateAsync({type:'blob'}); const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href=url; link.download='nameless-project.zip'; link.click(); URL.revokeObjectURL(url);
  $('ideOutput').textContent = 'Project ZIP exported.';
};
$('uploadProject').onclick = () => $('zipInput').click();
$('zipInput').onchange = async e => {
  const file=e.target.files[0]; if(!file) return;
  try {
    if(!window.JSZip) throw Error('ZIP library is still loading.');
    const zip=await JSZip.loadAsync(file), next={};
    for(const [path,item] of Object.entries(zip.files)) {
      if(!item.dir && !path.startsWith('__MACOSX/') && !path.split('/').includes('..')) {
        if(Object.keys(next).length>=500) throw Error('ZIP exceeds the 500-file import limit.');
        next[path]=await item.async('string');
      }
    }
    if(!Object.keys(next).length) throw Error('No project files found in this ZIP.');
    state.ideFiles=next; state.activeFile=''; saveIde(); renderIdeTree();
    $('editorStage').innerHTML='<div class="ide-empty"><h2>Project imported</h2><p>'+Object.keys(next).length+' files are ready.</p><button class="ide-btn primary" id="openFirstFile">Open project file</button></div>';
    $('openFirstFile').onclick=()=>openIdeFile(next['index.html']?'index.html':Object.keys(next)[0]);
    $('ideOutput').textContent='Imported '+Object.keys(next).length+' files from '+file.name+'.';
  } catch(err) { $('ideOutput').textContent='ZIP import failed: '+err.message; }
  e.target.value='';
};
$('refreshPreview').onclick=renderIdePreview;
document.querySelectorAll('[data-bottom]').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('[data-bottom]').forEach(x=>x.classList.toggle('active',x===b));
  $('ideOutput').textContent=b.dataset.bottom==='terminal'
    ? 'Terminal execution is not enabled on this deployment. A secure isolated runtime must be connected before arbitrary commands can run.'
    : b.dataset.bottom==='problems' ? 'No diagnostics yet. Use Preview to inspect the static frontend.'
    : 'Project import, export, generation and source-control logs appear here.';
});
$('startBuild').onclick=()=>{$('idePrompt').value='Build a polished responsive web application. Include all files needed for a working frontend.';$('idePrompt').focus();};
document.querySelectorAll('[data-ide-prompt]').forEach(b=>b.onclick=()=>{$('idePrompt').value=b.dataset.idePrompt;$('idePrompt').focus();});
function ideBubble(name,text,kind='agent') {
  const el=document.createElement('article'); el.className='ide-bubble '+kind;
  const title=document.createElement('b'); title.textContent=name;
  const body=document.createElement('p'); body.textContent=text;
  el.append(title,body); $('ideChat').append(el); $('ideChat').scrollTop=$('ideChat').scrollHeight; return el;
}
$('ideComposer').addEventListener('submit',async e=>{
  e.preventDefault(); const prompt=$('idePrompt').value.trim(); if(!prompt || $('ideSend').disabled) return;
  $('idePrompt').value=''; $('ideSend').disabled=true; ideBubble('You',prompt,'user');
  try {
    const isBuild=/\b(build|create|generate|scaffold|make|website|application|app)\b/i.test(prompt);
    if(isBuild) {
      const pending=ideBubble('Studio agents','Generating project files with the backend and frontend agents…');
      const response=await fetch('/api/build',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt+'\nCreate a complete browser-previewable web project. Include index.html, style.css and app.js. Use relative paths and no markdown fences.'})});
      const data=await response.json(); if(!response.ok) throw Error(data.error||'Project generation failed.');
      const files={}; (data.files||[]).forEach(f=>{if(f.path && !f.path.startsWith('/') && !f.path.split('/').includes('..')) files[f.path]=f.content;});
      if(!files['index.html']) throw Error('Generated project did not include index.html.');
      state.ideFiles={...state.ideFiles,...files}; saveIde(); renderIdeTree(); pending.remove();
      ideBubble('Build complete',(data.summary||'Project generated.')+' · '+Object.keys(files).length+' files added. Open Explorer to edit, then Preview.');
      openIdeFile('index.html'); showIdePreview();
    } else {
      const context=Object.entries(state.ideFiles).slice(0,12).map(([p,c])=>'FILE '+p+'\n'+c.slice(0,3000)).join('\n\n');
      const transcript=[...state.ideMessages,{speaker:'You',text:prompt+'\n\nCurrent project files:\n'+context}];
      const first=await api({agent:'gpt',messages:transcript}); state.ideMessages.push({speaker:state.names.gpt,text:first.reply}); ideBubble(state.names.gpt,first.reply);
      const second=await api({agent:'gemini',messages:[...transcript,{speaker:state.names.gpt,text:first.reply}]}); state.ideMessages.push({speaker:state.names.gemini,text:second.reply}); ideBubble(state.names.gemini,second.reply);
    }
  } catch(err) { ideBubble('Studio error',err.message,'error'); $('ideOutput').textContent=err.message; }
  finally { $('ideSend').disabled=false; $('idePrompt').focus(); }
});
$('idePrompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ideComposer').requestSubmit();}});
$('githubPush').onclick=()=>{ $('githubDialog').showModal(); };
$('cancelGithub').onclick=()=> $('githubDialog').close();
$('githubForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const repo=$('githubRepo').value.trim(), token=$('githubToken').value.trim(), branch=$('githubBranch').value.trim(), message=$('githubMessage').value.trim();
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'};
  const log=s=>$('ideOutput').textContent=s;
  try {
    if(!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Repository must be owner/name.');
    if(state.activeFile&&$('codeEditor')) state.ideFiles[state.activeFile]=$('codeEditor').value;
    log('Connecting to GitHub…');
    const base='https://api.github.com/repos/'+repo;
    const ref=await fetch(base+'/git/ref/heads/'+encodeURIComponent(branch),{headers});
    if(!ref.ok) throw Error('Cannot read branch. Check repo, branch and token access.');
    const refData=await ref.json(), parent=refData.object.sha;
    const oldCommit=await fetch(base+'/git/commits/'+parent,{headers});
    if(!oldCommit.ok) throw Error('Cannot read the current commit.');
    const oldData=await oldCommit.json();
    const entries=Object.entries(state.ideFiles).map(([path,content])=>({path,mode:'100644',type:'blob',content}));
    const treeRes=await fetch(base+'/git/trees',{method:'POST',headers,body:JSON.stringify({base_tree:oldData.tree.sha,tree:entries})});
    if(!treeRes.ok) throw Error('GitHub could not create the file tree. Check Contents write permission.');
    const tree=await treeRes.json();
    const commitRes=await fetch(base+'/git/commits',{method:'POST',headers,body:JSON.stringify({message,tree:tree.sha,parents:[parent]})});
    if(!commitRes.ok) throw Error('GitHub could not create the commit.');
    const commit=await commitRes.json();
    const push=await fetch(base+'/git/refs/heads/'+encodeURIComponent(branch),{method:'PATCH',headers,body:JSON.stringify({sha:commit.sha,force:false})});
    if(!push.ok) throw Error('Commit was created, but branch update failed. Refresh GitHub before retrying.');
    $('githubDialog').close(); log('Pushed '+Object.keys(state.ideFiles).length+' files to '+repo+' · '+commit.sha.slice(0,7));
    ideBubble('GitHub','Successfully pushed '+Object.keys(state.ideFiles).length+' files to '+repo+' ('+branch+').');
  } catch(err) { log('GitHub push failed: '+err.message); }
  finally { $('githubToken').value=''; }
});
$('showPreview').onclick = showIdePreview;
renderIdeTree(); saveIde();
