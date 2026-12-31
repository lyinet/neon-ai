// Run directly under Node 24. No application settings or actual model access.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createVoiceService, VOICE_OFFICIAL_HUB, VOICE_MIRROR_HUB, VOICE_DEFAULT_REPOS } from '../src/voice.ts';
import { localRequest } from '../src/recap.ts';

const host='localhost:12345', origin='http://'+host;
const model='pokka-mini', second='neutts-mini-1';
const settings={revision:'',source:'custom',name:'Test',endpoint:'https://voice.example.org/v1',voice:'alloy',secret:'fixture'};
async function fixture(t) {
  const root=await fs.mkdtemp(path.resolve('.test-voice-'));
  t.after(()=>fs.rm(root,{force:true,recursive:true}));
  let route=createVoiceService(root,localRequest);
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
  return {root,request,waitFor,restart(){ route=createVoiceService(root,localRequest); }};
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
  assert.equal(result.repo,'bgub/pokka');
  assert.equal(calls[0],'https://huggingface.co/api/models/bgub/pokka?blobs=true');
  await request('/download',{id:second,repo:''});
  const secondResult=await waitFor(second);
  assert.equal(secondResult.state,'installed');
  assert.equal(secondResult.repo,'neuphonic/neutts-mini-1');
  assert(calls.includes('https://huggingface.co/api/models/neuphonic/neutts-mini-1?blobs=true'));
  assert(!calls.some(s=>s.includes('code.py')||s.endsWith('/x.json')));
  assert.deepEqual((await fs.readdir(path.join(root,'data/recap-voice',model))).sort(),['.installed','.plan','model.onnx','model.onnx.json']);
  // Run the actual adapter in an isolated child. Only the model package is virtual.
  await pythonFixture(root, `
class Piper:
    @classmethod
    def load(cls, filename):
        assert filename.endswith('model.onnx')
        return cls()
    def synthesize_wav(self, text, output):
        assert text == 'Approved caption'
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(16000)
        output.writeframes(bytes(320))
sys.modules['piper'] = types.SimpleNamespace(PiperVoice=Piper)
`);
  const before=calls.length;
  const audio=await request('/speech',speech(save));
  assert.equal(audio.code,200);
  assert.equal(audio.headers['Content-Type'],'audio/wav');
  checkWave(audio.bytes,16000,320);
  assert.equal(calls.length,before);
});

const weights='mock-weights';
function manifest(sha='b'.repeat(40)) {
  return Response.json({sha,siblings:[
    {rfilename:'mini/config.json',size:2,blobId:createHash('sha1').update('blob 2\0{}').digest('hex')},
    {rfilename:'mini/model.onnx',size:weights.length,lfs:{sha256:createHash('sha256').update(weights).digest('hex')}},
    {rfilename:'mini/loader.py',size:9},{rfilename:'../unsafe.json',size:7},
    {rfilename:'large/model.onnx',size:1000000000}
  ]});
}

