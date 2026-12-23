/* 残響メーカー engine: 原稿(JSON + CSS) と画像から、特集ページのHTMLを1枚組み立てる */
(function (G) {
"use strict";
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[\[([\s\S]+?)\]\]/g, (_, q) => '<span class="lyr">' + q.trim().replace(/\s*\n\s*/g, "　") + "</span>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");
const arr = v => Array.isArray(v) ? v : (v == null || v === "" ? [] : [v]);
const pad = n => String(n).padStart(2, "0");
const ytId = u => { if (!u) return ""; const m = String(u).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : (/^[\w-]{11}$/.test(u) ? u : ""); };
const sunoUrl = u => !u ? "" : /^https?:/.test(u) ? u : "https://suno.com/song/" + u;
const toSec = t => { if (typeof t === "number") return t; const p = String(t || "0").split(":").map(Number); return p.length > 1 ? p[0] * 60 + p[1] : p[0]; };
const mmss = s => Math.floor(s / 60) + ":" + pad(Math.round(s % 60));
const PALETTE = ["#c0392b", "#2e6da4", "#2b8a57", "#d08a1d", "#8e44ad", "#c2577a", "#3d7f86", "#7a6a3c"];

/* ---------- 原稿を読む ---------- */
// チャットAIのコピーボタンは ```json の印を落とすことが多いので、印がなくても { … } のかたまりを探して読む。
// 文字列の中の改行、// や /* */ のコメント、末尾のカンマ、全角の引用符も許す。
function scanObject(t, i) {
  let depth = 0, inStr = false;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (inStr) { if (c === "\\") j++; else if (c === inStr || (inStr === "“" && c === "”")) inStr = false; continue; }
    if (c === '"' || c === "“" || c === "”") inStr = c === "”" ? "“" : c;
    else if (c === "/" && t[j + 1] === "/") { const e = t.indexOf("\n", j); j = e < 0 ? t.length : e; }
    else if (c === "/" && t[j + 1] === "*") { const e = t.indexOf("*/", j + 2); j = e < 0 ? t.length : e + 1; }
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j + 1;
  }
  return -1;
}
function looksJsonStart(t, i) { const m = /^\{\s*(["“”}]|\/\/|\/\*)/.exec(t.slice(i, i + 40)); return !!m; }
// loose：文章の中に " がそのまま入っているとき、うしろが , : } ] でない " は文章の一部とみなす
function cleanJson(t, loose) {
  let o = "", inStr = false, smart = false;
  for (let j = 0; j < t.length; j++) {
    let c = t[j];
    if (inStr) {
      if (c === "\\") { o += c + (t[j + 1] || ""); j++; continue; }
      if (smart && (c === "”" || c === "“")) c = '"';
      else if (smart && c === '"') c = '\\"';
      if (loose && c === '"' && !smart && !/^\s*([,:}\]]|$)/.test(t.slice(j + 1, j + 60))) c = '\\"';
      if (c === '"') inStr = false;
      if (c === "\n") c = "\\n"; else if (c === "\r") c = ""; else if (c === "\t") c = "\\t";
      o += c; continue;
    }
    smart = c === "“" || c === "”"; if (smart) c = '"';
    if (c === '"') inStr = true;
    else if (c === "/" && t[j + 1] === "/") { const e = t.indexOf("\n", j); j = (e < 0 ? t.length : e) - 1; continue; }
    else if (c === "/" && t[j + 1] === "*") { const e = t.indexOf("*/", j + 2); j = e < 0 ? t.length : e + 1; continue; }
    o += c;
  }
  return o.replace(/,(\s*[}\]])/g, "$1");
}
// 途中で切れた返事から、読めるところまでを拾う
function salvage(t) {
  const cuts = [], st = []; let inStr = false;
  for (let j = 0; j < t.length; j++) {
    const c = t[j];
    if (inStr) { if (c === "\\") j++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") st.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") { st.pop(); cuts.push([j + 1, st.slice().reverse().join("")]); }
    else if (c === ",") cuts.push([j, st.slice().reverse().join("")]);
  }
  for (let i = cuts.length - 1; i >= 0 && i > cuts.length - 400; i--) { try { const o = JSON.parse(t.slice(0, cuts[i][0]) + cuts[i][1]); if (o && typeof o === "object" && Object.keys(o).length) return o; } catch (e) {} }
  return null;
}
function looseCss(t) {
  // 説明文や「CSS」「JSON」の見出しを除いて、CSSらしい所から後ろだけを使う
  const lines = t.split("\n"); const k = lines.findIndex(l => /^\s*(:root|@import|@font-face|@media|html|body|\*|[.#\[a-z][^{}]*\{|\/\*)/i.test(l) && !/^\s*(json|css)\s*$/i.test(l));
  return k < 0 ? "" : lines.slice(k).join("\n").trim();
}
// チャットAIがキー名を言い換えたときに、見本の名前へ寄せる
const KNOWN = "artist issue date title sub description heroCaption heroAlt hashtags links theme lead pullquotes history profile roots interview notebook essay styles album glossary sound songs disc chrono afterword profileText release footerNote publishUrl css songsLead".split(" ");
function pickKey(o, want, alts) { if (!o || o[want] != null) return; for (const a of alts) if (o[a] != null) { o[want] = o[a]; delete o[a]; return; } }
const toList = v => v == null ? [] : Array.isArray(v) ? v : [v];
function normalize(out) {
  const d = out.data;
  const E = d.essay;
  if (E && typeof E === "object") {
    pickKey(E, "blocks", ["body", "paragraphs", "text", "content", "sections"]);
    if (E.blocks != null) E.blocks = toList(E.blocks).flatMap(b => typeof b === "string" ? [{ p: b }] : b && (b.h || b.p) ? [b] : b && (b.heading || b.title || b.paragraphs || b.text || b.body) ? [...(b.heading || b.title ? [{ h: b.heading || b.title }] : []), ...toList(b.paragraphs || b.text || b.body).map(x => ({ p: x }))] : []);
    if (E.lead && E.blocks) { E.blocks.unshift({ p: E.lead }); delete E.lead; }
  }
  const H = d.history; if (H && typeof H === "object") { pickKey(H, "paragraphs", ["body", "text", "blocks", "content"]); if (H.paragraphs != null) H.paragraphs = toList(H.paragraphs); }
  const AF = d.afterword; if (AF && typeof AF === "object") { pickKey(AF, "paragraphs", ["body", "text", "content"]); if (AF.paragraphs != null) AF.paragraphs = toList(AF.paragraphs); }
  if (typeof d.afterword === "string") d.afterword = { paragraphs: [d.afterword] };
  toList(d.songs).forEach(x => { if (!x || typeof x !== "object") return;
    pickKey(x, "image", ["jacket", "cover", "img", "artwork"]); pickKey(x, "length", ["dur", "duration", "time"]);
    pickKey(x, "genre", ["meta", "style", "tag"]); pickKey(x, "review", ["text", "description", "body", "comment"]);
    if (typeof x.comments === "string") x.comments = [{ who: "本人", text: x.comments }];
  });
  const I = d.interview; if (I && typeof I === "object") pickKey(I, "lines", ["qa", "dialogue", "body", "items"]);
  out.unknown = Object.keys(d).filter(k => !KNOWN.includes(k));
}
function parse(text, opt) {
  const out = { data: {}, css: "", errors: [] };
  text = String(text || "").replace(/\r\n?/g, "\n");
  const objs = [], cssParts = [];
  const take = (t, label) => {
    let rest = "", i = 0, n = 0;
    while (i < t.length) {
      const k = t.indexOf("{", i);
      if (k < 0) { rest += t.slice(i); break; }
      if (!looksJsonStart(t, k)) { const e = t.indexOf("}", k); rest += t.slice(i, e < 0 ? t.length : e + 1); i = e < 0 ? t.length : e + 1; continue; }
      const e = scanObject(t, k);
      if (e < 0) { objs.push({ body: t.slice(k), label: label + (n + 1), cut: true }); rest += t.slice(i, k); i = t.length; break; }
      rest += t.slice(i, k); objs.push({ body: t.slice(k, e), label: label + (++n) }); i = e;
    }
    return rest;
  };
  const re = /```\s*(\w*)[^\n]*\n([\s\S]*?)(```|$)/g; let m, found = false, rest = "", last = 0, bi = 0;
  while ((m = re.exec(text))) {
    found = true; bi++; rest += text.slice(last, m.index); last = re.lastIndex;
    const lang = m[1].toLowerCase(), body = m[2];
    if (lang === "css") cssParts.push(body.trim());
    else { const r = take(body, `${bi}つ目のかたまりの`); if (lang !== "json" && looseCss(r)) cssParts.push(looseCss(r)); }
    if (!m[3]) break;
  }
  rest += text.slice(last);
  const r = take(rest, found ? "かたまりの外の" : "");
  const c = looseCss(r); if (c && (!found || /\{[^}]*:[^}]*\}/.test(c))) cssParts.push(c);
  objs.forEach((b, i) => {
    try {
      let o;
      try { if (b.cut) throw new Error("最後まで出ていません（途中で切れています）"); o = JSON.parse(cleanJson(b.body)); }
      catch (e) {
        if (!b.cut) try { o = JSON.parse(cleanJson(b.body, true)); } catch (_) {}
        if (!o && opt && opt.replace) { o = salvage(cleanJson(b.body, true)) || salvage(cleanJson(b.body)); if (o) out.cut = true; }
        if (!o) throw e;
      }
      for (const k in o) {
        if (opt && opt.replace && k !== "songs") out.data[k] = o[k]; // 章ごとの返事：同じ章は、あとから出たほうで置き換える
        else if (Array.isArray(o[k]) && Array.isArray(out.data[k])) {
          // 同じ曲を出し直したときは、あとから貼ったほうで置き換える
          const merged = out.data[k].slice();
          o[k].forEach(x => { const j = x && x.title ? merged.findIndex(y => y && y.title === x.title) : -1; if (j >= 0) merged[j] = x; else merged.push(x); });
          out.data[k] = merged;
        }
        else if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) && out.data[k] && typeof out.data[k] === "object") Object.assign(out.data[k], o[k]);
        else out.data[k] = o[k];
      }
    } catch (e) {
      const head = b.body.slice(0, 40).replace(/\s+/g, " ");
      const pos = /position (\d+)/.exec(e.message); const near = pos ? `（「${cleanJson(b.body).slice(Math.max(0, +pos[1] - 15), +pos[1] + 15).replace(/\s+/g, " ")}」のあたり）` : "";
      out.errors.push(`${i + 1}つ目の原稿が読めません：${e.message.includes("途中") ? e.message : "書き方がJSONになっていません" + near}。始まり「${head}…」`);
    }
  });
  normalize(out);
  out.css = cssParts.filter(Boolean).join("\n");
  if (out.data.css) out.css = out.data.css + "\n" + out.css;
  return out;
}

