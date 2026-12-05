import { Navigate, createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';

import EmailVerifyPage from '../features/auth/EmailVerifyPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import PhoneLoginPage from '../features/auth/PhoneLoginPage';
import ResetPasswordPage from '../features/auth/ResetPasswordPage';
import TelegramLoginPage from '../features/auth/TelegramLoginPage';
import PrivacyPage from '../features/legal/PrivacyPage';
import TermsPage from '../features/legal/TermsPage';
import ProfileGate from '../features/onboarding/ProfileGate';
import ThemePicker from '../features/onboarding/ThemePicker';
import { ONBOARDING_COLOR_PATH } from '../features/onboarding/onboardingPaths';
import GuestRoute from './GuestRoute';
import AppShell from '../components/layout/AppShell';
import JoinPage from '../features/sharing/JoinPage';
import { lazyPage } from './lazyPage';
import { APP_PATHS } from './paths';
import ProtectedRoute from './ProtectedRoute';

export const routes: RouteObject[] = [
  {
    // Logged-in users skip these screens (GuestRoute.tsx).
    element: <GuestRoute />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/login/phone', element: <PhoneLoginPage /> },
      { path: '/login/telegram', element: <TelegramLoginPage /> },
      { path: '/register/verify', element: <EmailVerifyPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  // Outside GuestRoute: the emailed link must work in any tab, logged in or not.
  { path: '/reset-password', element: <ResetPasswordPage /> },
  // Legal pages are open to everyone, logged in or not.
  { path: APP_PATHS.terms, element: <TermsPage /> },
  { path: APP_PATHS.privacy, element: <PrivacyPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      // A guest who is logged out goes to /login and comes back to the link.
      { path: '/join/:token', element: <JoinPage /> },
      {
        // Loads the profile and sends new accounts to the colour screen once.
        element: <ProfileGate />,
        children: [
          // Onboarding frame: no navigation.
          { path: ONBOARDING_COLOR_PATH, element: <ThemePicker /> },
          {
            element: <AppShell />,
            children: [
              {
                path: APP_PATHS.home,
                element: lazyPage(() => import('../features/home/HomePage')),
              },
              {
                path: APP_PATHS.chef,
                element: lazyPage(() => import('../features/chef/ChefPage')),
              },
              {
                path: APP_PATHS.calories,
                element: lazyPage(() => import('../features/calories/CaloriesPage')),
              },
              {
                path: APP_PATHS.calorieSettings,
                element: lazyPage(() => import('../features/calories/CalorieSettings')),
              },
              {
                path: APP_PATHS.profile,
                element: lazyPage(() => import('../features/profile/ProfilePage')),
              },
              {
                path: APP_PATHS.profileEdit,
                element: lazyPage(() => import('../features/profile/EditProfilePage')),
              },
              {
                path: APP_PATHS.profileMembers,
                element: lazyPage(() => import('../features/sharing/MembersPage')),
              },
              {
                path: APP_PATHS.profilePassword,
                element: <Navigate to={APP_PATHS.profileEdit} replace />,
              },
              {
                path: APP_PATHS.profileTelegramLink,
                element: <Navigate to={APP_PATHS.profileEdit} replace />,
              },
              {
                path: APP_PATHS.shopping,
                element: lazyPage(() => import('../features/shopping/ShoppingPage')),
              },
              {
                path: APP_PATHS.fridge,
                element: lazyPage(() => import('../features/fridge/FridgePage')),
              },
              {
                path: APP_PATHS.fridgeAdd,
                element: lazyPage(() => import('../features/fridge/AddProductSheet')),
              },
              {
                path: APP_PATHS.fridgeReceipt,
                element: lazyPage(() => import('../features/receipts/ReceiptPage')),
              },
              {
                path: APP_PATHS.fridgeActivity,
                element: lazyPage(() => import('../features/fridge/ActivityFeed')),
              },
              {
                path: `${APP_PATHS.fridge}/items/:itemId`,
                element: lazyPage(() => import('../features/fridge/EditProductPage')),
              },
              {
                path: APP_PATHS.fridges,
                element: lazyPage(() => import('../features/fridges/FridgeSwitcher')),
              },
              {
                path: APP_PATHS.recipes,
                element: lazyPage(() => import('../features/recipes/RecipeJournalPage')),
              },
              {
                path: APP_PATHS.recipeNew,
                element: lazyPage(() => import('../features/recipes/RecipeEditorPage')),
              },
              {
                path: `${APP_PATHS.recipes}/:recipeId`,
                element: lazyPage(() => import('../features/recipes/RecipeDetailPage')),
              },
              {
                path: `${APP_PATHS.recipes}/:recipeId/edit`,
                element: lazyPage(() => import('../features/recipes/RecipeEditorPage')),
              },
              {
                path: APP_PATHS.water,
                element: lazyPage(() => import('../features/water/WaterPage')),
              },
              // The backend check from FC-003, kept for local setup; not in the nav.
              {
                path: APP_PATHS.health,
                element: lazyPage(() => import('../features/health/HealthStatusPage')),
              },
              // Unknown paths: logged-out users still go to /login first.
              {
                path: '*',
                element: lazyPage(() => import('../features/placeholder/NotFoundPage')),
              },
            ],
          },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
