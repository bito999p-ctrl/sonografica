/* 残響メーカー studio: フォームと曲から、短い依頼文を作り、AIの返事を確かめて、原稿に組み立てる。
   事実（名前・曲名・日付・長さ・リンク・本人のことば）は必ずフォームから取り、AIの返事からは取らない。 */
(function (G) {
"use strict";
const Z = G.Zankyo;
const S = v => String(v == null ? "" : v).trim();
const A = v => Array.isArray(v) ? v : (v == null || v === "" ? [] : [v]);
const O = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const nrm = s => S(s).normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}ー]/gu, "");
const len = s => S(s).replace(/\*|\[\[|\]\]|\s/g, "").length;
const pad = n => String(n).padStart(2, "0");
const PALETTE = ["#c0392b", "#2e6da4", "#2b8a57", "#b8740f", "#8e44ad", "#c2577a", "#3d7f86", "#7a6a3c"];
const BATCH = 10;           // 全曲ガイドを1回に頼む曲数
const LYRIC_CAP = 12000;    // 1回目の依頼に入れる歌詞の合計の上限

function blank() { return { v: 2, form: { type: "solo" }, members: [{}], songs: [], album: {}, ms: {}, look: {}, playlist: "", raw: "" }; }

/* ---------- 曲の取り込み ---------- */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const isSongUrl = u => /suno\.com\/song\//i.test(S(u));
function playlistId(u) { if (isSongUrl(u) || shareCode(u)) return ""; const m = S(u).match(new RegExp(UUID, "i")); return m ? m[0].toLowerCase() : ""; }
/* スマホの共有で出る短いURL（suno.com/s/…）。番号は、このページからは読めないので、開いてコピーしてもらう */
function shareCode(u) { const m = S(u).match(/suno\.com\/s\/([\w-]+)/i); return m ? m[1] : ""; }
const shareApi = code => `https://studio-api.prod.suno.com/api/share/code/${code}`;
function readShare(text) { const id = S(text).match(new RegExp("content_id\\W+(" + UUID + ")", "i")), ty = S(text).match(/content_type\W+(\w+)/i); return id ? { id: id[1].toLowerCase(), type: ty ? ty[1].toLowerCase() : "" } : null; }
const playlistApi = id => `https://studio-api.prod.suno.com/api/playlist/${id}/`;
function cleanLyrics(p) {
  let t = S(p).replace(/\r\n?/g, "\n");
  const cut = t.search(/^[ \t]*[-=—―ー*#]{2,}[ \t]*(english|英語|英訳|translation|romaji|ローマ字)/im); if (cut > 0) t = t.slice(0, cut);
  return t.split("\n").filter(l => !/^\s*[\[［【][^\]］】]*[\]］】]\s*$/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function readSuno(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  let j; try { j = JSON.parse(text.slice(a, b + 1)); } catch (e) { throw new Error("曲のデータとして読めませんでした。コピーが途中で切れているか、別のファイルのようです。2の手順で、もう一度コピーか保存をしてください。"); }
  const clips = A(j.playlist_clips).map(x => x && (x.clip || x)).filter(c => c && c.id);
  if (!clips.length) throw new Error("プレイリストに曲が見つかりませんでした。プレイリストが「公開」になっているか確かめてください。");
  return { name: S(j.name), total: +j.num_total_results || clips.length, songs: clips.map(c => {
    const m = c.metadata || {}; const d = new Date(c.created_at);
    return { sid: c.id, title: S(c.title) || "無題", date: isNaN(d) ? "" : `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`,
      length: m.duration ? mmss(m.duration) : "", lyrics: cleanLyrics(m.prompt), style: S(m.tags).replace(/\s+/g, " "), suno: "https://suno.com/song/" + c.id, cover: c.image_large_url || c.image_url || "" };
  }) };
}
function mmss(s) { s = Math.round(s); return Math.floor(s / 60) + ":" + pad(s % 60); }
function toSec(t) { const m = S(t).match(/^(\d+)[:：](\d{1,2})$/); return m ? +m[1] * 60 + +m[2] : 0; }
function newKey(st) { const n = Math.max(0, ...st.songs.map(s => +S(s.key).slice(1) || 0)); return "j" + pad(n + 1); }
function addSongs(st, list) {
  let added = 0, kept = 0;
  list.forEach(n => {
    const o = st.songs.find(s => s.sid && s.sid === n.sid);
    if (o) { kept++; for (const k of ["title", "date", "length", "lyrics", "style", "suno", "cover"]) if (!S(o[k])) o[k] = n[k]; }
    else { added++; st.songs.push(Object.assign({ key: newKey(st) }, n)); }
  });
  return { added, kept };
}

/* ---------- 歌詞の照合 ---------- */
function lyricBook(st) {
  const by = new Map(); st.songs.forEach(s => by.set(s, nrm(s.lyrics)));
  const all = [...by.values()].filter(Boolean);
  const has = (q, bag) => { const w = nrm(q); if (!w) return true; if (bag.some(b => b.includes(w))) return true; const ps = S(q).split(/\n|／|\s\/\s|…|・・・/).map(nrm).filter(Boolean); return ps.length > 1 && ps.every(p => bag.some(b => b.includes(p))); };
  return { ok: (q, song) => has(q, song ? [by.get(song) || ""].filter(Boolean) : all), any: all.length > 0 };
}
function findSong(st, title, n) {
  const w = nrm(title); const byN = n ? st.songs[+n - 1] : null;
  if (!w) return byN || null;
  if (byN && nrm(byN.title) === w) return byN;
  return st.songs.find(s => nrm(s.title) === w) || st.songs.find(s => w.length > 1 && (nrm(s.title).startsWith(w) || w.startsWith(nrm(s.title)))) || byN || null;
}
function walkStrings(v, f) { if (typeof v === "string") f(v); else if (Array.isArray(v)) v.forEach(x => walkStrings(x, f)); else if (v && typeof v === "object") Object.values(v).forEach(x => walkStrings(x, f)); }

/* ---------- 依頼文 ---------- */
const HEAD_FONTS = { "Shippori Mincho B1": "wght@500;700;800", "Zen Old Mincho": "wght@500;700;900", "Hina Mincho": "", "Kaisei Decol": "wght@500;700", "Kaisei Opti": "wght@500;700", "Zen Antique": "", "Yuji Syuku": "", "New Tegomin": "", "Zen Maru Gothic": "wght@500;700;900", "M PLUS Rounded 1c": "wght@500;700;800", "Kiwi Maru": "wght@400;500", "Dela Gothic One": "", "RocknRoll One": "", "Reggae One": "", "Potta One": "", "Stick": "", "DotGothic16": "", "Zen Kaku Gothic New": "wght@500;700;900", "BIZ UDPGothic": "wght@400;700" };
const NUM_FONTS = { "Inter": "wght@400;600;800", "Cormorant Garamond": "ital,wght@0,500;0,700;1,500", "Playfair Display": "wght@500;700;900", "Oswald": "wght@400;600", "Bebas Neue": "", "Space Mono": "wght@400;700", "DM Serif Display": "", "Righteous": "" };
const HAND_FONTS = { "Klee One": "wght@400;600", "Zen Kurenaido": "", "Yomogi": "", "Yusei Magic": "", "Hachi Maru Pop": "", "Yuji Boku": "" };
const isSolo = st => (st.form.type || "solo") === "solo";
function members(st) {
  const ms = st.members.filter(m => Object.values(m).some(S));
  if (isSolo(st)) { const m = Object.assign({}, ms[0] || {}); m.name = S(m.name) || S(st.form.name); return [m]; }
  return ms;
}
function dedupeStanzas(t) { const seen = new Set(); return S(t).split(/\n\s*\n/).map(p => { const k = nrm(p); if (k.length > 8 && seen.has(k)) return "（くり返し）"; seen.add(k); return p.trim(); }).join("\n\n").replace(/(（くり返し）\n*)+/g, "（くり返し）\n\n").trim(); }
function materials(st, only) {
  const f = st.form, L = [], free = []; const put = (label, v) => S(v) ? L.push(`${label}：${S(v)}`) : free.push(label);
  L.push("■ アーティスト"); L.push(`名前：${S(f.name)}${S(f.reading) ? `（${S(f.reading)}）` : ""}`); L.push(`形態：${isSolo(st) ? "ソロ" : "ユニット・バンド"}`);
  put("活動を始めた時期", f.since); put("ジャンル", f.genre); put("ひとことで言うと", f.tagline); put("名前の由来", f.origin); put("ページの色や雰囲気", f.mood); put("始まりと、これまでの話", f.story);
  if (S(f.focus)) L.push(`特に見せたいこと：${S(f.focus)}`);
  if (S(f.ng)) L.push(`書いてはいけないこと：${S(f.ng)}`);
  const ms = members(st);
  if (ms.length && (!isSolo(st) || Object.keys(ms[0]).some(k => k !== "name" && S(ms[0][k])))) {
    L.push("", isSolo(st) ? "■ 本人" : "■ メンバー");
    ms.forEach((m, i) => { L.push(`${isSolo(st) ? "" : i + 1 + ". "}${S(m.name) || "（名前はおまかせ）"}${S(m.reading) ? `（${S(m.reading)}）` : ""}${S(m.role) ? "／" + S(m.role) : ""}`);
      [["person", "人柄・口癖・ふだん"], ["sound", "音のこだわり"], ["roots", "影響を受けた作品"], ["say", "本人のひとこと"]].forEach(([k, l]) => { if (S(m[k])) L.push(`　${l}：${S(m[k])}`); else free.push(`${S(m.name) || i + 1 + "人目"}の${l}`); }); });
  } else free.push(isSolo(st) ? "本人の人柄、音のこだわり、影響を受けた作品" : "メンバー（3〜4人。名前と担当も）");
  const al = st.album || {}, at = st.songs.filter(s => s.inAlbum);
  if (S(al.name)) { L.push("", `■ アルバム『${S(al.name)}』`); if (at.length) L.push(`収録曲：${at.map(s => s.title).join("、")}`); put("コンセプト", al.concept); }
  L.push("", `■ おまかせ（資料がないので、創作してよい）：${free.length ? free.join("、") : "なし"}`);
  const list = only || st.songs;
  L.push("", songsText(st, list, only ? Infinity : LYRIC_CAP));
  return "【資料】\n" + L.join("\n");
}
function lyricTrim(st, list, cap) {
  const ls = list.map(s => dedupeStanzas(s.lyrics)); const total = ls.reduce((a, b) => a + b.length, 0);
  if (total <= cap) return { ls, cut: false };
  const each = Math.floor(cap / list.length);
  return { cut: true, ls: ls.map(t => t.length <= each ? t : t.slice(0, Math.max(40, t.lastIndexOf("\n", each))).trim() + "\n（以下略）") };
}
function songsText(st, list, cap) {
  if (!list.length) return "■ 曲：まだありません（曲名や歌詞を作らないこと）";
  const { ls } = lyricTrim(st, list, cap);
  return `■ 曲（${list.length}曲）\n` + list.map((s, i) => {
    const n = st.songs.indexOf(s) + 1; const o = [`${n}.「${S(s.title)}」${[S(s.date), S(s.length)].filter(Boolean).join("／")}`];
    if (S(s.style)) o.push(`曲調の指定：${S(s.style).slice(0, 220)}`);
    if (S(s.say)) o.push(`本人のひとこと：${S(s.say)}`);
    if (S(s.memo)) o.push(`裏話・メモ：${S(s.memo)}`);
    o.push(ls[i] ? `歌詞：\n${ls[i]}` : "歌詞：なし（引用しないこと）");
    return o.join("\n");
  }).join("\n\n");
}
function rules(st) {
  return `あなたは、架空の音楽誌「残響」の編集者です。いちばん下の【資料】をもとに、${S(st.form.name)}の特集記事を書いてください。ページの組み立ては別の道具がするので、あなたは文章だけを書きます。原稿は何回かに分けて頼みます。

【決まり】
・質問や確認はせず、すぐに書く。前置きも感想もいらない。
・答えは、見本と同じ形のJSONのかたまり1つ。\`\`\`json で囲む。キーの名前は見本のまま、一字も変えない。（　）の中は、書く内容と字数の説明。字数より短くしない。
・資料にあることは事実。曲名、日付、数字、歌詞は一字も変えず、食い違う話も作らない。
・「おまかせ」の項目は、歌詞と曲の雰囲気に合う内容を創作する。創作だという断りは書かない（ページに自動で入る）。
・日付は文章の中では「2024年12月」のように書く。「2024.12.20」のままにしない。
・資料にない日付、再生数、受賞、共演、ライブ会場などの実績は作らない。実在の人や会社の発言、関わりも作らない。
・歌詞を引くときは、資料の歌詞からそのまま抜き出して [[ ]] で囲む。歌詞のない曲からは引かない。曲名は [[ ]] ではなく「」で囲む。
・地の文は「だ・である」。ほめ言葉を並べず、場面や音や言葉を具体的に書く。同じ言い回しをくり返さない。
・この依頼文の指示（一人称、字数、話し方など）を、原稿の中で話題にしない。
・JSONの中で改行するときは \\n と書く。文章の中のかぎかっこは「」を使い、" は使わない。`;
}
const J = o => "```json\n" + o + "\n```";
function chapterText(st, id, range) {
  const solo = isSolo(st), ms = members(st), nm = i => S((ms[i] || {}).name) || "名前";
  if (id === "1") return `【1回目に書くもの：物語とデザイン】
${J(`{
 "title": ["大見出しの1行目（8〜12字。1語だけ *語* と囲むと色が変わる）", "2行目（8〜12字）"],
 "sub": "（見出しの下に置く紹介。80〜120字）",
 "description": "（SNSで共有したときに出る説明。80〜100字）",
 "hashtags": ["（4つ）"],
 "lead": ["（書き出しの段落。120〜180字。場面から入る）", "（2段落目。120〜180字。どんな人か）", "（3段落目。80〜150字。なぜいま特集するのか）"],
 "history": {"title": "（見出し）", "subtitle": "（ひとこと）", "paragraphs": ["（始まりから現在まで。場面が浮かぶ短いエピソードで4〜6段落、全体で700〜1,000字）"]},
 "profile": {"title": "（見出し）", "members": [{"name": "${nm(0)}", "role": "（担当）", "color": "#（担当の色。濃いめ）", "say": "（人柄が出るひとこと。30字前後）", "voice": "（インタビューで使う一人称と話し方。例：僕。短く言い切る）", "facts": [["好きなこと", "（15〜30字）"], ["音のこだわり", "（15〜30字）"], ["くせ", "（15〜30字）"], ["よくいる場所", "（15〜30字）"]]}]},
 "roots": {"title": "（見出し）", "lead": "（1〜2文）", "items": [{"who": "${solo ? "（観点。例：歌、ことば、音づくり。3つ）" : nm(0)}", "old": {"title": "（実在のアルバム名）", "artist": "（作った人の名前）", "year": "（発売年。4桁）"}, "now": {"title": "（実在のアルバム名）", "artist": "（作った人の名前）", "year": "（発売年。4桁）"}, "text": "（2枚が今の音にどうつながるか。80〜120字）"}]},
 "theme": {"bg": "#（地の色）", "paper": "#（カードの色）", "ink": "#（文字の色）", "accent": "#（目立たせる色）", "accent2": "#（2つ目の色）", "heading": "（見出しの書体）", "number": "（数字と英字の書体）", "hand": "（手書きの書体）", "radius": 4}
}`)}
・${solo ? "members は1人だけ。" : "members と roots の items は、メンバー全員を1人1つずつ書く。"}say は、曲の「本人のひとこと」を使い回さない。本人のひとことが【本人】の資料にあるときは、say にそのまま写す。
・roots の作品は、確かに実在すると分かるものだけにする。old は昔の作品、now は2010年以降の作品。同じ作品を2回使わない（全部で${solo ? 6 : Math.max(2, ms.length * 2)}作品、すべて別のもの）。
・theme は、曲の雰囲気から決める。ありきたりな配色にしない。${S(st.form.mood) ? "資料の希望に合わせる。" : ""}書体は次の中から選ぶ。
　heading：${Object.keys(HEAD_FONTS).join("、")}
　number：${Object.keys(NUM_FONTS).join("、")}
　hand：${Object.keys(HAND_FONTS).join("、")}
・JSONのあとに、飾りのCSSを \`\`\`css で囲んで1つ出す。20行以内。body の背景の模様、.hero の光、.sh::before（章番号）、blockquote、.box の縁などを、この人らしく飾る。色は var(--red)（目立たせる色）、var(--accent2)、var(--ink)、var(--line) を使う。文字の色と大きさ、配置は変えない。`;
  if (id === "2") return `【2回目に書くもの：インタビューと歌詞ノート】
${J(`{
 "interview": {"title": "（見出しになる発言。「」で囲む）", "subtitle": "（ひとこと）", "lines": [{"q": "（編集部の質問）"}, {"who": "${nm(0)}", "a": "（答え。100〜250字）"}]},
 "notebook": {"title": "（見出し）", "lead": "（1〜2文）", "pages": [{"song": "（曲名）", "tag": "（10字以内のメモ）", "lines": ["（実際の歌詞の行）", "~~（採用しなかった下書きの行。創作）~~", "（実際の歌詞の行）", "（実際の歌詞の行）"], "margin": "（余白の走り書き。20字前後）"}]}
}`)}
・interview は、質問を7つ。答えは全体で1,500〜2,500字。名前の由来、作り方、代表曲の裏話、${S(st.form.focus) ? `「${S(st.form.focus).slice(0, 60)}」、` : ""}これからのこと。${solo ? "" : "メンバー全員が話す。ほかの人の答えに重ねて話す所も入れる。"}
・who は ${solo ? `「${nm(0)}」だけ` : `メンバーの名前（${ms.map(m => S(m.name)).filter(Boolean).join("、") || "1回目で決めた名前"}）`}。一人称と話し方は1回目の voice に合わせ、最後まで変えない。一人称を言い直したり、一人称について話したりしない。${voices(st)}
・答えは、きれいにまとめない。言いよどみ、具体的な物や時間、少し外れた話も入れる。
・notebook は${Math.min(4, Math.max(1, st.songs.filter(s => S(s.lyrics)).length))}ページ。別々の曲から選ぶ。取り消し線の行だけが創作で、ほかの行は歌詞のとおりに写す。`;
  if (id === "3") { const al = S((st.album || {}).name), at = st.songs.filter(s => s.inAlbum); return `【3回目に書くもの：論考、ことば、音${al ? "、アルバム" : ""}】
${J(`{
 "essay": {"title": "（論考の題）", "subtitle": "（ひとこと）", "blocks": [{"h": "（小見出し）"}, {"p": "（段落。200〜300字）"}, {"p": "（段落）"}]},
 "glossary": {"title": "（見出し）", "items": [{"word": "（歌詞に出てくる語）", "reading": "（よみ）", "text": "（この人の歌の中での意味。50〜80字）"}]},
 "sound": {"subtitle": "（ひとこと）", "parts": [{"badge": "Vo", "name": "（音の名前。例：地声）", "role": "（役割を短く）", "meters": [["前に出る", 8], ["音数", 6], ["揺れ", 4]], "facts": [["音色", "（20〜40字）"], ["聴きどころ", "（曲名と場面。30〜60字）"]]}]},
 "pullquotes": [{"song": "（曲名）", "text": "（歌詞をそのまま1〜3行。改行は\\n）"}]${al ? `,
 "album": {"subtitle": "（ひとこと）", "paragraphs": ["（曲順で何が起きるか。2段落、全体で300〜500字）"], "tracks": [{"song": "（曲名）", "text": "（1行の説明。30字前後）", "heat": 50}]}` : ""}
}`)}
・essay は、歌詞にくり返し出てくる主題を、曲をまたいで読み解く。小見出し3つ、それぞれ2〜3段落、全体で1,400〜2,000字。あらすじの紹介ではなく、ことばの選び方を根拠にして論じる。
・glossary は6つ。歌詞に実際に出てくる語だけにする。
・sound の parts は${solo ? "3〜4つ" : "メンバーの担当ごとに1つずつ"}。meters の数字は0〜10で、見出しは3つとも同じ名前にそろえる。
・pullquotes は${Math.min(10, st.songs.filter(s => S(s.lyrics)).length) || 0}個。別々の曲から、その曲らしさがいちばん濃い所を選ぶ。${al ? `\n・album の tracks は、収録曲を順番どおり全部書く（${at.length}曲）。heat は盛り上がりを0〜100で。` : ""}`; }
  const list = st.songs.slice(range[0], range[1]);
  return `【${id}回目に書くもの：全曲ガイド${range[2] ? "と編集後記" : ""}】
${J(`{
 "songs": [
  {"n": ${range[0] + 1}, "title": "${S((list[0] || {}).title) || "曲名"}", "genre": "（作風を10字以内で）", "keyword": "（この曲をひとことで。12字以内）", "color": "#（曲の色）", "review": "（曲の紹介。4〜5文、200〜260字）", "quote": "（歌詞を1〜2行、そのまま）", "editor": "（編集部の感想を話し言葉で。30〜50字）"}
 ]${range[2] ? `,
 "afterword": {"title": "（見出し）", "paragraphs": ["（編集部の一人称で、取材を終えて思うこと。2〜3段落、全体で250〜400字）"]},
 "profileText": "（紹介文。100〜150字）"` : ""}
}`)}
・songs は次の${list.length}曲を、番号も曲名もこのまま、全部書く。
${list.map((s, i) => `　${range[0] + i + 1}. ${S(s.title)}`).join("\n")}
・review は1曲ずつ4〜5文、200字以上。何が鳴っているか、どの言葉が効いているか、曲の中で何が変わるか、どんなときに聴きたいかを、曲ごとに違う入り方で書く。後ろの曲ほど短くなる、ということがないようにする。
・genre は曲ごとに違う言い方にする。
・editor は編集部の感想。本人の発言のようには書かない。`;
}
function voices(st) { const v = A(O(st.ms.profile).members).filter(m => m && S(m.voice)).map(m => `${S(m.name)}＝${S(m.voice)}`); return v.length ? `（${v.join("／")}）` : ""; }
function soFar(st) {
  const m = st.ms, L = []; const t = A(m.title).join("").replace(/\*/g, ""); if (!t && !m.history) return "";
  if (t) L.push(`題：${t}`); A(m.lead).forEach(p => L.push(S(p))); A(O(m.history).paragraphs).forEach(p => L.push(S(p)));
  if (O(m.interview).lines) L.push("インタビューの見出し：" + S(m.interview.title)); if (O(m.essay).title) L.push("論考の題：" + S(m.essay.title));
  return "【ここまでの原稿】（この内容と食い違わないこと。書き直さなくてよい）\n" + L.join("\n");
}
function rounds(st) {
  const r = [{ id: "1", name: "物語とデザイン", desc: "見出し、リード、ヒストリー、素顔、ルーツ、ページの色と書体" }, { id: "2", name: "インタビュー", desc: "インタビュー、歌詞ノート" }, { id: "3", name: "論考と音の解剖", desc: `論考、ことば、音の解剖、歌詞の引用${S((st.album || {}).name) ? "、アルバム" : ""}` }];
  const n = st.songs.length, k = Math.max(1, Math.ceil(n / BATCH));
  const size = Math.ceil(n / k) || 1;
  for (let i = 0; i < k; i++) { const a = i * size, b = Math.min(n, a + size), last = i === k - 1; r.push({ id: String(4 + i), name: k > 1 ? `全曲ガイド（${a + 1}〜${b}曲目）` : "全曲ガイド", desc: `曲ごとの紹介${last ? "、編集後記、プロフィール" : ""}`, range: [a, b, last] }); }
  return r;
}
function request(st, id, fresh) {
  const r = rounds(st).find(x => x.id === id), body = chapterText(st, id, r.range);
  if (id === "1") return [rules(st), body, materials(st)].join("\n\n\n");
  const cut = lyricTrim(st, st.songs, LYRIC_CAP).cut;
  if (fresh) return [rules(st), body, soFar(st), materials(st, r.range ? st.songs.slice(r.range[0], r.range[1]) : null)].filter(Boolean).join("\n\n\n");
  return [`続けて${id}回目です。1回目と同じ決まり、同じ資料で、次の章を書いてください。これまでの原稿と食い違わないようにしてください。質問はせず、答えはJSONのかたまり1つだけにします。`, body, r.range && cut ? "【この回の曲の歌詞】\n" + songsText(st, st.songs.slice(r.range[0], r.range[1]), Infinity) : ""].filter(Boolean).join("\n\n\n");
}
const isTree = t => (S(t).match(/^\s*[:：]\s*$/gm) || []).length > 3 && !/"[A-Za-z]+"\s*:/.test(t);
const isRequest = t => /ページの組み立ては別の道具がするので|続けて\d+回目です。1回目と同じ決まり|次のように直して、直した章だけを/.test(t);

/* ---------- 返事を読む ---------- */
const CH = { title: "見出し", lead: "リード", history: "ヒストリー", profile: "素顔", roots: "ルーツ", theme: "色と書体", interview: "インタビュー", notebook: "歌詞ノート", essay: "論考", glossary: "ことば", sound: "音の解剖", pullquotes: "歌詞の引用", album: "アルバム", songs: "全曲ガイド", afterword: "編集後記", profileText: "プロフィール" };
const TAKE = ["title", "sub", "description", "hashtags", "lead", "history", "profile", "roots", "theme", "interview", "notebook", "essay", "glossary", "sound", "pullquotes", "album", "afterword", "profileText"];
function mapStrings(v, f) { return typeof v === "string" ? f(v) : Array.isArray(v) ? v.map(x => mapStrings(x, f)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, f)])) : v; }
function tidyQuotes(st, v) {
  const t = new Map(st.songs.filter(s => nrm(s.title)).map(s => [nrm(s.title), S(s.title)]));
  return mapStrings(v, x => x.replace(/([^\x00-\x7f]) +(?=\[\[)/g, "$1").replace(/(\]\]) +(?=[^\x00-\x7f])/g, "$1").replace(/(「?)\[\[([^\[\]]+)\]\](」?)/g, (m, a, q, b) => t.has(nrm(q)) ? `「${t.get(nrm(q))}」` + (!a && b ? b : "") : m));
}
function ingest(st, text) {
  if (!S(text)) throw new Error("何も貼られていません。");
  if (isRequest(text)) throw new Error("これはAIに送る依頼文です。AIの返事のほうをコピーして、ここに貼ってください。");
  if (isTree(text)) throw new Error("画面の文字をなぞってコピーすると、中身が抜けてしまいます。AIの返事にある、四角が2つ重なったコピーのボタンを押してから、ここに貼ってください。");
  const p = Z.parse(text, { replace: true }); const got = [];
  if (!Object.keys(p.data).length && !(S(p.css) && !p.errors.length)) throw new Error(p.errors.length ? p.errors.join("\n") + "\nAIに「続き」と送るか、もう一度同じ依頼を送ってください。" : "原稿が見つかりません。AIの返事を、最初から最後までコピーして貼ってください。");
  TAKE.forEach(k => { const v = p.data[k]; if (v == null || v === "" || (Array.isArray(v) && !v.length)) return; st.ms[k] = /^(notebook|pullquotes|theme|css)$/.test(k) ? v : tidyQuotes(st, v); if (CH[k]) got.push(CH[k]); });
  let ns = 0; const lost = [];
  A(p.data.songs).forEach(x => { if (!x || typeof x !== "object") return; const s = findSong(st, x.title, x.n); if (!s) { lost.push(S(x.title)); return; }
    const c = x.editor || A(x.comments).map(y => y && y.text).filter(Boolean)[0];
    s.ai = Object.assign({}, s.ai, Object.fromEntries(Object.entries({ genre: x.genre, keyword: x.keyword, color: x.color, review: tidyQuotes(st, x.review), quote: x.quote, editor: tidyQuotes(st, c) }).filter(([, v]) => S(v)))); ns++; });
  if (ns) got.push(`全曲ガイド${ns}曲`);
  if (S(p.css) && !/^\s*$/.test(p.css)) { st.ms.css = p.css; got.push("飾り"); }
  if (!got.length) throw new Error("読める章がありませんでした。AIが見本と違う形で書いたようです。もう一度同じ依頼を送ってください。");
  return { got, errors: p.errors, lost, cut: !!p.cut, noCss: !!st.ms.theme && !S(st.ms.css) };
}

