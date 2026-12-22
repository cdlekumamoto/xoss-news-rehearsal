// ページの組み立ての本体（build.mjs と dev.mjs が使う）。SPEC.md §4・§6。
// 書くのは .cache/site/ だけ。チェックと同じ読み取り（lib.mjs）を使う。
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { runChecks } from "./lib.mjs";

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function buildSite(root, { forDev = false } = {}) {
  const { fails, articles, memos, look, message } = runChecks(root);
  const out = join(root, ".cache", "site");
  // 公開用（forDev でない）は、チェックが通らなければ何も作らない（前に作ったものも消す）
  if (!forDev && fails.length) {
    rmSync(out, { recursive: true, force: true });
    return { fails, out, built: false };
  }
  const ok = (a) => {
    const m = memos[a["根拠メモ"]];
    return !!(m && m.props && m.props.status === "確認済み");
  };
  const lit = articles.slice(0, 5).map(ok);
  const windows = [0, 1, 2, 3, 4].map((i) => {
    const on = i < lit.length && lit[i];
    const has = i < articles.length;
    const label = has ? `記事${i + 1}：${on ? "灯り（確認済みのメモが根拠）" : "灯っていない（根拠のメモが確認済みではありません）"}` : "空き窓";
    const tag = has ? `a href="#a${i + 1}"` : "span";
    return `<${tag} class="win${on ? " on" : ""}" aria-label="${esc(label)}" title="${esc(label)}"></${tag.split(" ")[0]}>`;
  }).join("");
  const items = articles.map((a, i) => {
    const on = ok(a);
    const url = /^https:\/\//.test(a["出典URL"] || "") ? `<a href="${esc(a["出典URL"])}" rel="noopener">${esc(a["出典URL"])}</a>` : esc(a["出典URL"] || "");
    return `<article id="a${i + 1}" class="${on ? "on" : "off"}">
  <p class="state">${on ? "確認済みのメモを根拠にした記事" : "根拠のメモが確認済みではありません"}</p>
  <h2>${esc(a["見出し"] || "")}</h2>
  <p>${esc(a["要約"] || "")}</p>
  <p class="meta">発表日：${esc(a["発表日"] || "")}　出典：${url}　根拠メモ：${esc(a["根拠メモ"] || "")}</p>
</article>`;
  }).join("\n");
  const color = look && ["雪あかり", "深い藍", "ひいらぎ"].includes(look["色"]) ? look["色"] : "雪あかり";
  const effect = look && look["演出"] === "なし" ? "off" : "on";
  const msg = message ? `<section class="message"><p>${esc(message).replace(/\n/g, "<br>")}</p></section>` : "";
  const devNote = forDev && fails.length ? `<div class="devnote" role="status">確認用の画面です。公開前チェックはまだ通っていません（${fails.length}件）。<code>npm test</code> で理由を見られます。</div>` : "";
  const tpl = readFileSync(join(root, "src", "page.html"), "utf8");
  // テンプレートを1回だけ走査し、関数で値を入れる（記事の中の「$&」や「{{message}}」を特別扱いしない）
  const values = { color: esc(color), effect, devnote: devNote, windows, articles: items, message: msg };
  const html = tpl.replace(/\{\{(\w+)\}\}/g, (all, k) => (k in values ? values[k] : all));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "index.html"), html);
  writeFileSync(join(out, "style.css"), readFileSync(join(root, "src", "style.css")));
  writeFileSync(join(out, "scene.js"), readFileSync(join(root, "src", "scene.js")));
  return { fails, out, built: true };
}

