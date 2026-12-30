import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { extractLetter, fromCorpus, loadRecapStats } from '../recap/generate.mjs';
import { serveRecap } from '../src/recap.ts';

const virtual = {
  year:2024,totalItems:500,generatedAt:'2024-12-31T22:00:00Z',
  sourcesScanned:[{name:'NeverExport',items:500}],
  byMonth:{'2024-02':[
    {kind:'prompt',date:'2024-02-28',text:'How to test VirtualExample?',project:'NeverExport'},
    {kind:'title',date:'2024-02-28',text:'NeverExport'},
    {kind:'summary',date:'2024-02-29',text:'NeverExport'},
    {kind:'prompt',date:'2024-02-29',text:'code',project:'NeverExport'},
    {kind:'prompt',date:'',text:'NeverExport'},
    {kind:'prompt',date:'2023-02-28',text:'NeverExport'},
    {kind:'prompt',date:'2024-02-30',text:'NeverExport'}
  ]},
  projects:[{project:'NeverExport',items:[{kind:'prompt',date:'2024-02-28',text:'test'}]}]
};
const letter='# Virtual Title\n**Annual Theme**: Lanterns\n\nNeverExport\n> **Light the way.**\n> Another line.\n> Extra.';
test('actual byMonth structure, no double counting, no invented hours, no private metadata',()=>{
  const s=fromCorpus(virtual,letter);
  assert.deepEqual([s.totalTurns,s.totalMessages,s.activeDays,s.longestStreak,s.totalConversations],[2,2,2,2,1]);
  assert.equal(s.estimatedConversations,true);
  assert.equal(s.skipped.invalid,2);
  assert.equal(s.skipped.outsideYear,1);
  assert.equal(s.monthly[1].turns,2);
  assert(s.sampled && s.hoursUnavailable && s.clientsUnavailable);
  assert.equal(s.hourly.reduce((a,b)=>a+b),0);
  assert.equal(s.nightOwlIndex,null);
  assert.equal(s.firstQuestion.timestamp,'2024-02-28');
  assert.deepEqual(s.clients,[]);
  assert.equal(s.annualTheme,'Lanterns');
  assert.deepEqual(s.letter.quotes,['Light the way.','Another line.']);
  assert.deepEqual(s.letterQuotes,s.letter.quotes);
  assert.doesNotMatch(JSON.stringify(s),/NeverExport|VirtualExample|Extra|Virtual Title/);
  assert.equal(fromCorpus({...virtual,byMonth:{}}).totalTurns,1);
  assert.equal(fromCorpus({year:2024,byMonth:{}}).totalMessages,0);
  assert.throws(()=>fromCorpus({year:2024,byMonth:{bad:'raw'}}));
});

test('timestamped records retain hours, roles, dates and supported clients',()=>{
  const s=fromCorpus({year:2024,messages:[
    {timestamp:'2024-02-20T14:00:00Z',role:'user',text:'test',client:'Codex',conversationId:0},
    {timestamp:'2024-02-20T14:01:00Z',role:'assistant',length:200,client:'Codex',conversationId:0},
    {date:'2023-02-20',role:'user',text:'other year'},
    {date:'2024-02-30',role:'user',text:'bad date'},
    {timestamp:'2024-02-20T14:02:00Z',role:'system',text:'skip'}
  ]});
  assert.equal(s.sampled,false);
  assert.equal(s.hourly[14],1);
  assert.deepEqual([s.totalMessages,s.totalTurns,s.totalCharacters,s.totalConversations],[2,1,204,1]);
  assert.equal(s.topClient.client,'Codex');
  assert.equal(s.letter,null);
  assert.equal(s.annualTheme,null);
});

test('accepts bounded bilingual Markdown fields, skips fenced content and suspect lines',()=>{
  assert.equal(extractLetter('~~~\n> Ignore\n~~~\nPlain paragraph'),null);
  assert.deepEqual(extractLetter('## 年度主題：星光\n金句一：啟程\n> 在路上'),{theme:'星光',quotes:['啟程','在路上']});
  assert.deepEqual(extractLetter('# 起点\n> https://fiction.invalid\n> a@example.invalid\n**慢慢来。**'),
    {theme:'起点',quotes:['慢慢来。']});
  assert.equal(extractLetter('年度主题：'+ '长'.repeat(50)).theme.length,28);
});

