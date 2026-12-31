import { randomUUID, createHash } from "node:crypto";
import { promises as fs, createReadStream } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const models = ["pokka-mini", "neutts-mini-1"] as const;
type Model = typeof models[number];
type Source = Model | "browser" | "custom";
type DownloadSource = "official" | "mirror";
type Mode = "silent" | "voice" | "music";
type Settings = {
  source: Source, revision: string, name: string, endpoint: string, voice: string, secret: string,
  downloadSource: DownloadSource, mode: Mode, modeVersion: number
};
type Job = { state: "downloading" | "failed" | "installed" | "missing" | "unknown" | "paused", received: number, total: number, repo: string };
const empty: Settings = { source: "browser", revision: "", name: "", endpoint: "", voice: "", secret: "", downloadSource: "official", mode: "silent", modeVersion: 2 };
const isModel = (id: string): id is Model => models.some(key => key === id);
const validRepo = (s: string) => /^[\w-]{1,64}\/[\w-][\w.-]{0,95}$/.test(s) && !s.includes("..");
// 官方源为 Hugging Face 官方域名；镜像源仅作为可选下载源，默认始终走官方。
export const VOICE_OFFICIAL_HUB = "https://huggingface.co";
export const VOICE_MIRROR_HUB = "https://hf-mirror.com";
export const VOICE_DEFAULT_REPOS: Record<Model, string> = {
  "pokka-mini": "bgub/pokka",
  "neutts-mini-1": "neuphonic/neutts-mini-1",
};
const hubs: Record<DownloadSource, string> = { official: VOICE_OFFICIAL_HUB, mirror: VOICE_MIRROR_HUB };
function parseDownloadSource(raw: unknown, fallback: DownloadSource = "official"): DownloadSource {
  if (raw === undefined || raw === null || raw === "") return fallback;
  if (raw === "official" || raw === "mirror") return raw;
  throw Error();
}
function parseMode(raw: unknown, fallback: Mode = "silent"): Mode {
  if (raw === undefined || raw === null || raw === "") return fallback;
  if (raw === "silent" || raw === "voice" || raw === "music") return raw;
  throw Error();
}
const MiB = 1024 * 1024;

function field(raw: unknown, length: number) {
  if (typeof raw !== "string" || raw.length > length || /[\u0000-\u001f\u007f]/.test(raw)) throw Error();
  return raw.trim();
}
function endpoint(raw: string) {
  if (!raw) return "";
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash) throw Error();
  const base = url.pathname.replace(/\/+$/, "");
  url.pathname = base.endsWith("/audio/speech") ? base : (base || "/v1") + "/audio/speech";
  return url.href;
}

async function bounded(response: Response, limit: number, write?: (bytes: Uint8Array) => Promise<void>) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) throw Error();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw Error();
      if (write) await write(value);
      else chunks.push(value);
    }
    if (!size) throw Error();
    return Buffer.concat(chunks);
  } finally { await reader.cancel().catch(() => {}); }
}

async function hubJson(hub: string, route: string) {
  const result = await fetch(hub + "/api/models" + route, { redirect: "error", signal: AbortSignal.timeout(15000) });
  return JSON.parse((await bounded(result, 2 * MiB)).toString("utf8"));
}

type HubFile = { rfilename:string, size:number, blobId?:string, lfs?:{sha256:string} };
type Plan = { repo:string, sha:string, files:HubFile[] };
const pokka = VOICE_DEFAULT_REPOS["pokka-mini"];
const partial = (dir:string,id:Model) => path.join(dir,"." + id + ".partial");
const safeName = (name:string) => typeof name === "string" && name.length <= 200 &&
  name.split("/").every(part => /^[\w-][\w.-]*$/.test(part) && !part.endsWith(".")) &&
  /\.(?:json|txt|md|gz|bin|model|safetensors|onnx|onnx_data|onnx\.data|tokens|vocab|npy|npz|gguf|tiktoken)$/i.test(name);

