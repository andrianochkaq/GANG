import { create } from 'zustand';

import type { ChefRecipeView } from '../../api/chefTypes';

// One "Did you cook this?" question; `isCooked` is set when the person
// already said yes (the "I cooked it" button on a recipe card).
export type CookedRequest = { view: ChefRecipeView; isCooked?: boolean };

type CookedPromptState = {
  queue: CookedRequest[];
  // The user whose pending recipes were already asked about this session.
  askedFor: string | null;
  ask: (request: CookedRequest) => void;
  askPending: (userId: string, views: ChefRecipeView[]) => void;
  done: () => void;
};

// The questions waiting to be shown, one at a time (CookedPromptHost).
export const useCookedPromptStore = create<CookedPromptState>((set) => ({
  queue: [],
  askedFor: null,
  ask: (request) =>
    set((state) => ({
      // A button press goes first and replaces the same recipe in the queue.
      queue: [request, ...state.queue.filter((row) => row.view.id !== request.view.id)],
    })),
  askPending: (userId, views) =>
    set((state) => {
      const known = new Set(state.queue.map((row) => row.view.id));
      const added = views.filter((view) => view.recipe && !known.has(view.id));
      return { askedFor: userId, queue: [...state.queue, ...added.map((view) => ({ view }))] };
    }),
  done: () => set((state) => ({ queue: state.queue.slice(1) })),
}));