/* ---------- 画像の枠（どの名前の画像を使うか）を数える ---------- */
function slots(d) {
  const s = [];
  const add = (key, label, size) => { if (key && !s.find(x => x.key === key)) s.push({ key, label, size }); };
  add("hero", "トップの写真", 1400);
  if (d.history && d.history.photo) add(d.history.photo, "ヒストリーの写真", 1200);
  arr(d.profile && d.profile.members).forEach((m, i) => add(m.photo || "member" + (i + 1), `素顔：${m.name || i + 1 + "人目"}`, 1000));
  if (d.essay && d.essay.photo) add(d.essay.photo, "論考の写真", 1400);
  arr(d.songs).forEach((so, i) => add(so.image || "j" + pad(i + 1), `ジャケット：${so.title || i + 1 + "曲目"}`, 640));
  if (d.album && d.album.cover) add(d.album.cover, "アルバムのジャケット", 800);
  return s;
}

/* ---------- 組み立て ---------- */
function render(d, themeCss, imgs, assets, source) {
  imgs = imgs || {}; assets = assets || {};
  const A = d.artist || {}; const name = A.name || "アーティスト";
  const songs = arr(d.songs).map((s, i) => Object.assign({ color: PALETTE[i % PALETTE.length], image: "j" + pad(i + 1) }, s));
  const songBy = t => songs.find(s => s.title === t) || songs.find(s => t && s.title && s.title.startsWith(t));
  const img = (key, alt, cls) => imgs[key] ? `<img src="${imgs[key]}" data-zk="${esc(key)}" alt="${esc(alt || "")}"${cls ? ` class="${cls}"` : ""} loading="lazy">` : "";
  const sh = (o, kick, title) => `<div class="sh"><p>${esc(o.label || kick)}</p><h2>${esc(o.title || title)}${o.subtitle ? `<small>${esc(o.subtitle)}</small>` : ""}</h2></div>`;
  const note = t => t ? `<p class="qnote">${fmt(t)}</p>` : "";
  const paras = ps => arr(ps).map(p => `<p>${fmt(p)}</p>`).join("");
  const toc = []; const secs = [];
  const sec = (id, o, kick, title, body, extra) => { if (!o) return; toc.push([id, o.title || title]); secs.push(`<section id="${id}"${extra || ""}>${sh(o, kick, title)}${body}</section>`); };

  // history
  const h = d.history;
  if (h) {
    const cols = `<div class="cols">${paras(h.paragraphs)}</div>`;
    const body = h.photo && imgs[h.photo] ? `<div class="split">${cols}<figure class="fig">${img(h.photo, h.caption)}${h.caption ? `<figcaption>${esc(h.caption)}</figcaption>` : ""}</figure></div>` : cols;
    sec("history", h, "ヒストリー", `${name}の物語`, body + note(h.note), h.year ? ` style="--hist-year:'${esc(h.year)}'"` : "");
  }
  // profile
  const P = d.profile;
  if (P) {
    const ms = arr(P.members);
    const facts = f => arr(f).length ? `<dl>${arr(f).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${fmt(v)}</dd>`).join("")}</dl>` : "";
    let body;
    if (ms.length === 1) {
      const m = ms[0]; const k = m.photo || "member1";
      body = `<div class="solo">${imgs[k] ? `<figure class="fig">${img(k, m.alt || m.name)}${m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ""}</figure>` : ""}<article><h3>${esc(m.name)}<small>${esc(m.role || "")}</small></h3>${m.say ? `<p class="say">${fmt(m.say)}</p>` : ""}${facts(m.facts)}</article></div>`;
    } else {
      body = `<div class="mem">${ms.map((m, i) => `<article>${img(m.photo || "member" + (i + 1), m.alt || m.name)}<h3>${esc(m.name)}<small>${esc(m.role || "")}</small></h3>${m.say ? `<p class="say">${fmt(m.say)}</p>` : ""}${facts(m.facts)}</article>`).join("")}</div>`;
    }
    sec("members", P, "プロフィール", `${name}の素顔`, body + note(P.note));
  }
  // roots
  const R = d.roots;
  if (R) {
    const rec = (o, now) => o ? `<div class="rec1${now ? " now" : ""}"><span>${now ? "いまにつながる1枚" : "昔の1枚"}</span><h3>${esc(o.title)}</h3><p>${esc(o.artist || "")}${o.year ? `（${esc(o.year)}）` : ""}</p></div>` : "";
    const body = (R.lead ? `<p class="rlead">${fmt(R.lead)}</p>` : "") + `<div class="roots">${arr(R.items).map((it, i) => `<article style="--c:${esc(it.color || PALETTE[i % PALETTE.length])}"><div class="who">${it.photo ? img(it.photo, it.who) : ""}<b>${esc(it.who)}${it.whoEn ? `<small>${esc(it.whoEn)}</small>` : ""}</b></div><div class="pair">${rec(it.old)}<i aria-hidden="true">→</i>${rec(it.now, 1)}</div><p class="link">${fmt(it.text)}</p></article>`).join("")}</div>` + note(R.note || "※ 作品は本誌の選。年は初出の発売年。");
    sec("roots", R, "ルーツ", "音楽的ルーツ", body);
  }
  // interview
  const I = d.interview;
  if (I) {
    const sp = I.speakers || {};
    const body = `<div class="iv">${arr(I.lines).map(l => l.q ? `<p class="iq">――${fmt(String(l.q).replace(/^[\s―ー—–-]+/, ""))}</p>` : `<p><b class="who" style="--who:${esc(sp[l.who] || "var(--red)")}">${esc(l.who || name)}</b>${fmt(l.a)}</p>`).join("")}</div>` + note(I.note || "※ インタビューは本誌による構成。");
    sec("talk", I, "インタビュー", "インタビュー", body);
  }
  // notebook
  const N = d.notebook;
  if (N) {
    const body = (N.lead ? `<p class="rlead">${fmt(N.lead)}</p>` : "") + `<div class="nb">${arr(N.pages).map(p => `<article class="pg"><h3>${esc(p.song)}${p.tag ? `<small>${esc(p.tag)}</small>` : ""}</h3><ol>${arr(p.lines).map(l => { const s = String(l); return s.startsWith("~~") ? `<li><s>${esc(s.replace(/^~~|~~$/g, ""))}</s></li>` : `<li>${esc(s)}</li>`; }).join("")}</ol>${p.margin ? `<p class="mg">${esc(p.margin)}</p>` : ""}${p.caption ? `<p class="cap">${esc(p.caption)}</p>` : ""}</article>`).join("")}</div>` + note(N.note || "※ 消されていない行は実際の歌詞。取り消し線の下書きと余白のメモは、本誌の見立てによる再現。");
    sec("note", N, "創作ノート", `${name}の歌詞ノート`, body);
  }
  // styles map
  const SM = d.styles;
  if (SM && songs.length) {
    const body = `<ol class="hops">${songs.map((s, i) => `<li><span class="n">${pad(i + 1)}</span><b>${esc(s.genre || "")}</b><i>${esc(s.title)}</i></li>`).join("")}</ol>` + note(SM.note || "※ 作風の名前は本誌の分類。");
    sec("hop", SM, "図解", `${songs.length}曲の作風の地図`, body);
  }
  // essay
  const E = d.essay;
  if (E) {
    const body = (E.photo && imgs[E.photo] ? `<figure class="fig wide" style="margin:0 0 40px">${img(E.photo, E.caption)}${E.caption ? `<figcaption>${esc(E.caption)}</figcaption>` : ""}</figure>` : "") + `<div class="cols">${arr(E.blocks).map(b => b.h ? `<h3>${esc(b.h)}</h3>` : `<p>${fmt(b.p || b)}</p>`).join("")}</div>` + note(E.note);
    sec("essay1", E, "論考", "論考", body);
  }
  // album
  const AL = d.album;
  if (AL) {
    const tr = arr(AL.tracks);
    const heat = tr.map(t => t.heat == null ? 50 : +t.heat);
    const pts = heat.length > 1 ? heat.map((v, i) => `${Math.round(i * 1000 / (heat.length - 1))},${Math.round(95 - v * .9)}`).join(" ") : "";
    const cover = AL.cover && imgs[AL.cover] ? AL.cover : (tr[0] && songBy(tr[0].song) ? songBy(tr[0].song).image : "");
    const body = `<div class="alb"><figure class="albj">${img(cover, `アルバム『${AL.name || ""}』のジャケット`)}<figcaption>『${esc(AL.name || "")}』<br>収録${tr.length}曲</figcaption></figure><div class="trkw">${pts && AL.curve !== false ? `<svg class="ecg" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>` : ""}<ol class="trk" style="--n:${Math.min(tr.length, 6)}">${tr.map((t, i) => { const s = songBy(t.song) || { title: t.song, color: PALETTE[i % 8] }; return `<li style="--c:${esc(t.color || s.color)}">${s.image ? img(s.image, "") : ""}${t.keyword ? `<b class="k">${esc(t.keyword)}</b>` : ""}<h3>${esc(s.title)}</h3>${s.date || s.length ? `<time>${esc(s.date || "")}　${esc(s.length || "")}</time>` : ""}${t.text ? `<p>${fmt(t.text)}</p>` : ""}</li>`; }).join("")}</ol></div></div><div class="qtext cols">${paras(AL.paragraphs)}${note(AL.note)}</div>`;
    sec("album", AL, "アルバム", AL.name || "アルバム", body);
  }
  // glossary
  const GL = d.glossary;
  if (GL) sec("words", GL, "キーワード辞典", `${name}を読み解く言葉`, `<dl class="gl">${arr(GL.items).map(g => `<div><dt>${esc(g.word)}<small>${esc(g.reading || "")}</small></dt><dd>${fmt(g.text)}</dd></div>`).join("")}</dl>`);
  // sound
  const SO = d.sound;
  if (SO) {
    let body = "";
    if (arr(SO.stats).length) body += `<div class="big">${arr(SO.stats).map(s => `<div><strong>${esc(s.value)}</strong><span>${fmt(s.text)}</span></div>`).join("")}</div>`;
    if (arr(SO.parts).length) body += `<div class="anat">${arr(SO.parts).map((p, i) => `<article class="an" style="--c:${esc(p.color || PALETTE[i % 8])}"><header><b${/^[ -~]{5,6}$/.test(p.badge || "") ? ' class="sm"' : ""}>${esc(p.badge || "")}</b><h3>${esc(p.name)}</h3><span>${esc(p.role ? "役割：" + p.role : "")}</span></header><div class="mt">${arr(p.meters).map(([k, v]) => `<p><i>${esc(k)}</i><span style="--v:${+v || 0}"></span></p>`).join("")}</div><dl>${arr(p.facts).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${fmt(v)}</dd>`).join("")}</dl></article>`).join("")}</div>` + note(SO.partsNote || "※ メーターは本誌の見立て（10段階）。");
    const M = SO.map;
    if (M && arr(M.sections).length) {
      const secsM = arr(M.sections).map(s => ({ name: s.name, a: toSec(s.start), b: toSec(s.end) }));
      const T = toSec(M.duration) || secsM[secsM.length - 1].b;
      const pc = x => (x / T * 100).toFixed(2) + "%";
      const ah = `<div class="ah">${secsM.map(s => `<span style="left:${pc(s.a)};width:${pc(s.b - s.a)}">${esc(s.name)}</span>`).join("")}</div>`;
      const ln = arr(M.lanes).map((l, i) => { const c = esc(l.color || PALETTE[i % 8]); return `<div class="ln"><b style="color:${c}">${esc(l.name)}</b><div class="lt" style="--c:${c}">${secsM.map((s, j) => { const v = arr(l.levels)[j] | 0; return v ? `<i class="l${Math.min(v, 2)}" style="left:${pc(s.a)};width:${pc(s.b - s.a)}"></i>` : ""; }).join("")}</div></div>`; }).join("");
      const marks = arr(M.marks).map(t => `<span class="m" style="left:${pc(toSec(t))}">${mmss(toSec(t))}</span>`).join("");
      body += `<figure class="amap"><figcaption><b>「${esc(M.song || "")}」${mmss(T)} の${esc(M.what || "声と楽器")}の出入り</b><span>濃い＝前に出る／薄い＝控えめ／空白＝休み</span></figcaption>${ah}${ln}<div class="ax2"><span>0:00</span>${marks}<span style="right:0">${mmss(T)}</span></div>${note(M.note || "※ 区間は音源の解析による。濃淡は本誌の聴き取り。")}</figure>`;
    }
    if (SO.table !== false && songs.length) body += `<div class="rec"><div class="scroll"><table class="tbl"><thead><tr><th>曲</th><th>発表日</th><th>長さ</th><th>作風</th><th>MV</th></tr></thead><tbody>${songs.map(s => `<tr><td>${esc(s.title)}</td><td>${esc(s.date || "")}</td><td class="n">${esc(s.length || "")}</td><td>${esc(s.genre || "")}</td><td>${ytId(s.youtube) ? "あり" : "―"}</td></tr>`).join("")}</tbody></table>${note(SO.tableNote || "発表日と長さはSunoの表示による。作風は本誌の分類。")}</div></div>`;
    sec("sound", SO, "サウンド", "音の解剖", body);
  }
  // disc
  if (songs.length) {
    const D = d.disc || {};
    const f = D.featured; const fid = f && ytId(f.youtube);
    let body = "";
    if (fid) body += `<figure class="mv"><div class="mvh"><p>Music Video</p><h3>${esc(f.song || "")}</h3><span>${esc(f.tag || "")}</span></div><div class="mvf"><a class="mvp" href="https://www.youtube.com/watch?v=${fid}" target="_blank" rel="noopener" data-yt="${fid}" aria-label="「${esc(f.song || "")}」Music Videoを再生"><img src="https://i.ytimg.com/vi/${fid}/hqdefault.jpg" alt="「${esc(f.song || "")}」Music Videoのサムネイル" loading="lazy"><span class="pl" aria-hidden="true"></span></a></div><figcaption>${esc(name)}「${esc(f.song || "")}」Music Video。<a href="https://www.youtube.com/watch?v=${fid}" target="_blank" rel="noopener">YouTubeで見る →</a></figcaption></figure>`;
    body += `<div class="disc" id="dg">${songs.map(s => { const y = ytId(s.youtube); const su = sunoUrl(s.suno); return `<article class="d">${img(s.image, `「${s.title}」のジャケット`)}<h3 style="border-left:4px solid ${esc(s.color)};padding-left:10px">${esc(s.title)}</h3><p class="m">${[s.genre, s.date, s.length].filter(Boolean).map(esc).join(" ／ ")}</p>${s.review ? `<p>${fmt(s.review)}</p>` : ""}${s.quote ? `<q>${esc(s.quote)}</q>` : ""}${arr(s.comments).map(c => `<p class="cm"><b>${esc(c.who)}</b>${fmt(c.text)}</p>`).join("")}<p class="lis">${y ? `<a href="https://www.youtube.com/watch?v=${y}" target="_blank" rel="noopener">YouTubeで見る →</a>` : ""}${su ? `<a href="${esc(su)}" target="_blank" rel="noopener">Sunoで聴く →</a>` : ""}</p></article>`; }).join("")}</div>` + note(D.note);
    sec("disc", D, "全曲解説", "全曲ガイド", body);
  }
  // chrono
  const C = d.chrono;
  if (C) {
    const br = {}; arr(C.breaks).forEach(b => br[b.before] = b.text);
    const body = `<ol class="chr">${arr(C.items).map((c, i) => (br[i] ? `<li class="bk">${esc(br[i])}</li>` : "") + `<li class="${c.highlight ? "hl" : ""}"><time>${esc(c.date)}</time><i style="background:${esc(c.color || (c.highlight ? "var(--red)" : "var(--mute)"))}"></i><div><b>${esc(c.title)}</b>${c.note ? `<span>${fmt(c.note)}</span>` : ""}</div></li>`).join("")}</ol>`;
    sec("chrono", C, "年表", `${name}の年表`, body);
  }

  // pull quotes between sections
  const pq = arr(d.pullquotes);
  const quote = (i) => { const q = pq[i]; if (!q) return ""; return `<blockquote${i % 2 ? ' class="r"' : ""}>${fmt(q.text)}<cite>──「${esc(q.song || "")}」</cite></blockquote>`; };
  let mainHtml = `<div class="lead">${paras(d.lead)}</div>`; let qi = 0;
  mainHtml += quote(qi++);
  secs.forEach(s => { mainHtml += s + quote(qi++); });

  const AF = d.afterword;
  if (AF) toc.push(["after", AF.title || "編集後記"]);
  const afterHtml = AF ? `<section class="after" id="after"><div class="w"><div class="sh"><p>${esc(AF.label || "編集後記")}</p><h2>${esc(AF.title || "編集後記")}</h2></div><div class="body">${arr(AF.paragraphs).map((p, i) => `<p${i ? "" : ' class="ed1"'}>${fmt(p)}</p>`).join("")}<p class="sig">${esc(AF.sign || "残響編集部")}</p></div></div></section>` : "";
  const lastQ = qi < pq.length ? quote(qi++) : "";

  // head
  // 強調した語の前後に入った余分な空白を取り、いちばん長い行が枠に収まる大きさにする
  const titleLines = (arr(d.title).length ? arr(d.title) : [name]).map(t => String(t).trim().replace(/([^\x00-\x7f])\s+(?=\*)/g, "$1").replace(/(\*[^*]+\*)\s+(?=[^\x00-\x7f])/g, "$1"));
  const cells = Math.max(...titleLines.map(t => [...t.replace(/\*/g, "")].reduce((n, c) => n + (/[\x00-\xff]/.test(c) ? .62 : 1), 0)));
  const fitCss = `.hero .t>div{container-type:inline-size;width:100%}
.hero h1{--fit:calc(100cqw / ${Math.min(16, Math.max(5, cells)).toFixed(2)});font-size:min(clamp(36px,3.7vw,64px),var(--fit))!important;margin:.3em 0 .4em}
@media(max-width:760px){.hero h1{font-size:min(clamp(34px,10vw,48px),var(--fit))!important}}${cells > 16 ? "\n.hero h1 span{white-space:normal;word-break:auto-phrase}" : ""}
header.site{--bg:#f7f6f2;--paper:#fff;--ink:#1b1a18;--char:#3a3732;--mute:#6b6862;--line:#d6d2c8;--soft:#e6e2d9;--red:#a3141c;color:var(--ink)}
header.site .drawer{background:var(--bg)!important}
header.site .drawer a{color:var(--ink)!important}
header.site .drawer a:hover{color:var(--red)!important}
header.site .drawer p{color:var(--mute)!important}
header.site .ic,header.site .ic:hover{color:var(--ink)!important}
.after .body{font-family:var(--got)!important}
header .subs{color:#1b1a18!important;border-color:#1b1a18!important}
header .subs:hover{background:#1b1a18!important;color:#f7f6f2!important}
.pg,.pg ol,.pg li{color:#2c2a28!important}
.pg s{color:#77716a!important}
.pg h3 small,.pg .cap{color:#6b6660!important}
.box.ad b{color:var(--bg)!important}
.box.ad span{color:inherit!important;opacity:.7}
@media(min-width:761px){.d:not(:has(>img))>*:not(img){grid-column:1/10!important}}
.split>.cols{column-count:1!important}
.an header b.sm{font-size:10.5px;padding:0 2px}
@media(min-width:761px) and (max-width:1024px){#history .split>.cols{grid-column:1/7!important}#history .split>.fig{grid-column:8/13!important}}`;
  const plainTitle = titleLines.map(t => t.replace(/\*/g, "")).filter(Boolean).reduce((a, t) => a + (!a || /[、。，．,.！？!?…―—・：:「『（(\s]$/.test(a) || /^[」』）)、。]/.test(t) ? "" : /[\x21-\x7e]$/.test(a) && /^[\x21-\x7e]/.test(t) ? " " : "　") + t, "");
  const pageTitle = `${name}「${plainTitle}」｜残響`;
  const desc = d.description || arr(d.lead)[0] || "";
  const fonts = ["Inter:wght@400;500;600;700;800", "Zen Kaku Gothic New:wght@400;500;700;900"].concat(arr(d.theme && d.theme.fonts));
  const fontUrls = [...new Set(fonts.map(f => String(f).trim()).filter(Boolean))].map(f => "https://fonts.googleapis.com/css2?family=" + f.replace(/ /g, "+") + "&display=swap");
  const logoM = assets.logoMark || "https://bito999p-ctrl.github.io/sonografica/features/pophoper/img/logo_mark.png";
  const logoF = assets.logoFull || "https://bito999p-ctrl.github.io/sonografica/features/pophoper/img/logo_full.png";
  const dt = d.date ? new Date(d.date + "T18:00") : null;
  const dateStr = dt && !isNaN(dt) ? `${dt.getFullYear()}.${pad(dt.getMonth() + 1)}.${pad(dt.getDate())} ${"Sun Mon Tue Wed Thu Fri Sat".split(" ")[dt.getDay()]} 18:00` : "";
  const links = arr(d.links).filter(l => l && l.url);
  const ogUrl = d.publishUrl ? `<meta property="og:url" content="${esc(d.publishUrl)}">` : "";

  const heroImg = imgs.hero ? `<figure>${img("hero", d.heroAlt || name)}${d.heroCaption ? `<figcaption>${esc(d.heroCaption)}</figcaption>` : ""}</figure>` : `<figure class="noimg" style="display:grid;place-items:center;min-height:420px;background:linear-gradient(160deg,var(--red),var(--accent2))"><span style="font:800 clamp(48px,7vw,110px)/1 var(--min);color:#fff;writing-mode:vertical-rl;letter-spacing:.1em">${esc(name)}</span></figure>`;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(desc.replace(/\*|\[\[|\]\]/g, ""))}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="残響">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(desc.replace(/\*|\[\[|\]\]/g, ""))}">
