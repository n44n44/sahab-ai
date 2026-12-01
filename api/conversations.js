// Vercel Serverless endpoint لإدارة حفظ واسترجاع المحادثات من Supabase (إن وُجدت مفاتيح الربط)

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(200).json({
      configured: false,
      conversations: [],
      message: 'Supabase not configured; client uses browser IndexedDB.',
    });
  }

  const headers = {
    apikey: supabaseKey,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
  if (!supabaseKey.startsWith('sb_')) {
    headers.Authorization = `Bearer ${supabaseKey}`;
  }

  try {
    const id = req.query?.id;

    if (req.method === 'GET') {
      if (id) {
        const convRes = await fetch(
          `${supabaseUrl}/rest/v1/conversations?id=eq.${encodeURIComponent(id)}&select=*`,
          { headers }
        );
        const convRows = await convRes.json();
        if (!Array.isArray(convRows) || convRows.length === 0) {
          return res.status(404).json({ error: 'Conversation not found' });
        }
        const msgRes = await fetch(
          `${supabaseUrl}/rest/v1/messages?conversation_id=eq.${encodeURIComponent(id)}&order=id.asc&select=*`,
          { headers }
        );
        const messages = await msgRes.json();
        return res.status(200).json({ ...convRows[0], messages });
      }

      const listRes = await fetch(
        `${supabaseUrl}/rest/v1/conversations?order=updated_at.desc&select=*`,
        { headers }
      );
      const conversations = await listRes.json();
      return res.status(200).json({ configured: true, conversations });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const convId = body?.conversationId || id;
      const items = Array.isArray(body?.messages) ? body.messages : [];
      if (!convId || items.length === 0) {
        return res.status(400).json({ error: 'conversationId and messages are required' });
      }

      const now = new Date().toISOString();
      const title = String(body.title || items[0]?.content || 'محادثة جديدة').slice(0, 80);

      await fetch(`${supabaseUrl}/rest/v1/conversations`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: convId, title, updated_at: now }),
      });

      const rows = items
        .filter(m => (m.role === 'user' || m.role === 'model') && typeof m.content === 'string')
        .map(m => ({ conversation_id: convId, role: m.role, content: m.content, created_at: now }));

      if (rows.length > 0) {
        await fetch(`${supabaseUrl}/rest/v1/messages`, {
          method: 'POST',
          headers,
          body: JSON.stringify(rows),
        });
      }

      return res.status(201).json({ saved: rows.length });
    }

    if (req.method === 'DELETE' && id) {
      await fetch(`${supabaseUrl}/rest/v1/conversations?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      return res.status(200).json({ deleted: true });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
