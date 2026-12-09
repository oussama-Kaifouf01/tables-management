import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {z} from 'zod';

const exec = promisify(execFile);
const DATA = path.resolve(process.env.DATA_DIR || '/data/remotion-projects');
const TOKEN = process.env.MCP_AUTH_TOKEN;
if (!TOKEN) throw new Error('MCP_AUTH_TOKEN must be configured');
await fs.mkdir(DATA, {recursive: true});
const safeId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const projectDir = (id) => path.join(DATA, id);
const within = (root, p) => { const r = path.resolve(root, p); if (r !== root && !r.startsWith(root + path.sep)) throw new Error('Path escapes project'); return r; };
const run = async (cwd, file, args, timeout=3600000) => exec(file, args, {cwd, timeout, maxBuffer: 4*1024*1024});
const jobs = new Map(); let renderBusy = false;
const startRender = (id, fn) => { jobs.set(id,{id,status:'queued',logs:'',startedAt:new Date().toISOString()}); const loop=async()=>{if(renderBusy){setTimeout(loop,1000);return;} renderBusy=true; const j=jobs.get(id); j.status='running'; try{const out=await fn((s)=>{j.logs+=(s||'')+'\n'}); j.status='done'; j.output=out;}catch(e){j.status='failed';j.error=e.message;j.logs+=(e.stderr||'')+'\n';}finally{renderBusy=false;}}; loop(); };
const server = new McpServer({name:'remotion-remote',version:'1.0.0'});
server.registerTool('list_projects',{description:'List isolated Remotion projects.',inputSchema:{}},async()=>({content:[{type:'text',text:JSON.stringify(await fs.readdir(DATA,{withFileTypes:true}).then(xs=>xs.filter(x=>x.isDirectory()).map(x=>x.name)))}]}));
server.registerTool('create_project',{description:'Create an independent Remotion project.',inputSchema:{project_id:safeId,name:z.string().max(100).optional()}},async({project_id})=>{const d=projectDir(project_id); await fs.mkdir(path.join(d,'src'),{recursive:true}); await fs.writeFile(path.join(d,'package.json'),JSON.stringify({name:project_id,private:true,type:'module',scripts:{start:'remotion studio --ipv4'},dependencies:{'@remotion/cli':'latest','@remotion/zod-types':'latest',remotion:'latest',react:'19.3.1','react-dom':'19.3.1',zod:'latest'}},null,2)); await fs.writeFile(path.join(d,'src','Root.tsx'),`import React from 'react';\nimport {Composition} from 'remotion';\nexport const RemotionRoot=()=> <Composition id="Main" component={()=> <div style={{flex:1,backgroundColor:'transparent'}} />} durationInFrames={150} fps={30} width={1080} height={1920} />;`); await fs.writeFile(path.join(d,'src','index.ts'),`import {registerRoot} from 'remotion'; import {RemotionRoot} from './Root'; registerRoot(RemotionRoot);`); await run(d,'npm',['install','--no-audit','--no-fund'],600000); return {content:[{type:'text',text:`Created ${project_id}`} ]};});
server.registerTool('write_source',{description:'Write a source or asset file inside a project.',inputSchema:{project_id:safeId,file_path:z.string(),content:z.string()}},async({project_id,file_path,content})=>{const f=within(projectDir(project_id),file_path); await fs.mkdir(path.dirname(f),{recursive:true}); await fs.writeFile(f,content); return {content:[{type:'text',text:`Wrote ${file_path}`} ]};});
server.registerTool('upload_asset',{description:'Upload a base64-encoded image, video, logo, font or audio asset.',inputSchema:{project_id:safeId,file_path:z.string(),base64:z.string()}},async({project_id,file_path,base64})=>{const f=within(projectDir(project_id),file_path); await fs.mkdir(path.dirname(f),{recursive:true}); await fs.writeFile(f,Buffer.from(base64,'base64')); return {content:[{type:'text',text:`Uploaded ${file_path}`} ]};});
server.registerTool('read_source',{description:'Read a project source file.',inputSchema:{project_id:safeId,file_path:z.string()}},async({project_id,file_path})=>({content:[{type:'text',text:await fs.readFile(within(projectDir(project_id),file_path),'utf8')}]}));
server.registerTool('list_compositions',{description:'List compositions in a project.',inputSchema:{project_id:safeId}},async({project_id})=>{const d=projectDir(project_id); const {stdout}=await run(d,'npx',['remotion','compositions'],120000); return {content:[{type:'text',text:stdout}]};});
server.registerTool('render_video',{description:'Queue a composition render; use get_render_job to poll it.',inputSchema:{project_id:safeId,composition_id:z.string(),output_name:z.string().regex(/^[\w.-]+$/),transparent:z.boolean().optional()}},async({project_id,composition_id,output_name,transparent})=>{const d=projectDir(project_id); const out=within(d,path.join('renders',output_name)); await fs.mkdir(path.dirname(out),{recursive:true}); const args=['remotion','render',composition_id,out,'--concurrency=1']; if(transparent) args.push('--codec=vp8','--pixel-format=yuva420p'); const id=crypto.randomUUID(); startRender(id,async(log)=>{const r=await run(d,'npx',args,1800000); log(r.stdout); log(r.stderr); return `OUTPUT: ${out}`;}); return {content:[{type:'text',text:JSON.stringify({job_id:id,status:'queued',output:out})}]};});
server.registerTool('get_render_job',{description:'Get render status, logs and output path for a queued render.',inputSchema:{job_id:z.string().uuid()}},async({job_id})=>{const j=jobs.get(job_id); if(!j) return {content:[{type:'text',text:'Unknown job'}],isError:true}; return {content:[{type:'text',text:JSON.stringify(j)}]};});
server.registerTool('render_frame',{description:'Render one preview frame as PNG.',inputSchema:{project_id:safeId,composition_id:z.string(),frame:z.number().int().nonnegative()}},async({project_id,composition_id,frame})=>{const d=projectDir(project_id); const out=within(d,`renders/frame-${composition_id}-${frame}.png`); await fs.mkdir(path.dirname(out),{recursive:true}); await run(d,'npx',['remotion','still',composition_id,out,'--frame',String(frame)]); return {content:[{type:'text',text:`FRAME: ${out}`} ]};});
server.registerTool('download_project_zip',{description:'Create a ZIP of the complete editable project.',inputSchema:{project_id:safeId}},async({project_id})=>{const d=projectDir(project_id); const out=path.join(DATA,`${project_id}.zip`); await run(DATA,'zip',['-qr',out,project_id,'-x',`${project_id}/node_modules/*`,`${project_id}/renders/*`]); return {content:[{type:'text',text:`ZIP: ${out}`} ]};});
server.registerTool('get_artifact_url',{description:'Return an authenticated download URL for a render or project ZIP.',inputSchema:{project_id:safeId,file_path:z.string()}},async({project_id,file_path})=>{if(file_path===`${project_id}.zip`) return {content:[{type:'text',text:`Download with Authorization: Bearer <MCP_AUTH_TOKEN> at /archives/${encodeURIComponent(project_id)}.zip`} ]}; within(projectDir(project_id),file_path); return {content:[{type:'text',text:`Download with Authorization: Bearer <MCP_AUTH_TOKEN> at /files/${encodeURIComponent(project_id)}/${file_path.split('/').map(encodeURIComponent).join('/')}`} ]};});

