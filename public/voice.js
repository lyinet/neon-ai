// Keep narration settings separate from the letter providers' save payload.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const form = $("voiceSettings");
  const cards = [...form.querySelectorAll("[data-model]")];
  const i18n = window.LetterI18n;
  const t = key => i18n.t("voice." + key);
  const source = form.elements.voiceSource;
  const modeSilent = $("voiceModeSilent"), modeVoice = $("voiceModeVoice"), modeMusic = $("voiceModeMusic");
  const narrationMode = () => (modeMusic.checked ? "music" : modeVoice.checked ? "voice" : "silent");
  const DEFAULT_REPOS = { "pokka-mini": "bgub/pokka", "neutts-mini-1": "neuphonic/neutts-mini-1" };
  const downloadSource = () => $("voiceDownloadSource").value === "mirror" ? "mirror" : "official";
  let settings, models, feedback, timer;

  async function api(path = "", body) {
    const options = {mode:"same-origin", cache:"no-store", credentials:"omit", redirect:"error"};
    if (body) Object.assign(options, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)
    });
    const result = await fetch("/api/voice" + path, options);
    if (!result.ok) throw Error();
    return result.json();
  }
  function message(key) {
    feedback = key;
    $("voiceFeedback").textContent = key ? t(key) : "";
    $("voiceFeedback").dataset.error = String(!!key && key !== "saved");
  }
  function draw() {
    if (!settings) return;
    $("voiceSecret").placeholder = settings.hasSecret ? t("savedKey") : "";
    const busy = Object.values(models).some(job => job.state === "downloading");
    for (const card of cards) {
      const id = card.dataset.model, job = models[id];
      const progress = card.querySelector("progress"), button = card.querySelector("button");
      const done = job.state === "installed", active = job.state === "downloading";
      const percent = job.total ? Math.min(99, Math.floor(100 * job.received / job.total)) : 0;
      if (active && !job.total) progress.removeAttribute("value");
      else progress.value = done ? 100 : percent;
      const partial = job.received > 0 && !done && !active;
      const size = bytes => (bytes / 1048576).toFixed(1) + ' MiB';
      const meter = percent + '% · ' + size(job.received) + ' / ' + size(job.total);
      card.querySelector("[data-state]").textContent = t(job.state) +
        ((active || partial) && job.total ? " · " + meter : done ? " · " + job.repo : "");
      button.disabled = busy || done;
      button.hidden = done;
      button.textContent = t(partial ? "resume" : ["failed","unknown"].includes(job.state) ? "retry" : "download");
      $("repo-" + id).disabled = active || done;
      if (job.state === "unknown") card.querySelector("details").open = true;
    }
    clearTimeout(timer);
    if (busy) timer = setTimeout(refresh, 750);
  }
  async function refresh() {
    try {
      const next = await api();
      models = next.models;
      if (feedback === "unavailable") message("");
      draw();
    } catch {
      message("unavailable");
      timer = setTimeout(refresh, 3000);
    }
  }
  function fill(data) {
    settings = data;
    models = data.models;
    for (const id of Object.keys(models)) {
      const job = models[id];
      if (job.repo && job.repo !== DEFAULT_REPOS[id]) $("repo-" + id).value = job.repo;
    }
    source.value = data.source;
    modeSilent.checked = data.mode !== "voice" && data.mode !== "music";
    modeVoice.checked = data.mode === "voice";
    modeMusic.checked = data.mode === "music";
    $("voiceDownloadSource").value = data.downloadSource === "mirror" ? "mirror" : "official";
    $("voiceName").value = data.name;
    $("voiceEndpoint").value = data.endpoint;
    $("voiceId").value = data.voice;
    $("voiceClearRow").hidden = !data.hasSecret;
    $("voiceClear").checked = false;
    $("voiceSecret").value = "";
    $("voiceSecret").disabled = false;
    $("voiceOptions").disabled = false;
    $("voiceSave").disabled = false;
    requiredFields();
    draw();
  }
  function requiredFields() {
    for (const id of ["voiceName","voiceEndpoint","voiceId"]) $(id).required = source.value === "custom";
  }
  form.addEventListener("change", () => { requiredFields(); message(""); });
  form.addEventListener("input", () => { if (feedback === "saved") message(""); });
  $("voiceClear").onchange = () => {
    $("voiceSecret").disabled = $("voiceClear").checked;
    $("voiceSecret").value = "";
  };
  for (const card of cards) {
    card.querySelector("button").onclick = async () => {
      const id = card.dataset.model;
      const repo = $("repo-" + id).value.trim();
      for (const item of cards) item.querySelector("button").disabled = true;
      message("");
      try { models[id] = await api("/download", {id,repo,downloadSource:downloadSource()}); }
      catch { models[id] = {state:"failed",received:0,total:0}; }
      draw();
    };
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (!settings || $("voiceSave").disabled) return;
    $("voiceSave").disabled = $("voiceOptions").disabled = true;
    try {
      fill(await api("", {
        revision:settings.revision, source:source.value, name:$("voiceName").value,
        endpoint:$("voiceEndpoint").value, voice:$("voiceId").value,
        secret:$("voiceSecret").value, clear:$("voiceClear").checked,
        downloadSource:downloadSource(), mode:narrationMode()
      }));
      message("saved");
    } catch { message("error"); }
    finally {
      $("voiceSecret").value = "";
      $("voiceOptions").disabled = $("voiceSave").disabled = false;
    }
  };
  i18n.onChange(() => { draw(); message(feedback); });
  $("voiceSave").disabled = true;
  api().then(fill).catch(() => message("unavailable"));
})();
