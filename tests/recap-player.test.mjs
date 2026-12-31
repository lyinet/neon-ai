// Run with Node, no browser, audio device, network, application data or dependencies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fromCorpus } from '../recap/generate.mjs';
import { buildRecapStats } from '../recap/stats.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = read('recap-demo.html');
const script = new vm.Script(html.split('<script>')[1].split('</script>')[0], {filename:'recap-demo.html'});
const year = 2024;
const message = (text, timestamp, client='Codex') => ({role:'user', text, timestamp, client});
const letter = {
  theme:'Orchard', sentence:'Plant a tree', quotes:['Apple blossoms', 'Lemon blossoms', 'Unused line'],
  portrait:'A patient gardener', title:'The Planter', comment:'Room to grow', wish:'A generous harvest',
  extra:'Excluded metadata'
};
const rows = [
  message('how to test?', '2024-01-01T16:00:00Z'),
  {...message('sample reply','2024-01-01T17:20:00Z'),role:'assistant'},
  message('design', '2024-02-28T18:00:00Z','Gemini'),
  message('what is music?', '2024-11-12T05:00:00Z','Cursor')
];
const summary = buildRecapStats(rows, {year, letter, timeZone:'Asia/Taipei'});

// Minimal DOM and Canvas spies. Exercise production code including all drawing
// operations, reject non-finite coordinates and collect text sent to each sink.
async function player({body=summary, status=200, file=false, search='', saved, motion=false, config={source:'browser'}, speech, noBrowser=false}={}) {
  const audio=[], spoken=[], printed=[], requests=[], storage=new Map([['neon.recap-demo.language',saved]]);
  const oscillators=[];
  const encodings=[], downloads=[], cleanup=[], revoked=[];
  const noop=()=>{};
  const events={};
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  class Element {
    constructor(tag) {
      this.tag=tag;
      this.style={};
      this.children=[];
      this.text='';
      this.clientWidth=450;
      this.clientHeight=800;
    }
    get textContent() { return this.text+this.children.map(c=>c.textContent).join(' '); }
    set textContent(s) { this.children=[]; this.text=String(s); }
    set innerHTML(s) { assert.match(s,/^<svg /); this.textContent=''; }
    get firstChild() { return this.children[0]; }
    append(...els) { for(const el of els) { el.parentNode=this; this.children.push(el); } }
    remove() { this.parentNode.children=this.parentNode.children.filter(c=>c!==this); }
    replaceChildren(...els) { this.textContent=''; this.append(...els); }
    querySelector(tag) { return this.children.find(c=>c.tag===tag); }
    focus() { document.activeElement=this; }
    setAttribute(name,value) { this[name]=value; }
    removeAttribute(name) { delete this[name]; }
    addEventListener() {}
    toBlob(done,type) {
      assert.equal(this.tag,'canvas');
      encodings.push({width:this.width,height:this.height,type,done});
    }
    click() {
      assert.equal(this.tag,'a');
      downloads.push([this.download,this.href]);
    }
    getContext() {
      const gradient=()=>({addColorStop:noop});
      return new Proxy({
        canvas:this, createImageData:pixels, getImageData:(x,y,w,h)=>pixels(w,h),
        createLinearGradient:gradient, createRadialGradient:gradient,
        measureText:text=>({width:text.length*9}), fillText:text=>printed.push(String(text))
      }, {get:(obj,key)=>obj[key] ?? ((...args)=>{
        for(const n of args) if(typeof n==='number' && !Number.isFinite(n)) throw new Error('Invalid '+key);
      })});
    }
  }
  const elements=new Map();
  for(const [,tag,id,attrs] of html.matchAll(/<(\w+) [^>]*?\bid="([^"]+)"([^>]*)>/g)) {
    assert(!elements.has(id),id);
    const el=new Element(tag);
    el.hidden=attrs.includes('hidden');
    elements.set(id,el);
  }
  const get=id=>elements.get(id);
  const document={
    documentElement:new Element('html'), getElementById:get, createElement:tag=>new Element(tag),
    createTextNode:s=>Object.assign(new Element('text'),{textContent:s}),
    addEventListener:(key,fn)=>{events[key]=fn;}
  };
  const context=Object.assign(vm.createContext(vm.constants.DONT_CONTEXTIFY),{
    document, location:{protocol:file?'file:':'http:',search}, URLSearchParams, AbortController,
    history:{replaceState:noop}, localStorage:{getItem:k=>storage.get(k) ?? null,setItem:(k,v)=>storage.set(k,v)},
    requestAnimationFrame:()=>1, matchMedia:()=>({matches:!motion,addEventListener:noop}),
    getComputedStyle:()=>({fontFamily:'sans-serif'}), addEventListener:noop,
    setTimeout:(fn,delay)=>{if(delay===30000) cleanup.push(fn); return 1;},
    clearTimeout:noop, performance:{now:()=>0},
    URL:class extends URL {
      static createObjectURL(blob) { assert.equal(blob.type,'image/png'); return 'blob:poster'; }
      static revokeObjectURL(url) { revoked.push(url); }
    },
    AudioContext:class {
      constructor(){ this.currentTime=0; this.state='running'; this.destination={}; }
      decodeAudioData=async bytes=>({duration:2,bytes});
      createBufferSource=()=>({
        connect:noop,disconnect:noop,stop(){ this.stopped=true; },start(){ audio.push(this); }
      });
      createGain=()=>({
        gain:{value:1,setTargetAtTime(value){this.value=value;},setValueAtTime(){},
          exponentialRampToValueAtTime(){},cancelScheduledValues(){}},
        connect:noop,disconnect:noop
      });
      createBiquadFilter=()=>({type:'',frequency:{value:0},Q:{value:0},connect:noop,disconnect:noop});
      createOscillator=()=>({
        type:'',frequency:{value:0},connect:noop,disconnect:noop,
        start(at){ this.started=at; oscillators.push(this); },
        stop(at){ this.stopped=at; }
      });
    },
    speechSynthesis:noBrowser?null:{
      getVoices:()=>['en-US','zh-CN','zh-TW'].map(lang=>({lang,localService:true})),
      speak:u=>{ spoken.push(u.text); u.onend(); }, cancel:noop
    },
    SpeechSynthesisUtterance:class {constructor(text){this.text=text;}},
    fetch:async (url,options)=>{
      requests.push([url,options]);
      if(url==='/api/voice') return {ok:true,json:async()=>config};
      if(url==='/api/voice/speech') return speech?.(options) ?? {ok:true,arrayBuffer:async()=>options.body};
      return {ok:status===200,status,headers:{get:()=>null},text:async()=>JSON.stringify(body)};
    }
  });
  context.window=context;
  const evaluate=source=>vm.runInContext(source,context);
  await script.runInContext(context);
  const click=id=>get(id).onclick();
  const change=lang=>{get('locale').value=lang;get('locale').onchange();};
  function hide(id) {
    const input=get('reviewList').children.map(row=>row.firstChild).find(box=>box.id==='show-'+id);
    assert(input,'Missing preview for '+id);
    input.checked=false;
    input.onchange();
  }
  function playAll() {
    const scenes=[];
    const total = evaluate('chapters.length');
    for(let i=0;i<total;i++) {
      evaluate('jump('+i+',true); for(let j=1;j<data.captions[index].length;j++) cue(j); elapsed=3; paint(0); settle()');
      scenes.push(get('camera').textContent);
    }
    evaluate('finish(); poster()');
    assert.doesNotMatch([...scenes,...spoken,...printed].join(' '),/undefined|null|NaN|Infinity|\{\w+\}/);
    return scenes;
  }
  return {get, click, change, hide, playAll, spoken, printed, storage, requests, evaluate, events, audio,
    oscillators, encodings, downloads, cleanup, revoked};
}

