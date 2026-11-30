import i18n from '../i18n';
import { AuthApiError } from './authErrors';
import type {
  ChefApi,
  ChefConversation,
  ChefMessage,
  ChefRecipe,
  ChefRecipeView,
} from './chefTypes';

// In-memory stand-in for /api/chef/, switched on with VITE_AUTH_MOCK=true.
// Every answer offers one recipe; its texts live in uk.json (chef.mock).
const RESPONSE_DELAY_MS = 900;

let conversations = new Map<string, ChefConversation>();
let views = new Map<string, ChefRecipeView>();
let isUnavailable = false;
let nextId = 1;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function newId(): string {
  return `00000000-0000-4000-b000-${String(nextId++).padStart(12, '0')}`;
}

function text(key: string): string {
  return i18n.t(`chef.mock.${key}`);
}

function unit(name: string): string {
  return i18n.t(`fridge.units.${name}`);
}

function sampleRecipe(): ChefRecipe {
  return {
    title: text('recipeTitle'),
    servings: 2,
    minutes: 20,
    ingredients: [
      { name: text('yogurt'), quantity: 300, unit: unit('g'), inFridge: true, hint: null },
      { name: text('eggs'), quantity: 2, unit: unit('pcs'), inFridge: true, hint: null },
      { name: text('flour'), quantity: 60, unit: unit('g'), inFridge: false, hint: null },
      {
        name: text('sugar'),
        quantity: 5,
        unit: unit('g'),
        inFridge: true,
        hint: text('sugarHint'),
      },
    ],
    steps: [text('step1'), text('step2'), text('step3')],
    missingItems: [text('flour')],
    tasteWarning: text('tasteWarning'),
    kcal: 320,
  };
}

function message(role: ChefMessage['role'], body: string, recipes: ChefRecipe[] = []): ChefMessage {
  return { id: newId(), role, text: body, recipes, createdAt: new Date().toISOString() };
}

function copy(conversation: ChefConversation): ChefConversation {
  return { ...conversation, messages: conversation.messages.map((row) => ({ ...row })) };
}

// `unavailable` makes every message fail as the backend does without an AI key.
export function resetChefMock(options: { unavailable?: boolean } = {}): void {
  conversations = new Map();
  views = new Map();
  isUnavailable = options.unavailable ?? false;
}

// One recipe of a mock Chef answer, for the mock Recipe Journal (FC-805).
export function findMockChefRecipe(messageId: string, recipeIndex: number): ChefRecipe | null {
  for (const conversation of conversations.values()) {
    const found = conversation.messages.find((row) => row.id === messageId);
    if (found) return found.recipes[recipeIndex] ?? null;
  }
  return null;
}

export function createMockChefApi(delayMs = RESPONSE_DELAY_MS): ChefApi {
  function find(conversationId: string): ChefConversation {
    const conversation = conversations.get(conversationId);
    if (!conversation) throw new AuthApiError('unknown', { status: 404 });
    return conversation;
  }

  return {
    async listConversations(fridgeId) {
      await wait(delayMs / 3);
      return [...conversations.values()]
        .filter((row) => row.fridge === fridgeId)
        .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
        .map((row) => ({ id: row.id, fridge: row.fridge, createdAt: row.createdAt }));
    },
    async startConversation(fridgeId) {
      await wait(delayMs / 3);
      const conversation: ChefConversation = {
        id: newId(),
        fridge: fridgeId,
        createdAt: new Date(Date.now() + nextId).toISOString(),
        messages: [message('assistant', text('greeting'))],
      };
      conversations.set(conversation.id, conversation);
      return copy(conversation);
    },
    async getConversation(conversationId) {
      await wait(delayMs / 3);
      return copy(find(conversationId));
    },
    async sendMessage(conversationId, body) {
      await wait(delayMs);
      const conversation = find(conversationId);
      if (isUnavailable) {
        throw new AuthApiError('chef_unavailable', { detail: text('unavailable'), status: 503 });
      }
      const userMessage = message('user', body);
      const assistantMessage = message('assistant', text('reply'), [sampleRecipe()]);
      conversation.messages.push(userMessage, assistantMessage);
      return { userMessage: { ...userMessage }, assistantMessage: { ...assistantMessage } };
    },
    async recordRecipeView(messageId, recipeIndex) {
      await wait(delayMs / 3);
      const existing = [...views.values()].find(
        (row) => row.message === messageId && row.recipeIndex === recipeIndex,
      );
      if (existing) return { ...existing };
      const conversation = [...conversations.values()].find((row) =>
        row.messages.some((message) => message.id === messageId),
      );
      const recipe =
        conversation?.messages.find((message) => message.id === messageId)?.recipes[recipeIndex] ??
        null;
      if (!conversation || !recipe) throw new AuthApiError('recipe_not_found', { status: 404 });
      const view: ChefRecipeView = {
        id: newId(),
        message: messageId,
        fridge: conversation.fridge,
        recipeIndex,
        title: recipe.title,
        recipe,
        isCooked: null,
      };
      views.set(view.id, view);
      return { ...view };
    },
    async listPendingRecipeViews() {
      await wait(delayMs / 3);
      return [...views.values()]
        .filter((view) => view.isCooked === null)
        .reverse()
        .map((view) => ({ ...view }));
    },
    async answerRecipeView(recipeViewId, isCooked) {
      await wait(delayMs / 3);
      const view = views.get(recipeViewId);
      if (!view) throw new AuthApiError('unknown', { status: 404 });
      if (view.isCooked !== null) {
        throw new AuthApiError('recipe_already_answered', { status: 400 });
      }
      const answered = { ...view, isCooked };
      views.set(recipeViewId, answered);
      return { ...answered };
    },
  };
}
