import { z } from 'zod';

import { DEFAULT_THEME_ID, isThemeId, type ThemeId } from '../theme/themes';
import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import type { Profile, ProfileApi, ProfilePatch } from './profileTypes';

export const PROFILE_PATH = '/api/me/';

// An unknown colour (for example one added by a newer backend) falls back to
// the default theme instead of breaking the whole app.
const profileSchema = z.object({
  id: z.string().optional(),
  name: z.string().nullable().optional(),
  nickname: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  is_telegram_linked: z.boolean().optional(),
  theme_color: z
    .string()
    .transform((value): ThemeId => (isThemeId(value) ? value : DEFAULT_THEME_ID)),
  is_onboarding_done: z.boolean(),
  calories_enabled: z.boolean().optional(),
  // "unset" (or anything new) gives the neutral forms.
  gender: z.string().nullable().optional(),
});

export function toProfile(data: unknown): Profile {
  const parsed = profileSchema.parse(data);
  const profile: Profile = {
    themeColor: parsed.theme_color,
    isOnboardingDone: parsed.is_onboarding_done,
  };
  if (parsed.id !== undefined) {
    profile.id = parsed.id;
  }
  if (parsed.name) {
    profile.name = parsed.name;
  }
  if (parsed.nickname) {
    profile.nickname = parsed.nickname;
  }
  if (parsed.email) {
    profile.email = parsed.email;
  }
  if (parsed.phone) {
    profile.phone = parsed.phone;
  }
  if (parsed.is_telegram_linked !== undefined) {
    profile.isTelegramLinked = parsed.is_telegram_linked;
  }
  if (parsed.gender === 'female' || parsed.gender === 'male') {
    profile.gender = parsed.gender;
  }
  if (parsed.calories_enabled !== undefined) {
    profile.caloriesEnabled = parsed.calories_enabled;
  }
  return profile;
}

// PATCH only sends the fields that changed, in the API's snake_case.
export function toProfileRequestBody(patch: ProfilePatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    body.name = patch.name;
  }
  if (patch.nickname !== undefined) {
    body.nickname = patch.nickname;
  }
  // null is "not set": the backend calls it "unset".
  if (patch.gender !== undefined) {
    body.gender = patch.gender ?? 'unset';
  }
  if (patch.themeColor !== undefined) {
    body.theme_color = patch.themeColor;
  }
  if (patch.isOnboardingDone !== undefined) {
    body.is_onboarding_done = patch.isOnboardingDone;
  }
  return body;
}

export const httpProfileApi: ProfileApi = {
  async getProfile() {
    try {
      const response = await apiClient.get(PROFILE_PATH);
      return toProfile(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async updateProfile(patch) {
    try {
      const response = await apiClient.patch(PROFILE_PATH, toProfileRequestBody(patch));
      return toProfile(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
};
