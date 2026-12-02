import { readFile, writeFile, mkdir, cp } from "node:fs/promises";

const source = await readFile(new URL("index.html", import.meta.url), "utf8");
const dist = new URL("dist/", import.meta.url);
await mkdir(new URL("private/", dist), { recursive: true });
await cp(new URL("public/assets/", import.meta.url), new URL("assets/", dist), { recursive: true });

const inline = /\n<script>\r?\n([\s\S]+?)<\/script>/;
if (!inline.test(source)) throw new Error("Inventory app script was not found");
const app = source.match(inline)[1];
await writeFile(new URL("private/login.html", dist), source);
const demoLogic = app
  .replace(/const SUPABASE_URL[^]*?const sb = supabase\.createClient\([^)]+\);/, "const sb = window.DemoAdapter;")
  .replace('const whatsappLink = phone ?', 'const whatsappLink = !window.DemoAdapter && phone ?')
  .replace(/\s*<label class="field"><div class="field-label">رابط صورة \(اختياري\)<\/div><input class="in" id="f-img"[^>]*><\/label>/, '\n      <input type="hidden" id="f-img" value="">')
  .replace('initAuth();', `initAuth().catch(() => {
  document.getElementById("content").textContent = "تعذّر فتح مساحة التجربة. حدّث الصفحة للمحاولة مرة ثانية.";
});`);
if (demoLogic.includes("supabase.createClient") || demoLogic.includes("SUPABASE_ANON_KEY") || !demoLogic.includes("!window.DemoAdapter && phone")) {
  throw new Error("Demo build must exclude production connectivity and WhatsApp actions");
}
await writeFile(new URL("assets/demo-app.js", dist), demoLogic);
const demoMarkup = source
  .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script>/, "")
  .replace("</head>", '<link rel="stylesheet" href="/assets/demo-session.css">\n</head>')
  .replace("<body>", `<body>
<aside id="demo-bar" aria-label="جلسة التجربة"><div class="demo-bar-content">
  <div class="demo-clock">الوقت المتبقي للتجربة <span id="demo-timer" role="timer" dir="ltr">15:00</span></div>
  <form id="demo-exit" method="post" action="/demo/exit"><button type="submit">إنهاء التجربة</button></form>
</div></aside>`)
  .replace(inline, '\n<script src="/assets/demo-session.js"></script>\n<script src="/assets/demo-app.js"></script>');
await writeFile(new URL("private/demo.html", dist), demoMarkup);
