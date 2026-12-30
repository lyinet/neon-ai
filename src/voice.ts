import { randomUUID, createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const models = ["pokka-mini", "neutts-mini-1"] as const;
type Model = typeof models[number];
type Source = Model | "browser" | "custom";
type Settings = {
  source: Source, revision: string, name: string, endpoint: string, voice: string, secret: string
};
type Job = { state: "downloading" | "failed" | "installed" | "missing" | "unknown", received: number, total: number, repo: string };
const empty: Settings = { source: "browser", revision: "", name: "", endpoint: "", voice: "", secret: "" };
const isModel = (id: string): id is Model => models.some(key => key === id);
const validRepo = (s: string) => /^[\w-]{1,64}\/[\w-][\w.-]{0,95}$/.test(s) && !s.includes("..");
const hub = "https://huggingface.co";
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

async function hubJson(route: string) {
  const result = await fetch(hub + "/api/models" + route, { redirect: "error", signal: AbortSignal.timeout(15000) });
  return JSON.parse((await bounded(result, 2 * MiB)).toString("utf8"));
}

// Only an exact, unique public repository name can be resolved automatically.
// Pin a revision, stream data files only, and publish the whole directory atomically.
async function install(dir: string, id: Model, job: Job) {
  const stage = path.join(dir, "." + randomUUID());
  try {
    if (!job.repo) {
      const rows: {id: string}[] = await hubJson("?search=" + id.split("-")[0] + "&limit=100");
      const matches = rows.filter(r => validRepo(r.id) &&
        r.id.split("/")[1].toLowerCase().replace(/[-_.]/g, "") === id.replaceAll("-", ""));
      if (matches.length !== 1) { job.state = "unknown"; return; }
      job.repo = matches[0].id;
    }
    const info: {sha: string, siblings: {rfilename: string, size: number, lfs?: {sha256: string}}[]} =
      await hubJson("/" + job.repo + "?blobs=true");
    if (!/^[a-f0-9]{40}$/.test(info.sha)) throw Error();
    const files = info.siblings.filter(f => /^[\w-][\w.-]*\.(json|txt|model|safetensors|onnx|tokens|vocab|npy)$/i.test(f.rfilename));
    const names = new Set(files.map(f => f.rfilename));
    const supported = files.some(f => f.rfilename.endsWith(".safetensors") && names.has("config.json") ||
      f.rfilename.endsWith(".onnx") && names.has(f.rfilename + ".json"));
    if (files.length > 80 || !supported) throw Error();
    for (const file of files) {
      if (!Number.isSafeInteger(file.size) || file.size <= 0) throw Error();
      job.total += file.size;
    }
    if (job.total > 512 * MiB) throw Error();
    await fs.mkdir(stage, {mode: 0o700});
    for (const file of files) {
      const response = await fetch(hub + "/" + job.repo + "/resolve/" + info.sha + "/" + file.rfilename,
        {signal: AbortSignal.timeout(300000)});
      const handle = await fs.open(path.join(stage, file.rfilename), "wx", 0o600);
      const before = job.received;
      const hash = createHash("sha256");
      try {
        await bounded(response, file.size, async bytes => {
          await handle.writeFile(bytes);
          hash.update(bytes);
          job.received += bytes.length;
        });
        if (job.received - before !== file.size || (file.lfs && hash.digest("hex") !== file.lfs.sha256)) throw Error();
      } finally { await handle.close(); }
    }
    await fs.writeFile(path.join(stage, ".installed"), JSON.stringify({...job,state:"installed"}), {mode:0o600});
    await fs.rename(stage, path.join(dir, id));
    job.state = "installed";
  } catch {
    job.state = "failed";
    await fs.rm(stage, {recursive:true, force:true}).catch(() => {});
  }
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
function localSpeaker(root: string, dir: string) {
  let current: ReturnType<typeof launch> | undefined;
  function launch(model: Model) {
    const child = spawn(process.platform === "win32" ? "python" : "python3",
      ["-I","-u",path.join(root,"scripts","recap_voice.py"),path.join(dir,model)], {
        stdio:["pipe","pipe","ignore"], windowsHide:true,
        env:{PATH:process.env.PATH, SystemRoot:process.env.SystemRoot, HF_HUB_OFFLINE:"1",
          TRANSFORMERS_OFFLINE:"1", HF_HUB_DISABLE_TELEMETRY:"1", OMP_NUM_THREADS:"1"}
      });
    let pending: {resolve:(audio:Buffer)=>void, reject:()=>void} | undefined;
    let idle: ReturnType<typeof setTimeout>;
    function close() {
      clearTimeout(idle);
      if (current?.child === child) current = undefined;
      pending?.reject();
      pending = undefined;
      child.kill();
    }
    child.once("error", close);
    child.once("close", close);
    child.stdin.on("error",close);
    createInterface({input:child.stdout}).on("line", line => {
      const audio = Buffer.from(line, "base64");
      if (!pending || audio.length > 8 * MiB || audio.toString("ascii",0,4) !== "RIFF") return close();
      const item = pending;
      pending = undefined;
      idle = setTimeout(close,60000);
      item.resolve(audio);
    });
    function speak(text:string, language:string, signal:AbortSignal) {
      if (pending || signal.aborted) throw Error();
      clearTimeout(idle);
      signal.addEventListener("abort", close, {once:true});
      return new Promise<Buffer>((resolve,reject) => {
        pending = {resolve, reject};
        child.stdin.write(JSON.stringify({text,language}) + "\n");
      }).finally(() => signal.removeEventListener("abort",close));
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
    try { return JSON.parse(await fs.readFile(file,"utf8")); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty; throw e; }
  }
  async function status(id:Model):Promise<Job> {
    const job = jobs.get(id);
    if (job && job.state !== "installed") return job;
    try { return JSON.parse(await fs.readFile(path.join(dir,id,".installed"),"utf8")); }
    catch { return {state:"missing",received:0,total:0,repo:""}; }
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
      const next: Settings = {source, name, endpoint:target, voice, secret, revision:randomUUID()};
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
        const {source, revision, name, endpoint, voice, secret} = config;
        return json({source,revision,name,endpoint,voice,hasSecret:!!secret,
          models:{"pokka-mini":await status("pokka-mini"),"neutts-mini-1":await status("neutts-mini-1")}});
      }
      const data = await bodyOf(req);
      if (route === "/api/voice/download") {
        const id = field(data.id,32), repo = field(data.repo,160);
        if (!isModel(id) || (repo && !validRepo(repo))) throw Error();
        await fs.mkdir(dir,{recursive:true,mode:0o700});
        const before = await status(id);
        if (before.state === "installed" || before.state === "downloading") return json(before);
        if ([...jobs.values()].some(j=>j.state==="downloading")) throw Error();
        const job:Job = {state:"downloading",received:0,total:0,repo};
        jobs.set(id,job);
        void install(dir,id,job);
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
    } catch {
      if (!res.headersSent) res.writeHead(400).end();
    }
  };
}
