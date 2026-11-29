import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const assets={};
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.json':'application/json','.gz':'application/gzip','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8'};
async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){if(e.name==='server'||e.name==='.openai')continue;const p=path.join(dir,e.name);if(e.isDirectory())await walk(p);else assets['/'+path.relative('dist',p).split(path.sep).join('/')]={data:(await readFile(p)).toString('base64'),type:types[path.extname(p)]||'text/plain; charset=utf-8'};}}
await walk('dist');
const source=`const assets=${JSON.stringify(assets)};
export default {async fetch(request){
 const headers=new Headers({'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers});
 const pathname=new URL(request.url).pathname;
 const asset=assets[pathname==='/'?'/index.html':pathname];
 if(!asset)return new Response('Not found',{status:404,headers});
 headers.set('Content-Type',asset.type);
 const body=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
 headers.set('Content-Length',String(body.length));
 return new Response(request.method==='HEAD'?null:body,{headers});
}};\n`;
await mkdir('dist/server',{recursive:true});await writeFile('dist/server/index.js',source);
console.log('Packaged '+Object.keys(assets).length+' dist assets with COOP/COEP on all responses.');
