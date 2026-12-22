// 公開前チェック（npm test）。SPEC.md §5。ファイルは読むだけで、何も書かない。
import { runChecks } from "./lib.mjs";

const { fails, articles } = runChecks(process.cwd());
if (fails.length === 0) {
  console.log(`公開前チェック：合格（記事 ${articles.length}件。すべて「確認済み」のメモが根拠）`);
  console.log("※ チェックが確かめるのは形と「確認済み」の印だけです。記事の文が原文と同じ意味かは、人が確かめます。");
  process.exit(0);
}
console.log(`公開前チェック：不合格（${fails.length}件）`);
for (const f of fails) console.log(`  [${f.code}] ${f.msg}`);
console.log("チェックの側は直しません。上に表示された理由（C の番号つき）に応じて、そのファイルを直してください（README ③ の5番）。分からないときは、README の「止まったとき」のとおりにしてください（会場は講師・運営を呼ぶ／オンラインは commit・push をせずに作業を残す）。");
process.exit(1);
