// 公開前チェックとページの組み立てで共通に使う、読み取りと検査の処理（Node の標準機能だけ）。
// SPEC.md §3・§5 の決め方をそのまま実装する。ファイルは読むだけで、書き換えない。
import { readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

export const MEMO_DIR = join("vault", "調査メモ");
export const RECORD_NOTE = join("vault", "わたしが選んだ2026年のニュース.md");
export const ARTICLES = join("content", "articles.md");
export const LOOK = join("content", "look.json");
export const MESSAGE = join("content", "message.md");

const ARTICLE_KEYS = ["見出し", "要約", "出典URL", "発表日", "根拠メモ"];
const MEMO_KEYS_REQUIRED = ["status", "出典URL", "発表日", "発表した組織", "テーマ"];
const MEMO_KEYS_OPTIONAL = ["演習用"];
const STATUSES = ["未確認", "確認済み", "却下"];
const COLORS = ["雪あかり", "深い藍", "ひいらぎ"];
const EFFECTS = ["あり", "なし"];
// 教材の方針でページに出さない名前（SPEC §5 の C13）。配布するファイルに名前そのものを書かないよう、文字コードで持つ
const BANNED = ["5c71 4e0b 9054 90ce", "3084 307e 3057 305f 305f 3064 308d 3046", "30e4 30de 30b7 30bf 30bf 30c4 30ed 30a6", "74 61 74 73 75 72 6f 79 61 6d 61 73 68 69 74 61", "79 61 6d 61 73 68 69 74 61 74 61 74 73 75 72 6f"]
  .map((h) => String.fromCodePoint(...h.split(" ").map((x) => parseInt(x, 16))));

function readText(root, rel) {
  // BOM を取り除き、改行を \n にそろえる
  return readFileSync(join(root, rel), "utf8").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

// 「名前: 値」の1行を読む。半角コロン＋空白だけを区切りとして認める（全角コロンは読めない＝失敗）
function parseKeyValue(line) {
  // 「名前:」だけ（値が空。Obsidian が空のプロパティをこう保存する）も読む
  const m = /^([^:：\s][^:：]*?):(?: (.*))?$/.exec(line);
  if (!m) return null;
  return [m[1].trim(), (m[2] ?? "").trim()];
}

// ---------- 記事のデータ（SPEC §3-2） ----------
export function parseArticles(text) {
  const errors = [];
  const articles = [];
  let cur = null;
  const lines = text.split("\n");
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    const no = i + 1;
    if (line.trim() === "") return;
    if (line === "## 記事") {
      cur = { _line: no };
      articles.push(cur);
      return;
    }
    if (line.startsWith("#")) {
      errors.push(`記事のデータ ${no}行目：見出しは「## 記事」だけを使います（「${line}」は読めません）`);
      return;
    }
    if (!cur) {
      errors.push(`記事のデータ ${no}行目：「## 記事」の前に文字があります（「${line}」）`);
      return;
    }
    const kv = parseKeyValue(line);
    if (!kv) {
      errors.push(`記事のデータ ${no}行目：「項目名: 値」の形で読めません（「${line}」。コロンは半角の「:」と空白）`);
      return;
    }
    const [k, v] = kv;
    if (!ARTICLE_KEYS.includes(k)) {
      errors.push(`記事のデータ ${no}行目：知らない項目名「${k}」です（使えるのは ${ARTICLE_KEYS.join("・")}）`);
      return;
    }
    if (k in cur) {
      errors.push(`記事のデータ ${no}行目：「${k}」が2回あります`);
      return;
    }
    cur[k] = v;
  });
  articles.forEach((a, idx) => {
    for (const k of ARTICLE_KEYS) {
      if (!(k in a)) errors.push(`記事${idx + 1}（${a._line}行目〜）：「${k}」がありません`);
    }
  });
  return { articles, errors };
}