function planFor(repo:string, info:{sha:string, siblings:HubFile[]}):Plan {
  if (!/^[a-f0-9]{40}$/.test(info.sha)) throw Error();
  let files = info.siblings.filter(f => safeName(f.rfilename));
  // A multi-variant repository may ship full-size and Mini weights side by side.
  const mini = /^(?:pokka[-_.]?)?mini\//i;
  if (repo === pokka && files.some(f => mini.test(f.rfilename) && /\.(onnx|safetensors|gguf)$/.test(f.rfilename))) {
    files = files.filter(f => mini.test(f.rfilename) || (!f.rfilename.includes("/") && !/\.(onnx|safetensors|gguf)$/.test(f.rfilename)));
  } else if (repo === pokka) {
    // The published Mini bundle lives in its own subfolder (pokka-mini-q8/).
    const bundle = "pokka-mini-q8/";
    if (files.some(f => f.rfilename === bundle + "config.json" && f.rfilename.startsWith(bundle))) {
      files = files.filter(f => f.rfilename.startsWith(bundle));
    }
  }
  const names = new Set(files.map(f => f.rfilename));
  const supported = files.some(({rfilename:n}) =>
    (n.endsWith(".onnx") && names.has(n + ".json")) ||
    (n.endsWith(".safetensors") && names.has(path.posix.join(path.posix.dirname(n),"config.json"))) ||
    (repo === pokka && /\.(onnx|safetensors|gguf)$/.test(n)));
  if (!supported || files.length > 100 || new Set(files.map(f=>f.rfilename.toLowerCase())).size !== files.length) throw Error();
  let total = 0;
  for (const f of files) {
    if (!Number.isSafeInteger(f.size) || f.size <= 0 || (total += f.size) > 512 * MiB) throw Error();
    if (f.lfs && !/^[0-9a-f]{64}$/.test(f.lfs.sha256)) throw Error();
    if (!f.lfs && f.blobId && !/^[0-9a-f]{40}$/.test(f.blobId)) throw Error();
    if (!f.lfs && !f.blobId && (f.size > MiB || /\.(safetensors|onnx|gguf)$/.test(f.rfilename))) throw Error();
  }
  return {repo,sha:info.sha,files:files.map(({rfilename,size,blobId,lfs})=>({rfilename,size,blobId,lfs}))};
}

async function fileSize(file:string) {
  try {
    const st = await fs.lstat(file);
    if (!st.isFile() || st.nlink !== 1) throw Error();
    return st.size;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw e;
  }
}

// Resume only against the exact same repository, commit and manifest. Rehash
// the saved prefix, including the Git blob header for non-LFS files.
async function transfer(hub:string, stage:string, plan:Plan, f:HubFile, job:Job) {
  const file = path.join(stage,f.rfilename);
  await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});
  if (await fs.realpath(path.dirname(file)) !== path.dirname(file)) throw Error();
  const expected = f.lfs?.sha256 ?? f.blobId;
  const digest = () => f.lfs ? createHash("sha256") : createHash("sha1").update("blob " + f.size + "\0");
  let offset = await fileSize(file);
  let hash = digest();
  if (offset > f.size || (offset && !expected)) {
    await fs.unlink(file);
    offset = 0;
  }
  if (offset) {
    for await (const bytes of createReadStream(file)) hash.update(bytes);
    if (offset === f.size) {
      if (hash.digest("hex") === expected) { job.received += offset; return; }
      await fs.unlink(file);
      offset = 0;
      hash = digest();
    }
  }
  const before = job.received;
  job.received += offset;
  const headers:Record<string,string> = {"Accept-Encoding":"identity"};
  if (offset) headers.Range = "bytes=" + offset + "-";
  const response = await fetch(hub + "/" + plan.repo + "/resolve/" + plan.sha + "/" + f.rfilename,
    {headers,signal:AbortSignal.timeout(300000)});
  if (response.status === 200) {
    // Some CDNs ignore Range. Replace the prefix instead of appending a full file.
    offset = 0;
    job.received = before;
    hash = digest();
  } else if (response.status !== 206 || !offset ||
      response.headers.get("content-range") !== "bytes " + offset + "-" + (f.size-1) + "/" + f.size) {
    await response.body?.cancel();
    throw Error();
  }
  const handle = await fs.open(file, offset ? "a" : "w", 0o600);
  try {
    await bounded(response, f.size-offset, async bytes => {
      await handle.writeFile(bytes);
      hash.update(bytes);
      job.received += bytes.length;
    });
  } finally { await handle.close(); }
  if (job.received-before !== f.size) throw Error();
  if (expected && hash.digest("hex") !== expected) {
    await fs.unlink(file);
    job.received = before;
    throw Error();
  }
}

