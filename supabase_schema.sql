-- جدول المحادثات والرسائل لمساعد سحاب (Supabase / PostgreSQL)
-- انسخ هذا الكود وشغّله داخل SQL Editor في مشروعك على Supabase

CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'محادثة جديدة',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'model')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
  ON public.messages(conversation_id, id);

-- تفعيل الحماية والسياسات للوصول عبر واجهة التطبيق أو الخادم
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read/write conversations" ON public.conversations;
CREATE POLICY "Allow public read/write conversations"
  ON public.conversations FOR ALL
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read/write messages" ON public.messages;
CREATE POLICY "Allow public read/write messages"
  ON public.messages FOR ALL
  USING (true)
  WITH CHECK (true);