test('byte progress, duplicate requests, process restart, validated Range and runtime advice',async t=>{
  const {request,root,waitFor,restart}=await fixture(t);
  const dir=path.join(root,'data/recap-voice',model);
  const calls=[];
  let controller;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push(url);
    if(url.endsWith('?blobs=true')) return manifest();
    if(url.endsWith('/config.json')) return new Response('{}');
    assert(url.endsWith('/mini/model.onnx'));
    if(!controller) return new Response(new ReadableStream({start(c){
      controller=c;
      c.enqueue(Buffer.from('mock'));
    }}));
    assert.equal(options.headers.Range,'bytes=4-');
    return new Response(weights.slice(4),{status:206,headers:{'content-range':'bytes 4-11/12'}});
  });
  const start=()=>request('/download',{id:model});
  await start();
  for(let i=0;i<100 && (await request()).data.models[model].received!==6;i++) await delay(3);
  const job=(await start()).data;
  assert.deepEqual([job.state,job.received,job.total],['downloading',6,14]);
  assert.equal(calls.length,3);
  assert.equal((await request('/download',{id:second,repo:'lab/other'})).code,400);
  await assert.rejects(fs.stat(dir),{code:'ENOENT'});
  controller.error(Error('simulated interruption'));
  assert.equal((await waitFor(model)).state,'failed');
  restart();
  const paused=(await request()).data.models[model];
  assert.deepEqual([paused.state,paused.received,paused.total],['paused',6,14]);
  await start();
  const result=await waitFor(model);
  assert.equal(result.state,'installed');
  assert.equal(result.received,14);
  assert.equal(calls.length,5);
  const file=path.join(dir,'mini/model.onnx');
  assert.equal(await fs.readFile(file,'utf8'),weights);
  if(process.platform!=='win32') assert.equal((await fs.stat(file)).mode&0o777,0o600);
  restart();
  assert.equal((await start()).data.state,'installed');
  assert.equal(calls.length,5);
  await pythonFixture(root, "sys.modules.update(pokka_tts=None, pokka=None, transformers=None)");
  const saved=(await request('',{...settings,source:model,secret:''})).data;
  const failure=await request('/speech',speech(saved));
  assert.equal(failure.code,503);
  assert.deepEqual(failure.data,{runtime:'pokka'});
  await pythonFixture(root, `
class Pokka:
    def __init__(self, model_dir):
        assert Path(model_dir).name == 'mini'
        assert (Path(model_dir) / 'model.onnx').read_bytes() == b'mock-weights'
    def synthesize(self, text, language):
        assert (text,language) == ('虛擬字幕','zh-TW')
        output=io.BytesIO()
        with wave.open(output,'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(24000)
            wav.writeframes(bytes(480))
        return output.getvalue()
sys.modules['pokka_tts'] = types.SimpleNamespace(Pokka=Pokka)
`);
  const resultAudio=await request('/speech',speech(saved,{text:'虛擬字幕',language:'zh-TW'}));
  assert.equal(resultAudio.code,200);
  checkWave(resultAudio.bytes,24000,480);
  assert.equal(calls.length,5);
});

test('invalid ranges never append, corrupted prefix rejected, full fallback and new commit start clean',async t=>{
  for(const scenario of ['badRange','badPrefix','ignoredRange','revision']) {
    const {request,waitFor,root}=await fixture(t);
    let attempt=0;
    const ranges=[];
    const mock=t.mock.method(globalThis,'fetch',async(url,options)=>{
      if(url.endsWith('?blobs=true')) {
        attempt++;
        return manifest((scenario==='revision'&&attempt>1?'e':'d').repeat(40));
      }
      if(url.endsWith('.json')) return new Response('{}');
      ranges.push(options.headers.Range);
      if(attempt===1) return new Response(scenario==='badPrefix'?'junk':'mock');
      if(attempt===2 && ['badRange','badPrefix'].includes(scenario)) {
        const range=scenario==='badRange'?'bytes 1-8/12':'bytes 4-11/12';
        return new Response(weights.slice(4),{status:206,headers:{'content-range':range}});
      }
      return new Response(weights);
    });
    const tryDownload=async()=>{ await request('/download',{id:model});return (await waitFor(model)).state; };
    assert.equal(await tryDownload(),'failed');
    if(['badRange','badPrefix'].includes(scenario)) assert.equal(await tryDownload(),'failed');
    assert.equal(await tryDownload(),'installed');
    assert.equal(ranges[1],scenario==='revision'?undefined:'bytes=4-');
    if(scenario==='badPrefix') assert.equal(ranges[2],undefined);
    assert.equal(await fs.readFile(path.join(root,'data/recap-voice',model,'mini/model.onnx'),'utf8'),weights);
    mock.mock.restore();
  }
});

async function pythonFixture(root, code) {
  const scripts=path.join(root,'scripts');
  await fs.mkdir(scripts,{recursive:true});
  await fs.copyFile(path.resolve('scripts/recap_voice.py'),path.join(scripts,'adapter.py'));
  await fs.writeFile(path.join(scripts,'recap_voice.py'),[
    'import io, sys, os, types, runpy, wave',
    'from pathlib import Path',
    'assert os.environ["HF_HUB_OFFLINE"] == "1"',
    'sys.stdin = io.StringIO(sys.stdin.readline())',code,
    'runpy.run_path(str(Path(__file__).with_name("adapter.py")), run_name="__main__")'
  ].join('\n'));
}
function checkWave(bytes,rate,size) {
  assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(bytes.readUInt16LE(20),1);
  assert.equal(bytes.readUInt16LE(22),1);
  assert.equal(bytes.readUInt32LE(24),rate);
  assert.equal(bytes.readUInt16LE(34),16);
  assert.equal(bytes.toString('ascii',36,40),'data');
  assert.equal(bytes.readUInt32LE(40),size);
  assert.equal(bytes.length,44+size);
}

