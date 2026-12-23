/* 残響メーカー card: SNSの投稿に付ける画像（1200×630の比率）を描く。
   色と書体は、組み立てたページを見えない枠で一度開いて、見出しから読み取る（飾りのCSSや前の版の原稿でも同じ見た目になる） */
(function (G) {
"use strict";
const W = 1200, H = 630, PX = 600, PAD = 52;   // PX = 写真の幅
const S = v => String(v == null ? "" : v).trim();
const wait = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);

/* 折り返してよい所で分ける。助詞などの短いひらがなと、行の頭に来てはいけない記号は前の語に付ける */
function words(t) {
  const seg = typeof Intl !== "undefined" && Intl.Segmenter ? [...new Intl.Segmenter("ja", { granularity: "word" }).segment(t)].map(x => x.segment) : t.match(/[\x21-\x7e]+|[ァ-ヶー]+|[^\x21-\x7eァ-ヶー]/g) || [];
  const out = []; let open = "";
  for (const s of seg) {
    if (/^[「『（(［【〈《“]+$/.test(s)) { open += s; continue; }
    const p = out[out.length - 1];
    if (!open && p && !/\s$/.test(p) && (/^[ぁ-ん]{1,3}$/.test(s) || /^[\s、。，．・：；！？!?,.:;…―ー〜~」』）)］】〉》”々]+$/.test(s))) out[out.length - 1] += s; else { out.push(open + s); open = ""; }
  }
  if (open) out.push(open); return out;
}
/* 幅 w に収まるように行に分ける。行は [先頭の文字の位置, 終わりの位置] */
function rows(g, t, w) {
  const out = []; let from = 0, at = 0; const wide = (a, b) => g.measureText(t.slice(a, b).trimEnd()).width;
  for (const x of words(t)) {
    const end = at + x.length;
    if (at > from && wide(from, end) > w) { out.push([from, at]); from = at; }
    if (wide(from, end) > w) for (const c of x) { if (at > from && wide(from, at + c.length) > w) { out.push([from, at]); from = at; } at += c.length; }
    at = end;
  }
  if (from < t.length) out.push([from, t.length]); return out;
}
/* 同じ行数のまま、行の長さをそろえる */
function balance(g, t, w) { const n = rows(g, t, w).length; if (n < 2) return rows(g, t, w); let lo = w / 2, hi = w; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (rows(g, t, m).length <= n) hi = m; else lo = m; } return rows(g, t, hi); }
/* 見出しの大きさを決める。元の改行のまま大きく置けるならそのまま、無理なら折り返す */
function fit(g, font, lines, w, h, max, lead) {
  const texts = lines.map(l => l.text);
  for (let z = max; z >= 46; z -= 2) { g.font = font(z); if (texts.length * z * lead <= h && texts.every(t => g.measureText(t).width <= w)) return { z, rows: lines.map(l => ({ l, a: 0, b: l.text.length })) }; }
  for (let z = Math.min(max, 62); ; z -= 2) { g.font = font(z); const r = lines.flatMap(l => balance(g, l.text, w).map(([a, b]) => ({ l, a, b }))); if (r.length * z * lead <= h || z <= 20) return { z, rows: r }; }
}

