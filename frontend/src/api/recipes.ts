import { isAuthMockEnabled } from './auth';
import { httpRecipesApi } from './recipesHttp';
import { createMockRecipesApi } from './recipesMock';
import type { RecipesApi } from './recipesTypes';

// VITE_AUTH_MOCK=true runs the Recipe Journal without the backend.
export const recipesApi: RecipesApi = isAuthMockEnabled(import.meta.env.VITE_AUTH_MOCK)
  ? createMockRecipesApi()
  : httpRecipesApi;