test('S1 letter projection, main entry, default locale and three aligned dictionaries', async () => {
  assert.deepEqual(summary.letter.quotes,letter.quotes.slice(0,2));
  assert.doesNotMatch(JSON.stringify(summary),/Unused line|Excluded metadata/);
  const app={location:{search:''},localStorage:{getItem:()=>null,setItem() {}}};
  vm.runInNewContext(read('public/i18n.js'),{window:app, URLSearchParams});
  const i18n=app.LetterI18n;
  assert.equal(i18n.getLang(),'en');
  for (const [lang,label] of [['en','Year in AI'],['zh','一键回顾'],['zh-TW','一鍵回顧']]) {
    i18n.setLang(lang);
    assert.equal(i18n.t('nav.recap'),label);
    assert.deepEqual(Object.keys(i18n.DICT[lang]).sort(),Object.keys(i18n.DICT.en).sort());
  }
  assert.match(read('public/index.html'), /id="recapBtn"[^>]*href="\/recap-demo.html"/);
  const home=read('public/app.js');
  const entry={};
  const sync=home.slice(home.indexOf('function syncLangButtons('),home.indexOf('function openWelcome('));
  for(const lang of ['en','zh','zh-TW']) {
    vm.runInNewContext(sync+'; syncLangButtons(lang)',{
      lang, document:{querySelectorAll:()=>[]}, $:id=>id==='recapBtn'?entry:null
    });
    assert.equal(entry.href,'/recap-demo.html?lang='+lang);
  }
  const p=await player();
  for(const group of ['copy','topicNames']) {
    const dict=p.evaluate(group);
    for(const [key,variants] of Object.entries(dict)) {
      assert.equal(variants.length,3,key);
      const slots=v=>v.match(/\{\w+\}/g)?.sort() || [];
      for(const v of variants) {
        assert(v.trim(),key);
        assert.deepEqual(slots(v),slots(variants[0]),key);
      }
    }
  }
  assert.equal(p.evaluate('lang'),'en');
  assert.equal(p.requests.length,2);
  assert.equal(p.requests[1][0],'/api/voice');
  assert.equal(p.requests[1][1].mode,'same-origin');
  assert.equal(p.requests[0][0],'./stats.json');
  assert.equal(p.requests[0][1].cache,'no-store');
  assert.equal(p.requests[0][1].mode,'same-origin');
  assert.equal(p.evaluate('data'),null);
  assert.equal(p.spoken.length,0);
});