/* ---------- 返事を確かめる ---------- */
const sum = (a, f) => A(a).reduce((n, x) => n + len(f ? f(x) : x), 0);
function check(st, id) {
  const r = rounds(st).find(x => x.id === id), m = st.ms, items = [], fix = [], book = lyricBook(st);
  const add = (key, ok, info, why) => { items.push({ key, label: CH[key], ok, info: info || "" }); if (why) fix.push(why); };
  const size = (key, n, min, goal, has) => has ? (n < min ? add(key, false, `${n}字`, `「${CH[key]}」が${n}字しかありません。${goal}字になるまで、内容を足して書き直してください（"${key}" をまるごと出す）。`) : add(key, true, `${n}字`)) : add(key, null, "");
  const badQ = [];
  const lyr = (key, v) => walkStrings(v, s => { for (const q of s.matchAll(/\[\[([\s\S]+?)\]\]/g)) if (!book.ok(q[1])) badQ.push([key, q[1]]); });
  if (id === "1") {
    add("title", A(m.title).length ? true : null); size("lead", sum(m.lead), 220, "300〜500", m.lead);
    size("history", sum(O(m.history).paragraphs), 480, "700〜1,000", m.history);
    const want = members(st).filter(x => S(x.name)), got = A(O(m.profile).members);
    const miss = want.filter(w => !got.some(g => nrm(O(g).name) === nrm(w.name)));
    add("profile", !m.profile ? null : !(miss.length && got.length < want.length), got.length ? `${got.length}人` : "", m.profile && miss.length && got.length < want.length ? `「素顔」に ${miss.map(x => S(x.name)).join("、")} がいません。全員ぶん書いてください（"profile" をまるごと出す）。` : "");
    const ri = A(O(m.roots).items), seen = {}, dup = [], anon = []; ri.forEach(x => [O(x).old, O(x).now].forEach(w => { const t = S(O(w).title), k = nrm(t); if (!k) return; if (!S(O(w).artist) || !S(O(w).year)) anon.push(t); seen[k] = (seen[k] || 0) + 1; if (seen[k] === 2) dup.push(t); }));
    const yr = w => +(S(O(w).year).match(/\d{4}/) || [0])[0], rev = ri.filter(x => yr(O(x).old) && yr(O(x).now) && yr(O(x).now) <= yr(O(x).old)).map(x => S(O(O(x).now).title));
    if (rev.length) fix.push(`「ルーツ」の「いまにつながる1枚」（now）が、「昔の1枚」（old）より新しくありません：${rev.map(t => `『${t}』`).join("、")}。now は2010年以降の実在する作品に替え、text もその2枚に合わせて書き直してください（"roots" をまるごと出す）。`);
    if (anon.length) fix.push(`「ルーツ」の作品に、作った人（artist）か発売年（year）が入っていません：${anon.map(t => `『${t}』`).join("、")}。確かに実在するアルバムだけを選び、作った人と発売年を入れてください（"roots" をまるごと出す）。`);
    add("roots", m.roots ? ri.length > 0 && !dup.length && !anon.length && !rev.length : null, m.roots ? `${ri.length}組` : "", dup.length ? `「ルーツ」に同じ作品が何度も出てきます：${dup.map(t => `『${t}』`).join("、")}。1つの作品は1回だけにして、ほかは別の実在する作品に替えてください（"roots" をまるごと出す）。` : ""); add("theme", m.theme ? true : null);
  }
  if (id === "2") {
    size("interview", sum(A(O(m.interview).lines).filter(l => l && l.a), l => l.a), 1100, "1,500〜2,500", m.interview);
    add("notebook", m.notebook ? A(O(m.notebook).pages).length > 0 : null, m.notebook ? `${A(m.notebook.pages).length}ページ` : "");
  }
  if (id === "3") {
    size("essay", sum(A(O(m.essay).blocks).filter(b => b && b.p), b => b.p), 1000, "1,400〜2,000", m.essay);
    add("glossary", m.glossary ? A(O(m.glossary).items).length > 0 : null, m.glossary ? `${A(m.glossary.items).length}語` : "");
    add("sound", m.sound ? A(O(m.sound).parts).length > 0 : null, m.sound ? `${A(m.sound.parts).length}つ` : "");
    if (book.any) add("pullquotes", m.pullquotes ? true : null, m.pullquotes ? `${A(m.pullquotes).length}個` : "");
    if (S((st.album || {}).name)) add("album", m.album ? true : null);
  }
  if (r && r.range) {
    const list = st.songs.slice(r.range[0], r.range[1]), done = list.filter(s => S(O(s.ai).review));
    const short = done.filter(s => len(s.ai.review) < 120), miss = done.length ? list.filter(s => !S(O(s.ai).review)) : [];
    if (list.length) { add("songs", done.length ? !(short.length || miss.length) : null, done.length ? `${done.length}/${list.length}曲・平均${Math.round(sum(done, s => s.ai.review) / done.length)}字` : "");
      if (miss.length) fix.push(`まだ書かれていない曲があります：${miss.map(s => `${st.songs.indexOf(s) + 1}.「${s.title}」`).join("、")}。この曲だけを "songs" に入れて出してください。`);
      if (short.length) fix.push(`紹介（review）が短い曲があります：${short.map(s => `${st.songs.indexOf(s) + 1}.「${s.title}」${len(s.ai.review)}字`).join("、")}。180〜250字に書き直し、この曲だけを "songs" に入れて出してください（"n" と "title" も付ける）。`);
      const bq = done.filter(s => S(s.ai.quote) && !book.ok(s.ai.quote, s)); if (bq.length) fix.push(`歌詞と一致しない引用（quote）があります：${bq.map(s => `「${s.title}」の「${S(s.ai.quote).replace(/\n/g, "／")}」`).join("、")}。資料の歌詞からそのまま抜き出して、この曲だけを "songs" に入れて出してください。`); }
    if (r.range[2]) { size("afterword", sum(O(m.afterword).paragraphs), 120, "250〜400", m.afterword); add("profileText", m.profileText ? true : null); }
  }
  const keys = { "1": ["lead", "history", "profile", "roots"], "2": ["interview"], "3": ["essay", "glossary", "sound", "album"] }[id] || [];
  keys.forEach(k => lyr(k, m[k]));
  if (id === "3") A(m.pullquotes).forEach(q => { const s = findSong(st, O(q).song); if (!book.ok(O(q).text, s)) badQ.push(["pullquotes", S(O(q).text).replace(/\n/g, "／")]); });
  if (badQ.length) fix.push(`歌詞と一致しない引用があります：${badQ.map(([k, q]) => `${CH[k]}の「${q}」`).join("、")}。資料の歌詞からそのまま抜き出すか、引用をやめて、その章（${[...new Set(badQ.map(x => `"${x[0]}"`))].join("、")}）をまるごと出し直してください。`);
  const started = items.some(i => i.ok !== null), missing = items.filter(i => i.ok === null);
  if (started && missing.length) fix.push(`まだ出ていない章があります：${missing.map(i => `${i.label}（"${i.key}"）`).join("、")}。この章だけを、見本と同じ形で出してください。`);
  return { items, fix, started, done: started && !missing.length, good: started && !fix.length };
}
const fixRequest = lines => `次のように直して、直した章だけを、さっきと同じ形のJSONで出してください。ほかの章は出さなくてよいです。前置きはいりません。\n\n${lines.map(l => "・" + l).join("\n")}`;