// ---------- プロパティの値（YAML の1行の値のうち、この教材で使う形だけを読む） ----------
// 返り値：{ value } か { empty: true } か { error }
//  - "…"：YAML の二重引用符。\" \\ \/ \t \n などの決まったエスケープだけを読み、知らないエスケープは失敗
//  - '…'：YAML の単一引用符。中の '' は ' 1つ
//  - 囲まない値：先頭が # なら（コメントだけ）空。null・Null・NULL・~ も空。
//    リスト・入れ子・複数行の書き方（先頭の [ { - | > & * ! % @ `）と、途中の「: 」は失敗。途中の「 #」から後ろはコメントとして捨てる
export function parseScalar(raw) {
  const v = raw.trim();
  if (v === "") return { empty: true };
  if (v[0] === '"') {
    let out = "", i = 1;
    const esc = { '"': '"', "\\": "\\", "/": "/", t: "\t", n: "\n", r: "\r", b: "\b", f: "\f", 0: "\0", " ": " " };
    for (; i < v.length; i++) {
      const c = v[i];
      if (c === '"') break;
      if (c === "\\") {
        const e = v[i + 1];
        if (e === "u" && /^[0-9A-Fa-f]{4}$/.test(v.slice(i + 2, i + 6))) { out += String.fromCharCode(parseInt(v.slice(i + 2, i + 6), 16)); i += 5; continue; }
        if (!(e in esc)) return { error: `知らないエスケープ「\\${e ?? ""}」があります` };
        out += esc[e]; i++; continue;
      }
      out += c;
    }
    if (i >= v.length) return { error: "引用符が閉じていません" };
    // 閉じた引用符の後ろは「何も無い」か「空白をはさんだコメント」だけ（"確認済み"#メモ のように空白が無いのは失敗）
    const rest = v.slice(i + 1);
    if (rest.trim() !== "" && !/^\s+#/.test(rest)) return { error: "閉じた引用符の後ろに文字があります（コメントは空白をはさんで # から）" };
    return out.trim() === "" ? { empty: true } : { value: out };
  }
  if (v[0] === "'") {
    let out = "", i = 1;
    for (; i < v.length; i++) {
      if (v[i] === "'") { if (v[i + 1] === "'") { out += "'"; i++; continue; } break; }
      out += v[i];
    }
    if (i >= v.length) return { error: "引用符が閉じていません" };
    // 閉じた引用符の後ろは「何も無い」か「空白をはさんだコメント」だけ（"確認済み"#メモ のように空白が無いのは失敗）
    const rest = v.slice(i + 1);
    if (rest.trim() !== "" && !/^\s+#/.test(rest)) return { error: "閉じた引用符の後ろに文字があります（コメントは空白をはさんで # から）" };
    return out.trim() === "" ? { empty: true } : { value: out };
  }
  if (v[0] === "#") return { empty: true };
  const body = v.replace(/\s#.*$/, "").trim();
  if (["null", "Null", "NULL", "~"].includes(body)) return { empty: true };
  if (/^[\[{\-|>&*!%@`]/.test(body)) return { error: "リスト・入れ子・複数行は使えません" };
  if (/: /.test(body) || body.endsWith(":")) return { error: "値の途中に「: 」があります。値を \" で囲んでください" };
  return body === "" ? { empty: true } : { value: body };
}

// ---------- 調査メモ（SPEC §3-1） ----------
export function parseMemo(text) {
  const errors = [];
  const lines = text.split("\n");
  if (lines[0] !== "---") return { props: null, body: "", errors: ["先頭が「---」で始まっていません（プロパティが読めません）"] };
  const end = lines.indexOf("---", 1);
  if (end < 0) return { props: null, body: "", errors: ["プロパティの終わりの「---」がありません"] };
  const props = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i].trimEnd();
    if (line.trim() === "") continue;
    const kv = parseKeyValue(line);
    if (!kv) { errors.push(`プロパティ ${i + 1}行目：「名前: 値」の形で読めません（「${line}」）`); continue; }
    let [k, v] = kv;
    if (!MEMO_KEYS_REQUIRED.includes(k) && !MEMO_KEYS_OPTIONAL.includes(k)) {
      errors.push(`プロパティ ${i + 1}行目：知らない名前「${k}」です`); continue;
    }
    if (k in props) { errors.push(`プロパティ「${k}」が2回あります`); continue; }
    const r = parseScalar(v);
    if (r.error) { errors.push(`プロパティ「${k}」の値「${v}」は読めない書き方です（${r.error}）`); continue; }
    if (r.empty) { errors.push(`プロパティ「${k}」が空です`); continue; }
    v = r.value;
    if (k === "テーマ" && !/^\[\[[^\[\]]+\]\]$/.test(v)) { errors.push('プロパティ「テーマ」は "[[テーマ]]" の形で書きます'); continue; }
    props[k] = v;
  }
  for (const k of MEMO_KEYS_REQUIRED) if (!(k in props)) errors.push(`プロパティ「${k}」がありません`);
  return { props, body: lines.slice(end + 1).join("\n"), errors };
}

// コードブロック（``` や ~~~ で囲んだ部分）を見分ける。開始の記号と長さを覚え、
// 同じ記号で、開始と同じかそれより長い並びだけの行で閉じる（Markdown の決まりに合わせる）
export function markFences(text) {
  const out = [];
  let open = null; // { ch, len }
  for (const line of text.split("\n")) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!open && m && !(m[1][0] === "`" && m[2].includes("`"))) {
      open = { ch: m[1][0], len: m[1].length };
      out.push({ line, inFence: true });
      continue;
    }
    if (open) {
      const c = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (c && c[1][0] === open.ch && c[1].length >= open.len) open = null;
      out.push({ line, inFence: true });
      continue;
    }
    out.push({ line, inFence: false });
  }
  return out;
}

// 「## 引用」の節。見出しは「## 引用」か「## 引用（…）」だけを認め、コードブロックの外に1つだけあること。
// 次の「# 」か「## 」（同じ階層以上の見出し。コードブロックの外）で終わる。
// 返り値：{ text } か { error }（0個・2個以上を区別して知らせる）
export function quoteSection(body) {
  const ls = markFences(body);
  // 見出しは行頭に空白3つまで（Markdown の決まり。4つ以上はコードの字下げ）。始まりと終わりで同じ決まりを使う
  const starts = ls.flatMap((l, i) => (!l.inFence && /^ {0,3}## 引用(?:（[^）]*）)?\s*$/.test(l.line) ? [i] : []));
  if (starts.length === 0) return { error: "「## 引用」の節がありません（コードブロックの中は数えません）" };
  if (starts.length > 1) return { error: "「## 引用」の節が2つ以上あります（1つだけにします）" };
  const out = [];
  for (let i = starts[0] + 1; i < ls.length; i++) {
    if (!ls[i].inFence && /^ {0,3}#{1,2}(\s|$)/.test(ls[i].line)) break;
    out.push(ls[i].line);
  }
  return { text: out.join("\n") };
}

// ---------- 日付 ----------
export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, mo, d, key: s };
}

// 日本時間の今日（YYYY-MM-DD）。TZ の設定に左右されない
export function todayJst(now = new Date()) {
  const j = new Date(now.getTime() + 9 * 3600 * 1000);
  return j.toISOString().slice(0, 10);
}

// ---------- C9：数字の照合（SPEC §5-1） ----------
export function removePublishedDate(text, date) {
  const { y, mo, d } = date;
  const M = `0?${mo}`, D = `0?${d}`;
  const pats = [
    `${y}-${M}-${D}`,
    `${y}/${M}/${D}`,
    `${y}年${M}月${D}日`,
    `${M}月${D}日`,
    `${M}/${D}`,
  ];
  let t = text;
  pats.forEach((p, i) => {
    // 前後に数字が続く場合（例：111月20日・11/205）は日付として扱わない。
    // 年の無い形（11月20日・11/20）は、前に「年」や「/」がある場合（別の年の日付の一部）を除く
    const before = i >= 3 ? "(?<![0-9年/])" : "(?<![0-9])";
    t = t.replace(new RegExp(`${before}${p}(?![0-9])`, "g"), " ");
  });
  return t;
}

export function extractNumbers(text) {
  const re = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
  return (text.match(re) || []).map((s) => s.replace(/,/g, ""));
}

export function checkNumbers(articleText, quoteText, date) {
  const a = removePublishedDate(articleText.normalize("NFKC"), date);
  const q = new Set(extractNumbers(quoteText.normalize("NFKC")));
  return extractNumbers(a).filter((n) => !q.has(n));
}

// ---------- 全体のチェック（SPEC §5 の C1〜C13） ----------
export function runChecks(root, { now = new Date() } = {}) {
  const fails = []; // { code, msg }
  const add = (code, msg) => fails.push({ code, msg });
  const today = todayJst(now);

  // C1
  let articles = [];
  if (!existsSync(join(root, ARTICLES))) add("C1", `記事のデータ（${ARTICLES}）がありません`);
  else {
    const r = parseArticles(readText(root, ARTICLES));
    r.errors.forEach((e) => add("C1", e));
    articles = r.articles;
  }
  // C2
  if (articles.length < 1 || articles.length > 5) add("C2", `記事は1〜5件です（今は${articles.length}件）`);

  const memos = {};
  const validRefs = new Set(); // C4 を通った根拠メモ（C10 はこれだけを見る。同じ原因の二重の表示を避ける）
  articles.forEach((a, i) => {
    const n = `記事${i + 1}`;
    // C3
    for (const k of ["見出し", "要約", "出典URL", "発表日", "根拠メモ"]) if (k in a && a[k] === "") add("C3", `${n}：「${k}」が空です`);
    if ([...(a["見出し"] || "")].length > 40) add("C3", `${n}：見出しは40字までです（${[...a["見出し"]].length}字）`);
    if ([...(a["要約"] || "")].length > 120) add("C3", `${n}：要約は120字までです（${[...a["要約"]].length}字）`);
    // C4
    const ref = a["根拠メモ"];
    if (ref === undefined || ref === "") return;
    if (/[\\/]|\.\./.test(ref)) { add("C4", `${n}：根拠メモ「${ref}」に「/」「\\」「..」は使えません（ファイル名だけを書きます）`); return; }
    const rel = join(MEMO_DIR, `${ref}.md`);
    if (!existsSync(join(root, rel)) || !statSync(join(root, rel)).isFile()) { add("C4", `${n}：根拠メモ「${ref}」が ${MEMO_DIR} にありません`); return; }
    validRefs.add(ref);
    // C5
    const m = parseMemo(readText(root, rel));
    if (m.errors.length) { m.errors.forEach((e) => add("C5", `${n} の根拠メモ「${ref}」：${e}`)); return; }
    memos[ref] = m;
    const p = m.props;
    // C6
    if (!STATUSES.includes(p.status)) add("C6", `${n} の根拠メモ「${ref}」：status「${p.status}」は使えません（未確認・確認済み・却下）`);
    else if (p.status !== "確認済み") add("C6", `${n} の根拠メモ「${ref}」が「確認済み」ではありません（今は「${p.status}」）`);
    // C7
    if (a["出典URL"] !== p["出典URL"]) add("C7", `${n}：出典URLが根拠メモと違います`);
    if (!/^https:\/\//.test(a["出典URL"] || "")) add("C7", `${n}：出典URLは https:// で始めます`);
    // C8
    const da = parseDate(a["発表日"] || ""), dm = parseDate(p["発表日"] || "");
    if (!da) add("C8", `${n}：発表日「${a["発表日"]}」は YYYY-MM-DD の形の実在する日付で書きます`);
    else {
      if (a["発表日"] !== p["発表日"]) add("C8", `${n}：発表日が根拠メモ（${p["発表日"]}）と違います`);
      if (a["発表日"] < "2026-01-01" || a["発表日"] > today) add("C8", `${n}：発表日は 2026-01-01 から今日（${today}）までです`);
    }
    if (!dm && da) add("C8", `${n} の根拠メモ：発表日「${p["発表日"]}」が日付として読めません`);
    // C9
    const qs = quoteSection(m.body);
    if (qs.error) add("C9", `${n} の根拠メモ「${ref}」：${qs.error}`);
    else if (da) {
      const missing = checkNumbers(`${a["見出し"]} ${a["要約"]}`, qs.text, da);
      if (missing.length) add("C9", `${n}：数字 ${missing.join("・")} が根拠メモの引用にありません`);
    }
  });

  // C10
  if (!existsSync(join(root, RECORD_NOTE))) add("C10", `記録ノート（${RECORD_NOTE}）がありません`);
  else {
    // コードブロック（``` や ~~~ で囲んだ部分。markFences で判定）の中は数えない。リンクは「- [[調査メモ/名前]]」の1行で書く
    const links = new Set();
    for (const { line, inFence } of markFences(readText(root, RECORD_NOTE))) {
      if (inFence) continue;
      const m = /^- \[\[調査メモ\/([^\[\]|#]+)\]\]\s*$/.exec(line);
      if (m) links.add(m[1]);
    }
    articles.forEach((a, i) => {
      const ref = a["根拠メモ"];
      if (ref && validRefs.has(ref) && !links.has(ref)) add("C10", `記事${i + 1}：記録ノートに「- [[調査メモ/${ref}]]」の行がありません`);
    });
  }
  // C11
  let message = "";
  if (existsSync(join(root, MESSAGE))) {
    message = readText(root, MESSAGE).trim();
    if ([...message].length > 100) add("C11", `一言メッセージは100字までです（${[...message].length}字）`);
    if (message.split("\n").length > 2) add("C11", "一言メッセージは2行までです");
  } else add("C11", `一言メッセージのファイル（${MESSAGE}）がありません（空のファイルは置いておきます）`);
  // C12
  let look = null;
  try {
    look = JSON.parse(readText(root, LOOK));
    const keys = Object.keys(look).sort().join(",");
    if (keys !== ["色", "演出"].sort().join(",")) add("C12", "見た目の設定は「色」と「演出」の2つだけです");
    if (!COLORS.includes(look["色"])) add("C12", `色は ${COLORS.join("・")} のどれかです`);
    if (!EFFECTS.includes(look["演出"])) add("C12", "演出は「あり」か「なし」です");
  } catch (e) {
    add("C12", `見た目の設定（${LOOK}）が JSON として読めません`);
  }
  // C13
  // ページに表示するすべての項目（見出し・要約・出典URL・発表日・根拠メモの名前・一言メッセージ）を見る。URL の %xx は戻してから比べる
  // %xx の並びを1かたまりずつ戻す。戻せないバイトは置き換え文字になり、戻せる部分の検査は続ける
  // （全体を一度に戻して失敗したら元のまま、にすると、末尾の「10%」や「%FF」で検査を逃すため）
  const decode = (s) => s.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    const bytes = Uint8Array.from(run.match(/%([0-9A-Fa-f]{2})/g).map((h) => parseInt(h.slice(1), 16)));
    return new TextDecoder("utf-8").decode(bytes);
  });
  const norm = (s) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const field = (a, k) => (k === "出典URL" ? decode(a[k] || "") : a[k] || "");
  const shown = articles.map((a) => ARTICLE_KEYS.map((k) => field(a, k)).join("")).join("") + message;
  const page = norm(shown);
  if (BANNED.some((w) => page.includes(w))) {
    // 名前そのものは表示しない。代わりに、どこにあるか（記事の番号と項目・一言メッセージ）を示す
    const places = [];
    articles.forEach((a, i) => ARTICLE_KEYS.forEach((k) => { if (BANNED.some((w) => norm(field(a, k)).includes(w))) places.push(`記事${i + 1}の「${k}」`); }));
    if (BANNED.some((w) => norm(message).includes(w))) places.push("一言メッセージ");
    const where = places.length ? `場所：${places.join("・")}` : "場所：隣り合う項目にまたがっています。記事のデータと一言メッセージを、つなげて読んで探してください";
    add("C13", `ページの中に、教材の方針で書かない名前が入っています（アーティスト名は書きません）。${where}`);
  }

  return { fails, articles, memos, look, message };
}
