// Run directly under Node 24. No application settings or actual model access.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createVoiceService } from '../src/voice.ts';
import { localRequest } from '../src/recap.ts';

const host='localhost:12345', origin='http://'+host;
const model='pokka-mini', second='neutts-mini-1';
const settings={revision:'',source:'custom',name:'Test',endpoint:'https://voice.example.org/v1',voice:'alloy',secret:'fixture'};
async function fixture(t) {
  const root=await fs.mkdtemp(path.resolve('.test-voice-'));
  t.after(()=>fs.rm(root,{force:true,recursive:true}));
  const route=createVoiceService(root,localRequest);
  async function request(suffix='',data,headers={}) {
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.socket={remoteAddress:'127.0.0.1'};
    req.method=data?'POST':'GET';
    req.headers={host,origin,'content-type':'application/json','sec-fetch-site':'same-origin',...headers};
    const res=Object.assign(new EventEmitter(),{
      headers:{},setHeader(key,val){this.headers[key]=val;},
      writeHead(code,h){Object.assign(this.headers,h);this.code=code;return this;},
      end(bytes){this.bytes=bytes;if(typeof bytes==='string') this.data=JSON.parse(bytes);}
    });
    await route(req,res,'/api/voice'+suffix);
    assert.match(res.headers['Cache-Control'],/no-store/);
    return res;
  }
  async function waitFor(id) {
    for(let i=0;i<100;i++) {
      const job=(await request()).data.models[id];
      if(job.state!=='downloading') return job;
      await delay(5);
    }
    assert.fail('Download did not settle');
  }
  return {root,request,waitFor};
}
const speech=(config,opts={})=>({text:'Approved caption',language:'en',revision:config.revision,source:config.source,...opts});

test('local only, atomic private settings, no readback or implicit key reuse across endpoints',async t=>{
  const {root,request}=await fixture(t);
  const initial=(await request()).data;
  assert.equal(initial.source,'browser');
  assert.equal(initial.models[model].state,'missing');
  for(const headers of [{origin:'https://elsewhere.invalid'},{host:'elsewhere.invalid'},{'sec-fetch-site':'cross-site'}])
    assert.equal((await request('',settings,headers)).code,403);
  for(const headers of [{origin:undefined},{'content-type':'text/plain'}])
    assert.equal((await request('',settings,headers)).code,400);
  for(const endpoint of ['http://not-local.invalid','https://voice.example.org/v1?q=x','file:///','https://user@voice.example.org']) {
    assert.equal((await request('',{...settings,endpoint})).code,400);
  }
  const saved=(await request('',settings)).data;
  assert(saved.hasSecret);
  assert.equal(saved.endpoint,settings.endpoint+'/audio/speech');
  assert(!('secret' in saved));
  assert(!JSON.stringify((await request()).data).includes('fixture'));
  const file=path.join(root,'data','recap-voice','settings.json');
  if(process.platform!=='win32') assert.equal((await fs.stat(file)).mode&0o777,0o600);
  assert.equal((await request('',settings)).code,400);
  const edit={...settings,revision:saved.revision,secret:'',endpoint:'https://next.example.org'};
  assert.equal((await request('',edit)).code,400);
  assert.equal((await request('',{...edit,clear:true})).data.hasSecret,false);
});

test('only explicit consent at the saved revision can send a minimal OpenAI-compatible request',async t=>{
  const {request}=await fixture(t);
  const saved=(await request('',settings)).data;
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    sent.push({url,options});
    return new Response('audio',{headers:{'content-type':'audio/mpeg'}});
  });
  for(const opts of [{},{source:model,consent:true},{consent:true,revision:'old'},{consent:true,text:''}])
    assert.equal((await request('/speech',speech(saved,opts))).code,400);
  assert.equal(sent.length,0);
  const same=(await request('',{...settings,revision:saved.revision,secret:''})).data;
  const reply=await request('/speech',speech(same,{consent:true}));
  assert.equal(reply.code,200);
  assert.equal(sent.length,1);
  const [{url,options}]=sent;
  assert.equal(url,saved.endpoint);
  assert.equal(options.redirect,'error');
  assert(options.headers.Authorization.endsWith(settings.secret));
  assert.deepEqual(JSON.parse(options.body),{model:'tts-1',input:'Approved caption',voice:'alloy',response_format:'mp3'});
  globalThis.fetch.mock.mockImplementation(async()=>new Response('discard',{headers:{'content-type':'text/plain'}}));
  const bad=await request('/speech',speech(same,{consent:true}));
  assert.equal(bad.code,400);
  assert.equal(bad.bytes,undefined);
});

test('both repositories download real byte streams, check integrity and persist only complete audio bundles',async t=>{
  const {request,waitFor,root}=await fixture(t);
  const sha='a'.repeat(40);
  const weights='weights';
  let valid=false;
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    if(url.includes('search=pokka')) return Response.json([{id:'lab/Pokka_Mini'}]);
    if(url.includes('search=neutts')) return Response.json([{id:'a/NeuTTS-Mini-1'},{id:'b/neutts_mini_1'}]);
    if(url.includes('?blobs=true')) return Response.json({sha,siblings:[
      {rfilename:'model.onnx',size:weights.length,lfs:{sha256:createHash('sha256').update(valid?weights:'different').digest('hex')}},
      {rfilename:'model.onnx.json',size:2},{rfilename:'code.py',size:5},{rfilename:'../x.json',size:4}
    ]});
    assert(url.includes('/resolve/'+sha+'/'));
    return new Response(url.endsWith('onnx')?weights:'{}');
  });
  assert.equal((await request('/download',{id:'../other',repo:''})).code,400);
  assert.equal((await request('/download',{id:model,repo:'../other'})).code,400);
  assert.equal(calls.length,0);
  const save=(await request('',{...settings,source:model,secret:''})).data;
  assert.equal((await request('/speech',speech(save))).code,400);
  assert.equal((await request('/download',{id:model,repo:''})).data.state,'downloading');
  assert.equal((await waitFor(model)).state,'failed');
  valid=true;
  await request('/download',{id:model,repo:''});
  const result=await waitFor(model);
  assert.equal(result.state,'installed');
  assert.equal(result.received,result.total);
  assert.equal(result.total,9);
  assert.equal(result.repo,'lab/Pokka_Mini');
  await request('/download',{id:second,repo:''});
  assert.equal((await waitFor(second)).state,'unknown');
  await request('/download',{id:second,repo:'lab/NeuTTS-Mini-1'});
  assert.equal((await waitFor(second)).state,'installed');
  assert(!calls.some(s=>s.includes('code.py')||s.endsWith('/x.json')));
  assert.deepEqual((await fs.readdir(path.join(root,'data/recap-voice',model))).sort(),['.installed','model.onnx','model.onnx.json']);
  // Local process fixture reads one line via stdin and exits. Never load real weights.
  await fs.mkdir(path.join(root,'scripts'));
  await fs.writeFile(path.join(root,'scripts','recap_voice.py'),`
import base64,json,sys
assert json.loads(sys.stdin.readline()) == {"text":"Approved caption","language":"en"}
print(base64.b64encode(b"RIFFfixture").decode())
`);
  const before=calls.length;
  const audio=await request('/speech',speech(save));
  assert.equal(audio.code,200);
  assert.equal(audio.headers['Content-Type'],'audio/wav');
  assert.equal(calls.length,before);
});
