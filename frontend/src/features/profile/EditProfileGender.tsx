import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { profileApi } from '../../api/profile';
import type { Profile } from '../../api/profileTypes';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import type { Gender } from '../../i18n/gender';
import { useUserStore } from '../../store/userStore';
import { PROFILE_QUERY_KEY } from '../onboarding/useProfile';

type GenderChoice = Gender | 'unset';

// Saves at once and changes the app's gendered words at once: the user
// store is updated before the answer, and put back if saving fails.
export default function EditProfileGender({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const setGender = useUserStore((state) => state.setGender);
  const [hasError, setHasError] = useState(false);
  const value: GenderChoice = profile.gender ?? 'unset';

  const save = useMutation({
    mutationFn: (choice: GenderChoice) =>
      profileApi.updateProfile({ gender: choice === 'unset' ? null : choice }),
    onMutate: () => {
      setHasError(false);
      return { previous: profile.gender ?? null };
    },
    onSuccess: (updated) => queryClient.setQueryData(PROFILE_QUERY_KEY, updated),
    onError: (_error, _choice, context) => {
      setGender(context?.previous ?? null);
      setHasError(true);
    },
  });

  function handleSelect(choice: GenderChoice) {
    setGender(choice === 'unset' ? null : choice);
    save.mutate(choice);
  }

  return (
    <section className="fc-card" aria-labelledby="edit-profile-gender">
      <h2 id="edit-profile-gender" className="fc-card__title">
        {t('profile.edit.gender.label')}
      </h2>
      <BaseSegmentedControl<GenderChoice>
        label={t('profile.edit.gender.label')}
        value={value}
        onSelect={handleSelect}
        options={[
          { value: 'female', label: t('profile.edit.gender.female') },
          { value: 'male', label: t('profile.edit.gender.male') },
          { value: 'unset', label: t('profile.edit.gender.unset') },
        ]}
      />
      <span className="fc-field__hint">{t('profile.edit.gender.hint')}</span>
      {hasError ? (
        <p className="fc-field__error" role="alert">
          {t('profile.saveError')}
        </p>
      ) : null}
    </section>
  );
}