test('all scenes use engine counts, local time, reviewed letter and translated topics',async()=>{
  const p=await player({search:'?lang=zh',motion:true});
  assert.equal(p.evaluate('lang'),'zh-CN');
  p.change('en');
  assert.equal(p.get('sample').textContent,'LOCAL');
  assert.match(p.get('source').textContent,/Asia\/Taipei/);
  p.click('start');
  assert.match(p.get('reviewList').textContent,/Jan 2.*how to test/);
  assert.equal(p.spoken.length,0);
  p.click('approve');
  const scenes=p.playAll();
  assert.match(scenes[0],/2024/);
  assert.match(scenes[1],/3.*About 3 conversations/);
  assert.match(scenes[2],/50%.*Codex/);
  assert.match(scenes[3],/January.*2/);
  assert.match(scenes[4],/3.*1.*Your messages by month/);
  assert.match(scenes[5],/00:00.*67%/);
  assert.match(scenes[6],/No token usage available/);
  assert.match(scenes[7],/No data/);
  assert.match(scenes[8],/No data/);
  assert.match(scenes[9],/No data/);
  assert.match(scenes[10],new RegExp(String(summary.totalCharacters)));
  assert.match(scenes[11],/Testing/);
  assert.match(scenes[12],/how to test.*what.*music/);
  assert.match(scenes[13],/Orchard.*Plant a tree/);
  assert.match(scenes[14],/Apple blossoms.*Lemon blossoms.*gardener/);
  assert.match(scenes[15],/The Planter.*grow.*2025.*harvest/);
  assert.match(p.printed.join(' '),/LOCAL.*2024.*The Planter.*harvest/);
  assert.doesNotMatch([...scenes,...p.spoken,...p.printed].join(' '),/Mira|Wayfinder|2026|Fictional data|DEMO/);
  for (const [lang,topic] of [['zh-CN','测试'],['zh-TW','測試']]) {
    p.change(lang);
    assert(p.playAll()[11].includes(topic));
    assert.equal(p.storage.get('neon.recap-demo.language'),lang);
  }
});

test('preview gates playback and redacts scenes, speech, replay, locale changes and poster', async()=>{
  const p=await player();
  p.click('start');
  p.events.keydown({code:'Space',target:p.get('reviewTitle')});
  assert.equal(p.evaluate('playing'),false);
  p.click('back');
  assert.equal(p.evaluate('data'),null);
  p.click('start');
  for(const id of ['first','theme','sentence','quote1','portrait','nextWish','award','comment','clientNames','topics']) p.hide(id);
  p.click('approve');
  assert.equal(p.get('reviewList').textContent,'');
  const output=p.playAll();
  assert.match(output[12],/Hidden.*music/);
  assert.match(output[14],/Hidden.*Lemon blossoms/);
  p.click('again');
  p.change('zh-TW');
  output.push(...p.playAll());
  assert.doesNotMatch([...output,...p.spoken,...p.printed].join(' '), /how to test|Jan 2|Orchard|Plant a tree|Apple blossoms|gardener|harvest|Planter|Room to grow|Codex|Testing/);
  p.click('privacy');
  assert.equal(p.evaluate('approved'),false);
  assert.equal(p.get('subtitle').textContent,'');
  assert.doesNotMatch(p.get('camera').textContent,/blossoms/);
  p.hide('last');
  p.click('approve');
  assert.doesNotMatch(p.playAll()[12],/music/);
});

test('offline file choice, identical questions, no letter and no accidental demo fields',async()=>{
  const p=await player({file:true,saved:'zh-TW'});
  assert.equal(p.requests.length,0);
  assert.equal(p.evaluate('lang'),'zh-TW');
  p.change('en');
  assert.match(p.get('source').textContent,/Fictional/);
  const s=buildRecapStats([rows[0]],{year});
  const file=p.get('statsFile');
  file.files=[{size:123,text:async()=>JSON.stringify(s)}];
  file.onchange();
  await new Promise(resolve=>setImmediate(resolve));
  p.click('start');
  assert.match(p.get('reviewList').textContent,/First question \/ Last question/);
  p.hide('first');
  p.click('approve');
  const scenes=p.playAll();
  assert.match(scenes[2],/100%/);
  assert.doesNotMatch(scenes[12],/how to test/);
  assert.doesNotMatch(scenes.join(' '),/Wayfinder|Mira|Access|2026/);
  assert.match(scenes[13],/No letter/);
});

test('valid empty, assistant-only and many-client summaries never fall back to mock counts',async()=>{
  for(const messages of [[],[rows[1]],Array.from({length:9},(_,i)=>message('test',rows[0].timestamp,'unknown'+i))]) {
    const p=await player({body:buildRecapStats(messages,{year}),motion:true});
    assert.equal(p.evaluate('source'),'loaded');
    p.click('start');
    p.click('approve');
    const scenes=p.playAll();
    assert.doesNotMatch(scenes.join(' '),/Mira|Wayfinder|unknown/);
    if(messages.length===9) assert.match(scenes[2],/Others/);
    else assert.match(scenes[5],/No data/);
  }
});

test('404 and malformed summaries are explicitly marked as demo through export',async()=>{
  for(const options of [{status:404},{body:{...summary,hourly:[1]}},{body:{...summary,totalMessages:123}}]) {
    const p=await player(options);
    assert.equal(p.get('sample').textContent,'DEMO');
    assert.match(p.get('source').textContent,/fictional/);
    p.click('start');
    p.hide('first');
    p.click('approve');
    const scenes=p.playAll();
    assert.match(scenes[0],/Mira/);
    assert.match(scenes[12],/Hidden/);
    assert.match(p.printed.join(' '),/DEMO/);
  }
});