test('voice models default to the official Hugging Face source, with mirror and custom repo as options',async t=>{
  assert.equal(VOICE_OFFICIAL_HUB,'https://huggingface.co');
  assert.equal(VOICE_MIRROR_HUB,'https://hf-mirror.com');
  assert.deepEqual({...VOICE_DEFAULT_REPOS},{'pokka-mini':'bgub/pokka','neutts-mini-1':'neuphonic/neutts-mini-1'});
  const weights='mock-weights';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url)=>{
    calls.push(url);
    if(url.endsWith('?blobs=true')) return Response.json({sha:'c'.repeat(40),siblings:[
      {rfilename:'model.onnx',size:weights.length,lfs:{sha256:createHash('sha256').update(weights).digest('hex')}},
      {rfilename:'model.onnx.json',size:2}
    ]});
    return new Response(url.endsWith('onnx')?weights:'{}');
  });
  const a=await fixture(t);
  assert.equal((await a.request()).data.downloadSource,'official');
  assert.equal((await a.request('/download',{id:model,repo:''})).data.state,'downloading');
  assert.equal((await a.waitFor(model)).state,'installed');
  assert.equal(calls[0],'https://huggingface.co/api/models/bgub/pokka?blobs=true');

  calls.length=0;
  const b=await fixture(t);
  assert.equal((await b.request('/download',{id:second,repo:''})).data.state,'downloading');
  assert.equal((await b.waitFor(second)).state,'installed');
  assert.equal(calls[0],'https://huggingface.co/api/models/neuphonic/neutts-mini-1?blobs=true');

  // downloadSource is saved with voice settings and invalid values are rejected
  const saved=(await a.request('',{...settings,source:model,secret:'',downloadSource:'mirror'})).data;
  assert.equal(saved.downloadSource,'mirror');
  assert.equal((await a.request('',{...settings,revision:saved.revision,source:model,secret:'',downloadSource:'other'})).code,400);

  // mirror is an explicit opt-in and custom repository overrides stay supported
  calls.length=0;
  const c=await fixture(t);
  const mirrorSaved=(await c.request('',{...settings,source:model,secret:'',downloadSource:'mirror'})).data;
  assert.equal(mirrorSaved.downloadSource,'mirror');
  assert.equal((await c.request('/download',{id:model,repo:''})).data.state,'downloading');
  assert.equal((await c.waitFor(model)).state,'installed');
  assert.equal(calls[0],'https://hf-mirror.com/api/models/bgub/pokka?blobs=true');
  assert(calls.some(u=>u.startsWith('https://hf-mirror.com/bgub/pokka/resolve/')));

  calls.length=0;
  const d=await fixture(t);
  assert.equal((await d.request('/download',{id:second,repo:'lab/NeuTTS-Mini-1'})).data.state,'downloading');
  assert.equal((await d.waitFor(second)).state,'installed');
  assert.equal(calls[0],'https://huggingface.co/api/models/lab/NeuTTS-Mini-1?blobs=true');
});

test('narration mode defaults to silent, migrates legacy settings, persists and rejects unknown modes',async t=>{
  const {request,restart,root}=await fixture(t);
  assert.equal((await request()).data.mode,'silent');
  const saved=(await request('',{...settings,source:model,secret:''})).data;
  assert.equal(saved.mode,'silent');
  const written=JSON.parse(await fs.readFile(path.join(root,'data','recap-voice','settings.json'),'utf8'));
  assert.equal(written.modeVersion,2);
  const voice=(await request('',{...settings,revision:saved.revision,source:model,secret:'',mode:'voice'})).data;
  assert.equal(voice.mode,'voice');
  const music=(await request('',{...settings,revision:voice.revision,source:model,secret:'',mode:'music'})).data;
  assert.equal(music.mode,'music');
  assert.equal((await request('',{...settings,revision:music.revision,source:model,secret:'',mode:'other'})).code,400);
  restart();
  assert.equal((await request()).data.mode,'music');
  const back=(await request('',{...settings,revision:music.revision,source:model,secret:'',mode:'voice'})).data;
  assert.equal(back.mode,'voice');
  // Settings written before modeVersion existed ignored the old mode and start silent.
  const legacy={revision:'old',source:model,name:'',endpoint:'',voice:'',secret:'',downloadSource:'official',mode:'voice'};
  await fs.writeFile(path.join(root,'data','recap-voice','settings.json'),JSON.stringify(legacy));
  restart();
  assert.equal((await request()).data.mode,'silent');
  const resaved=(await request('',{...settings,revision:legacy.revision,source:model,secret:'',mode:'music'})).data;
  assert.equal(resaved.mode,'music');
  restart();
  assert.equal((await request()).data.mode,'music');
});

