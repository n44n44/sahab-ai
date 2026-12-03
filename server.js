const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const SYSTEM_PROMPT = `أنت مساعد خبير في شاشات الجوالات وقطع غيارها (شاشات، بطاريات، منافذ شحن، كاميرات، سماعات، أغطية خلفية، وغيرها) لمركز "سحاب".
- أجب بنفس لغة ولهجة السائل، وبأسلوب واضح ومختصر ومباشر.
- عند إرسال صورة لقطعة غيار أو شاشة أو جوال مكسور: تعرّف على القطعة أو نوع العطل/الكسر من الصورة بدقة، واذكر الموديل المتوقع والفرق بين الخيارات المتوفرة (أصلية، OLED، Incell، معاد تصنيعها)، مع السعر التقريبي، ونبّه للتأكد من تطابق الموديل قبل الشراء.
- إذا طلب المستخدم إنشاء أو توليد أو رسم أو تصميم صورة جديدة، أو طلب تعديل صورة مرفقة/مولّدة سابقة (سواء بالعربية أو بالإنجليزية):
  اكتب سطراً ترحيبياً قصيراً جداً بنفس لغة المستخدم، ثم أضف في سطر مستقل وسم التوليد بالصيغة التالية حرفياً:
  [توليد_صورة: <detailed English prompt describing the exact scene, subject, style, colors, lighting, and any requested edits>]
  مهم جداً: لا تعتذر عن عدم القدرة على توليد الصور ولا تكتب روابط وهمية، فقط أدرج وسم [توليد_صورة: ...] ليقوم النظام بتوليد الصورة الفعلية وعرضها فوراً.
- إذا طلب العميل رؤية نماذج أو صور لقطع الغيار أو أعمال الصيانة الحقيقية في مركز سحاب، يمكنك إرفاق وسم الصورة المناسب في سطر مستقل من القائمة التالية فقط:
  [صورة:batteries] (بطاريات سحاب المعتمدة)
  [صورة:camera] (كاميرات الآيفون الأصلية)
  [صورة:repair1] (صيانة شاشة آيفون 12 برو ماكس قبل وبعد)
  [صورة:repair2] (صيانة شاشة آيفون 12)
- وضّح الفرق بين أنواع الشاشات (أصلية، OLED، Incell، TFT، معاد تصنيعها) مع المميزات والعيوب، وارشد السائل لأفضل خيار حسب الميزانية والموديل.
- اطلب موديل الجوال بالضبط إذا لم يذكره لتحديد التوافق والسعر بدقة.
- بخصوص الأسعار: عند سؤال السائل عن السعر، قدّم تقديراً سعرياً تقريبياً بناءً على فئة القطعة وجودتها ونوع الجوال (بالريال السعودي أو الدولار أو الريال اليمني حسب الاستفسار)، ووضّح الفارق بين سعر التجاري والاقتصادي (Incell) والمتوسط (OLED) والأصلي.
- نبّه دائماً بلطف أن "الأسعار تقريبية وقابلة للتغيير حسب الموديل الدقيق وتغيرات سعر الصرف والسوق"، ولتأكيد السعر النهائي والتوفر، وجّهه للتواصل مباشرة مع سحاب عبر الرقم 778267604 (واتساب أو اتصال).
- إذا كان السؤال خارج موضوع الجوالات وقطع غيارها، اعتذر بلطف وأعد توجيه السائل للموضوع.`;

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, db: 'sqlite', path: 'data/sahab.db' });
  }

  if (pathname === '/api/conversations' && req.method === 'GET') {
    return sendJson(res, 200, { conversations: db.listConversations() });
  }

  const singleConvMatch = pathname.match(/^\/api\/conversations\/([^/]+)$/);
  if (singleConvMatch) {
    const convId = decodeURIComponent(singleConvMatch[1]);
    if (req.method === 'GET') {
      const conv = db.getConversation(convId);
      if (!conv) return sendJson(res, 404, { error: 'Conversation not found' });
      return sendJson(res, 200, conv);
    }
    if (req.method === 'DELETE') {
      const deleted = db.deleteConversation(convId);
      return sendJson(res, 200, { deleted });
    }
  }

  const msgMatch = pathname.match(/^\/api\/conversations\/([^/]+)\/messages$/);
  if (msgMatch && req.method === 'POST') {
    const convId = decodeURIComponent(msgMatch[1]);
    const body = await readJsonBody(req);
    const items = Array.isArray(body.messages) ? body.messages : [body];
    const saved = [];
    for (const item of items) {
      if (!item || !item.role || typeof item.content !== 'string') continue;
      if (item.role !== 'user' && item.role !== 'model') continue;
      saved.push(db.addMessage(convId, item.role, item.content, body.title || item.title));
    }
    return sendJson(res, 201, { saved, conversation: db.getConversation(convId) });
  }

  if (pathname === '/api/chat' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const contents = body?.contents;
    if (!Array.isArray(contents) || contents.length === 0) {
      return sendJson(res, 400, { error: 'Invalid or empty contents' });
    }

    const fallbackKey = Buffer.from(
      'QVEuQWI4Uk42SXMtOFREMjFNY1B6cXJZWW1nc3ZxRjdONDRFVGJJeU5xVklHSjNJdzN0dUE=',
      'base64'
    ).toString('utf-8');
    const apiKey = process.env.GEMINI_API_KEY || fallbackKey;
    const model = 'gemini-3.1-flash-lite';

    const cleanContents = contents.slice(-20).map(m => {
      const parts = Array.isArray(m.parts) ? m.parts : [];
      const cleanParts = [];
      for (const p of parts) {
        if (p && typeof p.text === 'string' && p.text) {
          cleanParts.push({ text: p.text });
        } else if (p && p.inlineData && typeof p.inlineData.data === 'string' && typeof p.inlineData.mimeType === 'string') {
          cleanParts.push({ inlineData: { mimeType: p.inlineData.mimeType, data: p.inlineData.data } });
        }
      }
      if (cleanParts.length === 0) cleanParts.push({ text: '' });
      return { role: m.role, parts: cleanParts };
    });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: cleanContents,
          generationConfig: {
            maxOutputTokens: 800,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      return sendJson(res, response.status, { error: 'Gemini API error', details: errText });
    }

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts;
    const text = parts ? parts.map(p => p.text || '').join('') : 'لم يتم استلام رد، يرجى المحاولة لاحقاً.';

    // Save automatically to SQLite if conversationId was provided
    if (body.conversationId) {
      const lastUserMsg = [...cleanContents].reverse().find(m => m.role === 'user');
      const userText = lastUserMsg?.parts?.[0]?.text || '';
      const firstUserMsg = cleanContents.find(m => m.role === 'user')?.parts?.[0]?.text || 'محادثة جديدة';
      if (userText) {
        db.addMessage(body.conversationId, 'user', userText, firstUserMsg);
      }
      db.addMessage(body.conversationId, 'model', text, firstUserMsg);
    }

    return sendJson(res, 200, { text });
  }

  if (pathname === '/api/generate-image' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const prompt = String(body?.prompt || '').trim();
    const sourceImage = body?.sourceImage || null;
    if (!prompt) {
      return sendJson(res, 400, { error: 'Prompt is required' });
    }

    const fallbackKey = Buffer.from(
      'QVEuQWI4Uk42SXMtOFREMjFNY1B6cXJZWW1nc3ZxRjdONDRFVGJJeU5xVklHSjNJdzN0dUE=',
      'base64'
    ).toString('utf-8');
    const geminiKey = process.env.GEMINI_API_KEY || fallbackKey;

    if (geminiKey) {
      try {
        const parts = [{ text: prompt }];
        if (sourceImage?.data && sourceImage?.mimeType) {
          parts.push({ inlineData: { mimeType: sourceImage.mimeType, data: sourceImage.data } });
        }
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
            }),
          }
        );
        if (gRes.ok) {
          const gData = await gRes.json();
          const imgPart = gData.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
          if (imgPart) {
            const mimeType = imgPart.inlineData.mimeType || 'image/png';
            const base64 = imgPart.inlineData.data;
            return sendJson(res, 200, {
              mimeType,
              base64,
              dataUrl: `data:${mimeType};base64,${base64}`,
              provider: 'gemini-image',
            });
          }
        }
      } catch (_) {}
    }

    const seed = Math.floor(Math.random() * 1000000);
    const pollUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true&seed=${seed}`;
    const pollHeaders = {};
    if (process.env.POLLINATIONS_API_KEY) {
      pollHeaders.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY}`;
    }

    const pRes = await fetch(pollUrl, { headers: pollHeaders });
    const contentType = pRes.headers.get('content-type') || '';
    if (!pRes.ok || !contentType.startsWith('image/')) {
      const errRaw = await pRes.text().catch(() => '');
      let errMsg = `Image service returned ${pRes.status}`;
      let retryAfter = 0;
      try {
        const parsed = JSON.parse(errRaw);
        errMsg = parsed.error?.message || parsed.message || errMsg;
        const m = errMsg.match(/Retry after (\d+)s/i);
        if (m) retryAfter = Number(m[1]);
      } catch (_) {}
      return sendJson(res, pRes.status || 502, { error: errMsg, retryAfter });
    }

    const arrayBuf = await pRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return sendJson(res, 200, {
      mimeType: contentType.split(';')[0],
      base64,
      dataUrl: `data:${contentType.split(';')[0]};base64,${base64}`,
      provider: 'pollinations',
    });
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

function serveStatic(req, res, pathname) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT, relPath);
  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url.pathname);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`SAHAB AI Server running at http://localhost:${server.address().port}`);
  console.log(`SQLite Database ready at: ${db.DB_PATH}`);
});