test('full timeline completes, one field can be changed after replay and the poster is regenerated',async()=>{
  const p=await player({search:'?lang=en',config:{source:'browser',mode:'voice'}});
  p.click('start');
  p.click('approve');
  p.evaluate('for(let i=0;i<=4000 && !ended;i++) frame(i*100)');
  assert.equal(p.evaluate('ended'),true);
  assert.match(p.spoken.join(' '),/Orchard.*Apple blossoms.*harvest/);
  p.click('again');
  p.click('privacy');
  p.hide('nextWish');
  p.click('approve');
  p.change('zh-TW');
  assert.equal(p.storage.get('year_letter_ui_lang'),'zh-TW');
  p.evaluate('jump(15); finish(); poster()');
  assert.match(p.printed.join(' '),/The Planter/);
  assert.doesNotMatch(p.printed.join(' '),/harvest/);
});

test('the final button downloads a local PNG with the approved title, theme and exact counts',async()=>{
  const p=await player();
  p.click('save');
  p.click('start');
  p.click('approve');
  p.click('save');
  assert.equal(p.encodings.length,0);
  p.evaluate('jump(15,false)');
  p.click('next');
  assert.equal(p.get('outro').hidden,false);
  const requests=p.requests.length;
  for(const [locale,label,theme,counts] of [
    ['en','Your title','Theme of the year',['messages from you','active days','days in a row']],
    ['zh-CN','年度称号','年度主题',['条用户消息','天活跃','天连续提问']],
    ['zh-TW','年度稱號','年度主題',['則使用者訊息','天活躍','天連續提問']]
  ]) {
    if(locale!=='en') p.change(locale);
    assert.match(p.get('save').textContent,/PNG/);
    p.printed.length=0;
    p.click('save');
    p.click('save');
    assert.equal(p.encodings.length,1);
    const {width,height,type,done}=p.encodings.shift();
    assert.deepEqual([width,height,type],[1080,1920,'image/png']);
    assert.deepEqual(p.printed.slice(2,7),[label,letter.title,letter.comment,theme,letter.theme]);
    assert.deepEqual(p.printed.slice(-6),['3',counts[0],'3',counts[1],'1',counts[2]]);
    assert.doesNotMatch(p.printed.join(' '),/blossoms|Codex|test|music|gardener|Excluded/);
    done(new Blob([],{type}));
    assert.deepEqual(p.downloads.shift(),['neon-2024-'+locale+'.png','blob:poster']);
    assert.equal(p.get('save').disabled,false);
    p.cleanup.shift()();
    assert.equal(p.revoked.shift(),'blob:poster');
  }
  assert.equal(p.requests.length,requests);
});

test('poster omits hidden or absent blocks, including labels, and keeps zero counts',async()=>{
  for(const [body,hidden,expected] of [
    [summary,['theme','comment','nextWish'],['Your title',letter.title]],
    [summary,['award','comment','nextWish'],['Theme of the year',letter.theme]],
    [summary,['award','theme','comment','nextWish'],[]],
    [buildRecapStats([],{year}),[],[]]
  ]) {
    const p=await player({body});
    p.click('start');
    for(const key of hidden) p.hide(key);
    p.click('approve');
    p.evaluate('jump(11,false); finish()');
    p.printed.length=0;
    p.click('save');
    assert.deepEqual(p.printed.slice(2,-6),expected);
    assert.deepEqual(p.printed.slice(-6),[String(body.totalTurns),'messages from you',
      String(body.activeDays),'active days',String(body.longestStreak),'days in a row']);
  }
});

test('pending PNGs cannot outlive review, language changes or replay, and failed encoding can retry',async()=>{
  const p=await player();
  p.click('start');
  p.click('approve');
  p.evaluate('jump(11,false); finish()');
  p.click('save');
  p.click('privacy');
  p.hide('theme');
  p.click('approve');
  p.evaluate('jump(11,false); finish()');
  p.encodings.shift().done(new Blob([],{type:'image/png'}));
  p.click('save');
  p.change('zh-TW');
  p.encodings.shift().done(new Blob([],{type:'image/png'}));
  p.click('save');
  p.click('again');
  p.evaluate('jump(11,false); finish()');
  p.encodings.shift().done(new Blob([],{type:'image/png'}));
  assert.equal(p.downloads.length,0);
  p.click('save');
  p.encodings.shift().done(null);
  assert.equal(p.get('notice').textContent,'海報儲存失敗。');
  assert.equal(p.get('save').disabled,false);
  p.printed.length=0;
  p.click('save');
  p.encodings.shift().done(new Blob([],{type:'image/png'}));
  assert.deepEqual(p.downloads,[['neon-2024-zh-TW.png','blob:poster']]);
  assert.doesNotMatch(p.printed.join(' '),/Orchard|年度主題/);
});

test('metadata-only prompts and reviewed excerpt aliases use no demo content',async()=>{
  const body=buildRecapStats([{client:'Codex',role:'user',length:300,timestamp:Date.UTC(year,4)}],{year});
  body.letter={annualTheme:'Exploration',letterQuotes:['First','Second'],portrait:'Curious',nextYearWish:'Keep going'};
  const p=await player({body});
  p.click('start');
  assert.doesNotMatch(p.get('reviewList').textContent,/First question|Last question/);
  p.click('approve');
  const scenes=p.playAll();
  assert.match(scenes[12],/No excerpt available/);
  assert.match(scenes[13],/Exploration/);
  assert.match(p.printed.join(' '),/Theme of the year Exploration/);
  assert.match(scenes[14],/First.*Second.*Curious/);
  assert.match(scenes[15],/Keep going/);
});