${ogUrl}
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="残響メーカー">
<link rel="icon" type="image/png" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAMAAABEpIrGAAAAkFBMVEWjFBz8+vOcBQ2gDRXjubXu19GlGiGqJy326+TQiIjcqKW9WFrEaWu2R0umExzIdHXWmJbz5N3mwbykFBwAAACvNDnpycOhEhiUDhx/AACyPEGVERGqESLZoJ6/XmDAX2IAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB0gR8WAAAAMHRSTlP+/////////////////9j/////hgD//ygSAv8OD////wAAAAAAAAAAAAAAAAAAAAD1bVhQAAABiElEQVR42o1TCXLCMAyUD1k+iR1IOArt/39ZyQmFztBQZSY+dr26bDgfTvsdvLTd/uNwhsPxD7hTjgc4beDMOMEeNu0N/NoM2yaBJv402+OIrOScjNqh8j5VW9MPHma72Nh/SqmsB/4Pd42SUiqVd2z65NkokE5eRXILoSvzNi4+qjCHgHwi3jUcS3qFt2hHRM/IbGMYhjQ9Im9MH8RNcEUpP9GlVMR8V9BR5PSFZWKVKBsi2hqKWR1k3sNATJtDSJbZQFBszCs+sTJzPHsPVITQRmwK59uiT54TFy8SXMMxCjEqj6GHYMjjRTsgib6A41xZQnJpwyKQo9PO6dQr2F3KlIvh9No0DQ76ptSWpxBUXxiqtNYJJA+fWIjhjF0gkg7KrWmAlHfSjnspcAtWChuVNUu3Cyr8kpaXyrHZgTRxzyWMngbXBzNoV6Q/Nk9GG2doFjetx2AFBgo4hsJOlsgNZNuYICsyPTlyz7eMczNEtJKfh9/X9z+X/O3DuW4/vev7x/vu+X8DDW8P0t/elqMAAAAASUVORK5CYII=">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontUrls.map(u => `<link href="${esc(u)}" rel="stylesheet">`).join("\n")}
<style>
${assets.baseCss || ""}
${fitCss}
${themeCss || ""}
</style>
</head>
<body>
<div id="prog"></div>
<header class="site">
  <div class="w bar">
    <button type="button" class="ic menu" id="mb" aria-expanded="false" aria-controls="drawer"><i class="hb"></i><em>メニュー</em></button>
    <a class="logo" href="#" title="残響 トップへ"><img src="${logoM}" alt="残響"></a>
    <div class="rt">
      <a class="ic" href="#" aria-label="検索"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></a>
      <a class="subs" href="#">定期購読</a>
    </div>
  </div>
  <nav class="cats" aria-label="カテゴリ"><div class="w"><a href="#" class="on">特集</a><a href="#">インタビュー</a><a href="#">ライブレポート</a><a href="#">レビュー</a><a href="#">連載</a><a href="#">ニュース</a><a href="#">最新号</a></div></nav>
  <div class="drawer" id="drawer" hidden>
    <div class="w"><nav aria-label="メニュー"><a href="#">特集</a><a href="#">インタビュー</a><a href="#">ライブレポート</a><a href="#">レビュー</a><a href="#">連載</a><a href="#">ニュース</a><a href="#">最新号</a><a href="#">バックナンバー</a></nav>
    <p>今、鳴っている音楽を。<br>月刊「残響」毎月24日発売</p></div>
  </div>
