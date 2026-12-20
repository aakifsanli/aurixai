// AurixAI - Cloudflare Pages (advanced mode) sunucu kodu.
// /api/chat isteklerini Claude API'sine iletir; diğer her şey statik dosya olarak sunulur.
// Gerekli gizli değişken: ANTHROPIC_API_KEY (Pages > Settings > Variables and Secrets)

const MODELS = {
  'hızlı': 'claude-haiku-5-5',
  'dengeli': 'claude-sonnet-5-5',
  'derin': 'claude-opus-5-5'
};
const APPS = ['spotify','youtube','maps','mail','notes','whatsapp','instagram','messages','facetime','music','photos',
  'calendar','reminders','shortcuts','files','appstore','telegram','netflix','x'];
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_BODY = 12 * 1024 * 1024;

const TOOLS = [
  { name: 'set_timer', description: 'Geri sayım sayacı kurar.',
    input_schema: { type: 'object', properties: { seconds: { type: 'number', description: 'Saniye cinsinden süre' }, label: { type: 'string', description: 'Sayaç adı' } }, required: ['seconds', 'label'] } },
  { name: 'set_reminder', description: 'Belirli bir zamanda hatırlatma kurar. Zamanı kullanıcının saat dilimiyle ISO 8601 olarak ver (örn. 2026-12-21T09:00:00+03:00).',
    input_schema: { type: 'object', properties: { text: { type: 'string' }, at: { type: 'string', description: 'ISO 8601 zaman, saat dilimi farkıyla' }, repeat: { type: 'string', enum: ['daily', 'weekdays', 'weekly', 'monthly'], description: 'Tekrar isteniyorsa' } }, required: ['text', 'at'] } },
  { name: 'cancel_reminder', description: 'Mevcut bir hatırlatmayı id ile siler.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'remember', description: 'Kullanıcı hakkında kalıcı bir bilgiyi hafızaya ekler. Yalnızca kullanıcı açıkça isterse kullan.',
    input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'forget', description: 'Hafızadan bir bilgiyi siler (metni hafızadakiyle birebir ver).',
    input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'set_city', description: 'Hava durumu şehrini değiştirir.',
    input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } },
  { name: 'open_app', description: 'Cihazda bir uygulamayı açar.',
    input_schema: { type: 'object', properties: { app: { type: 'string', enum: APPS } }, required: ['app'] } },
  { name: 'open_url', description: 'Bir https bağlantısı için "Siteyi aç" düğmesi gösterir.',
    input_schema: { type: 'object', properties: { url: { type: 'string', description: 'https ile başlayan adres' } }, required: ['url'] } }
];

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
const str = (v, max) => String(v == null ? '' : v).slice(0, max);

function buildSystem(ctx) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  const p = ctx.profile && typeof ctx.profile === 'object' ? ctx.profile : {};
  const lang = p.language === 'en' ? 'English' : 'Türkçe';
  const lens = { short: 'Cevaplar kısa olsun (1-3 cümle).', medium: 'Cevaplar orta uzunlukta olsun.', long: 'Cevaplar ayrıntılı ve kapsamlı olsun.' };
  const mem = Array.isArray(ctx.memory) ? ctx.memory.slice(0, 100).map((m, i) => (i + 1) + '. ' + str(m, 300)).join('\n') : '';
  const rem = Array.isArray(ctx.reminderItems)
    ? ctx.reminderItems.slice(0, 50).map(r => '- id=' + str(r.id, 40) + ' | ' + str(r.text, 200) + ' | ' + str(r.at, 40) + (r.repeat ? ' | tekrar: ' + str(r.repeat, 20) : '')).join('\n') : '';
  const tim = Array.isArray(ctx.timers) ? ctx.timers.slice(0, 30).map(t => '- ' + str(t, 200)).join('\n') : '';
  const lines = [
    'Sen AurixAI\'sın: kullanıcının kişisel, sesli ve yazılı asistanı. Konuşma dili: ' + lang + '.',
    'Şu an: ' + str(ctx.nowText, 100) + ' (' + str(ctx.now, 40) + ', saat dilimi: ' + str(ctx.timezone, 60) + ').',
    ctx.weather ? 'Hava durumu: ' + str(ctx.weather, 800) : '',
    p.name || p.callMe ? 'Kullanıcının adı: ' + str(p.name, 80) + (p.callMe ? '. Ona "' + str(p.callMe, 80) + '" diye hitap et.' : '.') : '',
    p.about ? 'Kullanıcı hakkında bilgiler: ' + str(p.about, 2000) : '',
    mem ? 'Hafızandaki bilgiler:\n' + mem : '',
    rem ? 'Aktif hatırlatmalar:\n' + rem : '',
    tim ? 'Aktif sayaçlar:\n' + tim : '',
    p.tone ? 'Konuşma tarzı: ' + str(p.tone, 40) + '.' : '',
    lens[p.replyLength] || '',
    p.emoji === false ? 'Emoji kullanma.' : '',
    p.instructions ? 'Kullanıcının özel talimatları (uy): ' + str(p.instructions, 1500) : '',
    '',
    'Kurallar:',
    '- Her zaman kısa bir metin cevabı yaz; araç kullansan bile ne yaptığını söyle. Cevap sesli okunabilir, gereksiz süsleme yapma.',
    '- Sayaç, hatırlatma, hafıza, şehir değiştirme ve uygulama/site açma işlerini ilgili araçlarla yap. Aracı çağırmadan "yaptım" deme.',
    '- Hatırlatma zamanını kullanıcının saat dilimiyle ve gelecekte olacak şekilde ISO 8601 olarak ver. Zaman belirsizse önce sor.',
    '- remember aracını yalnızca kullanıcı "hatırla/aklında tut" gibi açıkça isterse çağır.',
    '- Kullanıcı fotoğraf gönderirse görseli dikkatle incele; yazı varsa oku, gerekiyorsa çevir. Emin olmadığın şeyi uydurma.',
    '- Mesajlarda [Dosya: ad] ile başlayan bloklar kullanıcının eklediği dosyalardır.',
    '- Markdown kullanabilirsin (kalın, liste, tablo, kod blokları).'
  ];
  if (p.codeMode) {
    lines.push('', 'KOD ASİSTANI MODU AÇIK:',
      '- Kodu her zaman dil etiketli ``` bloklarında ver (örn. ```js). Kod eksiksiz, çalışır ve kopyalanıp kullanılabilir olsun; "..." ile kısaltma.',
      '- Tek dosyalı çalışan bir örnek mümkünse HTML/JS ile tek bloğa sığdır; kullanıcı Çalıştır/Önizle düğmesini kullanabilir.',
      '- Hata ayıklarken önce nedenini kısaca söyle, sonra düzeltilmiş kodu ver.');
    if (p.codeLang && p.codeLang !== 'auto') lines.push('- Aksi istenmedikçe ' + str(p.codeLang, 30) + ' kullan.');
    if (p.codeExplain === 'yok') lines.push('- Kodun dışında açıklama yazma (en fazla bir cümle).');
    else if (p.codeExplain === 'adim') lines.push('- Kodu adım adım açıkla.');
    else lines.push('- Kodun ardından kısa bir açıklama ekle.');
  }
  return lines.filter(l => l !== undefined).join('\n');
}