const settleAudio=()=>new Promise(resolve=>setImmediate(resolve));
const localConfig=(source,state='installed')=>({source,revision:'fixture',mode:'voice',models:{[source]:{state}}});
const synthesis=p=>p.requests.filter(([url])=>url==='/api/voice/speech').map(([,o])=>JSON.parse(o.body));

test('both downloaded voices pre-render just one cue ahead and cancel on mute or re-review',async()=>{
  for(const source of ['pokka-mini','neutts-mini-1']) {
    const p=await player({config:localConfig(source), noBrowser:true});
    p.click('start');
    assert.equal(p.get('voiceConsentRow').hidden,true);
    assert.deepEqual(synthesis(p),[]);
    p.click('approve');
    await settleAudio();
    assert.equal(p.audio.length,1);
    assert.equal(synthesis(p).length,2);
    assert.equal(synthesis(p)[0].source,source);
    assert.equal(synthesis(p)[0].consent,false);
    const next=synthesis(p)[1].text;
    p.evaluate('if (data.captions[0].length>1) cue(1); else jump(1,true)');
    await settleAudio();
    assert.equal(p.audio[0].stopped,true);
    assert.equal(JSON.parse(p.audio[1].buffer.bytes).text,next);
    assert.equal(synthesis(p).length,3);
    p.click('sound');
    assert.equal(p.audio[1].stopped,true);
    assert.equal(p.evaluate('prepared'),null);
    p.click('sound');
    await settleAudio();
    p.change('zh-TW');
    await settleAudio();
    assert.equal(synthesis(p).at(-1).language,'zh-TW');
    p.click('privacy');
    assert.equal(p.audio.at(-1).stopped,true);
    assert.equal(p.evaluate('prepared'),null);
    assert.equal(p.spoken.length,0);
  }
});

test('remote speech needs a fresh preview opt-in and sees only translated, approved captions',async()=>{
  const config={source:'custom',revision:'fixture',mode:'voice',endpoint:'https://voice.example.org/v1/audio/speech'};
  const p=await player({config});
  p.click('start');
  assert.equal(p.get('voiceConsentRow').hidden,false);
  assert.match(p.get('voiceConsentLabel').textContent,/voice\.example\.org/);
  assert.equal(p.get('voiceConsent').checked,false);
  p.click('approve');
  assert(p.spoken.length);
  assert.deepEqual(synthesis(p),[]);
  p.click('privacy');
  for(const id of ['first','theme','quote1','portrait','nextWish','clientNames','topics']) p.hide(id);
  p.get('voiceConsent').checked=true;
  assert.deepEqual(synthesis(p),[]);
  p.click('approve');
  await settleAudio();
  for(let i=0;i<p.evaluate('chapters.length');i++) {
    p.evaluate('jump('+i+',true)');
    await settleAudio();
    for(let j=1;j<p.evaluate('data.captions[index].length');j++) {
      p.evaluate('cue('+j+')');
      await settleAudio();
    }
  }
  const sent=synthesis(p);
  const expected=Array.from(p.evaluate('data.captions.flat()'));
  assert.equal(p.audio.length,expected.length+1);
  assert.deepEqual(p.audio.slice(1).map(a=>JSON.parse(a.buffer.bytes).text),expected);
  assert(sent.length>=expected.length);
  assert(sent.every(item=>item.source==='custom' && item.consent && item.language==='en'));
  assert.doesNotMatch(JSON.stringify(sent), /how to test|Jan 2|Orchard|Apple blossoms|gardener|harvest|Codex|Testing|extra|unused|endpoint|secret/i);
  assert.match(JSON.stringify(sent),/Lemon blossoms/);
  p.evaluate('finish()');
  p.click('again');
  assert.equal(p.get('review').hidden,false);
  assert.equal(p.get('voiceConsent').checked,false);
  p.click('approve');
  await settleAudio();
  assert.equal(synthesis(p).length,sent.length);
});

test('missing, failed and interrupted voices recover without stale playback',async()=>{
  const source='pokka-mini';
  const p=await player({config:localConfig(source,'missing')});
  p.click('start'); p.click('approve');
  assert.equal(p.spoken.length,1);
  assert.deepEqual(synthesis(p),[]);
  const q=await player({config:localConfig(source),speech:async()=>({ok:false})});
  q.click('start'); q.click('approve');
  await settleAudio();
  assert.deepEqual(q.spoken,[q.get('subtitle').textContent]);
  assert.equal(q.evaluate('activeVoice'),null);
  const late=Promise.withResolvers();
  const r=await player({config:localConfig(source),speech:()=>late.promise});
  r.click('start'); r.click('approve');
  const signal=r.requests.at(-1)[1].signal;
  r.click('toggle');
  assert(signal.aborted);
  late.resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});
  await settleAudio();
  assert.equal(r.audio.length,0);
  assert.equal(r.spoken.length,0);
});

