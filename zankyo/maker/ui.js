/* 残響メーカー ui: 画面。入力はすべてこのブラウザに保存する（文字は localStorage、画像は IndexedDB） */
(() => {
"use strict";
const $ = id => document.getElementById(id), T = window.ZankyoStudio, Z = window.Zankyo, AS = window.ZANKYO_ASSETS || {}, esc = Z.esc;
const S = v => String(v == null ? "" : v).trim(), KEY = "zankyo-v2";
if (AS.logoFull) $("lg").src = AS.logoFull;

/* ---------- 保存 ---------- */
let st = T.blank();
try { const o = JSON.parse(localStorage.getItem(KEY) || "null"); if (o && o.v === 2) st = Object.assign(T.blank(), o); else if (localStorage.getItem("zankyo-src")) st.raw = localStorage.getItem("zankyo-src"); } catch (e) {}
st.urls = st.urls || {};
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); }
function saveNow() { try { localStorage.setItem(KEY, JSON.stringify(st)); $("saved").textContent = "入力した内容は、このブラウザに保存しています。"; } catch (e) { $("saved").textContent = "このブラウザには保存できません。ページを閉じる前に、5で書き出してください。"; } }
addEventListener("pagehide", saveNow);
const db = { p: null, open() { return this.p || (this.p = new Promise((ok, ng) => { const r = indexedDB.open("zankyo", 1); r.onupgradeneeded = () => r.result.createObjectStore("img"); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); })); },
  async run(mode, f) { try { const d = await this.open(); return await new Promise((ok, ng) => { const t = d.transaction("img", mode), q = f(t.objectStore("img")); t.oncomplete = () => ok(q && q.result); t.onerror = () => ng(t.error); }); } catch (e) { return null; } },
  put(k, v) { return this.run("readwrite", s => s.put(v, k)); }, del(k) { return this.run("readwrite", s => s.delete(k)); }, clear() { return this.run("readwrite", s => s.clear()); },
  async all() { const k = await this.run("readonly", s => s.getAllKeys()), v = await this.run("readonly", s => s.getAll()); return k && v ? k.map((x, i) => [x, v[i]]) : []; } };

const msg = (el, ok, t) => { el = typeof el === "string" ? $(el) : el; el.classList.toggle("ok", !!t && !!ok); el.classList.toggle("err", !!t && !ok); el.textContent = t || ""; };
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} t.remove(); return ok;
}
// 取り消せない操作は、2回押したときだけ実行する
function twice(b, label, f) { const o = b.textContent; let t = 0; b.onclick = () => { if (t) { clearTimeout(t); t = 0; b.textContent = o; f(); } else { b.textContent = label; t = setTimeout(() => { t = 0; b.textContent = o; }, 4000); } }; }

/* ---------- 1 アーティスト ---------- */
let uid = 0;
function field(obj, k, label, o) {
  o = o || {}; const id = "f" + (++uid), d = document.createElement("div"); d.className = "fd" + (o.wide ? " wide" : "");
  d.innerHTML = `<label for="${id}">${esc(label)}${o.emp ? ` <span class="emp">${esc(o.emp)}</span>` : ""}</label>` + (o.rows ? `<textarea id="${id}" rows="${o.rows}"></textarea>` : `<input id="${id}" type="${o.type || "text"}"${o.type === "url" ? ' inputmode="url"' : ""} autocomplete="off">`) + (o.help ? `<p class="help">${esc(o.help)}</p>` : "");
  const e = d.children[1]; e.value = obj[k] || ""; if (o.ph) e.placeholder = o.ph;
  e.oninput = () => { obj[k] = e.value; save(); if (o.on) o.on(); later(); }; return d;
}
const AI = "空欄ならAIにおまかせ";
const MAIN = [["name", "名前（必須）", { ph: "例：残響太郎" }], ["reading", "よみ", { ph: "例：ざんきょうたろう", emp: "空欄なら載りません" }], ["genre", "ジャンル", { ph: "例：夜っぽいシティポップ", emp: AI }], ["since", "活動を始めた時期", { ph: "例：2025年4月", emp: AI }],
  ["tagline", "ひとことで言うと", { ph: "例：終電のあとに聴く歌", wide: 1, emp: AI }], ["story", "始まりと、これまでの話", { emp: AI, rows: 4, wide: 1, ph: "例：眠れない夜にスマホで作った曲をSunoに上げたのが最初。3曲目で初めて知らない人から感想が来た。", help: "短いメモでかまいません。書いたことは事実として扱います。空欄なら、エピソードをAIが創作します。" }]];
const MORE = [["origin", "名前の由来", { wide: 1, emp: AI }], ["mood", "ページの色や雰囲気", { wide: 1, ph: "例：紺と、街灯のオレンジ", emp: AI }], ["focus", "特に見せたいこと", { emp: "空欄でかまいません", rows: 2, wide: 1, ph: "例：全部の曲が同じ夜の話としてつながっていること" }], ["ng", "書いてはいけないこと", { emp: "空欄でかまいません", rows: 2, wide: 1, ph: "例：本名、住んでいる場所", help: "AIへの依頼文に入ります。書き出したHTMLには入りません。" }],
  ["links", "リンク（1行に1つ）", { emp: "空欄なら載りません", rows: 3, wide: 1, ph: "https://x.com/…\nhttps://www.youtube.com/@…" }], ["publishUrl", "公開する場所のURL（決まっていれば）", { type: "url", wide: 1 }], ["date", "発行日（空なら今日）", { type: "date" }]];
