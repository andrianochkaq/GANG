import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { profileApi } from '../../api/profile';
import BaseColorPicker from '../../components/ui/BaseColorPicker';
import { useThemeStore } from '../../store/themeStore';
import { THEMES, isThemeId, type ThemeId } from '../../theme/themes';
import { PROFILE_QUERY_KEY } from '../onboarding/useProfile';

type ProfilePageColorProps = {
  // The colour saved on the backend; the picker returns to it after an error.
  savedThemeId: ThemeId;
  onError: () => void;
};

// The app colour row: opens the swatches; a tap recolours the app and saves.
export default function ProfilePageColor({ savedThemeId, onError }: ProfilePageColorProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const themeId = useThemeStore((state) => state.themeId);
  const setThemeId = useThemeStore((state) => state.setThemeId);
  const [isOpen, setIsOpen] = useState(false);

  const save = useMutation({
    mutationFn: (nextThemeId: ThemeId) => profileApi.updateProfile({ themeColor: nextThemeId }),
    onSuccess: (profile) => {
      queryClient.setQueryData(PROFILE_QUERY_KEY, profile);
      setThemeId(profile.themeColor);
    },
    onError: () => {
      setThemeId(savedThemeId);
      onError();
    },
  });

  const options = THEMES.map((theme) => ({
    id: theme.id,
    label: t(`theme.colors.${theme.id}`),
    swatch: theme.swatch,
  }));

  function handleChange(id: string) {
    if (isThemeId(id) && id !== themeId) {
      setThemeId(id);
      save.mutate(id);
    }
  }

  return (
    <>
      <button
        type="button"
        className="fc-listrow"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((isNowOpen) => !isNowOpen)}
      >
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.features.color')}</span>
        </span>
        <span className="fc-listrow__value">{t(`theme.colors.${themeId}`)}</span>
      </button>
      {isOpen ? (
        <BaseColorPicker
          options={options}
          value={themeId}
          onChange={handleChange}
          label={t('onboarding.color.paletteLabel')}
        />
      ) : null}
    </>
  );
}