test('scan sample coverage survives privacy preview, scenes, narration and PNG in all locales',async()=>{
  const body=fromCorpus({year,byMonth:{'2024-02':[
    {kind:'prompt',date:'2024-02-29',text:'how to test?',project:'fiction'}
  ]}},'Annual theme: Clouds\n> Fictional line');
  for(const [lang,label,missing] of [['en','SCAN SAMPLE','Time of day'],['zh-CN','扫描样本','缺少具体时刻'],['zh-TW','掃描樣本','缺少具體時間']]){
    const p=await player({body,search:'?lang='+lang});
    assert.equal(p.requests[0][1].headers['X-Recap-Language'],lang);
    assert.equal(p.get('sample').textContent,label);
    p.click('start');
    assert.match(p.get('reviewList').textContent,/Clouds/);
    p.hide('quote1');
    p.click('approve');
    const scenes=p.playAll();
    assert(scenes[5].includes(missing));
    assert.doesNotMatch(scenes[2]+scenes[5],/100%|00:00/);
    assert(p.printed.some(text=>text.includes(label)));
    assert.doesNotMatch([...scenes,...p.printed,...p.spoken].join(' '),/Fictional line|fiction|00:00/);
  }
});

test('missing local runtime shows an actionable localized message and keeps captions',async()=>{
  for(const lang of ['en','zh-CN','zh-TW']) {
    const p=await player({config:localConfig('pokka-mini'),search:'?lang='+lang,noBrowser:true,
      speech:()=>({ok:false,status:503,json:async()=>({runtime:'pokka'})})});
    p.click('start');p.click('approve');
    await settleAudio();
    assert.match(p.get('notice').textContent,/pip install pokka-tts/);
    assert.equal(p.evaluate('activeVoice'),null);
    assert(p.get('subtitle').textContent);
  }
});

test('music-only mode drops the narrator, shows each scene as a readable paragraph and synthesises local ambience',async()=>{
  const config={source:'pokka-mini',revision:'fixture',mode:'music',models:{'pokka-mini':{state:'installed'}}};
  const p=await player({config,noBrowser:true,search:'?lang=zh'});
  p.click('start');
  p.click('approve');
  await settleAudio();
  assert.equal(p.evaluate('narrationMode'),'music');
  assert.deepEqual(synthesis(p),[]);
  assert.equal(p.spoken.length,0);
  assert.equal(p.audio.length,0);
  assert.deepEqual(p.requests.map(([url])=>url),['./stats.json','/api/voice']);
  // Every cue of the opening scene is on screen before the first highlight advances.
  assert.equal(p.get('narration').class,'reading');
  assert.equal(p.get('sound').hidden,true);
  const first=Array.from(p.evaluate('data.captions[0]'));
  for(const cue of first) assert(p.get('subtitle').textContent.includes(cue));
  assert.equal(p.get('subtitle').children.length,first.length);
  assert.match(p.get('subtitle').children[0].className,/cue current/);
  assert.match(p.get('subtitle').children[1].className,/^cue$/);
  assert.equal(p.evaluate('musicOn'),true);
  assert.equal(p.evaluate('musicVolume'),60);
  assert.equal(p.get('musicValue').textContent,'60%');
  assert.equal(p.get('musicVolume').value,'60');
  // Local synthesis only: oscillators start with finite frequencies and soft ramps.
  assert(p.oscillators.length>=4);
  assert(p.oscillators.every(osc=>Number.isFinite(osc.frequency.value) && osc.frequency.value>50 && osc.frequency.value<900));
  assert(p.oscillators.every(osc=>Number.isFinite(osc.started) && osc.started>=0));
  // Cue advance only highlights the next sentence; all text stays readable.
  p.evaluate('cue(1)');
  assert.equal(p.get('subtitle').children.length,first.length);
  assert.equal(p.get('subtitle').children[0].className,'cue');
  assert.match(p.get('subtitle').children[1].className,/cue current/);
  // Toggle and volume persist locally and silence/restore the master gain.
  p.click('music');
  assert.equal(p.evaluate('musicOn'),false);
  assert.equal(p.storage.get('neon.recap-demo.music'),'off');
  assert.equal(p.get('music')['aria-pressed'],'false');
  p.click('music');
  assert.equal(p.evaluate('musicOn'),true);
  p.get('musicVolume').value='30';
  p.get('musicVolume').oninput();
  assert.equal(p.storage.get('neon.recap-demo.musicVolume'),'30');
  assert.equal(p.get('musicValue').textContent,'30%');
  // Long captions extend a scene so the reading text is never rushed.
  const base=Array.from(p.evaluate('seconds'));
  assert(p.evaluate('sceneSeconds(11)')>=base[11]);
  assert(p.evaluate('sceneSeconds(11)')>0);
  // All scenes keep their complete captions on screen and navigation keeps music local.
  for(let i=0;i<p.evaluate('chapters.length');i++) {
    const cues=Array.from(p.evaluate('data.captions['+i+']'));
    assert(cues.length>0);
    p.evaluate('jump('+i+',true); paint(0); settle()');
    assert.equal(p.get('subtitle').children.length,cues.length);
    for(const cue of cues) assert(p.get('subtitle').textContent.includes(cue));
    assert.doesNotMatch(p.get('camera').textContent,/undefined|null|NaN|Infinity/);
  }
  const count=p.oscillators.length;
  p.evaluate('finish()');
  assert.equal(p.evaluate('ended'),true);
  assert.equal(p.get('narration').hidden,true);
  assert.deepEqual(p.requests.map(([url])=>url),['./stats.json','/api/voice']);
  assert(p.oscillators.length>=count);
});

