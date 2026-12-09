export function authErrorMessage(message?: string, fallback = 'Något gick fel. Försök igen.') {
  const value = (message || '').toLowerCase();
  if (value.includes('invalid login credentials')) return 'Fel e-postadress eller lösenord.';
  if (value.includes('email not confirmed')) return 'Bekräfta e-postadressen innan du loggar in. Du kan skicka länken igen nedan.';
  if (value.includes('already registered')) return 'Det finns redan ett konto med den e-postadressen. Logga in eller återställ lösenordet.';
  if (value.includes('rate') || value.includes('too many')) return 'För många försök på kort tid. Vänta en stund och försök igen.';
  if (value.includes('same_password') || value.includes('password should be different')) return 'Välj ett lösenord som skiljer sig från ditt nuvarande.';
  if (value.includes('password')) return 'Lösenordet behöver vara minst åtta tecken.';
  if (value.includes('fetch') || value.includes('network') || value.includes('offline')) return 'Kontrollera anslutningen och försök igen.';
  return fallback;
}
