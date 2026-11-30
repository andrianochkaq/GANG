import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { authApi } from '../../api/auth';
import { useAuthStore } from '../../store/authStore';

// The two bottom buttons of the Profile3 board. Both end the session; the
// login screen then lets the person sign in with another account.
export default function ProfilePageActions() {
  const { t } = useTranslation();
  const clearSession = useAuthStore((state) => state.clearSession);

  const logout = useMutation({
    mutationFn: () => authApi.logout(),
    // The session ends here even if the server could not be reached.
    onSettled: () => clearSession(),
  });

  function handleLogout() {
    if (!logout.isPending) {
      logout.mutate();
    }
  }

  return (
    <div className="fc-actions2">
      <button type="button" className="fc-btn fc-btn--plain" onClick={handleLogout}>
        {t('profile.actions.switchAccount')}
      </button>
      <button type="button" className="fc-btn fc-btn--danger" onClick={handleLogout}>
        {t('profile.actions.logout')}
      </button>
    </div>
  );
}
