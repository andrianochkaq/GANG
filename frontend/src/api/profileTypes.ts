import type { Gender } from '../i18n/gender';
import type { ThemeId } from '../theme/themes';

// The part of /api/me/ that onboarding, the theme and the app shell need.
export type Profile = {
  // The user id; marks what this person added in a shared fridge.
  id?: string;
  // How the home screen greets the user; both may be empty.
  name?: string;
  nickname?: string;
  // Only accounts that signed up or linked an email have one; the profile
  // shows the change-password row for them alone.
  email?: string;
  // Linked phone (E.164) and Telegram; the Edit profile screen lists them
  // next to the email as the ways to sign in.
  phone?: string;
  isTelegramLinked?: boolean;
  themeColor: ThemeId;
  isOnboardingDone: boolean;
  // USER_PROFILE.calories_enabled (architecture.md). /api/me/ does not send
  // it yet; absent means the Calories tab is shown.
  caloriesEnabled?: boolean;
  // Grammatical gender of the texts; absent or null means neutral forms.
  gender?: Gender | null;
};

export type ProfilePatch = Partial<Profile>;

// One contract for the real backend (FC-106) and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface ProfileApi {
  getProfile(): Promise<Profile>;
  updateProfile(patch: ProfilePatch): Promise<Profile>;
}
