import { promises as fs } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

// The main server may listen beyond the loopback interface. Keep the recap
// local and same-origin even in that configuration.
export function localRequest(req: IncomingMessage): boolean {
  const host = req.headers.host || "";
  const remote = req.socket.remoteAddress || "";
  const site = req.headers["sec-fetch-site"];
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)
    && (!site || site === "same-origin" || site === "none")
    && (!req.headers.origin || req.headers.origin === "http://" + host);
}

const scalar = (value: unknown) => typeof value === "string" ? value : null;
const count = (value: unknown) => typeof value === "number" ? value : null;

// An accidentally copied corpus or dossier must never become a static download.
// Project only player inputs, even when an export has additional metadata.
function playerFields(value: unknown) {
  if (!value || typeof value !== "object") throw new Error();
  const s = value as Record<string, unknown>;
  if (!Array.isArray(s.clients) || !Array.isArray(s.keywords) || !Array.isArray(s.monthly)
    || !Array.isArray(s.hourly) || s.monthly.length !== 12 || s.hourly.length !== 24
    || !Number.isInteger(s.year) || !Number.isInteger(s.totalMessages)) throw new Error();
  function question(q: unknown) {
    if (!q || typeof q !== "object") return null;
    const item = q as Record<string, unknown>;
    return { timestamp: scalar(item.timestamp), text: scalar(item.text) };
  }
  const letter = s.letter && typeof s.letter === "object" ? s.letter as Record<string, unknown> : null;
  const quotes = letter?.quotes ?? letter?.letterQuotes;
  return {
    year: s.year, timeZone: scalar(s.timeZone), totalMessages: s.totalMessages,
    totalTurns: count(s.totalTurns), totalCharacters: count(s.totalCharacters),
    totalConversations: count(s.totalConversations), estimatedConversations: s.estimatedConversations === true,
    longestStreak: count(s.longestStreak), activeDays: count(s.activeDays),
    nightOwlIndex: count(s.nightOwlIndex), hourly: s.hourly.map(count),
    monthly: s.monthly.map(m => ({ month: count(m.month), messages: count(m.messages), turns: count(m.turns) })),
    clients: s.clients.map(c => ({ client: scalar(c.client), messages: count(c.messages) })),
    keywords: s.keywords.slice(0, 10).map(k => ({ key: scalar(k.key), count: count(k.count) })),
    firstQuestion: question(s.firstQuestion), lastQuestion: question(s.lastQuestion),
    letter: letter && {
      theme: scalar(letter.theme ?? letter.annualTheme), sentence: scalar(letter.sentence),
      quotes: Array.isArray(quotes) ? quotes.slice(0, 2).map(scalar) : [],
      portrait: scalar(letter.portrait), title: scalar(letter.title), comment: scalar(letter.comment),
      wish: scalar(letter.wish ?? letter.nextYearWish),
    },
  };
}

export async function serveRecap(req: IncomingMessage, res: ServerResponse, root: string,
  route: "/recap-demo.html" | "/stats.json") {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!localRequest(req)) {
    res.writeHead(403).end();
    return;
  }
  if (route === "/recap-demo.html") {
    try {
      const html = await fs.readFile(path.join(root, "recap-demo.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
    } catch {
      res.writeHead(404).end();
    }
    return;
  }
  for (const name of ["data/stats.json", "stats.json"]) {
    const file = path.join(root, name);
    try {
      if (await fs.realpath(file) !== file) throw new Error();
      const info = await fs.stat(file);
      if (!info.isFile() || info.size > 1024 * 1024) throw new Error();
      const stats = playerFields(JSON.parse(await fs.readFile(file, "utf8")));
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(stats));
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      res.writeHead(422).end();
      return;
    }
  }
  res.writeHead(404).end();
}