async function sandbox(t) {
  const root=await fs.mkdtemp(path.resolve('.test-recap-scan-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,'data'));
  await fs.mkdir(path.join(root,'reports'));
  const target=path.join(root,'data/stats.json');
  const source=path.join(root,'data/full-corpus.json');
  const write=(file,body)=>fs.writeFile(path.join(root,file),body);
  async function route(language='en') {
    const res={setHeader(){},writeHead(code){this.code=code;return this;},end(s){this.body=s;}};
    await serveRecap({headers:{host:'localhost','x-recap-language':language},socket:{remoteAddress:'127.0.0.1'}},res,root,'/stats.json');
    return res;
  }
  return {root,target,source,write,route};
}
test('local route creates a private cache, projects fields, refreshes letters and scan, preserves manual exports',async t=>{
  const {root,target,source,write,route}=await sandbox(t);
  assert.equal((await route()).code,404);
  await fs.writeFile(source,JSON.stringify(virtual));
  await write('reports/letter-2024-en.md',letter);
  await write('reports/letter-2024-zh.md','年度主题：星光\n> 点亮');
  const result=await route();
  assert.equal(result.code,200);
  const out=JSON.parse(result.body);
  assert.equal(out.totalTurns,2);
  assert.equal(out.letter.theme,'Lanterns');
  assert(out.sampled && out.hoursUnavailable && out.clientsUnavailable);
  assert.doesNotMatch(result.body,/NeverExport|VirtualExample|letterStamp|generator/);
  const info=await fs.stat(target);
  if(process.platform!=='win32') assert.equal(info.mode&0o777,0o600);
  assert.equal((await route()).body,result.body);
  assert.equal((await fs.stat(target)).mtimeMs,info.mtimeMs);
  assert.equal(JSON.parse((await route('zh-TW')).body).letter.theme,'星光');
  await write('reports/letter-2024-zh.md','年度主题：春天来了');
  assert.equal(JSON.parse((await route('zh-TW')).body).letter.theme,'春天来了');
  await fs.writeFile(source,JSON.stringify({year:2025,byMonth:{}}));
  const empty=JSON.parse((await route()).body);
  assert.equal(empty.totalTurns,0);
  assert.equal(empty.letter,null);
  await fs.unlink(source);
  assert.equal((await route()).code,404);
  await fs.writeFile(source,JSON.stringify(virtual));
  const manual=JSON.stringify(fromCorpus({year:2022,messages:[]}));
  await fs.writeFile(target,manual);
  assert.equal((await loadRecapStats(root)).year,2022);
  assert.equal(await fs.readFile(target,'utf8'),manual);
  assert.deepEqual((await fs.readdir(path.join(root,'data'))).sort(),['full-corpus.json','stats.json']);
});
test('parse failures and symlinks fail closed without exposing input or publishing a new file',async t=>{
  const {root,target,source,route,write}=await sandbox(t);
  await fs.writeFile(source,'{"NeverExport":');
  const bad=await route();
  assert.equal(bad.code,422);
  assert.equal(bad.body,undefined);
  await assert.rejects(loadRecapStats(root),{message:'recap_input'});
  await assert.rejects(fs.stat(target),{code:'ENOENT'});
  if(process.platform!=='win32') {
    await fs.unlink(source);
    await write('virtual.json',JSON.stringify(virtual));
    await fs.symlink(path.join(root,'virtual.json'),source);
    assert.equal((await route()).code,422);
    await assert.rejects(fs.stat(target),{code:'ENOENT'});
  }
});

test('root-level manual report takes priority and a generic same-year letter works without a language file',async t=>{
  const {root,source,target,route,write}=await sandbox(t);
  await fs.writeFile(source,JSON.stringify(virtual));
  await write('reports/letter-2024.md','年度主题：清风\n> 一步一步');
  await write('reports/letter-2023-en.md','Annual theme: Other year');
  await write('stats.json',JSON.stringify(fromCorpus({year:2021,messages:[]})));
  assert.equal(JSON.parse((await route()).body).year,2021);
  await assert.rejects(fs.stat(target),{code:'ENOENT'});
  await fs.unlink(path.join(root,'stats.json'));
  assert.equal(JSON.parse((await route()).body).letter.theme,'清风');
  const before=await fs.readFile(target,'utf8');
  await fs.writeFile(source,'{');
  assert.equal((await route()).code,422);
  assert.equal(await fs.readFile(target,'utf8'),before);
});