const MEM = [["role", "担当", { ph: "例：作詞・作曲、歌", emp: AI }], ["person", "人柄・口癖・ふだん", { rows: 2, wide: 1, emp: AI }], ["sound", "音のこだわり", { rows: 2, wide: 1, emp: AI }], ["roots", "影響を受けた作品（ルーツの音源）", { rows: 2, wide: 1, emp: AI, ph: "例：アーティスト名『アルバム名』", help: "空欄なら、曲に合いそうな実在のアルバムをAIが選び、「本誌の見立て」と注記が入ります。AIは間違えることがあるので、本当にある作品か、書き出す前に確かめてください。" }], ["say", "本人のひとこと", { wide: 1, emp: AI, help: "そのまま「本人のことば」として載ります。空なら、AIが創作したひとことが「本誌の創作」の注記つきで載ります。" }]];
function drawForm() {
  $("fmain").replaceChildren(...MAIN.map(([k, l, o]) => field(st.form, k, l, o))); $("fmore").replaceChildren(...MORE.map(([k, l, o]) => field(st.form, k, l, o)));
  document.querySelectorAll("[name=type]").forEach(r => { r.checked = r.value === (st.form.type || "solo"); r.onchange = () => { st.form.type = r.value; save(); drawMembers(); later(); }; });
  drawMembers();
}
function drawMembers() {
  const solo = T.isSolo(st), box = $("mem"); if (!st.members.length) st.members.push({});
  $("memh").textContent = (solo ? "本人のこと" : "メンバーのこと") + "（ルーツの音源など。空欄でもAIが埋めます）"; $("memn").textContent = solo ? "分かる所だけでかまいません。空欄は、歌詞と曲の雰囲気に合わせてAIが埋めます。" : "名前だけでもかまいません。空欄は、歌詞と曲の雰囲気に合わせてAIが埋めます。誰も書かなければ、AIがメンバーごと創作します。"; $("addm").hidden = solo;
  box.replaceChildren(...(solo ? st.members.slice(0, 1) : st.members).map((m, i) => {
    const c = document.createElement("div"); c.className = "card";
    if (!solo) { const h = document.createElement("div"); h.className = "cardh"; h.innerHTML = `<b>${i + 1}人目</b><button type="button" class="tiny">この人を消す</button>`; const n = 1 + i; h.lastChild.onclick = () => { if (Object.values(m).some(S) && !h.lastChild.dataset.go) { h.lastChild.dataset.go = 1; h.lastChild.textContent = "もう一度押すと消えます"; return; } st.members.splice(n - 1, 1); save(); drawMembers(); later(); }; c.append(h); }
    const g = document.createElement("div"); g.className = "grid"; if (!solo) g.append(field(m, "name", "名前"), field(m, "reading", "よみ")); MEM.forEach(([k, l, o]) => g.append(field(m, k, l, o))); c.append(g); return c;
  }));
}
$("addm").onclick = () => { st.members.push({}); save(); drawMembers(); $("mem").lastChild.querySelector("input").focus(); };

/* ---------- 2 曲 ---------- */
$("pl").value = st.playlist || "";
function drawPl() { const id = T.playlistId($("pl").value), a = $("plo"); st.playlist = $("pl").value.trim(); save(); if (id) { a.href = T.playlistApi(id); a.removeAttribute("aria-disabled"); } else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); } const code = T.shareCode(st.playlist); $("short").hidden = !code; $("sc").value = ""; msg("ms", true, ""); if (code) $("sho").href = T.shareApi(code); else $("sho").removeAttribute("href");
  msg("m1", false, !st.playlist || id || code ? "" : T.isSongUrl(st.playlist) ? NOTPL : "プレイリストのURLではないようです。Sunoでプレイリストを開いて、そのページのURL（https://suno.com/playlist/…）を入れてください。"); }
const NOTPL = "これは曲のURLです。Sunoでプレイリストを開いて、プレイリストのURLを入れてください。";
/* 短いURLの中身を貼ってもらったら、長いURLに直す。プレイリストの番号なら true */
function useShare(text, box) {
  const r = T.readShare(text); if (!r) return false;
  if (r.type !== "playlist") { msg(box, false, r.type === "song" || r.type === "clip" ? NOTPL : "これはプレイリストのURLではないようです。Sunoでプレイリストを開いて、その共有からURLをコピーしてください。"); return true; }
  $("pl").value = "https://suno.com/playlist/" + r.id; drawPl(); msg("m1", true, "長いURLに直しました。次の「曲のデータを開く」へ進んでください。"); return true;
}
/* 番号だけ、または途中からコピーした場合も受け取る（アイコン画像のURLの番号は使わない） */
function takeShare(v) { const id = T.playlistId(S(v).replace(/https?:\/\/(?!(?:www\.)?suno\.com\/)\S+/gi, "")); return useShare(v, "ms") || (!!id && useShare(`content_id:${id} content_type:playlist`, "ms")); }
$("sc").oninput = () => { const v = $("sc").value.trim(); if (!v) msg("ms", true, ""); else if (!takeShare(v)) msg("ms", false, "番号が見つかりませんでした。開いたページの文字を全部選んで、コピーし直してください。"); };
$("pl").oninput = () => { if (!useShare($("pl").value, "m1")) drawPl(); };
function importSuno(text) {
  if (!/playlist_clips/.test(text) && useShare(text, "m2")) { if (T.playlistId(st.playlist)) { $("plt").value = ""; msg("m2", true, "これは短いURLの番号でした。URLを直したので、上の「曲のデータを開く」のほうを、同じように取り込んでください。"); } return; }
  let r; try { r = T.readSuno(text); } catch (e) { msg("m2", false, e.message); return; }
  const n = T.addSongs(st, r.songs); $("plt").value = ""; save(); drawSongs(); later();
  const nol = r.songs.filter(s => !S(s.lyrics)).length, L = [`「${r.name || "プレイリスト"}」から${r.songs.length}曲を読み込みました${n.kept ? `（${n.kept}曲は、もう入っていました）` : ""}。`];
  if (nol) L.push(`${nol}曲には歌詞がありません。歌詞がある曲なら、下の一覧で書き足してください。`);
  const id = T.playlistId(st.playlist), have = st.songs.filter(s => s.sid).length;
  $("next").hidden = !(r.total > have && id); if (r.total > have && id) { $("next").href = T.playlistApi(id) + "?page=" + (Math.floor(have / Math.max(1, r.songs.length)) + 1); L.push(`このプレイリストには、あと${r.total - have}曲あります。下の「続きを開く」から、同じように取り込んでください。`); }
  msg("m2", true, L.join("\n")); getCovers();
}
$("plt").addEventListener("paste", () => setTimeout(() => $("plt").value.trim() && importSuno($("plt").value), 0));
$("pli").onclick = () => importSuno($("plt").value); let forShort = false; $("plf").onclick = () => { forShort = false; $("plff").click(); }; $("shf").onclick = () => { forShort = true; $("plff").click(); };
$("plff").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const t = await f.text();
  if (forShort && !/playlist_clips/.test(t)) { if (!takeShare(t)) msg("ms", false, "番号が見つかりませんでした。「プレイリストの番号を開く」を長押しして保存したファイルを選んでください。"); } else importSuno(t); };
