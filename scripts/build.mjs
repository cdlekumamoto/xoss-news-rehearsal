// ページの組み立て（npm run build）。公開前チェックが通ったときだけ .cache/site/ に作る。
import { buildSite } from "./site.mjs";

const { fails, out } = buildSite(process.cwd());
if (fails.length) {
  console.log(`組み立てを止めました：公開前チェックが通っていません（${fails.length}件）。npm test で理由を見てください。`);
  process.exit(1);
}
console.log(`組み立てました：${out}`);
