import { Navigate, createBrowserRouter } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';

import EmailVerifyPage from '../features/auth/EmailVerifyPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import PhoneLoginPage from '../features/auth/PhoneLoginPage';
import ResetPasswordPage from '../features/auth/ResetPasswordPage';
import TelegramLoginPage from '../features/auth/TelegramLoginPage';
import HealthStatusPage from '../features/health/HealthStatusPage';
import ProfileGate from '../features/onboarding/ProfileGate';
import ThemePicker from '../features/onboarding/ThemePicker';
import { ONBOARDING_COLOR_PATH } from '../features/onboarding/onboardingPaths';
import GuestRoute from './GuestRoute';
import AppShell from '../components/layout/AppShell';
import ActivityFeed from '../features/fridge/ActivityFeed';
import AddProductSheet from '../features/fridge/AddProductSheet';
import EditProductPage from '../features/fridge/EditProductPage';
import FridgePage from '../features/fridge/FridgePage';
import HomePage from '../features/home/HomePage';
import FridgeSwitcher from '../features/fridges/FridgeSwitcher';
import JoinPage from '../features/sharing/JoinPage';
import MembersPage from '../features/sharing/MembersPage';
import NotFoundPage from '../features/placeholder/NotFoundPage';
import EditProfilePage from '../features/profile/EditProfilePage';
import ProfilePage from '../features/profile/ProfilePage';
import CalorieSettings from '../features/calories/CalorieSettings';
import CaloriesPage from '../features/calories/CaloriesPage';
import ChefPage from '../features/chef/ChefPage';
import ReceiptPage from '../features/receipts/ReceiptPage';
import RecipeDetailPage from '../features/recipes/RecipeDetailPage';
import RecipeEditorPage from '../features/recipes/RecipeEditorPage';
import RecipeJournalPage from '../features/recipes/RecipeJournalPage';
import ShoppingPage from '../features/shopping/ShoppingPage';
import WaterPage from '../features/water/WaterPage';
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
                element: <HomePage />,
              },
              { path: APP_PATHS.chef, element: <ChefPage /> },
              {
                path: APP_PATHS.calories,
                element: <CaloriesPage />,
              },
              { path: APP_PATHS.calorieSettings, element: <CalorieSettings /> },
              {
                path: APP_PATHS.profile,
                element: <ProfilePage />,
              },
              { path: APP_PATHS.profileEdit, element: <EditProfilePage /> },
              { path: APP_PATHS.profileMembers, element: <MembersPage /> },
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
                element: <ShoppingPage />,
              },
              { path: APP_PATHS.fridge, element: <FridgePage /> },
              { path: APP_PATHS.fridgeAdd, element: <AddProductSheet /> },
              { path: APP_PATHS.fridgeReceipt, element: <ReceiptPage /> },
              { path: APP_PATHS.fridgeActivity, element: <ActivityFeed /> },
              { path: `${APP_PATHS.fridge}/items/:itemId`, element: <EditProductPage /> },
              {
                path: APP_PATHS.fridges,
                element: <FridgeSwitcher />,
              },
              { path: APP_PATHS.recipes, element: <RecipeJournalPage /> },
              { path: APP_PATHS.recipeNew, element: <RecipeEditorPage /> },
              { path: `${APP_PATHS.recipes}/:recipeId`, element: <RecipeDetailPage /> },
              { path: `${APP_PATHS.recipes}/:recipeId/edit`, element: <RecipeEditorPage /> },
              { path: APP_PATHS.water, element: <WaterPage /> },
              // The backend check from FC-003, kept for local setup; not in the nav.
              { path: APP_PATHS.health, element: <HealthStatusPage /> },
              // Unknown paths: logged-out users still go to /login first.
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