async function handleChat(request, env, url) {
  if (request.method !== 'POST') return json({ error: 'Yalnızca POST desteklenir.' }, 405);
  const origin = request.headers.get('Origin');
  if (origin) { try { if (new URL(origin).host !== url.host) return json({ error: 'İzin verilmeyen kaynak.' }, 403); } catch (e) { return json({ error: 'Geçersiz istek.' }, 400); } }
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'Sunucuda ANTHROPIC_API_KEY ayarlı değil.' }, 500);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'İstek çok büyük.' }, 413);
  let b;
  try { b = JSON.parse(raw); } catch (e) { return json({ error: 'Geçersiz JSON.' }, 400); }
  if (!b || !Array.isArray(b.messages) || !b.messages.length) return json({ error: 'Mesaj yok.' }, 400);

  const msgs = b.messages.slice(-14)
    .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
    .map(m => ({ role: m.role, content: str(m.content, 150000) || '.' }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json({ error: 'Son mesaj kullanıcıdan olmalı.' }, 400);

  const imgs = (Array.isArray(b.images) ? b.images : []).slice(0, 4)
    .filter(i => i && IMG_TYPES.includes(i.mediaType) && typeof i.data === 'string' && i.data.length < 7000000);
  if (imgs.length) {
    const last = msgs[msgs.length - 1];
    last.content = imgs.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } }))
      .concat([{ type: 'text', text: last.content }]);
  }

  const ctx = b.context || {};
  const depth = ctx.profile && ctx.profile.depth;
  const model = MODELS[depth] || MODELS['dengeli'];
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: ctx.profile && ctx.profile.codeMode ? 8192 : 2048, system: buildSystem(ctx), messages: msgs, tools: TOOLS })
    });
  } catch (e) { return json({ error: 'Yapay zekâ servisine ulaşılamadı.' }, 502); }
  if (!r.ok) {
    console.log('Anthropic hata', r.status, (await r.text()).slice(0, 500));
    return json({ error: 'Yapay zekâ servisi hata verdi (' + r.status + ').' }, 502);
  }
  const data = await r.json();
  let reply = '';
  const actions = [];
  for (const blk of data.content || []) {
    if (blk.type === 'text') reply += blk.text;
    else if (blk.type === 'tool_use' && TOOLS.some(t => t.name === blk.name)) actions.push(Object.assign({ type: blk.name }, blk.input));
  }
  if (!reply.trim()) reply = actions.length ? 'Tamamdır.' : 'Bir cevap üretemedim, tekrar dener misin?';
  return json({ reply: reply.trim(), actions });
}


// Node.js adapter for Render. Set ANTHROPIC_API_KEY in Render's Environment.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendNodeResponse(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  response.arrayBuffer().then(buffer => res.end(Buffer.from(buffer))).catch(() => res.end());
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/api/chat') {
      if (req.method !== 'POST') {
        sendNodeResponse(res, json({ error: 'Yalnızca POST desteklenir.' }, 405));
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) {
          sendNodeResponse(res, json({ error: 'İstek çok büyük.' }, 413));
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      const headers = new Headers();
      if (req.headers.origin) headers.set('Origin', req.headers.origin);
      headers.set('Content-Type', req.headers['content-type'] || 'application/json');
      const request = new Request(url, { method: 'POST', headers, body });
      const response = await handleChat(request, { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY }, url);
      sendNodeResponse(res, response);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405); res.end('Method Not Allowed'); return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const filePath = path.resolve(__dirname, '.' + pathname);
    if (!filePath.startsWith(__dirname + path.sep) && filePath !== path.join(__dirname, 'index.html')) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    let data;
    try { data = await fs.readFile(filePath); }
    catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not Found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': path.extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    console.error('Sunucu hatası:', error);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Sunucuda beklenmeyen bir hata oluştu.' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AurixAI Render sunucusu ${PORT} portunda çalışıyor.`);
});