/* 機種に合わせて、曲のデータの取り込み方を出し分ける。iPadのSafariはMacと名乗る */
const DEV = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "pc";
document.querySelectorAll("[data-how]").forEach(d => { d.open = d.dataset.how === DEV; }); document.querySelectorAll("[data-dev]").forEach(e => { e.hidden = (e.dataset.dev === "ios") !== (DEV === "ios"); });
if (DEV === "ios") { $("plf").classList.remove("sub"); $("pli").classList.add("sub"); $("pli").before($("plf")); }
async function getCovers() {
  const todo = st.songs.filter(s => /^https:\/\/cdn[\w.-]*\.suno\.(ai|com)\//.test(S(s.cover)) && !img[s.key] && !st.urls[s.key]); if (!todo.length) return; let ok = 0, ng = 0; const q = todo.slice();
  await Promise.all([0, 1, 2].map(async () => { let s; while ((s = q.shift())) { try { const r = await fetch(s.cover); if (!r.ok) throw 0; const b = await r.blob(); if (!b.type.startsWith("image/")) throw 0; setImg(s.key, new File([b], s.title + ".jpg", { type: b.type })); ok++; } catch (e) { ng++; } $("mc").textContent = `ジャケットを読み込んでいます… ${ok + ng}/${todo.length}`; } }));
  msg("mc", !ng, `ジャケットを${ok}枚読み込みました。` + (ng ? `${ng}枚は読み込めなかったので、4で入れてください。` : "")); drawSongs(true); drawSlots(true); nav();
}
const openSongs = new Set();
function songHead(s, i) { const u = shown(s.key); return `<span class="th" ${u ? `style="background-image:url('${esc(u)}')"` : ""}></span><span class="tt"><b>${i + 1}. ${esc(s.title || "曲名なし")}</b><small>${[s.date, s.length].filter(S).map(esc).join("　")}${S(s.lyrics) ? "" : "　歌詞なし"}</small></span>`; }
function drawSongs(headOnly) {
  const box = $("songs"); if (headOnly) { [...box.children].forEach((d, i) => { d.firstChild.innerHTML = songHead(st.songs[i], i); }); return; }
  box.replaceChildren(...st.songs.map((s, i) => {
    const d = document.createElement("details"); d.className = "song"; d.innerHTML = `<summary>${songHead(s, i)}</summary><div class="grid"></div><div class="row"><button type="button" class="tiny">↑ 前へ</button><button type="button" class="tiny">↓ 後ろへ</button><button type="button" class="tiny">この曲を消す</button></div>`;
    const g = d.children[1], fill = () => { if (g.childElementCount) return; const h = { on: () => { d.firstChild.innerHTML = songHead(s, i); } };
      g.append(field(s, "title", "曲名", h), field(s, "date", "発表日", Object.assign({ ph: "例：2026.04.05" }, h)), field(s, "length", "長さ", Object.assign({ ph: "例：3:42" }, h)), field(s, "youtube", "YouTubeのURL（あれば）", { type: "url" }), field(s, "suno", "SunoのURL（あれば）", { type: "url" }), field(s, "say", "本人のひとこと（任意）", { wide: 1, help: "そのまま「本人のことば」として載ります。空欄なら、編集部のひとことだけが載ります。" }), field(s, "memo", "裏話・メモ（任意）", { rows: 2, wide: 1, help: "AIが紹介文やインタビューの材料にします。" }), field(s, "lyrics", "歌詞", Object.assign({ rows: 8, wide: 1 }, h))); };
    d.ontoggle = () => { if (d.open) { openSongs.add(s); fill(); } else openSongs.delete(s); }; if (openSongs.has(s)) { fill(); d.open = true; }
    const [up, dn, rm] = d.querySelectorAll(".row button"); up.disabled = !i; dn.disabled = i === st.songs.length - 1;
    const mv = k => { st.songs.splice(i, 1); st.songs.splice(i + k, 0, s); save(); drawSongs(); later(); }; up.onclick = () => mv(-1); dn.onclick = () => mv(1); twice(rm, "もう一度押すと消えます", () => { st.songs.splice(i, 1); dropImg(s.key); save(); drawSongs(); later(); });
    return d;
  }));
  $("sort").hidden = st.songs.length < 2; $("songn").textContent = st.songs.length ? `${st.songs.length}曲。曲名を押すと、直したり書き足したりできます。` : "まだ曲がありません。"; drawAlbum();
}
$("adds").onclick = () => { const s = { key: T.newKey(st), title: "" }; st.songs.push(s); openSongs.add(s); save(); drawSongs(); later(); $("songs").lastChild.querySelector("input").focus(); };
$("sort").onclick = () => { const n = d => { const m = S(d).match(/(\d{4})\D+(\d{1,2})(?:\D+(\d{1,2}))?/); return m ? m[1] * 1e4 + m[2] * 100 + +(m[3] || 0) : 1e9; }; st.songs.sort((a, b) => n(a.date) - n(b.date)); save(); drawSongs(); later(); };
function drawAlbum() {
  if (!$("albf").childElementCount) $("albf").append(field(st.album, "name", "アルバム名", { wide: 1 }), field(st.album, "concept", "コンセプト", { rows: 2, wide: 1, emp: AI }));
  $("albs").replaceChildren(...st.songs.map(s => { const l = document.createElement("label"); l.className = "ck"; l.innerHTML = `<input type="checkbox"> ${esc(s.title || "曲名なし")}`; l.firstChild.checked = !!s.inAlbum; l.firstChild.onchange = e => { s.inAlbum = e.target.checked; save(); later(); }; return l; }));
}

/* ---------- 3 AIに書いてもらう ---------- */
const paste = {}; let sig = "";
function drawRounds() {
  const rs = T.rounds(st), k = rs.map(r => r.id + r.name).join("|");
  if (k !== sig) { sig = k; $("rounds").replaceChildren(...rs.map(r => {
    const d = document.createElement("article"); d.className = "round"; d.dataset.id = r.id;
    d.innerHTML = `<h3><span class="no">${r.id}回目</span><span class="nm"></span><span class="bd"></span></h3><p class="help ds"></p><div class="row"><button type="button" class="cp">依頼文をコピー</button><button type="button" class="sub vw">中身を見る</button></div><div class="msg cm" role="status"></div><textarea class="rq" readonly hidden rows="10" aria-label="${r.id}回目の依頼文"></textarea>
<label class="pl" for="p${r.id}">AIの返事をここに貼る</label><textarea id="p${r.id}" class="ps" rows="3" placeholder="AIの返事を全部コピーして、ここに貼る"></textarea><div class="row"><button type="button" class="sub ld">読み込む</button></div><div class="msg pm" role="status"></div><ul class="chk"></ul>
<div class="fix" hidden><b>直しの依頼</b><p class="help"></p><ul></ul><div class="row"><button type="button" class="fx">直しの依頼をコピー</button></div><div class="msg fm" role="status"></div></div>`;
    const q = c => d.querySelector(c); q(".ps").value = paste[r.id] || "";
    const req = () => T.request(st, r.id, $("fresh").checked), need = () => S(st.form.name) ? "" : "先に、1でアーティストの名前を入れてください。";
    q(".cp").onclick = async () => { if (need()) return msg(q(".cm"), false, need()); const t = req(), ok = await copy(t); msg(q(".cm"), ok, ok ? `コピーしました（${t.length.toLocaleString()}文字）。${r.id === "1" || $("fresh").checked ? "AIの新しいチャットに貼って送ってください。" : "前の回と同じチャットに貼って送ってください。"}` : "コピーできませんでした。「中身を見る」を開いて、全部選んでコピーしてください。"); if (!q(".rq").hidden) q(".rq").value = t; };
    q(".vw").onclick = () => { const t = q(".rq"); t.hidden = !t.hidden; if (!t.hidden) t.value = need() || req(); q(".vw").textContent = t.hidden ? "中身を見る" : "閉じる"; };
    const load = () => take(r.id, q(".ps"), q(".pm")); q(".ld").onclick = load; q(".ps").oninput = e => { paste[r.id] = e.target.value; }; q(".ps").addEventListener("paste", () => setTimeout(load, 0));
    q(".fx").onclick = async () => { const ok = await copy(T.fixRequest(T.check(st, r.id).fix)); msg(q(".fm"), ok, ok ? "コピーしました。同じチャットに貼って送り、返事を上の欄に貼ってください。直した章だけが入れ替わります。" : "コピーできませんでした。"); };
    return d; })); }
  let done = 0;
  rs.forEach((r, i) => { const d = $("rounds").children[i], c = T.check(st, r.id), q = x => d.querySelector(x); if (c.done) done++;
    q(".nm").textContent = r.name; q(".ds").textContent = r.desc; q(".bd").textContent = !c.started ? "" : c.good ? "できました" : c.done ? "できました（直せる所あり）" : "あと少し"; q(".bd").className = "bd" + (c.good ? " ok" : c.started ? " wn" : "");
    q(".chk").innerHTML = c.started ? c.items.map(x => `<li class="${x.ok === null ? "no" : x.ok ? "ok" : "wn"}">${x.ok === null ? "まだ" : x.ok ? "✓" : "△"} ${esc(x.label)}${x.info ? `<small>${esc(x.info)}</small>` : ""}</li>`).join("") : "";
    q(".fix").hidden = !(c.started && c.fix.length); q(".fix p").textContent = c.done ? "このままでも書き出せます。気になる場合は、下の依頼文をAIに送ってください。" : "足りない所があります。下の依頼文をAIに送ってください。"; q(".fix ul").innerHTML = c.fix.map(x => `<li>${esc(x)}</li>`).join(""); });
  $("cnt").textContent = `${rs.length}回のうち${done}回できました`; $("many").hidden = rs.length <= 4; $("many").textContent = `曲が${st.songs.length}曲あるので、全曲ガイドを${rs.length - 3}回に分けます。`;
  return { done, all: rs.length };
}
function take(id, box, m) {
  let r; try { r = T.ingest(st, box.value); } catch (e) { msg(m, false, e.message); return; }
  box.value = ""; delete paste[id]; save(); const L = [`読み込みました：${r.got.join("、")}`];
  if (r.cut) L.push("返事が途中で切れていたので、読めた所まで入れました。"); if (r.errors.length) L.push("読めなかったかたまりがあります。下の「直しの依頼」を送ってください。"); if (r.lost.length) L.push(`曲の一覧にない曲は入れませんでした：${r.lost.join("、")}`);
  if (id === "1" && r.noCss) L.push("飾りのCSSは入っていませんでした。なくてもページはできます。AIの返事に2つ目の枠があれば、それもコピーして、同じ欄に貼ると入ります。");
  if (r.got.includes(T.CH.roots)) L.push("ルーツの作品は、AIが実在しないものや、違う作者を書くことがあります。公開する前に、検索で確かめてください。直すときは、下の「文章を自分で直す」で直せます。");
  msg(m, !(r.cut || r.errors.length || r.lost.length), L.join("\n")); refresh(); drawEdit();
}
// 文章を自分で直す：文字の入っている所を、章ごとに並べる
const SKIP = /^(color|radius|badge|voice|heat|n|image|photo)$/;
function leaves(v, path, out) { if (typeof v === "string") { if (S(v)) out.push([path, v]); } else if (Array.isArray(v)) v.forEach((x, i) => leaves(x, path.concat(i), out)); else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => SKIP.test(k) || leaves(x, path.concat(k), out)); return out; }
function drawEdit() {
  const box = $("edit"), open = new Set([...box.querySelectorAll("details[open]")].map(d => d.dataset.k)), L = [];
  const add = (k, label, root, keys) => { const ls = keys ? keys.flatMap(x => leaves(root[x], [x], [])) : leaves(root, [], []); if (!ls.length) return; const d = document.createElement("details"); d.className = "ed"; d.dataset.k = k; d.innerHTML = `<summary>${esc(label)}</summary><div></div>`;
    const fill = () => { if (d.lastChild.childElementCount) return; ls.forEach(([p, v]) => { const t = document.createElement("textarea"); t.value = v; t.rows = Math.min(12, Math.ceil(v.length / 34) + (v.match(/\n/g) || []).length); t.setAttribute("aria-label", `${label}の文章`); t.oninput = () => { let o = root; p.slice(0, -1).forEach(x => { o = o[x]; }); o[p[p.length - 1]] = t.value; save(); later(); }; d.lastChild.append(t); }); };
    d.ontoggle = () => { if (d.open) fill(); }; if (open.has(k)) { fill(); d.open = true; } L.push(d); };
  const m = st.ms, head = ["title", "sub", "description", "hashtags"]; add("head", "見出しと短い紹介", m, head);
  Object.keys(T.CH).forEach(k => { if (!["theme", "songs", ...head].includes(k)) add(k, T.CH[k], m, [k]); });
  st.songs.forEach((s, i) => { if (s.ai) add(s.key, `全曲ガイド：${i + 1}. ${s.title}`, s.ai); });
  box.replaceChildren(...L); $("edw").hidden = !L.length;
}

