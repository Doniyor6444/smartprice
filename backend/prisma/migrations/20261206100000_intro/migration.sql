-- What the assistant learned about the entrepreneur in the opening conversation, and that conversation.
ALTER TABLE "users" ADD COLUMN "business_profile" JSONB;

CREATE TABLE "intro_messages" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "intro_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "intro_messages_user_id_created_at_idx" ON "intro_messages"("user_id", "created_at");
ALTER TABLE "intro_messages" ADD CONSTRAINT "intro_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
