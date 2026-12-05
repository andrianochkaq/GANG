// Routes of the logged-in app (FC-203). Screens are placeholders until
// their tickets land: profile FC-607, shopping FC-402, fridge list FC-206, recipes FC-803.
// fridge, fridgeAdd and fridgeItem are the open fridge (FC-304).
export const APP_PATHS = {
  home: '/',
  chef: '/chef',
  calories: '/calories',
  // Goal mode, measurements and goals of the calorie tracker (FC-613).
  calorieSettings: '/calories/settings',
  profile: '/profile',
  // Name, nickname, gender and linked logins (FC-612).
  profileEdit: '/profile/edit',
  // Change the password, for email accounts (FC-607 links to it).
  profilePassword: '/profile/password',
  // Opens the linked logins on the Edit profile screen (FC-612).
  profileTelegramLink: '/profile/telegram',
  // Members and invitation links of the current fridge (FC-704).
  profileMembers: '/profile/members',
  shopping: '/shopping',
  fridges: '/fridges',
  fridge: '/fridge',
  fridgeAdd: '/fridge/add',
  // Add from a receipt photo (FC-405).
  fridgeReceipt: '/fridge/receipt',
  // Who changed what in the fridge, the last 50 changes (FC-707).
  fridgeActivity: '/fridge/activity',
  recipes: '/recipes',
  // A new recipe of the Recipe Journal (FC-803).
  recipeNew: '/recipes/new',
  // Water balance (FC-609).
  water: '/water',
  health: '/health',
  // Terms and privacy policy: open to everyone, linked from the login screen (FC-906).
  terms: '/terms',
  privacy: '/privacy',
} as const;

// Join by invitation link (FC-703); the token is the one from the link.
export function joinPath(token: string): string {
  return `/join/${encodeURIComponent(token)}`;
}

export function fridgeItemPath(itemId: string): string {
  return `/fridge/items/${encodeURIComponent(itemId)}`;
}

// One recipe of the journal, and its editor (FC-803).
export function recipePagePath(recipeId: string): string {
  return `/recipes/${encodeURIComponent(recipeId)}`;
}

export function recipeEditPath(recipeId: string): string {
  return `${recipePagePath(recipeId)}/edit`;
}