async function install(hub:string,dir:string,id:Model,job:Job) {
  const stage = partial(dir,id);
  try {
    if (!job.repo) { job.state = "unknown"; return; }
    const plan = planFor(job.repo,await hubJson(hub,"/" + job.repo + "?blobs=true"));
    job.total = plan.files.reduce((sum,f)=>sum + f.size,0);
    const marker = path.join(stage,".plan");
    const manifest = JSON.stringify(plan);
    if (await fs.realpath(dir) !== dir) throw Error();
    const previous = await fs.lstat(stage).catch(()=>null);
    if (previous && !previous.isDirectory()) throw Error();
    const matching = previous && await fileSize(marker) <= 2 * MiB &&
      await fs.readFile(marker,"utf8").catch(()=>"") === manifest;
    if (previous && !matching) await fs.rm(stage,{recursive:true,force:true});
    await fs.mkdir(stage,{recursive:true,mode:0o700});
    if (!matching) await fs.writeFile(marker,manifest,{mode:0o600,flag:"wx"});
    for (const file of plan.files) await transfer(hub,stage,plan,file,job);
    if (job.received !== job.total) throw Error();
    await fs.writeFile(path.join(stage,".installed"),JSON.stringify({...job,state:"installed",sha:plan.sha}),{mode:0o600});
    await fs.rename(stage,path.join(dir,id));
    job.state = "installed";
  } catch {
    job.state = "failed";
  }
}

async function interrupted(dir:string,id:Model):Promise<Job> {
  const stage = partial(dir,id);
  try {
    if (await fs.realpath(stage) !== stage) throw Error();
    const marker = path.join(stage,".plan");
    if (await fileSize(marker) > 2 * MiB) throw Error();
    const saved:Plan = JSON.parse(await fs.readFile(marker,"utf8"));
    if (!validRepo(saved.repo)) throw Error();
    const plan = planFor(saved.repo,{sha:saved.sha,siblings:saved.files});
    let total = 0, received = 0;
    for (const f of plan.files) {
      total += f.size;
      received += Math.min(f.size,await fileSize(path.join(stage,f.rfilename)));
    }
    return {state:"paused",repo:plan.repo,received,total};
  } catch { return {state:"missing",received:0,total:0,repo:""}; }
}

async function remoteSpeech(config: Settings, input: string, signal: AbortSignal) {
  const headers: Record<string,string> = {"Content-Type":"application/json"};
  if (config.secret) headers.Authorization = "Bearer " + config.secret;
  const result = await fetch(endpoint(config.endpoint), {
    method:"POST", headers, redirect:"error", signal,
    body:JSON.stringify({model:"tts-1", input, voice:config.voice, response_format:"mp3"})
  });
  const type = result.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!type || !["audio/mpeg","audio/mp3","audio/wav","audio/x-wav","application/octet-stream"].includes(type)) throw Error();
  const bytes = await bounded(result, 8 * MiB);
  return {bytes, type:type === "application/octet-stream" ? "audio/mpeg" : type};
}