const app=express(); app.use(express.json({limit:'20mb'})); app.use((req,res,next)=>{if(req.path==='/health'){return res.json({ok:true})} if(req.headers.authorization!==`Bearer ${TOKEN}`) return res.status(401).json({error:'Unauthorized'}); next();});
const sessions = new Map();
let activeTransport;
app.get('/files/:project/*splat',async(req,res)=>{try{const f=within(projectDir(req.params.project),req.params.splat); const st=await fs.stat(f); if(!st.isFile()) return res.status(404).end(); res.download(f);}catch{res.status(404).json({error:'Artifact not found'});}});
app.get('/archives/:project.zip',async(req,res)=>{try{const f=within(DATA,`${req.params.project}.zip`); await fs.access(f); res.download(f);}catch{res.status(404).json({error:'Archive not found'});}});
app.all('/mcp',async(req,res)=>{
  const sid = req.headers['mcp-session-id'];
  let transport = sid ? sessions.get(sid) : undefined;
  if (!transport && req.method === 'POST' && req.body?.method === 'initialize') {
    if (activeTransport) { try { await activeTransport.close(); } catch {} }
    transport = new StreamableHTTPServerTransport({sessionIdGenerator:()=>crypto.randomUUID(),onsessioninitialized:(id)=>sessions.set(id,transport)});
    activeTransport = transport;
    transport.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId); };
    await server.connect(transport);
  }
  if (!transport) return res.status(400).json({jsonrpc:'2.0',error:{code:-32000,message:'Missing or expired MCP session'}});
  await transport.handleRequest(req,res,req.body);
});
app.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Remotion MCP listening'));
