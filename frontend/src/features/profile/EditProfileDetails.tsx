import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { profileApi } from '../../api/profile';
import type { Profile } from '../../api/profileTypes';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import { PROFILE_QUERY_KEY } from '../onboarding/useProfile';

export const EDIT_PROFILE_FORM_ID = 'edit-profile-form';

// Name and nickname. The save button is the screen's one primary
// action and sits at the bottom of the page, linked to this form by id.
export default function EditProfileDetails({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile.name ?? '');
  const [nickname, setNickname] = useState(profile.nickname ?? '');

  const save = useMutation({
    mutationFn: () => profileApi.updateProfile({ name: name.trim(), nickname: nickname.trim() }),
    onSuccess: (updated) => queryClient.setQueryData(PROFILE_QUERY_KEY, updated),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save.isPending) {
      save.mutate();
    }
  }

  return (
    <form
      id={EDIT_PROFILE_FORM_ID}
      className="fc-card"
      onSubmit={handleSubmit}
      aria-label={t('profile.edit.details.title')}
      noValidate
    >
      <div className="fc-field">
        <label htmlFor="edit-profile-name" className="fc-field__label">
          {t('profile.edit.details.nameLabel')}
        </label>
        <input
          id="edit-profile-name"
          className="fc-input"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            save.reset();
          }}
        />
      </div>
      <div className="fc-field">
        <label htmlFor="edit-profile-nickname" className="fc-field__label">
          {t('profile.edit.details.nicknameLabel')}
        </label>
        <input
          id="edit-profile-nickname"
          className="fc-input"
          type="text"
          autoComplete="nickname"
          value={nickname}
          onChange={(event) => {
            setNickname(event.target.value);
            save.reset();
          }}
          aria-describedby="edit-profile-nickname-hint"
        />
        <span className="fc-field__hint" id="edit-profile-nickname-hint">
          {t('profile.edit.details.nicknameHint')}
        </span>
      </div>
      <AuthErrorMessage error={save.error} />
      {save.isSuccess ? (
        <p className="fc-field__hint" role="status">
          {t('profile.edit.details.saved')}
        </p>
      ) : null}
    </form>
  );
}