// Reuse one offline process between adjacent cues. Text travels over stdin,
// never in a command line. No network credentials or provider settings are inherited.
class RuntimeError extends Error {}
function localSpeaker(root: string, dir: string) {
  let current: ReturnType<typeof launch> | undefined;
  function launch(model: Model) {
    const child = spawn(process.platform === "win32" ? "python" : "python3",
      ["-I","-X","utf8","-u",path.join(root,"scripts","recap_voice.py"),path.join(dir,model)], {
        stdio:["pipe","pipe","ignore"], windowsHide:true,
        env:{PATH:process.env.PATH, SystemRoot:process.env.SystemRoot, HF_HUB_OFFLINE:"1",
          TRANSFORMERS_OFFLINE:"1", HF_HUB_DISABLE_TELEMETRY:"1", OMP_NUM_THREADS:"1"}
      });
    let pending: {resolve:(audio:Buffer)=>void, reject:(reason?:Error)=>void} | undefined;
    let idle: ReturnType<typeof setTimeout>;
    function close(reason?:Error) {
      clearTimeout(idle);
      if (current?.child === child) current = undefined;
      pending?.reject(reason);
      pending = undefined;
      child.kill();
    }
    child.once("error", () => close(new RuntimeError("python")));
    child.once("close", () => close());
    child.stdin.on("error",()=>close());
    createInterface({input:child.stdout}).on("line", line => {
      const issue = /^!runtime:(pokka|piper|transformers|format)$/.exec(line);
      if (issue) return close(new RuntimeError(issue[1]));
      const audio = Buffer.from(line, "base64");
      if (!pending || audio.length <= 44 || audio.length > 8 * MiB ||
          audio.toString("ascii",0,4) !== "RIFF" || audio.toString("ascii",8,12) !== "WAVE" ||
          audio.readUInt32LE(4) + 8 !== audio.length) return close(new RuntimeError("format"));
      const item = pending;
      pending = undefined;
      idle = setTimeout(close,60000);
      item.resolve(audio);
    });
    function speak(text:string, language:string, signal:AbortSignal) {
      if (pending || signal.aborted) throw Error();
      clearTimeout(idle);
      const abort = () => close();
      signal.addEventListener("abort", abort, {once:true});
      return new Promise<Buffer>((resolve,reject) => {
        pending = {resolve, reject};
        child.stdin.write(JSON.stringify({text,language}) + "\n");
      }).finally(() => signal.removeEventListener("abort",abort));
    }
    return {child, model, close, speak};
  }
  return async (model: Model, text: string, language: string, signal: AbortSignal) => {
    if (current && current.model !== model) current.close();
    current ??= launch(model);
    return {bytes:await current.speak(text,language,signal), type:"audio/wav"};
  };
}

