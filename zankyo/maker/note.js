/* 残響メーカー note: 組み立てた特集ページを、noteに貼れる文章（見出し・太字・引用・箇条書き・リンクだけ）に変える。画像の場所には【画像1：…】の印を置く */
(function (G) {
"use strict";
const esc = G.Zankyo.esc, tx = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "";
const web = u => /^https?:\/\//.test(u || "");

// 文の中の飾り：太字、取り消し線、リンク、改行だけを残す
function inl(node, bare) {
  let o = "";
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { o += esc(n.nodeValue); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.tagName, i = inl(n, bare || /^(STRONG|B|EM)$/.test(t));
    if (t === "BR") o += "<br>";
    else if (n.classList.contains("lyr")) o += /[「『]$/.test(o) ? i : `「${i}」`;
    else if (/^(STRONG|B|EM)$/.test(t)) o += bare || !i ? i : `<strong>${i}</strong>`;
    else if (t === "S") o += `<s>${i}</s>`;
    else if (t === "A" && web(n.getAttribute("href"))) o += `<a href="${esc(n.getAttribute("href"))}">${i}</a>`;
    else o += i;
  }
  return o;
}

function make(html, labels) {
  const doc = new DOMParser().parseFromString(html, "text/html"), out = [], imgs = [], $ = (s, r) => (r || doc).querySelector(s), $$ = (s, r) => [...(r || doc).querySelectorAll(s)];
  const add = (t, h) => { if (h && h.trim()) out.push([t, h.trim()]); };
  const p = h => add("p", h), h2 = h => add("h2", h), h3 = h => add("h3", h), q = h => add("blockquote", h), ul = l => { l = l.filter(Boolean); if (l.length) out.push(["ul", l]); };
  const P = e => e && p(inl(e)), small = e => { const s = $("small", e), v = tx(s); if (!e) return ["", ""]; const c = e.cloneNode(true); $$("small", c).forEach(x => x.remove()); return [tx(c), v]; };
  const named = e => { const [a, b] = small(e); return esc(a + (b ? `（${b}）` : "")); };
  const facts = dl => !dl ? [] : $$("dt", dl).map(d => `<strong>${esc(tx(d))}</strong>：${inl(d.nextElementSibling, true)}`);
  const guide = new Set($$("#dg img[data-zk]").map(i => i.dataset.zk));
  const pic = i => { if (!i) return; const key = i.dataset.zk; if (!key || imgs.some(x => x.key === key)) return; const n = imgs.length + 1, label = (labels || {})[key] || i.getAttribute("alt") || "画像"; imgs.push({ n, key, label }); p(esc(`【画像${n}：${label}】`)); };
  const fig = f => { if (!f) return; pic($("img[data-zk]", f)); if ($("img[data-zk]", f)) P($("figcaption", f)); };
  const quote = b => { const c = b.cloneNode(true), ci = $("cite", c), s = tx(ci); if (ci) ci.remove(); q(inl(c) + (s ? `<br>${esc(s)}` : "")); };
  const qnotes = s => $$(".qnote", s).forEach(P);

  // 章ごとの変え方。ここにない章は、見出しと段落だけを拾う
  const how = {
    history(s) { fig($(".fig", s)); $$(".cols>p", s).forEach(P); },
    members(s) { $$("article", s).forEach(a => { pic($("img[data-zk]", a) || $(".solo img[data-zk]", s)); h3(named($("h3", a))); P($(".say", a)); ul(facts($("dl", a))); }); $$(".solo figcaption", s).forEach(P); },
    roots(s) { P($(".rlead", s)); $$(".roots>article", s).forEach(a => { pic($(".who img", a)); h3(named($(".who b", a))); ul($$(".rec1", a).map(r => `<strong>${esc(tx($("span", r)))}</strong>：『${esc(tx($("h3", r)))}』${esc(tx($("p", r)))}`)); P($(".link", a)); }); },
    talk(s) { $$(".iv>p", s).forEach(l => { if (l.classList.contains("iq")) return p(`<strong>${inl(l, true)}</strong>`); const c = l.cloneNode(true), w = $(".who", c), n = tx(w); if (w) w.remove(); p(`<strong>${esc(n)}</strong>：${inl(c)}`); }); },
    note(s) { P($(".rlead", s)); $$(".pg", s).forEach(a => { h3(named($("h3", a))); q($$("li", a).map(l => inl(l)).join("<br>")); const m = tx($(".mg", a)); if (m) p(`<strong>余白のメモ</strong>：${esc(m)}`); P($(".cap", a)); }); },
    hop(s) { out.push(["ol", $$(".hops li", s).map(l => `<strong>${esc(tx($("b", l)))}</strong>：${esc(tx($("i", l)))}`)]); },
    essay1(s) { fig($(".fig", s)); $$(".cols>*", s).forEach(e => e.tagName === "H3" ? h3(esc(tx(e))) : P(e)); },
    album(s) { const c = $(".albj img[data-zk]", s); if (c && !guide.has(c.dataset.zk)) pic(c); P($(".albj figcaption", s)); $$(".trk li", s).forEach((l, i) => { const k = tx($(".k", l)), d = tx($("time", l)), t = $("p", l); p(`<strong>${i + 1}．${esc(tx($("h3", l)))}</strong>${k ? `（${esc(k)}）` : ""}${d ? `　${esc(d)}` : ""}${t ? `<br>${inl(t)}` : ""}`); }); $$(".qtext>p:not(.qnote)", s).forEach(P); },
    words(s) { $$(".gl>div", s).forEach(d => { const [w, r] = small($("dt", d)); p(`<strong>${esc(w)}</strong>${r ? `（${esc(r)}）` : ""}<br>${inl($("dd", d))}`); }); },
    sound(s) {
      ul($$(".big>div", s).map(d => `<strong>${esc(tx($("strong", d)))}</strong>　${inl($("span", d), true)}`));
      const notes = $$(".qnote", s), own = notes.filter(n => !n.closest(".amap,.rec"));
      $$(".an", s).forEach(a => { h3(esc(tx($("h3", a)))); P($("header span", a)); ul($$(".mt p", a).map(m => { const v = ($("span", m).getAttribute("style") || "").match(/--v:\s*([\d.]+)/); return v ? `<strong>${esc(tx($("i", m)))}</strong>：${v[1]}／10` : ""; }).concat(facts($("dl", a)))); });
      own.forEach(P);
      const m = $(".amap", s);
      if (m) {
        const at = e => (e.getAttribute("style") || "").match(/left:([\d.]+)%/)[1], names = {}; $$(".ah span", m).forEach(x => { names[at(x)] = tx(x); });
        h3(esc(tx($("figcaption b", m)))); ul($$(".ln", m).map(l => { const g = c => [...new Set($$("i." + c, l).map(i => names[at(i)]).filter(Boolean))].join("、"), a = g("l2"), b = g("l1"); return a || b ? `<strong>${esc(tx($("b", l)))}</strong>：${esc([a && "前に出る＝" + a, b && "控えめ＝" + b].filter(Boolean).join("／"))}` : ""; })); $$(".qnote", m).forEach(P);
      }
      const r = $(".rec", s);
      if (r) { h3("曲の一覧"); const th = $$("th", r).map(tx); ul($$("tbody tr", r).map(t => { const c = $$("td", t).map(tx); return `<strong>${esc(c[0])}</strong>：${esc(c.slice(1).map((v, i) => v && v !== "―" ? (th[i + 1] === "MV" ? "MVあり" : v) : "").filter(Boolean).join("／"))}`; })); $$(".qnote", r).forEach(P); }
    },
    disc(s) {
      const mv = $(".mv", s); if (mv) { h3(esc(`Music Video「${tx($("h3", mv))}」`)); const u = $(".mvp", mv).getAttribute("href"); p(`<a href="${esc(u)}">${esc(u)}</a>`); }
      $$(".d", s).forEach(a => { h3(esc(tx($("h3", a)))); pic($("img[data-zk]", a)); [...a.children].forEach(e => { if (/^(IMG|H3)$/.test(e.tagName)) return; if (e.tagName === "Q") return q(esc(e.textContent.trim()).replace(/\s*\n\s*/g, "<br>")); if (e.classList.contains("cm")) { const c = e.cloneNode(true), w = $("b", c), n = tx(w); if (w) w.remove(); return p(`<strong>${esc(n)}</strong>：${inl(c)}`); } if (e.classList.contains("lis")) return p($$("a", e).map(x => inl({ childNodes: [x] })).join("　")); P(e); }); });
    },
    chrono(s) { let l = []; $$(".chr>li", s).forEach(e => { if (e.classList.contains("bk")) { ul(l); l = []; return p(`<strong>${esc(tx(e))}</strong>`); } const n = $("div>span", e); l.push(`<strong>${esc(tx($("time", e)))}</strong>　${esc(tx($("div>b", e)))}${n ? `：${inl(n, true)}` : ""}`); }); ul(l); }
  };
  const self = new Set(["sound"]); // 注記の場所を自分で決める章

  // 冒頭
  const hero = $(".hero"); fig($("figure", hero)); P($(".sub", hero)); const by = $(".by", hero); if (by) p([tx($("time", by)), "取材・文＝残響編集部"].filter(Boolean).map(esc).join("　"));
  // 本文
  for (const e of $("main").children) {
    if (e.classList.contains("lead")) { $$("p", e).forEach(P); continue; }
    if (e.tagName === "BLOCKQUOTE") { quote(e); continue; }
    if (e.tagName !== "SECTION") continue;
    const k = tx($(".sh>p", e)), [t, sub] = small($(".sh h2", e)); h2(esc(!k || t.includes(k) ? t : `${k}｜${t}`)); if (sub) p(esc(sub));
    if (how[e.id]) how[e.id](e); else $$("h3,p:not(.qnote):not(.sh>p)", e).forEach(x => x.tagName === "H3" ? h3(esc(tx(x))) : P(x));
    if (!self.has(e.id)) qnotes(e);
  }
  $$("body>blockquote").forEach(quote);
  const af = $("#after"); if (af) { h2(esc(tx($(".sh h2", af)))); $$(".body>p", af).forEach(P); }
  // 終わり
  $$(".endbox .box:not(.ad)").forEach(b => { h2(esc(tx($("h3", b)))); $$("p", b).forEach(x => x.classList.contains("bn") ? p(`<strong>${inl(x, true)}</strong>`) : x.classList.contains("lk") ? p($$("a", x).map(a => inl({ childNodes: [a] })).join("　／　")) : P(x)); });
  out.push(["hr", ""]);
  $$("footer p:not([style])").forEach(x => p(inl(x).replace(/^このページは/, "この記事は")));

  const htm = out.map(([t, h]) => t === "hr" ? "<hr>" : Array.isArray(h) ? `<${t}>${h.map(x => `<li>${x}</li>`).join("")}</${t}>` : `<${t}>${h}</${t}>`).join("\n");
  const plain = h => { const d = doc.createElement("div"); d.innerHTML = h.replace(/<br>/g, "\n"); return d.textContent; };
  const text = out.map(([t, h]) => t === "hr" ? "――――" : Array.isArray(h) ? h.map((x, i) => (t === "ol" ? i + 1 + ". " : "・") + plain(x)).join("\n") : (t === "h2" ? "■ " : t === "h3" ? "● " : "") + plain(h)).join("\n\n");
  return { title: tx($("title")), html: htm, text, imgs, tags: $$(".share .tags a").map(tx) };
}

/* ---------- 画像をまとめる（圧縮しないZIP） ---------- */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // [{name, bytes}]
  const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate(), parts = [], dir = []; let at = 0;
  const rec = (sig, f, name, extra) => { const v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0; const w2 = x => { v.setUint16(o, x, true); o += 2; }, w4 = x => { v.setUint32(o, x, true); o += 4; }; w4(sig); if (extra) w2(20); w2(20); w2(0x0800); w2(0); w2(time); w2(date); w4(crc(f.bytes)); w4(f.bytes.length); w4(f.bytes.length); w2(name.length); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(extra.at); } return new Uint8Array(v.buffer); };
  for (const f of files) { const name = new TextEncoder().encode(f.name); dir.push(rec(0x02014b50, f, name, { at }), name); const h = rec(0x04034b50, f, name); parts.push(h, name, f.bytes); at += h.length + name.length + f.bytes.length; }
  const size = dir.reduce((n, x) => n + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: "application/zip" });
}

G.ZankyoNote = { make, zip };
})(window);
