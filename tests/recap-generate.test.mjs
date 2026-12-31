import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { extractLetter, fromCorpus, loadRecapStats, mergeRecapActivity } from '../recap/generate.mjs';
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

const buildActivity = () => ({
  generator:'neon-recap-activity-v1', year:2024, timeZone:'Asia/Shanghai',
  totals:{sessions:3,backgroundSessions:1,subagentSessions:2,userTurns:5,assistantMessages:7,
    toolActions:11,messages:12,totalCharacters:900,activeDays:4,longestStreak:2,
    excludedUserTurns:1,excludedAssistantMessages:2,excludedToolActions:3},
  hourly:[0,0,0,0,0,0,0,0,0,5,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
  monthly:[
    {month:1,userTurns:2,assistantMessages:3,toolActions:4,sessions:1},
    ...Array.from({length:11},(_,i)=>({month:i+2,userTurns:i===0?3:0,assistantMessages:i===0?4:0,
      toolActions:i===0?7:0,sessions:i===0?2:0}))
  ],
  sources:[
    {source:'Claude Code',sessions:2,backgroundSessions:0,subagentSessions:0,userTurns:3,
      assistantMessages:4,toolActions:8,messages:7,totalCharacters:600,activeDays:3,longestStreak:2},
    {source:'Codex',sessions:1,backgroundSessions:1,subagentSessions:2,userTurns:2,
      assistantMessages:3,toolActions:3,messages:5,totalCharacters:300,activeDays:2,longestStreak:1}
  ],
  projects:[
    {project:'Widget',sessions:2,userTurns:4,assistantMessages:5,toolActions:9,sources:[['Claude Code',9]]},
    {project:'',sessions:1,userTurns:1,assistantMessages:2,toolActions:2,sources:[['Codex',3]]}
  ],
  titles:[{source:'Claude Code',timestamp:Date.UTC(2024,1,2),title:'Fix https://example.invalid flow'}],
  localUsage:{source:'local',available:true,input:100,output:50,cacheRead:200,cacheWrite:10,reasoning:1,
    monthly:Array.from({length:12},(_,i)=>i===0?{month:1,input:100,output:50,cacheRead:200,cacheWrite:10}
      :{month:i+1,input:0,output:0,cacheRead:0,cacheWrite:0})}
});
const buildDossier = () => ({
  year:2024,
  coverage:{totalProjects:2,totalItems:8,activeMonths:['2024-01','2024-02']},
  projectCards:[
    {project:'Widget',dateRange:'2024-01 – 2024-02',whatBuilt:'Built a civic platform for local workflows.',
      hardProblems:'Mail test@example.invalid or /home/example/secret',evolution:'From sketch to shipped tool.',
      personalityAndObsession:'Careful about details.',notableMoments:['First release']},
    {project:'Garden',dateRange:'2024-02',whatBuilt:'A small notes app.',hardProblems:'',evolution:'',
      personalityAndObsession:'',notableMoments:[]}
  ],
  monthCards:[
    {month:'2024-02',itemCount:4,focusThemes:['Civic','Testing'],workLifeShift:'Shift',
      moodAndRhythm:'Calm',blindSpotsOrTensions:'Busy',narrativeSummary:'Month two summary.'},
    {month:'2024-01',itemCount:3,focusThemes:['Writing'],workLifeShift:'',
      moodAndRhythm:'',blindSpotsOrTensions:'',narrativeSummary:'Month one summary.'}
  ]
});

test('merged activity overrides counts, fills hours and sources, joins dossier and labels local token fallback',()=>{
  const base=fromCorpus({year:2024,messages:[
    {timestamp:'2024-02-01T10:00:00Z',role:'user',text:'hello',client:'Codex',conversationId:1},
    {timestamp:'2024-02-01T10:01:00Z',role:'assistant',length:20,client:'Codex',conversationId:1}
  ]});
  const merged=mergeRecapActivity(base,{activity:buildActivity(),dossier:buildDossier(),
    corpus:{projects:[{project:'Widget',itemCount:5},{project:'Garden',itemCount:2}]}});
  assert.equal(merged.timeZone,'Asia/Shanghai');
  assert.equal(merged.sampled,false);
  assert.equal(merged.hoursUnavailable,false);
  assert.equal(merged.clientsUnavailable,false);
  assert.deepEqual([merged.totalTurns,merged.totalMessages,merged.totalConversations],[5,12,3]);
  assert.deepEqual([merged.assistantMessages,merged.toolActions,merged.backgroundSessions,merged.subagentSessions],[7,11,1,2]);
  assert.equal(merged.hourly[9],5);
  assert.equal(merged.monthly[0].messages,5);
  assert.equal(merged.monthly[1].messages,7);
  assert.equal(sum(merged.clients.map(c=>c.messages)),12);
  assert.equal(merged.clients[0].client,'Claude Code');
  assert.equal(merged.projects[0].project,'Widget');
  assert.equal(merged.projects[0].turns,4);
  assert.deepEqual(merged.projects[0].sources,['Claude Code']);
  assert.equal(merged.dossier.totalProjects,2);
  assert.equal(merged.dossier.projectCards[0].whatBuilt,'Built a civic platform for local workflows.');
  assert.doesNotMatch(JSON.stringify(merged.dossier),/test@example\.invalid|\/home\/example\/secret/);
  assert.equal(merged.dossier.projectCards[0].activity.toolActions,9);
  assert.deepEqual(merged.dossier.monthCards.map(m=>m.month),['2024-01','2024-02']);
  assert.equal(merged.dossier.monthCards[1].activity.turns,3);
  assert.equal(merged.tokenUsage.source,'local');
  assert.equal(merged.tokenUsage.available,true);
  assert.equal(merged.tokenUsage.total,360);
  assert.equal(merged.tokenUsage.fresh,150);
  assert.ok(merged.portrait.archetypes.length>0);
  // Invalid activity (sums do not match) never replaces the base counts.
  const broken=buildActivity();
  broken.totals.userTurns=99;
  assert.equal(mergeRecapActivity(base,{activity:broken}).totalTurns,base.totalTurns);
});
function sum(list){ return list.reduce((a,b)=>a+b,0); }

test('sandbox route merges activity and dossier files with the local usage fallback and keeps cache files private',async t=>{
  const {root,source,write,route}=await sandbox(t);
  const previous=process.env.NEON_RECAP_USAGE;
  process.env.NEON_RECAP_USAGE='local';
  try {
    await fs.writeFile(source,JSON.stringify({year:2024,byMonth:{'2024-02':[
      {kind:'prompt',date:'2024-02-28',text:'How to test?',project:'Widget'}]}}));
    await write('data/recap-activity.json',JSON.stringify(buildActivity()));
    await write('data/memory-dossier-2024.json',JSON.stringify(buildDossier()));
    const result=await route();
    assert.equal(result.code,200);
    const out=JSON.parse(result.body);
    assert.equal(out.totalTurns,5);
    assert.equal(out.assistantMessages,7);
    assert.equal(out.toolActions,11);
    assert.equal(out.clients[0].client,'Claude Code');
    assert.equal(out.clients[0].toolActions,8);
    assert.equal(out.monthly[0].assistantMessages,3);
    assert.equal(out.projects[0].project,'Widget');
    assert.deepEqual(out.projects[0].sources,['Claude Code']);
    assert.equal(out.tokenUsage.source,'local');
    assert.equal(out.tokenUsage.total,360);
    assert.equal(out.dossier.totalProjects,2);
    assert.equal(out.dossier.projectCards.length,2);
    assert.equal(out.dossier.monthCards.length,2);
    assert.ok(out.portrait.archetypes.length>0);
    assert.doesNotMatch(result.body,/sourceStamp|activityStamp|dossierStamp|generator|localUsage|excludedUserTurns/);
    assert.deepEqual((await fs.readdir(path.join(root,'data'))).sort(),
      ['full-corpus.json','memory-dossier-2024.json','recap-activity.json','stats.json']);
  } finally {
    if(previous===undefined) delete process.env.NEON_RECAP_USAGE;
    else process.env.NEON_RECAP_USAGE=previous;
  }
});
