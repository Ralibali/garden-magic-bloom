import { ROTATION_FAMILIES } from '@/lib/rotationCheck';

export function RotationExplanation() {
  return <section className="prose max-w-2xl">
    <h2>Varför byta växtfamilj mellan åren?</h2>
    <p>Växter i samma familj tar ofta samma näring ur jorden och drabbas av samma skadedjur och sjukdomar. Står samma familj i samma bädd år efter år ökar risken att problemen stannar kvar i jorden. Därför flyttar man familjerna mellan bäddarna.</p>
    <p>Verktyget kollar bara föregående år, precis som planeringen i Odlingsdagboken. Vill du följa fler år bakåt behöver du spara vad som stod var. Det gör appen åt dig.</p>
    <h2 id="vaxtfamiljerna">Växtfamiljerna</h2>
    <table className="w-full text-sm">
      <thead><tr><th scope="col" className="text-left">Familj</th><th scope="col" className="text-left">Exempel</th></tr></thead>
      <tbody>{ROTATION_FAMILIES.map(f => <tr key={f.family}><th scope="row" className="py-1 text-left font-normal">{f.label}</th><td>{f.examples}</td></tr>)}</tbody>
    </table>
    <p>Sallat, spenat, mangold och kryddor som basilika ingår inte i någon av familjerna ovan. Verktyget räknar inte med dem.</p>
  </section>;
}