</header>
<div class="crumb"><div class="w"><a href="#">トップ</a><span>›</span><a href="#">特集</a><span>›</span>${esc(name)}</div></div>
<div class="hero">
  ${heroImg}
  <div class="t">
    <div>
      <p class="kick">${esc(d.issue || "")}　特集　${esc(name)}</p>
      <h1>${titleLines.map(t => `<span>${fmt(t)}</span>`).join("")}</h1>
      ${d.sub ? `<p class="sub">${fmt(d.sub)}</p>` : ""}
    </div>
    <p class="by">${dateStr ? `<time>${dateStr}</time><br>` : ""}取材・文＝残響編集部</p>
  </div>
</div>
<div class="share"><div class="w">
  <div class="tags">${arr(d.hashtags).map(t => `<a href="#">#${esc(String(t).replace(/^#/, ""))}</a>`).join("")}</div>
  <div class="sns"><a href="#">X</a><a href="#">Facebook</a><a href="#">LINE</a><button type="button" id="cp">リンクをコピー</button></div>
</div></div>
<nav class="toc" aria-label="特集の目次"><div class="w"><h2>この特集</h2><ol>${toc.map(([id, t]) => `<li><a href="#${id}"><b>${esc(t)}</b></a></li>`).join("")}</ol></div></nav>
<main class="w">
${mainHtml}
</main>
${lastQ}
${afterHtml}
<section class="endbox"><div class="w"><div class="boxes">
  <div class="box"><h3>プロフィール</h3><p class="bn">${esc(name)}${A.reading ? `（${esc(A.reading)}）` : ""}</p>${d.profileText ? `<p>${fmt(d.profileText)}</p>` : ""}${links.length ? `<p class="lk">${links.map(l => `<a href="${esc(l.url)}">${esc(l.label || "Link")}</a>`).join("")}</p>` : ""}</div>
  ${d.release ? (() => { const r = d.release; const s = songBy(r.song) || {}; return `<div class="box"><h3>リリース情報</h3><div class="rel1">${s.image ? img(s.image, `「${r.song}」ジャケット`) : ""}<div><p class="bn">「${esc(r.song)}」</p><p>${fmt(r.text || "")}</p>${r.url ? `<p class="lk"><a href="${esc(r.url)}">${esc(r.linkText || "聴く")}</a></p>` : ""}</div></div></div>`; })() : ""}
  <a class="box ad" href="#"><span>広告</span><b>残響 次号予告</b><p>毎月24日発売。定期購読なら送料無料。</p></a>
