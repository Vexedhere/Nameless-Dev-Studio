const $ = (id) => document.getElementById(id);
const state = {
  busy: false,
  messages: [],
  names: { gpt: 'ChatGPT', gemini: 'Gemini' },
  openRouterKey: '',
  model: localStorage.getItem('nameless-or-model') || 'openai/gpt-4o',
  sessions: [],
  backend: '',
  frontend: '',
  handoff: [],
  view: 'chat',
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
  $('gModel').textContent = 'OpenRouter · ' + state.model;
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
      apiKey: payload.agent === 'gpt' ? state.openRouterKey : undefined,
      model: payload.agent === 'gpt' ? state.model : undefined,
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
    const ready = Boolean(s.openrouter || state.openRouterKey) && Boolean(s.gemini);
    $('status').innerHTML = '<i></i><span>' + (ready ? 'Both engines configured' : !s.gemini ? 'Gemini key missing' : 'OpenRouter key needed') + '</span>';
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
  $('orKey').value = '';
  $('orModel').value = state.model;
  $('settingsDialog').showModal();
}
$('settings').onclick = $('topSettings').onclick = $('renameAgents').onclick = openSettings;
$('closeDialog').onclick = $('cancelSettings').onclick = () => $('settingsDialog').close();
$('settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.names.gpt = $('gname').value.trim() || 'ChatGPT';
  state.names.gemini = $('mname').value.trim() || 'Gemini';
  if ($('orKey').value.trim()) state.openRouterKey = $('orKey').value.trim();
  state.model = $('orModel').value.trim() || 'openai/gpt-4o';
  localStorage.setItem('nameless-agent-names', JSON.stringify(state.names));
  localStorage.setItem('nameless-or-model', state.model);
  updateNames();
  $('settingsDialog').close();
  showStatus();
});
document.querySelectorAll('[data-model]').forEach((button) => {
  button.onclick = () => { $('orModel').value = button.dataset.model; };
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
  $('crumb').textContent = view === 'chat' ? 'Team conversation' : 'Build pipeline';
  $('pageTitle').textContent = view === 'chat' ? 'Build something remarkable.' : 'Engineering output';
  $('pageSub').textContent = view === 'chat' ? 'Talk to your team. They will plan, debate, review each other, and move the build forward.' : 'Inspect the backend contract, frontend implementation, and peer review.';
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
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
