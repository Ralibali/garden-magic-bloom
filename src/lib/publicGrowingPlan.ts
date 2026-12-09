/** Suggestions follow the selected plant groups; dates still come from the zone calendar. */
export function suggestedPlanCrops(types: string[], methods: string[]) {
  const balcony = methods.includes('Balkong') || methods.includes('Krukor');
  const greenhouse = methods.includes('Växthus');
  const groups: Record<string, string[]> = {
    Grönsaker: balcony ? ['Sallat', 'Tomat', 'Ärtor'] : greenhouse ? ['Tomat', 'Gurka', 'Chili', 'Sallat'] : ['Morot', 'Sallat', 'Potatis', 'Ärtor', 'Lök'],
    Örter: balcony || greenhouse ? ['Basilika', 'Gräslök'] : ['Dill', 'Persilja', 'Gräslök'],
    Bär: balcony ? ['Jordgubbar'] : ['Jordgubbar', 'Hallon', 'Vinbär'],
    Blommor: ['Ringblomma', 'Rosenskära', 'Solros'],
  };
  return [...new Set(types.flatMap(type => groups[type] ?? []))];
}