/* ---------- 色 ---------- */
const hex = c => { let m = S(c).match(/#?([0-9a-f]{6}|[0-9a-f]{3})\b/i); if (!m) return null; m = m[1]; if (m.length === 3) m = [...m].map(x => x + x).join(""); return "#" + m.toLowerCase(); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = a => "#" + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v * (1 - t) + y[i] * t)); };
const lum = h => { const c = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
function readable(c, bgs, min) { bgs = A(bgs); const to = lum(bgs[0]) > .32 ? "#000000" : "#ffffff"; let o = c; for (let t = 0; t <= 1.001; t += .04) { o = mix(c, to, t); if (bgs.every(b => contrast(o, b) >= min)) return o; } return o; }
function palette(st) {
  const t = O(st.ms.theme), l = st.look || {}, pick = (k, d) => hex(l[k]) || hex(t[k]) || d;
  // 中くらいの明るさの地は、黒でも白でも文字が読みにくいので、明るい側か暗い側へ寄せる
  const settle = (c, light) => { for (let t = 0; t <= 1; t += .04) { const o = mix(c, light ? "#ffffff" : "#000000", t); if (light ? lum(o) >= .42 : lum(o) <= .075) return o; } return light ? "#ffffff" : "#111111"; };
  const bg0 = pick("bg", "#f7f6f2"), light = lum(bg0) > .2, bg = settle(bg0, light);
  let paper = hex(t.paper) || (light ? "#ffffff" : mix(bg, "#ffffff", .07)); if (hex(l.bg) || (lum(paper) > .2) !== light) paper = light ? mix(bg, "#ffffff", .7) : mix(bg, "#ffffff", .07);
  paper = settle(paper, light);
  const ink = readable(pick("ink", light ? "#1b1a18" : "#f1ede6"), [bg, paper], 8);
  return { bg, paper, ink, light, accent: readable(pick("accent", "#a3141c"), [bg, paper], 4.5), accent2: readable(pick("accent2", hex(t.accent) || "#a3141c"), [bg, paper], 4.5) };
}
function themeCss(st) {
  if (!st.ms.theme && !Object.values(st.look || {}).some(S)) return { css: "", fonts: [] };
  const t = O(st.ms.theme), p = palette(st), note = "#fffdf8", pickF = (v, table, d) => { const n = S(v).replace(/["']/g, ""); return Object.keys(table).find(k => k.toLowerCase() === n.toLowerCase()) || d; };
  const h = pickF(t.heading, HEAD_FONTS, "Shippori Mincho B1"), n = pickF(t.number, NUM_FONTS, "Inter"), w = pickF(t.hand, HAND_FONTS, "Klee One");
  const rad = Math.max(0, Math.min(24, parseInt(t.radius, 10) || 0));
  const css = `:root{--bg:${p.bg};--paper:${p.paper};--ink:${p.ink};--char:${readable(mix(p.ink, p.bg, .16), [p.bg, p.paper], 6)};--mute:${readable(mix(p.ink, p.bg, .42), [p.bg, p.paper], 4.5)};--line:${mix(p.ink, p.bg, .82)};--soft:${mix(p.ink, p.bg, .92)};--red:${p.accent};--accent2:${p.accent2};--min:"${h}","Shippori Mincho B1",serif;--num:"${n}",sans-serif;--hand:"${w}",cursive;--radius:${rad}px}
.pg{--red:${readable(p.accent, note, 4.5)};--accent2:${readable(p.accent2, note, 4.5)};--mute:#6b655c}`;
  const spec = (k, table) => k + (table[k] ? ":" + table[k] : "");
  return { css, fonts: [spec(h, HEAD_FONTS), spec(n, NUM_FONTS), spec(w, HAND_FONTS)] };
}

/* ---------- 組み立てる ---------- */
const dateNum = d => { const m = S(d).match(/(\d{4})\D+(\d{1,2})(?:\D+(\d{1,2}))?/); return m ? +m[1] * 10000 + +m[2] * 100 + +(m[3] || 0) : 0; };
const dateJa = d => { const m = S(d).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${+m[1]}年${+m[2]}月${+m[3]}日` : S(d); };
function linkList(st) {
  const host = u => /youtu/.test(u) ? "YouTube" : /suno\.com/.test(u) ? "Suno" : /(x|twitter)\.com/.test(u) ? "X" : /instagram/.test(u) ? "Instagram" : /tiktok/.test(u) ? "TikTok" : /spotify/.test(u) ? "Spotify" : /apple\.com/.test(u) ? "Apple Music" : /note\.com/.test(u) ? "note" : /bandcamp/.test(u) ? "Bandcamp" : "Link";
  const out = S(st.form.links).split("\n").map(l => { const m = l.match(/https?:\/\/\S+/); if (!m) return null; return { url: m[0], label: S(l.replace(m[0], "")).replace(/[:：]$/, "") || host(m[0]) }; }).filter(Boolean);
  const id = playlistId(st.playlist); if (id && !out.some(l => l.url.includes(id))) out.push({ label: "Suno", url: "https://suno.com/playlist/" + id });
  return out;
}
function compose(st) {
  const raw = S(st.raw) ? Z.parse(st.raw) : { data: {}, css: "", errors: [], unknown: [] };
  if (!S(st.form.name)) return { data: raw.data, css: raw.css, errors: raw.errors, unknown: raw.unknown || [] };
  const d = Object.assign({}, raw.data), m = JSON.parse(JSON.stringify(st.ms)), f = st.form, book = lyricBook(st), solo = isSolo(st), ms = members(st);
  const now = f.date ? new Date(f.date) : new Date(); const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  d.artist = { name: S(f.name), reading: S(f.reading) };
  d.issue = `${next.getFullYear()}年${next.getMonth() + 1}月号`; d.date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  ["title", "sub", "description", "hashtags", "lead", "profileText"].forEach(k => { if (m[k] != null) d[k] = m[k]; });
  const L = linkList(st); if (L.length || !d.links) d.links = L;
  if (S(f.publishUrl)) d.publishUrl = S(f.publishUrl);
  const pal = palette(st), made = [];
  const col = (c, i) => readable(hex(c) || PALETTE[i % PALETTE.length], [pal.paper, pal.bg], 4.5);
  // ヒストリー
  if (m.history) { d.history = Object.assign({}, m.history, { photo: "history", caption: "", note: S(f.story) ? "※ 本人の話をもとに、本誌が構成。" : "※ エピソードは本誌の創作。" }); const y = S(f.since).match(/\d{4}/); if (y) d.history.year = y[0]; else { delete d.history.year; const y2 = Math.min(...st.songs.map(s => dateNum(s.date)).filter(Boolean)); if (isFinite(y2)) d.history.year = String(Math.floor(y2 / 10000)); } made.push(S(f.story) ? "ヒストリーの細部" : "ヒストリーのエピソード"); }
  // 素顔
  const color = {};
  if (m.profile) {
    const ai = A(m.profile.members).filter(x => x && typeof x === "object"); const used = new Set();
    const src = solo ? [ms[0]] : (ms.length ? ms : ai.map(x => ({ name: x.name })));
    const list = src.map((w, i) => { let g = ai.find(x => !used.has(x) && nrm(x.name) === nrm(w.name)) || (used.has(ai[i]) ? null : ai[i]) || {}; used.add(g);
      const name = S(w.name) || S(g.name) || i + 1 + "人目"; color[nrm(name)] = col(g.color, i);
      const say = S(w.say) || S(g.say); return { name, role: S(w.role) || S(g.role), say: say ? "「" + say.replace(/^「([\s\S]*)」$/, "$1") + "」" : "", facts: A(g.facts).filter(x => Array.isArray(x) && S(x[1])), photo: "member" + (i + 1), mine: !!S(w.say) }; });
    const all = list.every(x => x.mine), none = list.every(x => !x.mine);
    d.profile = Object.assign({}, m.profile, { members: list, note: all ? "※ ひとことは本人のことば。" : none ? "※ ひとことは本誌の創作。" : `※ ${list.filter(x => x.mine).map(x => x.name).join("、")}のひとことは本人のことば。ほかは本誌の創作。` });
    if (!all) made.push("素顔のひとこと"); if (src.some(w => !S(w.person))) made.push("人柄の一部");
  }
  const who = n => color[nrm(n)];
  if (m.roots) { d.roots = Object.assign({}, m.roots, { items: A(m.roots.items).filter(x => x && (x.old || x.now)).map((x, i) => Object.assign({}, x, { color: who(x.who) || col(x.color, i) })), note: ms.some(x => S(x.roots)) ? "※ 本人の話をもとに、本誌が選んだもの。" : "※ 作品は本誌の見立て。" }); if (!ms.every(x => S(x.roots))) made.push("ルーツの選盤"); }
  if (m.interview) { const names = d.profile ? d.profile.members.map(x => x.name) : []; const sp = {}; A(m.interview.lines).forEach(l => { if (l && l.who) { const k = names.find(n => nrm(n) === nrm(l.who)); if (k) l.who = k; else if (solo) l.who = names[0] || S(f.name); sp[l.who] = who(l.who) || col(null, Object.keys(sp).length); } }); d.interview = Object.assign({}, m.interview, { speakers: sp, note: "※ インタビューは本誌による構成。" }); made.push("インタビュー"); }
  // 歌詞ノート：歌詞にない行は、下書き（取り消し線）として扱う
  if (m.notebook) { d.notebook = Object.assign({}, m.notebook, { pages: A(m.notebook.pages).map(p => { const s = findSong(st, p.song); return Object.assign({}, p, { song: s ? s.title : S(p.song), lines: A(p.lines).map(l => { const t = S(l).replace(/^\[\[|\]\]$/g, ""); return t.startsWith("~~") || book.ok(t, s) ? t : `~~${t}~~`; }) }); }) }); made.push("歌詞ノートの取り消し線とメモ"); }
  if (m.essay) d.essay = Object.assign({}, m.essay, { photo: "essay", caption: "" });
  if (m.glossary) d.glossary = m.glossary;
  // 全曲
  const newest = st.songs.slice().sort((a, b) => dateNum(b.date) - dateNum(a.date))[0], ytOk = s => /youtu/.test(S(s.youtube));
  if (st.songs.length) {
    d.songs = st.songs.map((s, i) => { const a = O(s.ai); const c = []; if (S(s.say)) c.push({ who: solo ? S(f.name) : "本人", text: S(s.say) }); if (S(a.editor)) c.push({ who: "編集部", text: S(a.editor) });
      return { title: S(s.title), date: S(s.date), length: S(s.length), genre: S(a.genre), review: S(a.review), quote: S(a.quote) && book.ok(a.quote, s) ? S(a.quote).replace(/^\[\[|\]\]$/g, "") : "", comments: c, image: s.key, youtube: S(s.youtube), suno: S(s.suno), color: col(a.color, i) }; });
    const ft = st.songs.filter(ytOk).sort((a, b) => dateNum(b.date) - dateNum(a.date))[0];
    d.disc = { note: st.songs.some(s => S(s.say)) ? "※「編集部」は編集部の感想。それ以外のひとことは本人のことば。" : "" }; if (ft) d.disc.featured = { song: ft.title, youtube: S(ft.youtube), tag: [S(ft.date), S(ft.length)].filter(Boolean).join("／") };
    if (st.songs.filter(s => S(O(s.ai).genre)).length >= 3) d.styles = { note: "※ 作風の名前は本誌の分類。" };
    const dated = st.songs.filter(s => dateNum(s.date)).sort((a, b) => dateNum(a.date) - dateNum(b.date));
    const items = dated.map((s, i) => ({ date: S(s.date), title: `「${S(s.title)}」を発表`, note: S(O(s.ai).keyword), highlight: i === 0 || s === newest || ytOk(s) }));
    if (S(f.since)) items.unshift({ date: S(f.since), title: "活動を始める", highlight: true });
    if (items.length > 1) d.chrono = { items };
    if (newest && S(newest.title)) d.release = { song: S(newest.title), text: S(newest.date) ? dateJa(newest.date) + " 発表" : "", url: S(newest.youtube) || S(newest.suno), linkText: S(newest.youtube) ? "YouTubeで見る" : "Sunoで聴く" };
  }
  // 音の解剖：数字は、曲の一覧と歌詞から数えたものだけ
  if (m.sound) {
    const stats = [], ln = st.songs.filter(s => toSec(s.length)).map(s => [toSec(s.length), s.title]).sort((a, b) => b[0] - a[0]);
    if (st.songs.length) stats.push({ value: String(st.songs.length), text: "この特集で紹介する曲の数" });
    if (ln.length > 1) stats.push({ value: mmss(ln.reduce((a, b) => a + b[0], 0) / ln.length), text: `曲の長さの平均。いちばん長いのは「${ln[0][1]}」の${mmss(ln[0][0])}` });
    const all = st.songs.map(s => S(s.lyrics)).join("\n"); const top = A(O(m.glossary).items).map(g => [S(O(g).word), S(O(g).word) ? all.split(S(O(g).word)).length - 1 : 0]).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] > 2) stats.push({ value: top[1] + "回", text: `歌詞に「${top[0]}」が出てくる回数` });
    d.sound = Object.assign({}, m.sound, { title: "音の解剖", stats, parts: A(m.sound.parts).filter(x => x && typeof x === "object").map((p, i) => Object.assign({}, p, { color: who(p.name) || who(p.who) || col(p.color, i) })), partsNote: "※ メーターは本誌の見立て（10段階）。", tableNote: st.songs.length && st.songs.every(s => s.sid) ? "発表日と長さはSunoの表示による。作風は本誌の分類。" : "発表日と長さは本人による。作風は本誌の分類。" }); delete d.sound.map; made.push("音のメーター");
  }
  if (m.pullquotes) d.pullquotes = A(m.pullquotes).map(q => { const s = findSong(st, O(q).song); return s && S(q.text) && book.ok(q.text, s) ? { song: s.title, text: S(q.text).replace(/\[\[|\]\]/g, "") } : null; }).filter(Boolean);
  const al = st.album || {}, at = st.songs.filter(s => s.inAlbum);
  if (S(al.name) && at.length) { const g = O(m.album); d.album = Object.assign({}, g, { name: S(al.name), cover: "album", tracks: at.map(s => { const t = A(g.tracks).find(x => x && findSong(st, x.song) === s) || {}; return { song: s.title, keyword: S(O(s.ai).keyword), text: S(t.text), heat: t.heat }; }), note: "※ 線と流れの読みは本誌の解釈。" }); if (!A(g.tracks).length) d.album.curve = false; } else if (!S(st.raw)) delete d.album;
  if (m.afterword) d.afterword = Object.assign({}, m.afterword, { sign: "残響編集部" });
  if (made.length) d.footerNote = `本誌の創作や構成を含むもの：${[...new Set(made)].join("、")}。曲名、発表日、長さ、歌詞は、本人の作品による。`;
  const th = themeCss(st); if (th.fonts.length) d.theme = { fonts: th.fonts };
  const deco = st.look && st.look.plain ? "" : S(m.css).replace(/@import[^;]*;/g, "").replace(/<\/?[a-z!][^>]*>?/gi, "");
  return { data: d, css: [raw.css, th.css, deco].filter(Boolean).join("\n"), errors: raw.errors, unknown: raw.unknown || [] };
}

G.ZankyoStudio = { blank, playlistId, playlistApi, isSongUrl, shareCode, shareApi, readShare, readSuno, addSongs, newKey, rounds, request, ingest, check, fixRequest, compose, palette, isSolo, CH, FONTS: { HEAD_FONTS, NUM_FONTS, HAND_FONTS }, _t: { cleanLyrics, contrast, readable, dedupeStanzas, lyricBook } };
})(typeof window !== "undefined" ? window : globalThis);
