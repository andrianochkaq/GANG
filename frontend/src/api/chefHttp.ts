import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import type {
  ChefApi,
  ChefConversation,
  ChefConversationSummary,
  ChefMessage,
  ChefRecipe,
  ChefRecipeView,
} from './chefTypes';
import { apiClient } from './client';

export const CHEF_CONVERSATIONS_PATH = '/api/chef/conversations/';
export const CHEF_RECIPE_VIEWS_PATH = '/api/chef/recipe-views/';

export function conversationPath(conversationId: string): string {
  return `${CHEF_CONVERSATIONS_PATH}${encodeURIComponent(conversationId)}/`;
}

export function recipeViewPath(recipeViewId: string): string {
  return `${CHEF_RECIPE_VIEWS_PATH}${encodeURIComponent(recipeViewId)}/`;
}

const numberSchema = z.union([z.number(), z.string()]).transform(Number);

const ingredientSchema = z.object({
  name: z.string(),
  quantity: numberSchema.nullable().optional(),
  unit: z.string().nullable().optional(),
  in_fridge: z.boolean(),
  hint: z.string().nullable().optional(),
});

const recipeSchema = z.object({
  title: z.string(),
  servings: z.number(),
  minutes: z.number(),
  ingredients: z.array(ingredientSchema),
  steps: z.array(z.string()),
  missing_items: z.array(z.string()).optional(),
  taste_warning: z.string().nullable().optional(),
  kcal: numberSchema.optional(),
});

const messageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  recipes: z.array(z.unknown()).nullable().optional(),
  created_at: z.string(),
});

const conversationSchema = z.object({
  id: z.string(),
  fridge: z.string(),
  created_at: z.string(),
  messages: z.array(z.unknown()).optional(),
});

const recipeViewSchema = z.object({
  id: z.string(),
  message: z.string(),
  fridge: z.string(),
  recipe: z.unknown().optional(),
  recipe_index: z.number(),
  title: z.string(),
  is_cooked: z.boolean().nullable(),
});

// A recipe that does not follow the schema is left out, not the whole message.
function toRecipe(data: unknown): ChefRecipe | null {
  const parsed = recipeSchema.safeParse(data);
  if (!parsed.success) return null;
  const recipe = parsed.data;
  return {
    title: recipe.title,
    servings: recipe.servings,
    minutes: recipe.minutes,
    ingredients: recipe.ingredients.map((ingredient) => ({
      name: ingredient.name,
      quantity: ingredient.quantity ?? null,
      unit: ingredient.unit ?? null,
      inFridge: ingredient.in_fridge,
      hint: ingredient.hint || null,
    })),
    steps: recipe.steps,
    missingItems: recipe.missing_items ?? [],
    tasteWarning: recipe.taste_warning || null,
    kcal: recipe.kcal ?? 0,
  };
}

export function toChefMessage(data: unknown): ChefMessage {
  const message = messageSchema.parse(data);
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    recipes: (message.recipes ?? [])
      .map(toRecipe)
      .filter((recipe): recipe is ChefRecipe => recipe !== null),
    createdAt: message.created_at,
  };
}

export function toChefConversation(data: unknown): ChefConversation {
  const conversation = conversationSchema.parse(data);
  return {
    id: conversation.id,
    fridge: conversation.fridge,
    createdAt: conversation.created_at,
    messages: (conversation.messages ?? []).map(toChefMessage),
  };
}

function toSummary(data: unknown): ChefConversationSummary {
  const conversation = toChefConversation(data);
  return { id: conversation.id, fridge: conversation.fridge, createdAt: conversation.createdAt };
}

export function toRecipeView(data: unknown): ChefRecipeView {
  const view = recipeViewSchema.parse(data);
  return {
    id: view.id,
    message: view.message,
    fridge: view.fridge,
    recipe: toRecipe(view.recipe),
    recipeIndex: view.recipe_index,
    title: view.title,
    isCooked: view.is_cooked,
  };
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw toAuthApiError(error);
  }
}

// The Chef thinks for a while: one answer may take far longer than 10 s.
const CHEF_ANSWER_TIMEOUT_MS = 90_000;

export const httpChefApi: ChefApi = {
  listConversations(fridgeId) {
    return call(async () => {
      const response = await apiClient.get(CHEF_CONVERSATIONS_PATH, {
        params: { fridge: fridgeId },
      });
      const page = z.object({ results: z.array(z.unknown()) }).parse(response.data);
      return page.results.map(toSummary);
    });
  },
  startConversation(fridgeId) {
    return call(async () => {
      const response = await apiClient.post(CHEF_CONVERSATIONS_PATH, { fridge: fridgeId });
      return toChefConversation(response.data);
    });
  },
  getConversation(conversationId) {
    return call(async () => {
      const response = await apiClient.get(conversationPath(conversationId));
      return toChefConversation(response.data);
    });
  },
  sendMessage(conversationId, text) {
    return call(async () => {
      const response = await apiClient.post(
        `${conversationPath(conversationId)}messages/`,
        { text },
        { timeout: CHEF_ANSWER_TIMEOUT_MS },
      );
      const data = z
        .object({ user_message: z.unknown(), assistant_message: z.unknown() })
        .parse(response.data);
      return {
        userMessage: toChefMessage(data.user_message),
        assistantMessage: toChefMessage(data.assistant_message),
      };
    });
  },
  recordRecipeView(messageId, recipeIndex) {
    return call(async () => {
      const response = await apiClient.post(CHEF_RECIPE_VIEWS_PATH, {
        message: messageId,
        recipe_index: recipeIndex,
      });
      return toRecipeView(response.data);
    });
  },
  listPendingRecipeViews() {
    return call(async () => {
      const response = await apiClient.get(`${CHEF_RECIPE_VIEWS_PATH}pending/`);
      const data = z.object({ recipe_views: z.array(z.unknown()) }).parse(response.data);
      return data.recipe_views.map(toRecipeView);
    });
  },
  answerRecipeView(recipeViewId, isCooked) {
    return call(async () => {
      const response = await apiClient.post(`${recipeViewPath(recipeViewId)}answer/`, {
        is_cooked: isCooked,
      });
      return toRecipeView(response.data);
    });
  },
};
