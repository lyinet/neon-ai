// Node 24. Supply a virtual filesystem so no user exports can be opened.
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { serveRecap } from '../src/recap.ts';
import { buildRecapStats } from '../recap/stats.mjs';

test('loopback recap routes project playback fields and fall back only on missing exports',async t=>{
  const root=path.resolve('virtual-recap');
  const main=path.join(root,'data/stats.json'), alt=path.join(root,'stats.json');
  const files=new Map([[path.join(root,'recap-demo.html'),'fixture page']]);
  const requested=[];
  t.mock.method(fs,'realpath',async file=>{
    requested.push(file);
    if(!files.has(file)) throw Object.assign(new Error(),{code:'ENOENT'});
    return file;
  });
  t.mock.method(fs,'stat',async f=>({size:files.get(f).length,isFile:()=>true}));
  t.mock.method(fs,'readFile',async f=>files.get(f));
  async function request(headers={},route='/stats.json',remoteAddress='127.0.0.1') {
    const res={headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(n){this.status=n;return this;},end(s){this.body=s;}};
    await serveRecap({headers:{host:'localhost:3000',...headers},socket:{remoteAddress}},res,root,route);
    assert.match(res.headers['Cache-Control'],/no-store/);
    return res;
  }
  assert.equal((await request({},'/recap-demo.html')).body,'fixture page');
  assert.equal((await request({'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await request({host:'example.invalid'})).status,403);
  assert.equal((await request({},'/stats.json','192.0.2.1')).status,403);
  assert.deepEqual(requested,[]);
  assert.equal((await request()).status,404);
  assert.deepEqual(requested,[main,alt,path.join(root,'data/full-corpus.json')]);
  const stats=buildRecapStats([{client:'Codex',timestamp:Date.UTC(2025,2),role:'user',text:'test?'}],
    {year:2025,letter:{theme:'Spring',quotes:['Orchid'],wish:'Blossom'}});
  const reviewed={...stats.letter};
  stats.extra='unused';
  stats.firstQuestion.extra='unused';
  stats.letter.extra='unused';
  files.set(alt,JSON.stringify(stats));
  const result=await request();
  assert.equal(result.status,200);
  assert.doesNotMatch(result.body,/unused/);
  const output=JSON.parse(result.body);
  assert.deepEqual(output.letter,reviewed);
  assert.equal(output.firstQuestion.text,'test?');
  assert.equal(output.keywords[0].key,'testing');
  files.set(main,JSON.stringify(buildRecapStats([],{year:2024})));
  assert.equal(JSON.parse((await request()).body).year,2024);
  for(const bad of ['{','{}',' '.repeat(1024*1024+1)]) {
    files.set(main,bad);
    const response=await request();
    assert.equal(response.status,422);
    assert.equal(response.body,undefined);
  }
});
