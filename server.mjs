import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=new URL('./public/',import.meta.url);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
async function call(url,headers,body){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});const data=await r.json();if(!r.ok)throw Error(data.error?.message||'Provider request failed');return data;}
function parseFiles(text){let s=text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');const obj=JSON.parse(s);if(!Array.isArray(obj.files)||!obj.files.length)throw Error('Agent returned no files');return obj.files.map(f=>{if(typeof f.path!=='string'||typeof f.content!=='string'||f.path.includes('..')||f.path.startsWith('/')||!f.path.trim())throw Error('Invalid file');return {path:f.path,content:f.content};});}
const format='Return only JSON: {"files":[{"path":"relative/path","content":"complete file contents"}],"summary":"short summary"}. No markdown fences.';
const server=http.createServer(async(req,res)=>{try{
const path=new URL(req.url,'http://localhost').pathname;
if(req.method==='GET'&&path==='/api/status')return send(res,200,{openai:!!process.env.OPENAI_API_KEY,gemini:!!process.env.GEMINI_API_KEY});
if(req.method==='POST'&&path==='/api/build'){
let raw='';for await(const c of req){raw+=c;if(raw.length>100000) return send(res,413,{error:'Request too large'});}
const {prompt}=JSON.parse(raw);if(typeof prompt!=='string'||!prompt.trim())return send(res,400,{error:'Enter a project brief.'});
if(!process.env.OPENAI_API_KEY||!process.env.GEMINI_API_KEY)return send(res,503,{error:'Set both API keys in server environment variables.'});
const model=process.env.OPENAI_MODEL||'gpt-4.1-mini';
const gmodel=process.env.GEMINI_MODEL||'gemini-2.5-flash';
const a=await call('https://api.openai.com/v1/chat/completions',{Authorization:'Bearer '+process.env.OPENAI_API_KEY},{model,messages:[{role:'system',content:'You are the backend developer. Produce a small Node.js backend and API contract for the requested app. '+format},{role:'user',content:prompt}],response_format:{type:'json_object'}});
const backend=parseFiles(a.choices?.[0]?.message?.content||'');
const b=await call('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(gmodel)+':generateContent',{'x-goog-api-key':process.env.GEMINI_API_KEY},{contents:[{role:'user',parts:[{text:'You are the frontend developer. Build a polished responsive frontend for this project. Match the backend API contract. Use plain HTML/CSS/JS, with index.html as entry. '+format+'\nProject: '+prompt+'\nBackend files: '+JSON.stringify(backend)}]}],generationConfig:{responseMimeType:'application/json'}});
const frontend=parseFiles(b.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'');
const files=[...backend,...frontend];if(new Set(files.map(f=>f.path)).size!==files.length)throw Error('Agents returned duplicate paths');
return send(res,200,{files,summary:'Backend and frontend generated. Review before running.'});
}
if(req.method==='GET'&&['/','/app.js','/style.css'].includes(path)){const file=path==='/'?'index.html':path.slice(1);const data=await readFile(new URL(file,root));res.writeHead(200,{'Content-Type':types['.'+file.split('.').pop()]});return res.end(data);}
send(res,404,{error:'Not found'});
}catch(e){send(res,500,{error:e.message||'Build failed'});}});
server.listen(process.env.PORT||3000,()=>console.log('Nameless Dev Studio running'));
