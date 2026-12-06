const startAccountKey = 'odlingsdagboken:native-start-account';

export function getStartAccount(): string | null {
  try {
    return localStorage.getItem(startAccountKey);
  } catch {
    return null;
  }
}

export function saveStartAccount(accountId: string, openOverview: boolean) {
  if (openOverview) localStorage.setItem(startAccountKey, accountId);
  else if (getStartAccount() === accountId) localStorage.removeItem(startAccountKey);
}