/* ---------- 4 画像 ---------- */
const img = {}; const cache = new Map();   // img[枠の名前] = {f, url, data?}
function setImg(k, f, data, quiet) { if (img[k]) URL.revokeObjectURL(img[k].url); img[k] = { f, url: URL.createObjectURL(f), data }; for (const c of [...cache.keys()]) if (c.startsWith(k + ":")) cache.delete(c); if (!quiet) db.put(k, { name: f.name, type: f.type, blob: f, data: !!data }); }
function dropImg(k) { if (img[k]) { URL.revokeObjectURL(img[k].url); delete img[k]; db.del(k); } }
// Googleドライブの共有リンクを、画像として表示できる形に変える（非公式。Googleの仕様変更で表示されなくなることがある）
function imgUrl(u, size) { u = S(u); if (!u) return ""; const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=|thumbnail\?(?:.*&)?id=)([\w-]{10,})/) || u.match(/docs\.google\.com\/uc\?(?:.*&)?id=([\w-]{10,})/); return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w${size || 1200}` : /^https?:/.test(u) ? u : ""; }
const shown = k => imgUrl(st.urls[k], 300) || (img[k] ? img[k].url : "");
const legacy = () => !S(st.form.name) && S(st.raw);
function slotList() {
  if (legacy()) return Z.slots(T.compose(st).data);
  const L = [{ key: "hero", label: "トップの写真", size: 1400 }], f = st.members.filter(m => Object.values(m).some(S)), p = ((st.ms.profile || {}).members || []);
  const ms = T.isSolo(st) ? [{ name: st.form.name }] : f.length ? f : p; ms.forEach((m, i) => L.push({ key: "member" + (i + 1), label: `素顔：${S(m && m.name) || i + 1 + "人目"}`, size: 1000 }));
  L.push({ key: "history", label: "ヒストリーの写真", size: 1200 }, { key: "essay", label: "論考の写真", size: 1400 }); if (S(st.album.name)) L.push({ key: "album", label: `アルバムのジャケット`, size: 800 });
  st.songs.forEach(s => L.push({ key: s.key, label: `ジャケット：${S(s.title) || "曲名なし"}`, size: 640 })); return L;
}
let slotSig = "", target = "";
function drawSlots(force) {
  const L = slotList(), k = L.map(s => s.key + s.label).join("|"); if (k === slotSig && !force) return; slotSig = k;
  $("slots").replaceChildren(...L.map(s => { const u = shown(s.key), d = document.createElement("div"); d.className = "slot"; d.innerHTML = `<button type="button" class="th" aria-label="${esc(s.label)}を選ぶ" ${u ? `style="background-image:url('${esc(u)}')"` : ""}>${u ? "" : "＋"}</button><div><b>${esc(s.label)}</b><div class="sb"><button type="button" class="tiny pk">${u ? "入れ替える" : "画像を選ぶ"}</button><button type="button" class="tiny ur">URL</button>${u ? '<button type="button" class="tiny rm">外す</button>' : ""}</div><input type="url" hidden placeholder="画像のURL（ドライブの共有リンクも可）" aria-label="${esc(s.label)}の画像URL"></div>`;
    const pickIt = () => { target = s.key; $("one").click(); }, i = d.querySelector("input"); d.querySelector(".th").onclick = d.querySelector(".pk").onclick = pickIt; i.value = st.urls[s.key] || ""; i.hidden = !i.value;
    d.querySelector(".ur").onclick = () => { i.hidden = !i.hidden; if (!i.hidden) i.focus(); }; i.onchange = () => { if (S(i.value)) st.urls[s.key] = S(i.value); else delete st.urls[s.key]; save(); drawSlots(true); nav(); };
    const rm = d.querySelector(".rm"); if (rm) rm.onclick = () => { dropImg(s.key); delete st.urls[s.key]; save(); drawSlots(true); drawSongs(true); nav(); };
    d.ondragover = e => { e.preventDefault(); d.classList.add("on"); }; d.ondragleave = () => d.classList.remove("on"); d.ondrop = e => { e.preventDefault(); e.stopPropagation(); d.classList.remove("on"); addFiles([...e.dataTransfer.files], s.key); }; return d; }));
}
$("one").onchange = e => { const l = [...e.target.files]; e.target.value = ""; if (l.length) addFiles(l, target); };
const drop = $("drop"); drop.onclick = () => $("files").click(); $("files").onchange = e => { const l = [...e.target.files]; e.target.value = ""; addFiles(l); };
drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); }; drop.ondragleave = () => drop.classList.remove("on");
drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); const l = [...e.dataTransfer.files], h = l.find(f => /\.html?$/i.test(f.name)); if (h) reopen(h); else addFiles(l); };
function addFiles(list, only) {
  const ng = [], heic = [], put = [], rest = [], nk = s => S(s).normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
  for (const f of list) { const ext = (f.name.split(".").pop() || "").toLowerCase(); if (/^(heic|heif)$/.test(ext) || /hei[cf]/.test(f.type)) heic.push(f.name); else if (f.type.startsWith("image/") || /^(jpe?g|png|webp|gif|avif)$/.test(ext)) rest.push(f); else ng.push(f.name); }
  const L = slotList(), used = new Set(), set = (k, f) => { delete st.urls[k]; setImg(k, f); used.add(k); put.push(`${f.name} → ${(L.find(x => x.key === k) || {}).label || k}`); };
  if (only && rest.length) set(only, rest.shift());
  const left = rest.filter(f => { const n = f.name.replace(/\.[^.]+$/, ""), b = nk(n), j = n.toLowerCase().replace(/^j0*(\d+)$/, (_, d) => "j" + d.padStart(2, "0")); const s = L.find(x => !used.has(x.key) && x.key === j) || (b.length > 1 && L.find(x => !used.has(x.key) && x.label.includes("：") && nk(x.label.split("：").slice(1).join("：")).startsWith(b))); if (!s) return true; set(s.key, f); return false; });
  const over = left.filter(f => { const s = L.find(x => !used.has(x.key) && !shown(x.key)); if (!s) return true; set(s.key, f); return false; });
  const M = []; if (put.length) M.push(`${put.length}枚入れました。違う所に入ったら「入れ替える」で直せます。\n` + put.map(x => "・" + x).join("\n")); if (over.length) M.push(`入れる場所がありませんでした：${over.map(f => f.name).join("、")}。入れたい場所の「入れ替える」から選んでください。`);
  if (heic.length) M.push(`iPhoneのHEIC形式は使えません：${heic.join("、")}。スクリーンショットにするか、JPEGに変えてから入れてください。`); if (ng.length) M.push(`画像ではないので外しました：${ng.join("、")}`); if (!M.length) M.push("画像が見つかりませんでした。");
  msg("m4", put.length && !over.length && !heic.length && !ng.length, M.join("\n")); save(); drawSlots(true); drawSongs(true); nav();
}
async function shrink(k, size) {
  if (img[k].data) return img[k].data; const key = k + ":" + size; if (cache.has(key)) return cache.get(key);
  let b; try { b = await createImageBitmap(img[k].f); } catch (e) { throw new Error(`「${img[k].f.name}」を開けませんでした。JPEGかPNGに変えてから入れ直してください。`); }
  const r = Math.min(1, size / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * r); c.height = Math.round(b.height * r); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
  let u = c.toDataURL("image/webp", .82); if (!u.startsWith("data:image/webp")) u = c.toDataURL("image/jpeg", .85); cache.set(key, u); return u;
}

/* ---------- 5 書き出す ---------- */
const COL = [["bg", "地の色"], ["ink", "文字の色"], ["accent", "目立たせる色"], ["accent2", "2つ目の色"]];
function drawLook() {
  const p = T.palette(st); $("look").replaceChildren(...COL.map(([k, l]) => { const d = document.createElement("label"); d.className = "col"; d.innerHTML = `<input type="color"> ${l}`; d.firstChild.value = p[k]; d.firstChild.onchange = e => { st.look[k] = e.target.value; save(); drawLook(); again(); }; return d; }));
  $("plain").checked = !!st.look.plain; $("plain").onchange = e => { st.look.plain = e.target.checked; save(); again(); };
}
$("lookr").onclick = () => { st.look = {}; save(); drawLook(); again(); };
function ready() { if (legacy()) { const d = T.compose(st).data; return d.artist ? "" : "原稿が読めませんでした。"; } return S(st.form.name) ? "" : "1でアーティストの名前を入れると、プレビューできます。"; }
function lacks() { if (legacy()) return []; return T.rounds(st).filter(r => !T.check(st, r.id).done).map(r => r.name); }
async function build(preview) {
  const c = T.compose(st), im = {}; for (const s of Z.slots(c.data)) { const u = imgUrl(st.urls[s.key], s.size); if (u) im[s.key] = u; else if (img[s.key]) im[s.key] = preview ? img[s.key].url : await shrink(s.key, s.size); }
  let src = null; if (!preview) { const o = JSON.parse(JSON.stringify(st)); delete o.form.ng; src = { v: 2, state: o }; }
  return Z.render(c.data, c.css, im, { baseCss: AS.baseCss, logoMark: AS.logoMark, logoFull: AS.logoFull }, src);
}
async function preview() { const e = ready(); if (e) return msg("m5", false, e); const f = $("fr"), y = f.contentWindow ? f.contentWindow.scrollY : 0; f.hidden = false; f.onload = () => { if (y) f.contentWindow.scrollTo(0, y); }; f.srcdoc = await build(true); const l = lacks(); msg("m5", !l.length, l.length ? `まだできていない部分があります：${l.join("、")}。できている所だけを表示しています。` : "プレビューです。"); }
const again = () => { if (!$("fr").hidden) preview(); };
$("prev").onclick = preview;
$("dl").onclick = async () => {
  const e = ready(); if (e) return msg("m5", false, e); $("m5").className = "msg"; $("m5").textContent = "画像を縮小して、ページに埋め込んでいます…"; let h; try { h = await build(false); } catch (x) { return msg("m5", false, x.message); }
  const a = document.createElement("a"), u = URL.createObjectURL(new Blob([h], { type: "text/html" })); a.href = u; a.download = "index.html"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); const l = lacks();
  msg("m5", true, `書き出しました（${(new Blob([h]).size / 1048576).toFixed(1)}MB）。ダウンロードフォルダの index.html を開いて確かめてください。\n画像も入った1つのファイルです。画像を別に置く必要はありません${Object.keys(st.urls).length ? "（URLで入れた画像だけは、そのURLから読み込みます）" : ""}。\nあとで直すときは、このページのいちばん上の「書き出したHTMLを開いて直す」で開いてください。` + (l.length ? `\nまだできていない部分は入っていません：${l.join("、")}` : ""));
};

/* ---------- noteに載せる ---------- */
function noteOf() { const c = T.compose(st), L = Z.slots(c.data), im = {}; for (const s of L) { const u = shown(s.key); if (u) im[s.key] = u; } return window.ZankyoNote.make(Z.render(c.data, c.css, im, { logoMark: AS.logoMark, logoFull: AS.logoFull }, null), Object.fromEntries(L.map(s => [s.key, s.label]))); }
async function copyRich(h, t) {
  try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([h], { type: "text/html" }), "text/plain": new Blob([t], { type: "text/plain" }) })]); return true; } catch (e) {}
  const d = document.createElement("div"); d.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;white-space:normal"; d.innerHTML = h; document.body.append(d); const s = getSelection(), r = document.createRange(); r.selectNodeContents(d); s.removeAllRanges(); s.addRange(r); let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} s.removeAllRanges(); d.remove(); return ok;
}
const NG = "コピーできませんでした。ブラウザの設定で、このページのコピーを許可してください。";
$("nt").onclick = async () => { const e = ready(); if (e) return msg("m6", false, e); const n = noteOf(), ok = await copy(n.title); msg("m6", ok, ok ? `タイトルをコピーしました：${n.title}` : NG); };
$("nb").onclick = async () => {
  const e = ready(); if (e) return msg("m6", false, e); const n = noteOf(), l = lacks(), ok = await copyRich(n.html, n.text);
  msg("m6", ok, ok ? `本文をコピーしました（約${n.text.length.toLocaleString()}文字）。noteの本文に貼ってください。` + (n.imgs.length ? `\n画像の印は${n.imgs.length}か所あります。` : "\n画像はまだ入っていないので、印はありません。") + (/youtube\.com\/watch/.test(n.html) ? "\nYouTubeの動画が出ないときは、そのURLを切り取って、空の行に貼り直してください。" : "") + (n.tags.length ? `\nハッシュタグは、noteの公開画面で入れてください：${n.tags.join(" ")}` : "") + (l.length ? `\nまだできていない部分は入っていません：${l.join("、")}` : "") : NG);
};
async function jpeg(blob, name) { let b; try { b = await createImageBitmap(blob); } catch (e) { throw new Error(`「${name}」を開けませんでした。JPEGかPNGに変えてから入れ直してください。`); } const r = Math.min(1, 1920 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * r); c.height = Math.round(b.height * r); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); return new Promise(ok => c.toBlob(ok, "image/jpeg", .9)); }
let nurl = []; function clearNote() { nurl.forEach(u => URL.revokeObjectURL(u)); nurl = []; $("nimg").replaceChildren(); $("nimg").hidden = true; }
$("ni").onclick = async () => {
  const e = ready(); if (e) return msg("m6", false, e); const n = noteOf(); clearNote(); if (!n.imgs.length) return msg("m6", false, "画像がまだ入っていません。4で画像を入れてください。");
  $("m6").className = "msg"; $("m6").textContent = "画像をまとめています…"; const files = [], miss = [];
  for (const i of n.imgs) {
    const u = imgUrl(st.urls[i.key], 1920); let f = null;
    if (u) { try { const r = await fetch(u); if (r.ok) f = await r.blob(); } catch (x) {} if (!f) { miss.push(`画像${i.n}（${i.label}）`); continue; } } else f = img[i.key].f;
    let j; try { j = await jpeg(f, i.label); } catch (x) { return msg("m6", false, x.message); }
    const name = `${String(i.n).padStart(2, "0")}_${i.label.replace(/[\\/:*?"<>|\s]+/g, "_")}.jpg`, v = URL.createObjectURL(j); nurl.push(v); files.push({ name, bytes: new Uint8Array(await j.arrayBuffer()) });
    const g = document.createElement("figure"); g.innerHTML = `<img src="${v}" alt="${esc(i.label)}"><figcaption>画像${i.n}：${esc(i.label)}<br><a href="${v}" download="${esc(name)}">これだけ保存</a></figcaption>`; $("nimg").append(g);
  }
  if (files.length) { $("nimg").hidden = false; const a = document.createElement("a"), z = URL.createObjectURL(window.ZankyoNote.zip(files)); a.href = z; a.download = "zankyo_note_images.zip"; a.click(); setTimeout(() => URL.revokeObjectURL(z), 60000); }
  msg("m6", files.length && !miss.length, (files.length ? `画像${files.length}枚を zankyo_note_images.zip に入れました。ファイル名の番号と、本文の印の番号が同じです。1枚ずつ保存するときは、下の「これだけ保存」を使ってください。` : "") + (miss.length ? `${files.length ? "\n" : ""}URLで入れた画像は、ここからは保存できませんでした：${miss.join("、")}。元の画像を使ってください。` : ""));
};

/* ---------- SNS用の画像 ---------- */
let surl = ""; function clearSns() { if (surl) URL.revokeObjectURL(surl); surl = ""; $("snsi").hidden = true; $("snsi").removeAttribute("src"); }
async function snsImage(scale) {   // {blob, miss} miss = 写真が使えなかった理由
  const c = T.compose(st), d = c.data, u = imgUrl(st.urls.hero, 1600); let f = null, miss = "";
  if (u) { try { const r = await fetch(u); if (r.ok) f = await r.blob(); } catch (x) {} if (!f) miss = "トップの写真はURLで入っているため、画像には入れられませんでした。4の「入れ替える」で画像ファイルを入れると、写真が入ります。"; }
  else if (img.hero) f = img.hero.f; else miss = "トップの写真がまだないので、色と名前で作りました。4で写真を入れると、写真が入ります。";
  let photo = null; if (f) { try { photo = await createImageBitmap(f); } catch (x) { miss = "トップの写真を開けませんでした。JPEGかPNGに変えてから入れ直してください。"; } }
  const blob = await window.ZankyoCard.draw({ html: Z.render(d, c.css, {}, { baseCss: AS.baseCss, logoMark: AS.logoMark, logoFull: AS.logoFull }, null), photo, logo: AS.logoFull, name: (d.artist || {}).name, issue: d.issue, readable: T._t.readable, scale }); return { blob, miss };
}
$("sns").onclick = async () => {
  const e = ready(); if (e) return msg("m7", false, e); const b = $("sns"); b.disabled = true; clearSns(); $("m7").className = "msg"; $("m7").textContent = "画像を作っています…";
  try {
    const { blob, miss } = await snsImage(2); surl = URL.createObjectURL(blob); $("snsi").src = surl; $("snsi").hidden = false;
    if (DEV !== "ios") { const a = document.createElement("a"); a.href = surl; a.download = "zankyo_sns.jpg"; a.click(); }
    msg("m7", !miss, (DEV === "ios" ? "できました。下の画像を長押しして、「“写真”に保存」を選んでください。" : "zankyo_sns.jpg を保存しました。") + (miss ? "\n" + miss : ""));
  } catch (x) { msg("m7", false, x.message || "画像を作れませんでした。"); } finally { b.disabled = false; }
};

/* ---------- 開き直す・やり直す ---------- */
$("reopen").onclick = () => $("htmlf").click(); $("htmlf").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) reopen(f); };
async function reopen(file) {
  const doc = new DOMParser().parseFromString(await file.text(), "text/html"), el = doc.getElementById("zankyo-source"); let o; try { o = JSON.parse(el.textContent); } catch (e) { return msg("m0", false, "このHTMLには原稿が入っていません。残響メーカーで書き出した index.html を選んでください。"); }
  const n = o.v === 2 && o.state ? Object.assign(T.blank(), o.state) : Object.assign(T.blank(), { raw: o.src || "", urls: o.urls || {} }); n.urls = n.urls || {};
  await wipeImages(); st = n; const seen = new Set();
  for (const im of doc.querySelectorAll("img[data-zk]")) { const k = im.dataset.zk, u = im.getAttribute("src") || ""; if (seen.has(k) || !/^data:image\/(webp|jpeg|png|gif|avif);/.test(u)) continue; seen.add(k); const b = await (await fetch(u)).blob(); setImg(k, new File([b], k + "." + b.type.split("/")[1], { type: b.type }), u); }
  saveNow(); redraw(); msg("m0", true, `「${file.name}」を開きました。原稿と画像${seen.size}枚を元に戻しました。${legacy() ? "前の版で作ったページなので、文章は3のいちばん下の「長いプロンプトで1回で頼む」で直せます。" : ""}`);
}
async function wipeImages() { Object.keys(img).forEach(k => { URL.revokeObjectURL(img[k].url); delete img[k]; }); cache.clear(); await db.clear(); }
twice($("reset"), "もう一度押すと、全部消えます", async () => { await wipeImages(); st = T.blank(); st.urls = {}; localStorage.removeItem("zankyo-src"); localStorage.removeItem("zankyo-urls"); saveNow(); redraw(); msg("m0", true, "最初の状態に戻しました。"); });

