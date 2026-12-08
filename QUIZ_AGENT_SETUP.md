# Create PlaytoZ quizzes from chat

Attach a few slides or paste your questions into a chat agent with the PlaytoZ action enabled. For example, “Use these slides to create a PlaytoZ quiz called Past Simple Review. Keep the questions and correct answers, and write distractors wherever the slides give only one answer.”

The agent reads the source and calls `POST /api/agent/quizzes` with structured questions. PlaytoZ saves a normal multiple-choice quiz in the public game catalog under the configured teacher account. The response includes links to choose a game or edit the quiz. The site does not call an AI model for this operation.

## Enable the API

1. Set `QUIZ_AGENT_AUTHOR_ID` to the teacher's Clerk user ID from the same environment as the site. For local development with Clerk disabled, use `admin`.
2. Set `QUIZ_AGENT_API_KEY` to a server-side secret. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store it in your deployment's secrets and in your agent's authentication settings.
3. Apply the new Prisma migration with `npx prisma migrate deploy` against the site's existing database and deploy the application. The endpoint stays disabled until both environment variables are set.

The API key grants quiz creation under one configured teacher account. Keep the connected agent private to the people authorized to publish quizzes with that account. Rotate the key by updating both the deployment and the agent.

## Connect a private Custom GPT

1. In the GPT editor under **Actions**, paste [quiz-agent.openapi.yaml](quiz-agent.openapi.yaml). Replace the example server URL with the site's public HTTPS origin.
2. Under **Authentication**, choose **API Key**, then **Bearer**, and enter the same `QUIZ_AGENT_API_KEY`.
3. Paste the instructions below into the GPT's instructions. Test the action against a development or staging site. ChatGPT prompts for confirmation before publishing. [OpenAI GPT Actions setup](https://developers.openai.com/api/docs/actions/getting-started) · [Action confirmation behavior](https://developers.openai.com/api/docs/actions/production#consequential-flag)

### Agent instructions

> Read the attached slides, screenshots, or pasted question list as source material. Preserve the supplied question wording, choices, and answer key where possible. If a question has a clear correct answer but too few choices, add plausible distractors. Ask for clarification when a slide is unreadable or a correct answer cannot be determined reliably.
>
> Prepare 1–40 multiple-choice questions with 2–4 distinct choices each. Copy the correct choice text into `correctAnswer`. Keep answers within 40 characters when practical so the quiz works in more game modes. Use a short title and add tags when useful.
>
> When the teacher asks to create or publish the quiz, call `createPlaytoZQuiz` with a fresh UUID as `requestId`. If the teacher asks to review it first, show the questions in chat and wait for the publishing request. The action immediately adds the quiz to the public catalog.
>
> After success, report the title, question count, play link, and edit link returned by PlaytoZ. If a request times out or returns a server error, retry with the same request ID and payload. If validation fails, use the returned field paths to correct the input. A conflict means that request ID is already tied to other content.

Other agents can use the same OpenAPI contract and instructions. Send `Content-Type: application/json` and `Authorization: Bearer <key>`.

## Example request body

```json
{
  "requestId": "41fc30ec-b881-4a1a-94c9-a05e4dd42a33",
  "title": "Past Simple Review",
  "tags": ["A1", "Past Simple"],
  "questions": [
    {
      "question": "Yesterday I ___ to the park.",
      "answers": ["go", "went", "going"],
      "correctAnswer": "went"
    }
  ]
}
```

A successful create returns HTTP 201. Repeating the same request returns HTTP 200 and the same quiz ID. If the quiz was deleted, a replay returns HTTP 410. To create a separate quiz, generate a new request ID.