test('published pokka mini bundle downloads only its q8 subfolder',async t=>{
  const {request,waitFor,root}=await fixture(t);
  const sha='f'.repeat(40);
  const weights='mini-q8-weights';
  const files=[
    {rfilename:'pokka-mini-q8/config.json',size:2,blobId:createHash('sha1').update('blob 2\0{}').digest('hex')},
    {rfilename:'pokka-mini-q8/model.safetensors',size:weights.length,lfs:{sha256:createHash('sha256').update(weights).digest('hex')}},
    {rfilename:'pokka-mini-q8/tokenizer-v5.json',size:2,blobId:createHash('sha1').update('blob 2\0{}').digest('hex')},
    {rfilename:'pokka-mini-q8/assets/zh_phrases.json.gz',size:3,blobId:createHash('sha1').update('blob 3\0gz!').digest('hex')},
    {rfilename:'pokka-mini-q8/voices/voices.json',size:2,blobId:createHash('sha1').update('blob 2\0{}').digest('hex')},
    {rfilename:'pokka-mini-q8/voices/presets/zh.safetensors',size:2,blobId:createHash('sha1').update('blob 2\0{}').digest('hex')},
    {rfilename:'pokka-mini-pytorch/model.safetensors',size:1024,lfs:{sha256:'a'.repeat(64)}},
    {rfilename:'pokka-q8/model.safetensors',size:2048,lfs:{sha256:'b'.repeat(64)}}
  ];
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    if(url.includes('?blobs=true')) return Response.json({sha,siblings:files});
    if(url.endsWith('/model.safetensors')) return new Response(weights);
    if(url.endsWith('.gz')) return new Response('gz!');
    return new Response('{}');
  });
  assert.equal((await request('/download',{id:model,repo:''})).data.state,'downloading');
  const done=await waitFor(model);
  assert.equal(done.state,'installed');
  assert.equal(done.repo,'bgub/pokka');
  assert(calls.every(u=>!u.includes('pokka-mini-pytorch') && !u.includes('pokka-q8/')));
  assert(calls.some(u=>u.endsWith('/pokka-mini-q8/assets/zh_phrases.json.gz')));
  const installed=path.join(root,'data/recap-voice',model);
  for(const name of ['pokka-mini-q8/model.safetensors','pokka-mini-q8/assets/zh_phrases.json.gz']) {
    assert.equal((await fs.stat(path.join(installed,name))).isFile(),true);
  }
});

test('unverified weights, unsafe paths and oversized bundles cannot be published',async t=>{
  const {request,waitFor,root}=await fixture(t);
  let manifestFile;
  const mock=t.mock.method(globalThis,'fetch',async ()=>Response.json({sha:'a'.repeat(40),siblings:[manifestFile]}));
  for(const settings of [
    {rfilename:'model.onnx',size:10},
    {rfilename:'model.onnx',size:513*1024*1024,lfs:{sha256:'0'.repeat(64)}},
    {rfilename:'mini/../model.onnx',size:3,lfs:{sha256:'0'.repeat(64)}},
    {rfilename:'model.onnx',size:3,lfs:{sha256:'invalid'}},
    {rfilename:'model.py',size:7}
  ]) {
    manifestFile=settings;
    await request('/download',{id:model,repo:''});
    assert.equal((await waitFor(model)).state,'failed');
  }
  assert.equal(mock.mock.callCount(),5);
  await assert.rejects(fs.stat(path.join(root,'data/recap-voice',model)),{code:'ENOENT'});
});
