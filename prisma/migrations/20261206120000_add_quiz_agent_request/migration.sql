CREATE TABLE "QuizAgentRequest" (
    "authorId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "quizId" TEXT,

    CONSTRAINT "QuizAgentRequest_pkey" PRIMARY KEY ("authorId", "requestId")
);

CREATE UNIQUE INDEX "QuizAgentRequest_quizId_key" ON "QuizAgentRequest"("quizId");

ALTER TABLE "QuizAgentRequest" ADD CONSTRAINT "QuizAgentRequest_quizId_fkey"
    FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE SET NULL ON UPDATE CASCADE;
