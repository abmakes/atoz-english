
Object.defineProperty(exports, "__esModule", { value: true });

const {
  Decimal,
  objectEnumValues,
  makeStrictEnum,
  Public,
  getRuntime,
  skip
} = require('./runtime/index-browser.js')


const Prisma = {}

exports.Prisma = Prisma
exports.$Enums = {}

/**
 * Prisma Client JS version: 5.21.1
 * Query Engine version: bf0e5e8a04cada8225617067eaa03d041e2bba36
 */
Prisma.prismaVersion = {
  client: "5.21.1",
  engine: "bf0e5e8a04cada8225617067eaa03d041e2bba36"
}

Prisma.PrismaClientKnownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientKnownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)};
Prisma.PrismaClientUnknownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientUnknownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientRustPanicError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientRustPanicError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientInitializationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientInitializationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientValidationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientValidationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.NotFoundError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`NotFoundError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.Decimal = Decimal

/**
 * Re-export of sql-template-tag
 */
Prisma.sql = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`sqltag is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.empty = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`empty is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.join = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`join is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.raw = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`raw is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.validator = Public.validator

/**
* Extensions
*/
Prisma.getExtensionContext = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.getExtensionContext is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.defineExtension = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.defineExtension is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}

/**
 * Shorthand utilities for JSON filtering
 */
Prisma.DbNull = objectEnumValues.instances.DbNull
Prisma.JsonNull = objectEnumValues.instances.JsonNull
Prisma.AnyNull = objectEnumValues.instances.AnyNull

Prisma.NullTypes = {
  DbNull: objectEnumValues.classes.DbNull,
  JsonNull: objectEnumValues.classes.JsonNull,
  AnyNull: objectEnumValues.classes.AnyNull
}



/**
 * Enums
 */

exports.Prisma.TransactionIsolationLevel = makeStrictEnum({
  ReadUncommitted: 'ReadUncommitted',
  ReadCommitted: 'ReadCommitted',
  RepeatableRead: 'RepeatableRead',
  Serializable: 'Serializable'
});

exports.Prisma.QuizScalarFieldEnum = {
  id: 'id',
  title: 'title',
  description: 'description',
  imageUrl: 'imageUrl',
  quizType: 'quizType',
  tags: 'tags',
  statistics: 'statistics',
  defaultSettings: 'defaultSettings',
  questionCount: 'questionCount',
  playability: 'playability',
  authorId: 'authorId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.QuizAgentRequestScalarFieldEnum = {
  authorId: 'authorId',
  requestId: 'requestId',
  payloadHash: 'payloadHash',
  quizId: 'quizId'
};

exports.Prisma.QuizLikeScalarFieldEnum = {
  id: 'id',
  quizId: 'quizId',
  userId: 'userId',
  createdAt: 'createdAt'
};

exports.Prisma.QuizFavoriteScalarFieldEnum = {
  id: 'id',
  quizId: 'quizId',
  userId: 'userId',
  createdAt: 'createdAt'
};

exports.Prisma.QuestionScalarFieldEnum = {
  id: 'id',
  question: 'question',
  imageUrl: 'imageUrl',
  answers: 'answers',
  correctAnswer: 'correctAnswer',
  type: 'type',
  quizId: 'quizId'
};

exports.Prisma.LessonKitScalarFieldEnum = {
  id: 'id',
  authorId: 'authorId',
  quizId: 'quizId',
  title: 'title',
  worksheetItems: 'worksheetItems',
  sentences: 'sentences',
  thoughtChallengeId: 'thoughtChallengeId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.StoredImageScalarFieldEnum = {
  id: 'id',
  filename: 'filename',
  originalUrl: 'originalUrl',
  blobUrl: 'blobUrl',
  mimeType: 'mimeType',
  fileSize: 'fileSize',
  width: 'width',
  height: 'height',
  searchTerm: 'searchTerm',
  tags: 'tags',
  pixabayId: 'pixabayId',
  pixabayUser: 'pixabayUser',
  usageCount: 'usageCount',
  lastUsedAt: 'lastUsedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.TagScalarFieldEnum = {
  id: 'id',
  name: 'name',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.StoryScalarFieldEnum = {
  id: 'id',
  authorId: 'authorId',
  title: 'title',
  topicPrompt: 'topicPrompt',
  tags: 'tags',
  storyType: 'storyType',
  characterSheet: 'characterSheet',
  artStyle: 'artStyle',
  exampleStory: 'exampleStory',
  showExampleToStudents: 'showExampleToStudents',
  status: 'status',
  shareToken: 'shareToken',
  dueAt: 'dueAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.StoryPanelScalarFieldEnum = {
  id: 'id',
  storyId: 'storyId',
  order: 'order',
  imageUrl: 'imageUrl',
  sceneDescription: 'sceneDescription',
  imagePrompt: 'imagePrompt',
  exampleSentence: 'exampleSentence',
  mouth: 'mouth'
};

exports.Prisma.StorySubmissionScalarFieldEnum = {
  id: 'id',
  storyId: 'storyId',
  studentName: 'studentName',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.StoryRecordingScalarFieldEnum = {
  id: 'id',
  submissionId: 'submissionId',
  panelOrder: 'panelOrder',
  audioUrl: 'audioUrl',
  mimeType: 'mimeType',
  durationMs: 'durationMs',
  envelope: 'envelope'
};

exports.Prisma.ThoughtChallengeScalarFieldEnum = {
  id: 'id',
  authorId: 'authorId',
  title: 'title',
  prompt: 'prompt',
  status: 'status',
  acceptingResponses: 'acceptingResponses',
  showGallery: 'showGallery',
  allowFunnyVoices: 'allowFunnyVoices',
  shareToken: 'shareToken',
  dueAt: 'dueAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ThoughtSubmissionScalarFieldEnum = {
  id: 'id',
  challengeId: 'challengeId',
  studentName: 'studentName',
  character: 'character',
  voiceEffect: 'voiceEffect',
  audioPath: 'audioPath',
  mimeType: 'mimeType',
  durationMs: 'durationMs',
  envelope: 'envelope',
  clientKey: 'clientKey',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.HomeworkAssignmentScalarFieldEnum = {
  id: 'id',
  authorId: 'authorId',
  quizId: 'quizId',
  title: 'title',
  shareToken: 'shareToken',
  dueAt: 'dueAt',
  acceptingResponses: 'acceptingResponses',
  showLeaderboard: 'showLeaderboard',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.HomeworkAttemptScalarFieldEnum = {
  id: 'id',
  assignmentId: 'assignmentId',
  studentName: 'studentName',
  clientKey: 'clientKey',
  mode: 'mode',
  status: 'status',
  queue: 'queue',
  correctCount: 'correctCount',
  answeredCount: 'answeredCount',
  percentage: 'percentage',
  durationMs: 'durationMs',
  livesLeft: 'livesLeft',
  timeLimitMs: 'timeLimitMs',
  questionStartedAt: 'questionStartedAt',
  extraLifeGranted: 'extraLifeGranted',
  endReason: 'endReason',
  reachedHundred: 'reachedHundred',
  timeToHundredMs: 'timeToHundredMs',
  startedAt: 'startedAt',
  finishedAt: 'finishedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.HomeworkAnswerScalarFieldEnum = {
  id: 'id',
  attemptId: 'attemptId',
  questionId: 'questionId',
  questionText: 'questionText',
  selectedAnswer: 'selectedAnswer',
  correctAnswer: 'correctAnswer',
  correct: 'correct',
  timeUsedMs: 'timeUsedMs',
  order: 'order'
};

exports.Prisma.BillingAccountScalarFieldEnum = {
  userId: 'userId',
  email: 'email',
  balance: 'balance',
  suspended: 'suspended',
  identityUpdatedAt: 'identityUpdatedAt',
  deletedAt: 'deletedAt',
  paddleCustomerId: 'paddleCustomerId',
  byok: 'byok',
  useOwnKeys: 'useOwnKeys',
  geminiCipher: 'geminiCipher',
  routerCipher: 'routerCipher',
  createdAt: 'createdAt'
};

exports.Prisma.CreditEntryScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  amount: 'amount',
  reason: 'reason',
  reference: 'reference',
  actor: 'actor',
  pending: 'pending',
  createdAt: 'createdAt'
};

exports.Prisma.BillingCheckoutScalarFieldEnum = {
  userId: 'userId',
  plan: 'plan',
  nonce: 'nonce',
  expiresAt: 'expiresAt',
  transactionId: 'transactionId',
  priceId: 'priceId',
  credits: 'credits'
};

exports.Prisma.BillingPaymentScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  priceId: 'priceId',
  subscription: 'subscription',
  plan: 'plan',
  amount: 'amount',
  currency: 'currency',
  credits: 'credits',
  refunded: 'refunded',
  disputed: 'disputed',
  reversed: 'reversed',
  createdAt: 'createdAt'
};

exports.Prisma.SortOrder = {
  asc: 'asc',
  desc: 'desc'
};

exports.Prisma.NullableJsonNullValueInput = {
  DbNull: Prisma.DbNull,
  JsonNull: Prisma.JsonNull
};

exports.Prisma.JsonNullValueInput = {
  JsonNull: Prisma.JsonNull
};

exports.Prisma.QueryMode = {
  default: 'default',
  insensitive: 'insensitive'
};

exports.Prisma.JsonNullValueFilter = {
  DbNull: Prisma.DbNull,
  JsonNull: Prisma.JsonNull,
  AnyNull: Prisma.AnyNull
};

exports.Prisma.NullsOrder = {
  first: 'first',
  last: 'last'
};
exports.QuestionType = exports.$Enums.QuestionType = {
  MULTIPLE_CHOICE: 'MULTIPLE_CHOICE',
  TRUE_FALSE: 'TRUE_FALSE',
  SHORT_ANSWER: 'SHORT_ANSWER',
  SORTING: 'SORTING',
  MATCHING: 'MATCHING',
  FILL_IN_THE_BLANK: 'FILL_IN_THE_BLANK',
  TWO_OPTIONS: 'TWO_OPTIONS',
  OPEN_ENDED: 'OPEN_ENDED'
};

exports.StoryStatus = exports.$Enums.StoryStatus = {
  DRAFT: 'DRAFT',
  READY: 'READY',
  ARCHIVED: 'ARCHIVED'
};

exports.StorySubmissionStatus = exports.$Enums.StorySubmissionStatus = {
  SUBMITTED: 'SUBMITTED',
  REVIEWED: 'REVIEWED'
};

exports.ThoughtChallengeStatus = exports.$Enums.ThoughtChallengeStatus = {
  DRAFT: 'DRAFT',
  READY: 'READY',
  ARCHIVED: 'ARCHIVED'
};

exports.ThoughtSubmissionStatus = exports.$Enums.ThoughtSubmissionStatus = {
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  HIDDEN: 'HIDDEN'
};

exports.HomeworkAttemptMode = exports.$Enums.HomeworkAttemptMode = {
  HOMEWORK: 'HOMEWORK',
  CHALLENGE: 'CHALLENGE'
};

exports.HomeworkAttemptStatus = exports.$Enums.HomeworkAttemptStatus = {
  IN_PROGRESS: 'IN_PROGRESS',
  FINISHED: 'FINISHED'
};

exports.HomeworkEndReason = exports.$Enums.HomeworkEndReason = {
  COMPLETE: 'COMPLETE',
  WRONG: 'WRONG',
  TIMEOUT: 'TIMEOUT',
  HUNDRED: 'HUNDRED'
};

exports.Prisma.ModelName = {
  Quiz: 'Quiz',
  QuizAgentRequest: 'QuizAgentRequest',
  QuizLike: 'QuizLike',
  QuizFavorite: 'QuizFavorite',
  Question: 'Question',
  LessonKit: 'LessonKit',
  StoredImage: 'StoredImage',
  Tag: 'Tag',
  Story: 'Story',
  StoryPanel: 'StoryPanel',
  StorySubmission: 'StorySubmission',
  StoryRecording: 'StoryRecording',
  ThoughtChallenge: 'ThoughtChallenge',
  ThoughtSubmission: 'ThoughtSubmission',
  HomeworkAssignment: 'HomeworkAssignment',
  HomeworkAttempt: 'HomeworkAttempt',
  HomeworkAnswer: 'HomeworkAnswer',
  BillingAccount: 'BillingAccount',
  CreditEntry: 'CreditEntry',
  BillingCheckout: 'BillingCheckout',
  BillingPayment: 'BillingPayment'
};

/**
 * This is a stub Prisma Client that will error at runtime if called.
 */
class PrismaClient {
  constructor() {
    return new Proxy(this, {
      get(target, prop) {
        let message
        const runtime = getRuntime()
        if (runtime.isEdge) {
          message = `PrismaClient is not configured to run in ${runtime.prettyName}. In order to run Prisma Client on edge runtime, either:
- Use Prisma Accelerate: https://pris.ly/d/accelerate
- Use Driver Adapters: https://pris.ly/d/driver-adapters
`;
        } else {
          message = 'PrismaClient is unable to run in this browser environment, or has been bundled for the browser (running in `' + runtime.prettyName + '`).'
        }
        
        message += `
If this is unexpected, please open an issue: https://pris.ly/prisma-prisma-bug-report`

        throw new Error(message)
      }
    })
  }
}

exports.PrismaClient = PrismaClient

Object.assign(exports, Prisma)