/* ---------- 長いプロンプトで1回で頼む（前の方法） ---------- */
$("cpp").onclick = async () => { const ok = await copy(window.ZANKYO_PROMPT || ""); msg("ml", ok, ok ? `コピーしました（${window.ZANKYO_PROMPT.length.toLocaleString()}文字）。AIに貼って送り、質問に答えてください。` : "コピーできませんでした。"); };
$("raw").oninput = () => { st.raw = $("raw").value; save(); };
$("rawl").onclick = () => { st.raw = $("raw").value; save(); const p = T.compose(Object.assign(T.blank(), { raw: st.raw })), d = p.data; if (p.errors.length) msg("ml", false, p.errors.join("\n") + "\nAIに「さっきの原稿のJSONが壊れているので、出し直して」と頼んでください。"); else if (!d.artist) msg("ml", false, "原稿が見つかりません。AIの返事を全部貼ってください。"); else msg("ml", !(p.unknown || []).length, `「${d.artist.name || ""}」の原稿を読み込みました（曲 ${(d.songs || []).length}）。4に進んでください。` + ((p.unknown || []).length ? `\n残響メーカーが知らない項目は、ページに出ません：${p.unknown.join("、")}` : "") + (S(st.form.name) ? "\n1のフォームにも名前が入っているので、フォームの内容を優先して組み立てます。この原稿だけで作るときは、1の名前を空にしてください。" : "")); refresh(); };

