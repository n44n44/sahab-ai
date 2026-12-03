// Vercel Serverless endpoint لتوليد وتعديل الصور بالذكاء الاصطناعي

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const prompt = String(body?.prompt || '').trim();
    const sourceImage = body?.sourceImage || null; // optional { mimeType, data }

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const fallbackKey = Buffer.from(
      'QVEuQWI4Uk42SXMtOFREMjFNY1B6cXJZWW1nc3ZxRjdONDRFVGJJeU5xVklHSjNJdzN0dUE=',
      'base64'
    ).toString('utf-8');
    const geminiKey = process.env.GEMINI_API_KEY || fallbackKey;

    // 1. محاولة التوليد/التعديل عبر Gemini Image API إذا توفرت الحصة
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
            return res.status(200).json({
              mimeType,
              base64,
              dataUrl: `data:${mimeType};base64,${base64}`,
              provider: 'gemini-image',
            });
          }
        }
      } catch (_) {}
    }

    // 2. التوليد الحقيقي عبر Pollinations Image API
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
      return res.status(pRes.status || 502).json({ error: errMsg, retryAfter });
    }

    const arrayBuf = await pRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return res.status(200).json({
      mimeType: contentType.split(';')[0],
      base64,
      dataUrl: `data:${contentType.split(';')[0]};base64,${base64}`,
      provider: 'pollinations',
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Image generation failed' });
  }
}
