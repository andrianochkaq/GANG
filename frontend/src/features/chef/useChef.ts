import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { chefApi } from '../../api/chef';
import type { ChefConversation, ChefMessage } from '../../api/chefTypes';
import { recipesApi } from '../../api/recipes';
import { fridgeQueryKey } from '../fridges/useFridges';
import { useCookedPromptStore } from './cookedPromptStore';

export function chefKey(fridgeId: string, ...parts: readonly unknown[]) {
  return fridgeQueryKey(fridgeId, 'chef', ...parts);
}

const PENDING_ID_PREFIX = 'pending-';

export function isPendingMessage(message: ChefMessage): boolean {
  return message.id.startsWith(PENDING_ID_PREFIX);
}

// The conversation on screen: the newest one of the fridge, a new one when
// there is none, or the one the person just started. `skipOpening` is set
// when the screen starts a fresh chat itself (Cook with this), so no extra
// empty conversation is made first.
export function useChefConversation(fridgeId: string | undefined, skipOpening: boolean) {
  const queryClient = useQueryClient();
  const [started, setStarted] = useState<{ fridgeId: string; id: string } | null>(null);
  const startedId = started && started.fridgeId === fridgeId ? started.id : null;

  const opening = useQuery({
    queryKey: chefKey(fridgeId ?? 'none', 'opening'),
    queryFn: async () => {
      const [latest] = await chefApi.listConversations(fridgeId as string);
      if (latest) return latest.id;
      const conversation = await chefApi.startConversation(fridgeId as string);
      queryClient.setQueryData(
        chefKey(conversation.fridge, 'conversation', conversation.id),
        conversation,
      );
      return conversation.id;
    },
    enabled: Boolean(fridgeId) && !skipOpening && !startedId,
    staleTime: Infinity,
  });

  const conversationId = startedId ?? opening.data ?? null;

  const conversation = useQuery({
    queryKey: chefKey(fridgeId ?? 'none', 'conversation', conversationId ?? 'none'),
    queryFn: () => chefApi.getConversation(conversationId as string),
    enabled: Boolean(fridgeId && conversationId),
    staleTime: Infinity,
  });

  const startNew = useMutation({
    mutationFn: () => chefApi.startConversation(fridgeId as string),
    onSuccess: (created) => {
      queryClient.setQueryData(chefKey(created.fridge, 'conversation', created.id), created);
      setStarted({ fridgeId: created.fridge, id: created.id });
    },
  });

  return {
    conversationId,
    conversation,
    isOpening: opening.isPending && opening.fetchStatus !== 'idle',
    openingError: opening.error,
    startNew,
  };
}

type SendVariables = { conversationId: string; text: string };

// Sends a message: it shows at once, the Chef's answer replaces the
// typing dots when it comes, and a failure takes the message back out.
export function useSendChefMessage(fridgeId: string) {
  const queryClient = useQueryClient();
  const key = (conversationId: string) => chefKey(fridgeId, 'conversation', conversationId);

  function update(conversationId: string, change: (messages: ChefMessage[]) => ChefMessage[]) {
    queryClient.setQueryData<ChefConversation>(key(conversationId), (current) =>
      current ? { ...current, messages: change(current.messages) } : current,
    );
  }

  return useMutation({
    mutationFn: ({ conversationId, text }: SendVariables) =>
      chefApi.sendMessage(conversationId, text),
    onMutate: ({ conversationId, text }) => {
      const pending: ChefMessage = {
        id: `${PENDING_ID_PREFIX}${Date.now()}`,
        role: 'user',
        text,
        recipes: [],
        createdAt: new Date().toISOString(),
      };
      update(conversationId, (messages) => [...messages, pending]);
      return { pendingId: pending.id };
    },
    onSuccess: (pair, { conversationId }, context) => {
      update(conversationId, (messages) => [
        ...messages.filter((row) => row.id !== context?.pendingId),
        pair.userMessage,
        pair.assistantMessage,
      ]);
      // "Did you cook this?" (FC-506) asks about the recipes shown in the last 24 h.
      pair.assistantMessage.recipes.forEach((_recipe, index) => {
        void chefApi.recordRecipeView(pair.assistantMessage.id, index).catch(() => undefined);
      });
    },
    onError: (_error, { conversationId }, context) => {
      update(conversationId, (messages) => messages.filter((row) => row.id !== context?.pendingId));
    },
  });
}

// The Recipe Journal list (FC-803 reads it); a save makes it stale.
export const RECIPES_KEY = ['recipes'] as const;
// Which Chef cards were saved, card key → journal recipe id. The chat does
// not say it, so it lives here for the session; saving the same card again
// is safe anyway, the backend gives the first copy back.
const SAVED_CHEF_RECIPES_KEY = ['chef-saved-recipes'] as const;
type SavedChefRecipes = Record<string, string>;

export function chefCardKey(messageId: string, recipeIndex: number): string {
  return `${messageId}:${recipeIndex}`;
}

export function useSavedChefRecipes(): SavedChefRecipes {
  const saved = useQuery({
    queryKey: SAVED_CHEF_RECIPES_KEY,
    queryFn: (): SavedChefRecipes => ({}),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return saved.data ?? {};
}

type SaveVariables = { messageId: string; recipeIndex: number };

// Save to Recipe Journal on a Chef card (FC-805).
export function useSaveChefRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, recipeIndex }: SaveVariables) =>
      recipesApi.saveChefRecipe(messageId, recipeIndex),
    onSuccess: ({ recipe }, { messageId, recipeIndex }) => {
      queryClient.setQueryData<SavedChefRecipes>(SAVED_CHEF_RECIPES_KEY, (saved) => ({
        ...saved,
        [chefCardKey(messageId, recipeIndex)]: recipe.id,
      }));
      void queryClient.invalidateQueries({ queryKey: RECIPES_KEY });
    },
  });
}

// The "I cooked it" button: the recipe view (made when the answer came)
// is fetched again and "Did you cook this?" opens with yes picked.
export function useCookedButton() {
  const ask = useCookedPromptStore((state) => state.ask);
  return useMutation({
    mutationFn: ({ messageId, recipeIndex }: { messageId: string; recipeIndex: number }) =>
      chefApi.recordRecipeView(messageId, recipeIndex),
    onSuccess: (view) => ask({ view, isCooked: true }),
  });
}
