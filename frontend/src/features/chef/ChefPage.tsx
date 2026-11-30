import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { ChefMessage, ChefRecipe } from '../../api/chefTypes';
import { MAX_CHEF_MESSAGE_LENGTH } from '../../api/chefTypes';
import NavIcon from '../../components/layout/NavIcon';
import { useCurrentFridge } from '../fridges/useFridges';
import AddMissingSheet from './AddMissingSheet';
import { toShoppingItems } from './chefFormat';
import OnHandPanel from './OnHandPanel';
import RecipeCard from './RecipeCard';
import {
  chefCardKey,
  isPendingMessage,
  useChefConversation,
  useCookedButton,
  useSavedChefRecipes,
  useSaveChefRecipe,
  useSendChefMessage,
} from './useChef';

// What "Cook with this" (Use First, the edit screen) hands over.
export type ChefLocationState = { prompt?: string } | null;

const QUICK_REPLIES = ['breakfast', 'expiring', 'sweet'] as const;

type RecipeRef = { messageId: string; index: number; recipe: ChefRecipe };

// The AI Chef chat (boards AI3, DAI). It opens the fridge's newest
// conversation, or a fresh one with the product in the first message when
// it comes from "Cook with this".
export default function ChefPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const fridge = useCurrentFridge();
  const fridgeId = fridge?.id;
  const handedPrompt = (location.state as ChefLocationState)?.prompt?.trim() || null;
  const promptRef = useRef<string | null>(handedPrompt);
  const { conversationId, conversation, isOpening, openingError, startNew } = useChefConversation(
    fridgeId,
    Boolean(promptRef.current),
  );
  const send = useSendChefMessage(fridgeId ?? '');
  const cookedButton = useCookedButton();
  const saveRecipe = useSaveChefRecipe();
  const savedRecipes = useSavedChefRecipes();
  const savingKey =
    saveRecipe.isPending && saveRecipe.variables
      ? chefCardKey(saveRecipe.variables.messageId, saveRecipe.variables.recipeIndex)
      : null;
  const saveFailedKey =
    saveRecipe.isError && saveRecipe.variables
      ? chefCardKey(saveRecipe.variables.messageId, saveRecipe.variables.recipeIndex)
      : null;
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, string>>({});
  const [missingFor, setMissingFor] = useState<RecipeRef | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const messages = conversation.data?.messages ?? [];
  const hasAsked = messages.some((message) => message.role === 'user');

  function say(text: string, id = conversationId) {
    const body = text.trim();
    if (!body || !id || send.isPending) return;
    setSendError(null);
    send.mutate(
      { conversationId: id, text: body },
      {
        onError: (error) => {
          const message = getAuthErrorMessageKey(error);
          setSendError(t(message.key, { detail: message.detail }));
          setDraft((current) => current || body);
        },
      },
    );
  }

  // "Cook with this": a fresh chat whose first message names the product.
  useEffect(() => {
    const prompt = promptRef.current;
    if (!prompt || !fridgeId || startNew.isPending) return;
    promptRef.current = null;
    navigate(location.pathname, { replace: true, state: null });
    startNew.mutate(undefined, { onSuccess: (created) => say(prompt, created.id) });
    // Runs once, when the fridge is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fridgeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, send.isPending]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const body = draft;
    setDraft('');
    say(body);
  }

  function cook({ messageId, index }: RecipeRef) {
    cookedButton.mutate({ messageId, recipeIndex: index });
  }

  function renderMessage(message: ChefMessage) {
    const isUser = message.role === 'user';
    return (
      <li key={message.id} className={`fc-chat__item fc-chat__item--${message.role}`}>
        {message.text && (
          <p
            className={`fc-bubble ${isUser ? 'fc-bubble--user' : 'fc-bubble--chef'}${
              isPendingMessage(message) ? ' fc-bubble--pending' : ''
            }`}
          >
            <span className="fc-sr">{t(isUser ? 'chef.you' : 'chef.name')}: </span>
            {message.text}
          </p>
        )}
        {message.recipes.map((recipe, index) => {
          const ref = { messageId: message.id, index, recipe };
          const key = chefCardKey(message.id, index);
          return (
            <RecipeCard
              key={key}
              recipe={recipe}
              isMarkingCooked={cookedButton.isPending}
              addedNote={added[key] ?? null}
              saveState={savedRecipes[key] ? 'saved' : savingKey === key ? 'saving' : 'idle'}
              isSaveFailed={saveFailedKey === key}
              onSave={() => saveRecipe.mutate({ messageId: message.id, recipeIndex: index })}
              onCooked={() => cook(ref)}
              onOtherIdea={() => say(t('chef.otherIdeaPrompt', { title: recipe.title }))}
              onAddMissing={() => setMissingFor(ref)}
            />
          );
        })}
      </li>
    );
  }

  const isLoading = !fridge || isOpening || conversation.isPending || startNew.isPending;
  const loadError = openingError ?? conversation.error;

  return (
    <section className="fc-chef" aria-labelledby="chef-title">
      <div className="fc-chef__main">
        <header className="fc-chef__head">
          <div className="fc-chef__heading">
            <h1 id="chef-title" className="fc-chef__title">
              <NavIcon name="chef" />
              {t('chef.title')}
            </h1>
            <p className="fc-chef__subtitle">{t('chef.subtitle')}</p>
          </div>
          <button
            type="button"
            className="fc-btn fc-btn--sm fc-btn--neutral"
            disabled={isLoading || send.isPending}
            onClick={() => startNew.mutate()}
          >
            <NavIcon name="plus" />
            {t('chef.newChat')}
          </button>
        </header>

        {isLoading && !loadError && <p className="fc-fridge__status">{t('chef.loading')}</p>}
        {loadError && (
          <p className="fc-fridge__status" role="alert">
            {t('chef.loadError')}
          </p>
        )}

        {!isLoading && !loadError && (
          <ol className="fc-chat" role="log" aria-live="polite" aria-label={t('chef.logLabel')}>
            {messages.map(renderMessage)}
            {!hasAsked && (
              <li className="fc-chat__item fc-chat__item--chips">
                <div className="fc-chips" role="group" aria-label={t('chef.quickLabel')}>
                  {QUICK_REPLIES.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      className="fc-chip fc-chip--neutral"
                      disabled={send.isPending}
                      onClick={() => say(t(`chef.quick.${reply}`))}
                    >
                      {t(`chef.quick.${reply}`)}
                    </button>
                  ))}
                </div>
              </li>
            )}
            {send.isPending && (
              <li className="fc-chat__item fc-chat__item--assistant">
                <p className="fc-bubble fc-bubble--chef fc-typing" role="status">
                  <span className="fc-sr">{t('chef.typing')}</span>
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                </p>
              </li>
            )}
          </ol>
        )}
        <div ref={endRef} />

        <form className="fc-chef__composer" onSubmit={handleSubmit}>
          {sendError && (
            <p className="fc-field__error" role="alert">
              {sendError}
            </p>
          )}
          <div className="fc-askbar">
            <label htmlFor="chef-ask" className="fc-sr">
              {t('chef.inputLabel')}
            </label>
            <input
              id="chef-ask"
              className="fc-askbar__input"
              placeholder={t('chef.inputPlaceholder')}
              autoComplete="off"
              maxLength={MAX_CHEF_MESSAGE_LENGTH}
              value={draft}
              disabled={!conversationId}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="submit"
              className="fc-askbar__send"
              aria-label={t('chef.send')}
              disabled={!conversationId || !draft.trim() || send.isPending}
            >
              <NavIcon name="send" />
            </button>
          </div>
          <p className="fc-chef__disclaimer">{t('chef.disclaimer')}</p>
        </form>
      </div>

      <OnHandPanel fridgeId={fridgeId} />

      {missingFor && fridgeId && (
        <AddMissingSheet
          fridgeId={fridgeId}
          items={toShoppingItems(missingFor.recipe)}
          onClose={() => setMissingFor(null)}
          onDone={(listName) => {
            const key = chefCardKey(missingFor.messageId, missingFor.index);
            setAdded((current) => ({
              ...current,
              [key]: t('chef.missing.done', {
                count: missingFor.recipe.missingItems.length,
                name: listName,
              }),
            }));
            setMissingFor(null);
          }}
        />
      )}
    </section>
  );
}
