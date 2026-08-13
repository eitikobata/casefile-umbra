CREATE INDEX IF NOT EXISTS evidence_embedding_idx
ON "Evidence"
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);