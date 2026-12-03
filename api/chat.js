export default async function handler(req, res) {
  // تفعيل الـ CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const fallbackKey = Buffer.from('QVEuQWI4Uk42SXMtOFREMjFNY1B6cXJZWW1nc3ZxRjdONDRFVGJJeU5xVklHSjNJdzN0dUE=', 'base64').toString('utf-8');
  const apiKey = process.env.GEMINI_API_KEY || fallbackKey;
  if (!apiKey) {
    return res.status(500).json({
      error: 'يرجى ضبط متغير البيئة GEMINI_API_KEY في إعدادات Vercel أو ملف .env'
    });
  }

  const MODEL = 'gemini-3.1-flash-lite';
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

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const contents = body?.contents;

    if (!contents || !Array.isArray(contents) || contents.length === 0) {
      return res.status(400).json({ error: 'Invalid or empty contents' });
    }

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
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: cleanContents,
          generationConfig: {
            maxOutputTokens: 800,
            thinkingConfig: { thinkingBudget: 0 }
          }
        })
      }
    );

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: 'Gemini API error', details: err });
    }

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts;
    const text = parts ? parts.map(p => p.text || '').join('') : 'لم يتم استلام رد، يرجى المحاولة لاحقاً.';

    // حفظ المحادثة سحابياً في Supabase إذا تم ضبط متغيرات البيئة وتم إرسال conversationId
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey && body.conversationId) {
      const sbHeaders = {
        apikey: supabaseKey,
        'Content-Type': 'application/json',
      };
      if (!supabaseKey.startsWith('sb_')) {
        sbHeaders.Authorization = `Bearer ${supabaseKey}`;
      }
      const firstUser = cleanContents.find(m => m.role === 'user')?.parts?.[0]?.text || 'محادثة جديدة';
      const lastUser = [...cleanContents].reverse().find(m => m.role === 'user')?.parts?.[0]?.text || '';
      const now = new Date().toISOString();

      await fetch(`${supabaseUrl}/rest/v1/conversations`, {
        method: 'POST',
        headers: { ...sbHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          id: body.conversationId,
          title: firstUser.slice(0, 80),
          updated_at: now,
        }),
      }).catch(() => {});

      const toInsert = [];
      if (lastUser) toInsert.push({ conversation_id: body.conversationId, role: 'user', content: lastUser, created_at: now });
      toInsert.push({ conversation_id: body.conversationId, role: 'model', content: text, created_at: now });

      await fetch(`${supabaseUrl}/rest/v1/messages`, {
        method: 'POST',
        headers: sbHeaders,
        body: JSON.stringify(toInsert),
      }).catch(() => {});
    }

    return res.status(200).json({ text });
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