/* o = {html, photo（ImageBitmapかnull）, logo（画像のURL）, name, issue, readable, scale, quality} → JPEGのBlob */
async function draw(o) {
  const f = document.createElement("iframe"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.style.cssText = "position:fixed;left:-3000px;top:0;width:1200px;height:700px;border:0;visibility:hidden";
  document.body.append(f);
  try {
    const on = new Promise(ok => { f.onload = ok; }); f.srcdoc = o.html; await wait(on, 9000);
    const doc = f.contentDocument, win = f.contentWindow, h1 = doc.querySelector(".hero h1"); if (!h1) throw new Error("見出しが見つかりませんでした。");
    const css = e => win.getComputedStyle(e), c = doc.createElement("canvas"), k = o.scale || 1; c.width = W * k; c.height = H * k;
    const g = c.getContext("2d"); g.scale(k, k); g.imageSmoothingQuality = "high"; g.textBaseline = "alphabetic";
    // 色は #rrggbb にそろえる
    const hex = v => { const q = doc.createElement("canvas"); q.width = q.height = 1; const x = q.getContext("2d"); x.fillStyle = v; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return d[3] < 250 ? "" : "#" + [d[0], d[1], d[2]].map(n => n.toString(16).padStart(2, "0")).join(""); };
    let bg = ""; for (let e = h1; e && !bg; e = e.parentElement) bg = hex(css(e).backgroundColor); bg = bg || "#f7f6f2";
    const see = (v, min) => o.readable(hex(v) || "#888888", [bg], min), root = css(doc.documentElement), ink = see(css(h1).color, 7), mute = see(root.getPropertyValue("--mute"), 4.5), red = see(root.getPropertyValue("--red"), 4.5), red2 = see(root.getPropertyValue("--accent2"), 4.5);
    // 見出しを、行ごとの文字と、文字ごとの色にする
    const lines = [...h1.children].map(s => { let text = "", col = []; const tw = doc.createTreeWalker(s, 4); while (tw.nextNode()) { const v = tw.currentNode.data, q = see(css(tw.currentNode.parentElement).color, 4.5); text += v; for (let i = 0; i < v.length; i++) col.push(q); } return { text, col }; }).filter(l => l.text.trim());
    const hs = css(h1), first = v => S(v).split(",")[0].replace(/["']/g, "").trim().toLowerCase(), has = [...doc.fonts].filter(x => first(x.family) === first(hs.fontFamily)).map(x => Math.max(...String(x.weight).split(" ").map(n => +n || (n === "bold" ? 700 : 400))));
    // 太字のない書体を無理に太らせると、つぶれて読めなくなる
    const thick = has.length && Math.max(...has) < 600 ? 400 : hs.fontWeight, head = z => `${thick} ${z}px ${hs.fontFamily}`, got = (w, z) => `${w} ${z}px "Zen Kaku Gothic New","Hiragino Sans","Yu Gothic",sans-serif`;
    const small = `架空の音楽雑誌「残響」${o.issue ? "　" + o.issue : ""}`, name = S(o.name);
    await wait(Promise.all([[head(60), lines.map(l => l.text).join("") + name], [got(700, 30), "特集" + name], [got(500, 22), small]].map(([a, t]) => doc.fonts.load(a, t).catch(() => 0))), 9000);

    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const block = (r, x, y, lead, paint) => r.rows.forEach((w, i) => { const t = w.l.text.slice(w.a, w.b).trimEnd(); let from = 0, cx = x; const by = y + r.z * lead * i + r.z * (lead / 2 + .36);
      for (let j = 1; j <= t.length; j++) if (j === t.length || paint(w, j) !== paint(w, from)) { g.fillStyle = paint(w, from); g.fillText(t.slice(from, j), cx, by); cx = x + g.measureText(t.slice(0, j)).width; from = j; } });
    // 左：写真。ないときは、ページと同じように色の面に名前を置く
    if (o.photo) { const b = o.photo, s = Math.max(PX / b.width, H / b.height), sw = PX / s, sh = H / s; g.drawImage(b, (b.width - sw) / 2, (b.height - sh) * (b.height > b.width ? .12 : .5), sw, sh, 0, 0, PX, H); }
    else { const q = g.createLinearGradient(0, 0, PX * .5, H); q.addColorStop(0, red); q.addColorStop(1, red2); g.fillStyle = q; g.fillRect(0, 0, PX, H);
      const r = fit(g, head, [{ text: name || "残響" }], PX - 120, H - 160, 120, 1.25), ht = r.rows.length * r.z * 1.25, on = o.readable("#ffffff", [red], 4.5) === "#ffffff" ? "#ffffff" : bg; g.font = head(r.z); block(r, 60, (H - ht) / 2, 1.25, () => on); }
    // 右：ロゴ、見出し、号
    const x = PX + PAD, w = W - x - PAD, logo = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = o.logo; });
    if (logo) { const lw = 200, lh = lw * logo.naturalHeight / logo.naturalWidth, t = doc.createElement("canvas"); t.width = logo.naturalWidth; t.height = logo.naturalHeight; const q = t.getContext("2d"); q.drawImage(logo, 0, 0); q.globalCompositeOperation = "source-in"; q.fillStyle = ink; q.fillRect(0, 0, t.width, t.height); g.drawImage(t, x, PAD, lw, lh); }
    const top = 172, bottom = 536, tag = 58, r = fit(g, head, lines, w, bottom - top - tag, 72, 1.3), hh = r.rows.length * r.z * 1.3, y = top + (bottom - top - tag - hh) / 2;
    g.font = got(700, 28); g.fillStyle = red; g.fillText("特集", x, y + 30); const tx = x + g.measureText("特集").width + 20;
    if (o.photo && name && lines.map(l => l.text).join("") !== name) { let z = 28; for (; z > 18; z--) { g.font = got(700, z); if (g.measureText(name).width <= x + w - tx) break; } let n = name; while (n.length > 1 && g.measureText(n).width > x + w - tx) n = [...n.replace(/…$/, "")].slice(0, -1).join("") + "…"; g.fillStyle = ink; g.fillText(n, tx, y + 30); }
    g.font = head(r.z); block(r, x, y + tag, 1.3, (v, j) => v.l.col[v.a + j]);
    g.font = got(500, 22); g.fillStyle = mute; g.fillText(small, x, H - PAD - 2, w);
    return await new Promise((ok, ng) => c.toBlob(b => b ? ok(b) : ng(new Error("画像を作れませんでした。")), "image/jpeg", o.quality || .92));
  } finally { f.remove(); }
}

G.ZankyoCard = { draw, _t: { words } };
})(window);
