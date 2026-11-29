// The AI Chef API (/api/chef/, FC-501 to FC-503 and FC-505).

export type ChefIngredient = {
  name: string;
  // Both may be missing, for "salt to taste".
  quantity: number | null;
  // As the Chef wrote it, in Ukrainian (grams, pieces, a tablespoon).
  unit: string | null;
  inFridge: boolean;
  // A verified spoon measure (FC-503), or null when there is none.
  hint: string | null;
};

export type ChefRecipe = {
  title: string;
  servings: number;
  minutes: number;
  ingredients: ChefIngredient[];
  steps: string[];
  // Every ingredient that is not in the fridge, plus what the Chef listed.
  missingItems: string[];
  // Why the taste may differ (a swap, a missing ingredient), or null.
  tasteWarning: string | null;
  // One serving.
  kcal: number;
};

export type ChefRole = 'user' | 'assistant';

export type ChefMessage = {
  id: string;
  role: ChefRole;
  text: string;
  // Empty for the person's messages.
  recipes: ChefRecipe[];
  createdAt: string;
};

export type ChefConversation = {
  id: string;
  fridge: string;
  createdAt: string;
  // The oldest first; the first one is the Chef's greeting.
  messages: ChefMessage[];
};

export type ChefConversationSummary = Omit<ChefConversation, 'messages'>;

export type ChefMessagePair = { userMessage: ChefMessage; assistantMessage: ChefMessage };

// An opened recipe, for the "Did you cook this?" question (FC-505 / FC-506).
export type ChefRecipeView = {
  id: string;
  message: string;
  // The fridge of the conversation: what gets written off.
  fridge: string;
  recipeIndex: number;
  title: string;
  // The recipe as the Chef wrote it; null if it no longer reads.
  recipe: ChefRecipe | null;
  isCooked: boolean | null;
};

export interface ChefApi {
  // The newest first.
  listConversations(fridgeId: string): Promise<ChefConversationSummary[]>;
  startConversation(fridgeId: string): Promise<ChefConversation>;
  getConversation(conversationId: string): Promise<ChefConversation>;
  sendMessage(conversationId: string, text: string): Promise<ChefMessagePair>;
  recordRecipeView(messageId: string, recipeIndex: number): Promise<ChefRecipeView>;
  answerRecipeView(recipeViewId: string, isCooked: boolean): Promise<ChefRecipeView>;
  // Opened in the last 24 h and not answered yet, the newest first.
  listPendingRecipeViews(): Promise<ChefRecipeView[]>;
}

// ChefMessageCreateSerializer.text max_length.
export const MAX_CHEF_MESSAGE_LENGTH = 2000;
