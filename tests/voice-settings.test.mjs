// Execute the real settings script and translations against virtual controls only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const html=read('index.html');
const widget=html.slice(html.indexOf('<form class="card" id="voiceSettings"'),html.indexOf('</form>',html.indexOf('id="voiceSettings"')));
const languages=['en','zh','zh-TW'];
const ids=['pokka-mini','neutts-mini-1'];
function ui() {
  const elements=new Map([...widget.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,{value:'',dataset:{}}]));
  const get=id=>elements.get(id);
  const source={value:'browser'};
  const cards=ids.map(model=>{
    const parts={'[data-state]':{},button:{},details:{},progress:{removeAttribute(key){delete this[key];}}};
    return {dataset:{model},querySelector:selector=>parts[selector]};
  });
  Object.assign(get('voiceSettings'),{querySelectorAll:()=>cards,elements:{voiceSource:source},addEventListener(event,f){this[event]=f;}});
  const stored=new Map();
  const sandbox={window:{location:{search:''},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}},URLSearchParams};
  vm.runInNewContext(read('i18n.js'),sandbox);
  const lang=sandbox.window.LetterI18n;
  const models=Object.fromEntries(ids.map(id=>[id,{state:'missing',received:0,total:0}]));
  const requests=[];
  const state={source:'browser',name:'',endpoint:'',voice:'',revision:'',hasSecret:false,models};
  let poll;
  Object.assign(sandbox,{
    document:{getElementById:get,querySelectorAll:()=>[],documentElement:{setAttribute(){}}},
    setTimeout(fn){poll=fn;return 1;},clearTimeout(){poll=null;},
    fetch:async (url,options)=>{
      const body=options.body && JSON.parse(options.body);
      requests.push({url,body});
      assert.equal(options.mode,'same-origin');
      if(url==='/api/voice/download') return {ok:true,json:()=>({state:'downloading',received:3,total:12})};
      if(body) {
        const {secret,clear,...safe}=body;
        Object.assign(state,safe,{hasSecret:!clear && !!secret,revision:'next'});
      }
      return {ok:true,json:()=>structuredClone(state)};
    }
  });
  vm.runInNewContext(read('voice.js'),sandbox);
  return {get,source,cards,lang,stored,state,requests,poll:()=>poll(),save:()=>get('voiceSettings').onsubmit({preventDefault(){}})};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('single settings view, English startup and complete matching translations',async()=>{
  const {lang,stored}=ui();
  await tick();
  assert(html.indexOf('id="rolesConfigGrid"')<html.indexOf('id="voiceSettings"'));
  assert(html.indexOf('id="voiceSettings"')<html.indexOf('id="devPanel"'));
  assert.match(widget,/Pokka Mini[\s\S]*162 MB · Apache 2.0/);
  assert.match(widget,/NeuTTS Mini 1[\s\S]*81 MB/);
  assert.match(widget,/type="password" autocomplete="new-password"/);
  assert.match(widget,/id="voiceDownloadSource"/);
  assert.match(widget,/<option value="official" data-i18n="voice\.sourceOfficial">/);
  assert.match(widget,/<option value="mirror" data-i18n="voice\.sourceMirror">/);
  assert.deepEqual([...widget.matchAll(/name="voiceSource" value="([^"]+)"/g)].map(m=>m[1]),['browser',...ids,'custom']);
  assert.deepEqual([...widget.matchAll(/name="voiceMode" value="([^"]+)"/g)].map(m=>m[1]),['silent','voice','music']);
  assert.match(widget,/id="voiceModeSilent"[^>]*checked/);
  assert.doesNotMatch(widget,/id="voiceModeVoice"[^>]*checked/);
  assert.doesNotMatch(widget,/id="voiceModeMusic"[^>]*checked/);
  assert.match(widget,/<option value="official" data-i18n="voice\.sourceOfficial">/);
  for(const [,key] of widget.matchAll(/data-i18n="(voice\.mode\w*)"/g)) assert(lang.DICT.en[key],key);
  assert.equal(lang.getLang(),'en');
  const keys=Object.keys(lang.DICT.en).sort();
  for(const locale of languages){
    lang.setLang(locale);
    assert.equal(stored.get(lang.STORAGE_KEY),locale);
    const dict=lang.DICT[locale];
    assert.deepEqual(Object.keys(dict).sort(),keys);
    const slots=value=>value.match(/\{\w+\}/g)?.sort()||[];
    for(const key of keys) assert.deepEqual(slots(dict[key]),slots(lang.DICT.en[key]),key);
    for(const [,key] of widget.matchAll(/data-i18n="(voice\.\w+)"/g)) assert(dict[key]?.trim(),key);
    for(const key of keys.filter(k=>k.startsWith('voice.'))) assert(dict[key]?.trim(),key);
  }
});

test('download and progress polling preserve unsaved selection, key never returns to the form',async()=>{
  const {get,source,cards,lang,state,requests,poll,save}=ui();
  await tick();
  assert.equal(source.value,'browser');
  assert.equal(get('voiceOptions').disabled,false);
  source.value=ids[0];
  get('voiceName').value='Example';
  await cards[0].querySelector('button').onclick();
  assert.equal(cards[0].querySelector('progress').value,25);
  assert.equal(cards[1].querySelector('button').disabled,true);
  state.models[ids[0]]={state:'installed',repo:'lab/fixture'};
  await poll();
  assert.equal(get('voiceName').value,'Example');
  assert.equal(source.value,ids[0]);
  assert.equal(cards[0].querySelector('progress').value,100);
  await save();
  assert.equal(state.source,ids[0]);
  lang.setLang('zh-TW');
  assert.match(cards[0].querySelector('[data-state]').textContent,/已下載/);
  source.value='custom';
  get('voiceSettings').change();
  assert.equal(get('voiceEndpoint').required,true);
  get('voiceId').value='example';
  get('voiceEndpoint').value='https://speech.example.org/v1';
  get('voiceSecret').value='fixture';
  await save();
  assert.equal(requests.at(-1).body.source,'custom');
  assert.equal(get('voiceSecret').value,'');
  assert.match(get('voiceSecret').placeholder,/已儲存/);
  get('voiceClear').checked=true;
  get('voiceClear').onchange();
  await save();
  assert.equal(state.hasSecret,false);
  assert.equal(get('voiceClearRow').hidden,true);
  assert.equal(state.mode,'silent');
  assert.equal(get('voiceModeSilent').checked,true);
  get('voiceModeVoice').checked=true;
  get('voiceModeSilent').checked=false;
  await save();
  assert.equal(requests.at(-1).body.mode,'voice');
  assert.equal(state.mode,'voice');
  assert.equal(get('voiceModeVoice').checked,true);
  assert.equal(get('voiceModeSilent').checked,false);
  get('voiceModeMusic').checked=true;
  get('voiceModeVoice').checked=false;
  await save();
  assert.equal(requests.at(-1).body.mode,'music');
  assert.equal(state.mode,'music');
  assert.equal(get('voiceModeMusic').checked,true);
  assert.equal(get('voiceModeVoice').checked,false);
});

test('interrupted downloads report actual bytes and resume against the same repository',async()=>{
  const {get,cards,state,poll,requests,lang}=ui();
  await tick();
  const button=cards[0].querySelector('button');
  await button.onclick();
  state.models[ids[0]]={repo:'bgub/pokka',state:'paused',received:2097152,total:8388608};
  await poll();
  assert.equal(button.textContent,'Resume');
  assert.equal(button.disabled,false);
  assert.equal(cards[0].querySelector('progress').value,25);
  assert.match(cards[0].querySelector('[data-state]').textContent,/25% · 2.0 MiB \/ 8.0 MiB/);
  lang.setLang('zh');
  assert.equal(button.textContent,'继续下载');
  lang.setLang('zh-TW');
  assert.equal(button.textContent,'繼續下載');
  await button.onclick();
  assert.equal(requests.at(-1).body.id,ids[0]);
  assert.equal(requests.at(-1).body.repo,'');
  assert.equal(requests.at(-1).body.downloadSource,'official');
  get('voiceDownloadSource').value='mirror';
  await button.onclick();
  assert.equal(requests.at(-1).body.downloadSource,'mirror');
});