async function bodyOf(req: IncomingMessage) {
  if (req.method !== "POST" || req.headers.origin !== "http://" + req.headers.host ||
      req.headers["content-type"]?.split(";")[0] !== "application/json") throw Error();
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) throw Error();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createVoiceService(root:string, allowed:(req:IncomingMessage)=>boolean) {
  const dir = path.join(root,"data","recap-voice");
  const file = path.join(dir,"settings.json");
  const jobs = new Map<Model,Job>();
  const speak = localSpeaker(root,dir);
  let saving = false;

  async function readSettings():Promise<Settings> {
    try {
      const raw = JSON.parse(await fs.readFile(file,"utf8")) as Partial<Settings>;
      // Settings saved before the silent mode existed keep no modeVersion.
      // Treat them as the new default (captions only) until saved again.
      let mode: Mode = "silent";
      if (raw.modeVersion === 2) {
        try { mode = parseMode(raw.mode, "silent"); } catch { mode = "silent"; }
      }
      return {...empty, ...raw, downloadSource: parseDownloadSource(raw.downloadSource), mode, modeVersion: 2};
    }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty; throw e; }
  }
  async function status(id:Model):Promise<Job> {
    const job = jobs.get(id);
    if (job && job.state !== "installed") return job;
    try { return JSON.parse(await fs.readFile(path.join(dir,id,".installed"),"utf8")); }
    catch { return interrupted(dir,id); }
  }
  async function save(data: Record<string,unknown>) {
    if (saving) throw Error();
    saving = true;
    try {
      const old = await readSettings();
      const source = field(data.source,32);
      if (data.revision !== old.revision || (!isModel(source) && source !== "custom" && source !== "browser")) throw Error();
      const name = field(data.name,80), target = endpoint(field(data.endpoint,512)), voice = field(data.voice,128);
      const supplied = field(data.secret,4096);
      if (target !== old.endpoint && old.secret && !supplied && !data.clear) throw Error();
      const secret = data.clear ? "" : supplied || old.secret;
      if ((secret && !target) || (source === "custom" && !(name && target && voice))) throw Error();
      const downloadSource = parseDownloadSource(data.downloadSource, old.downloadSource);
      const mode = parseMode(data.mode, old.mode);
      const next: Settings = {source, name, endpoint:target, voice, secret, revision:randomUUID(), downloadSource, mode, modeVersion:2};
      await fs.mkdir(dir,{recursive:true,mode:0o700});
      const stage = file + "." + randomUUID();
      try {
        await fs.writeFile(stage,JSON.stringify(next),{mode:0o600,flag:"wx"});
        await fs.rename(stage,file);
      } catch { await fs.unlink(stage).catch(()=>{}); throw Error(); }
      return next;
    } finally { saving = false; }
  }

  return async function serveVoice(req:IncomingMessage, res:ServerResponse, route:string) {
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    res.setHeader("X-Content-Type-Options","nosniff");
    if (!allowed(req)) return res.writeHead(403).end();
    const json = (data:unknown) => res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(data));
    try {
      if (route === "/api/voice" && (req.method === "GET" || req.method === "POST")) {
        const config = req.method === "POST" ? await save(await bodyOf(req)) : await readSettings();
        const {source, revision, name, endpoint, voice, secret, downloadSource, mode, modeVersion} = config;
        return json({source,revision,name,endpoint,voice,hasSecret:!!secret,downloadSource,mode,modeVersion,
          models:{"pokka-mini":await status("pokka-mini"),"neutts-mini-1":await status("neutts-mini-1")}});
      }
      const data = await bodyOf(req);
      if (route === "/api/voice/download") {
        const id = field(data.id,32);
        if (!isModel(id)) throw Error();
        const repo = field(data.repo ?? "",160) || VOICE_DEFAULT_REPOS[id];
        if (repo && !validRepo(repo)) throw Error();
        const saved = await readSettings();
        const downloadSource = parseDownloadSource(data.downloadSource, saved.downloadSource);
        const hub = hubs[downloadSource];
        await fs.mkdir(dir,{recursive:true,mode:0o700});
        const before = await status(id);
        if (before.state === "installed" || before.state === "downloading") return json(before);
        if (jobs.get(id)?.state === "downloading") return json(jobs.get(id));
        if ([...jobs.values()].some(j=>j.state==="downloading")) throw Error();
        const job:Job = {state:"downloading",received:0,total:0,repo};
        jobs.set(id,job);
        void install(hub,dir,id,job);
        return json(job);
      }
      if (route !== "/api/voice/speech") return res.writeHead(404).end();
      const config = await readSettings();
      const id = config.source;
      const input = field(data.text,2048), language = field(data.language,8);
      if (!input || !["en","zh-CN","zh-TW"].includes(language) || data.source !== id ||
          data.revision !== config.revision || id === "browser") throw Error();
      if (id === "custom" ? data.consent !== true : !isModel(id) || (await status(id)).state !== "installed") throw Error();
      if (res.destroyed) return;
      const controller = new AbortController();
      const stop = () => controller.abort();
      const timer = setTimeout(stop,20000);
      res.once("close",stop);
      try {
        const audio = id === "custom" ? await remoteSpeech(config,input,controller.signal) :
          await speak(id,input,language,controller.signal);
        return res.writeHead(200,{"Content-Type":audio.type}).end(audio.bytes);
      } finally {
        clearTimeout(timer);
        res.off("close",stop);
      }
    } catch (error) {
      if (!res.headersSent && error instanceof RuntimeError) {
        return res.writeHead(503,{"Content-Type":"application/json"}).end(JSON.stringify({runtime:error.message}));
      }
      if (!res.headersSent) res.writeHead(400).end();
    }
  };
}