</div></div></section>
<footer><div class="w">
  <div class="fl"><a class="logo" href="#" title="残響 トップへ"><img src="${logoF}" alt="残響 ZANKYO　今、鳴っている音楽を。" style="height:72px;width:auto"></a>
  <nav aria-label="フッター"><a href="#">最新号</a><a href="#">バックナンバー</a><a href="#">定期購読</a><a href="#">お問い合わせ</a></nav></div>
  ${links.length ? `<p style="color:var(--ink);font-size:15px">${esc(name)}　${links.map(l => `<a href="${esc(l.url)}">${esc(l.label || "Link")}</a>`).join("　／　")}</p>` : ""}
  <p>「残響」は、この特集のために作った架空の雑誌です。歌詞の引用はすべて${esc(name)}の楽曲から。</p>
  ${d.footerNote ? `<p>${fmt(d.footerNote)}</p>` : ""}
  <p class="mkfoot">このページは残響メーカーで作りました。</p>
</div></footer>
<script>
{const pg=document.getElementById("prog");addEventListener("scroll",()=>{const h=document.documentElement;pg.style.width=(h.scrollTop/(h.scrollHeight-h.clientHeight)*100)+"%"},{passive:true});
document.getElementById("cp").addEventListener("click",async e=>{try{await navigator.clipboard.writeText(location.href);e.target.textContent="コピーしました"}catch(_){e.target.textContent="コピーできませんでした"}});
for(const a of document.querySelectorAll('a[href="#"]'))a.addEventListener("click",ev=>{ev.preventDefault();scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})});
const mb=document.getElementById("mb"),dr=document.getElementById("drawer");mb.addEventListener("click",()=>{const o=mb.getAttribute("aria-expanded")==="true";mb.setAttribute("aria-expanded",String(!o));dr.hidden=o});
document.querySelectorAll(".mvp").forEach(a=>a.addEventListener("click",e=>{if(location.protocol==="file:")return;e.preventDefault();const f=document.createElement("iframe");f.src="https://www.youtube-nocookie.com/embed/"+a.dataset.yt+"?autoplay=1&rel=0";f.title=a.getAttribute("aria-label");f.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";f.allowFullscreen=true;a.replaceWith(f)}));}
</script>
${source ? `<script type="application/json" id="zankyo-source">${JSON.stringify(source).replace(/</g, "\\u003c")}</script>` : ""}
</body>
</html>`;
}

G.Zankyo = { parse, slots, render, esc };
})(typeof window !== "undefined" ? window : globalThis);