test('saved voice mode still narrates with the local model and keeps the music toggle available',async()=>{
  const config={source:'pokka-mini',revision:'fixture',mode:'voice',models:{'pokka-mini':{state:'installed'}}};
  const p=await player({config,noBrowser:true});
  p.click('start');
  p.click('approve');
  await settleAudio();
  assert.equal(p.evaluate('narrationMode'),'voice');
  assert.equal(synthesis(p).length,2);
  assert.equal(p.audio.length,1);
  assert.equal(p.get('narration').class,'');
  assert.equal(p.get('sound').hidden,false);
  assert.equal(p.get('music').hidden,false);
  assert(p.oscillators.length>=4);
});

function richBody() {
  const body=buildRecapStats(rows,{year,letter,timeZone:'Asia/Taipei'});
  const monthly=body.monthly.map((m,i)=>({...m,
    assistantMessages:i===1?1:0, toolActions:i===1?9:0, sessions:i===1?2:0}));
  const clients=body.clients.map(c=>({...c,
    turns:c.messages-(c.client==='Codex'?1:0), assistantMessages:c.client==='Codex'?1:0,
    toolActions:c.client==='Codex'?9:1, sessions:c.client==='Codex'?2:1}));
  const monthlyTokens=Array.from({length:12},(_,i)=>({month:i+1,
    total:i===0?1000000000:0, input:i===0?100000000:0, output:i===0?50000000:0,
    cacheRead:i===0?830000000:0, cacheWrite:i===0?20000000:0, fresh:i===0?150000000:0, requests:i===0?1200:0}));
  return {...body, assistantMessages:2, toolActions:10, sessions:3, backgroundSessions:1, subagentSessions:2,
    monthly, clients,
    projects:[{project:'orchard',turns:12,assistantMessages:14,toolActions:40,sessions:3},
      {project:'greenhouse',turns:5,assistantMessages:6,toolActions:12,sessions:2}],
    tokenUsage:{source:'magpie',available:true,total:1000000000,input:100000000,output:50000000,
      cacheRead:830000000,cacheWrite:20000000,reasoning:0,fresh:150000000,requests:1200,hitRate:0.87,
      monthly:monthlyTokens,
      byClient:[{label:'Codex',tokens:700000000,requests:800},{label:'Claude Code',tokens:300000000,requests:400}],
      byModelFamily:[{label:'deepseek-v4.1-flash',tokens:600000000,requests:600},{label:'Other',tokens:400000000,requests:600}]},
    dossier:{totalProjects:42,projectCards:[
      {project:'Orchard',whatBuilt:'Built a fictional orchard planner.',evolution:'Grew from one tree to a whole season.',
        activity:{turns:12,toolActions:40,sessions:3}},
      {project:'Greenhouse',whatBuilt:'Kept seedlings alive with reminders.',evolution:'',
        activity:{turns:5,toolActions:12,sessions:2}}
    ],monthCards:[
      {month:'2024-01',itemCount:9,focusThemes:['Orchard','Planning'],narrativeSummary:'January planted the first seed.',
        activity:{turns:9,toolActions:30,sessions:2}},
      {month:'2024-11',itemCount:14,focusThemes:['Harvest'],narrativeSummary:'November gathered the harvest.'}
    ]},
    portrait:{archetypes:[{id:'craft',titleEn:'The Craft Perfectionist',titleZh:'器物美学家',
      taglineEn:'Rough edges never survive your review.',taglineZh:'粗糙的边缘过不了你的眼睛。',
      evidenceEn:'Across Orchard.',evidenceZh:'围绕 Orchard。'}],
      keywords:[{label:'Orchard',kind:'project',count:4,weight:5}]}};
}

test('silent mode is the default: captions stay readable, no voice or music starts, and both options remain available',async()=>{
  const p=await player({config:{source:'browser',mode:'silent'}});
  p.click('start');
  p.click('approve');
  await settleAudio();
  assert.equal(p.evaluate('narrationMode'),'silent');
  assert.equal(p.get('narration').class,'reading');
  assert.equal(p.spoken.length,0);
  assert.equal(p.audio.length,0);
  assert.equal(p.oscillators.length,0);
  assert.equal(p.evaluate('musicOn'),false);
  assert.equal(p.get('sound').hidden,false);
  assert.equal(p.get('sound').title,'Enable narration');
  assert.equal(p.get('music')['aria-pressed'],'false');
  assert.equal(p.get('subtitle').children.length,p.evaluate('data.captions[0].length'));
  // Music can still be enabled from silent mode and persists locally.
  p.click('music');
  assert.equal(p.evaluate('musicOn'),true);
  assert.equal(p.storage.get('neon.recap-demo.music'),'on');
  assert(p.oscillators.length>0);
  // The sound button switches from silent to voice narration.
  p.click('sound');
  assert.equal(p.evaluate('narrationMode'),'voice');
  assert(p.spoken.length>0);
  assert.equal(p.get('narration').class,'');
});