/* ---------- 進み具合 ---------- */
function nav() {
  const r = drawRounds(), n = slotList().filter(s => shown(s.key)).length, set = (i, on, t) => { const a = $("nav").children[i]; a.classList.toggle("on", !!on); a.querySelector("small").textContent = t; };
  set(0, S(st.form.name), S(st.form.name) ? "✓" : "名前"); set(1, st.songs.length, st.songs.length + "曲"); set(2, r.done === r.all, `${r.done}/${r.all}`); set(3, n, n + "枚"); set(4, false, "");
}
let lt = 0; function later() { clearTimeout(lt); lt = setTimeout(refresh, 350); }
function refresh() { nav(); drawSlots(); drawLook(); }
function redraw() { sig = slotSig = ""; $("albf").replaceChildren(); openSongs.clear(); drawForm(); $("pl").value = st.playlist || ""; drawPl(); drawSongs(); drawEdit(); $("raw").value = st.raw || ""; if (S(st.raw)) $("old").open = true; $("fr").hidden = true; refresh(); clearNote(); clearSns(); ["m1", "m2", "mc", "m4", "m5", "m6", "m7", "ml"].forEach(i => msg(i, true, "")); }
(async () => {
  redraw();
  for (const [k, v] of await db.all()) { try { const f = new File([v.blob], v.name, { type: v.type }); let data; if (v.data) data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(v.blob); }); setImg(k, f, data, true); } catch (e) {} }
  drawSlots(true); drawSongs(true); nav();
})();
})();
