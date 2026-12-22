// 雨から雪へ。ページを下へ読むほど雪に近づく。粒は60個まで。外部の画像・音源は使わない。
// 「動きを減らす」設定がオン、または 演出: なし のときは動かさない。
(() => {
  const root = document.documentElement;
  const canvas = document.getElementById("sky");
  const btn = document.getElementById("toggle");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = canvas.getContext("2d");
  let running = false, raf = 0, w = 0, h = 0;
  const N = 60;
  const drops = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random() }));

  function size() { w = canvas.width = innerWidth; h = canvas.height = innerHeight; }
  function snowRatio() {
    const max = document.documentElement.scrollHeight - innerHeight;
    return max > 0 ? Math.min(1, scrollY / max) : 0;
  }
  function frame() {
    const r = snowRatio();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = ctx.strokeStyle = "rgba(220,230,255,0.7)";
    for (const d of drops) {
      const speed = (1 - r) * 9 + r * 1.2;
      d.y += (speed * d.s) / h;
      d.x += (r * Math.sin(d.y * 12) * 0.6) / w;
      if (d.y > 1) { d.y = 0; d.x = Math.random(); }
      const x = d.x * w, y = d.y * h;
      if (r < 0.5) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 10 * d.s * (1 - r)); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(x, y, 1.5 + d.s, 0, Math.PI * 2); ctx.fill(); }
    }
    raf = requestAnimationFrame(frame);
  }
  function allowed() { return root.dataset.effect !== "off" && !reduce.matches; }
  function start() { if (running || !allowed()) return; running = true; size(); raf = requestAnimationFrame(frame); btn.textContent = "雨と雪を止める"; }
  function stop() { running = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); btn.textContent = "雨と雪を動かす"; }
  btn.addEventListener("click", () => {
    if (running) { stop(); root.dataset.effect = "off"; } else { root.dataset.effect = "on"; start(); }
  });
  reduce.addEventListener("change", () => (allowed() ? start() : stop()));
  addEventListener("resize", size);
  if (allowed()) start(); else { btn.textContent = "雨と雪を動かす"; }
  if (reduce.matches) btn.hidden = true;
})();