test('token ledger, rhythm, project cards and month cards render with labelled sources and split counts',async()=>{
  const p=await player({body:richBody(),search:'?lang=en'});
  p.click('start');
  const review=p.get('reviewList').textContent;
  assert.match(review,/The token ledger.*1B.*Codex.*deepseek-v4\.1-flash/);
  assert.match(review,/Project card 1.*Orchard.*orchard planner/);
  assert.match(review,/Month card 1.*2024-01.*first seed/);
  assert.match(review,/Your AI archetype.*Craft Perfectionist/);
  assert.match(review,/Top projects.*orchard.*greenhouse/);
  p.click('approve');
  const scenes=p.playAll();
  assert.match(scenes[6],/1B.*countable tokens this year.*Magpie ledger.*830M.*cache reads.*150M.*new input \+ output/);
  assert.match(scenes[6],/Top client · Codex.*Main model family · deepseek-v4\.1-flash/);
  assert.match(scenes[7],/10.*tool actions.*3.*sessions.*2.*assistant replies/);
  assert.match(scenes[7],/Busiest tool: Codex · 9 actions.*orchard.*greenhouse/);
  assert.match(scenes[7],/Your AI archetype.*The Craft Perfectionist.*Rough edges/);
  assert.match(scenes[8],/42 project cards.*Orchard.*orchard planner.*12 turns · 40 actions · 3 sessions.*Greenhouse/);
  assert.match(scenes[9],/2 month cards.*January.*Orchard · Planning.*January planted the first seed.*November gathered the harvest/);
  // Captions state token totals with "about" and the source, and include the counts.
  const captions=Array.from(p.evaluate('data.captions.flat()')).join(' ');
  assert.match(captions,/About 1B tokens are countable this year/);
  assert.match(captions,/830M were cache reads; new input and output came to 150M/);
  assert.match(captions,/Codex used the most tokens; deepseek-v4\.1-flash was your main model family/);
  assert.match(captions,/worked across 3 sessions; assistants replied 2 times and tools ran 10 actions/);
  assert.match(captions,/Background and sub-sessions stayed out of the count: 1 background, 2 sub-sessions/);
  assert.match(captions,/42 project cards trace what you built this year/);
  assert.match(captions,/2 month cards kept the themes you returned to/);
  const total=p.evaluate('chapters.reduce((n,_,i)=>n+sceneSeconds(i),0)');
  assert(total>=240 && total<=360,'duration '+total);
});

test('more than five client or model splits fold into Other and keep token and request totals',async()=>{
  const body=richBody();
  const clients=[["Alpha",300,30],["Beta",200,20],["Gamma",150,15],["Delta",100,10],["Epsilon",90,9],["Zeta",80,8],["Eta",80,8]]
    .map(([label,tokens,requests])=>({label,tokens:tokens*1000000,requests}));
  const models=[["m1",250,25],["m2",200,20],["m3",150,15],["m4",100,10],["m5",100,10],["m6",100,10],["m7",100,10]]
    .map(([label,tokens,requests])=>({label,tokens:tokens*1000000,requests}));
  body.tokenUsage={...body.tokenUsage,total:1000000000,requests:100,byClient:clients,byModelFamily:models};
  const p=await player({body,search:'?lang=en'});
  p.click('start');
  const usage=p.evaluate('report.metrics.tokenUsage');
  for(const rows of [usage.byClient,usage.byModelFamily]) {
    assert.equal(rows.length,5);
    assert.ok(rows.some(row=>row.label==='Other'));
    assert.equal(rows.reduce((n,row)=>n+row.tokens,0),1000000000);
    assert.equal(rows.reduce((n,row)=>n+row.requests,0),100);
    assert(rows.every(row=>row.share>=0));
  }
  p.click('approve');
  p.playAll();
});

test('local token fallback labels partial coverage and hiding new excerpts works across scenes and speech',async()=>{
  const body=richBody();
  body.tokenUsage={...body.tokenUsage,source:'local',byModelFamily:[],byClient:[{label:'Codex',tokens:1000000000,requests:0}]};
  const p=await player({body,config:{source:'browser',mode:'voice'},search:'?lang=zh'});
  p.click('start');
  for(const id of ['tokenUsage','projectCard0','monthCard0','archetype','projects']) p.hide(id);
  p.click('approve');
  const scenes=p.playAll();
  assert.match(scenes[6],/已隐藏/);
  assert.match(scenes[7],/已隐藏/);
  assert.match(scenes[8],/Greenhouse/);
  assert.doesNotMatch(scenes[8],/orchard planner/);
  assert.match(scenes[9],/November gathered the harvest/);
  assert.doesNotMatch(scenes[9],/January planted/);
  // The old letter theme "Orchard" may remain in its own scene; hidden new excerpts must not leak.
  assert.doesNotMatch(scenes.join(' '),/orchard planner|January planted|Craft Perfectionist|\b1B\b/);
  assert.doesNotMatch(p.spoken.join(' '),/orchard planner|January planted|Craft Perfectionist|1B/);
  const local=await player({body,search:'?lang=en'});
  local.click('start');
  local.click('approve');
  const out=local.playAll();
  assert.match(out[6],/Local session records · partial coverage/);
  assert.doesNotMatch(out[6],/deepseek|Other/);
});

test('demo and rich timelines stay between four and six minutes in silent reading mode',async()=>{
  for(const options of [{status:404},{body:richBody()}]){
    const p=await player(options);
    p.click('start');
    p.click('approve');
    const total=p.evaluate('chapters.reduce((n,_,i)=>n+sceneSeconds(i),0)');
    assert(total>=240 && total<=360,'duration '+total);
  }
});
