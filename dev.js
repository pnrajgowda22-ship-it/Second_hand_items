import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const envFile=path.join(root,'.env');
if(fs.existsSync(envFile))for(const line of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){
  const match=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if(match&&!process.env[match[1]])process.env[match[1]]=match[2].replace(/^['"]|['"]$/g,'');
}
const apiPort=await new Promise((resolve,reject)=>{
  const probe=createServer();
  probe.once('error',reject);
  probe.listen(0,'127.0.0.1',()=>{const freePort=probe.address().port;probe.close(error=>error?reject(error):resolve(freePort))});
});
process.env.API_PORT=String(apiPort);
console.log(`Starting backend on port ${apiPort}...`);
const processes=[
  spawn(process.execPath,[path.join(root,'backend','server.js')],{cwd:root,stdio:'inherit'}),
  spawn(process.execPath,[path.join(root,'node_modules','vite','bin','vite.js'),'--config',path.join(root,'frontend','vite.config.js')],{cwd:root,stdio:'inherit'}),
];
function stop(){for(const child of processes)if(!child.killed)child.kill();}
for(const child of processes)child.on('exit',code=>{if(code&&code!==0){console.error(`A project process exited with code ${code}`);stop();process.exitCode=code}});
process.on('SIGINT',()=>{stop();process.exit()});
process.on('SIGTERM',()=>{stop();process.exit()});
