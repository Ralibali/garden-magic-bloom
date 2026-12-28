import { ROTATION_FAMILIES, ROTATION_SCHEDULE } from '@/lib/rotationCheck';

export function RotationExplanation() {
  return <section className="max-w-2xl [&_h2]:mb-2 [&_h2]:mt-10 [&_h2]:font-serif [&_h2]:text-2xl [&_p]:my-3 [&_p]:leading-relaxed [&_a]:text-primary [&_a]:underline [&_td]:py-2 [&_td]:pr-2 [&_ul]:list-disc [&_ul]:pl-5">
    <h2>Varför byta växtfamilj mellan åren?</h2>
    <p>Växter i samma familj tar ofta samma näring ur jorden och drabbas av samma skadedjur och sjukdomar. Står samma familj i samma bädd år efter år ökar risken att problemen stannar kvar i jorden. Därför flyttar man familjerna mellan bäddarna.</p>
    <p>Verktyget kollar bara föregående år, precis som planeringen i Odlingsdagboken. Vill du följa fler år bakåt behöver du spara vad som stod var. Det gör appen åt dig.</p>
    <h2>Växtföljd: schema för fyra år</h2>
    <p>Har du fyra bäddar flyttar du varje grupp ett steg per år. Efter fyra år är du tillbaka där du började.</p>
    <table className="w-full text-xs sm:text-sm">
      <thead><tr><th scope="col" className="text-left">År</th>{['A', 'B', 'C', 'D'].map(bed => <th key={bed} scope="col" className="text-left">Bädd {bed}</th>)}</tr></thead>
      <tbody>{ROTATION_SCHEDULE.map((row, i) => <tr key={i}><th scope="row" className="whitespace-nowrap py-2 pr-2 text-left font-normal">År {i + 1}</th>{row.map(group => <td key={group}>{group}</td>)}</tr>)}</tbody>
    </table>
    <p>Kål behöver mycket kväve och passar därför efter ärtor och bönor. Morot och lök passar sämre direkt efter kål. Därför står potatis, squash eller gurka emellan. Sallat, spenat och mangold kan du så där det blir plats.</p>
    <h2>Räcker fyra år?</h2>
    <p>Det räcker långt i en liten odling, men längre är bättre. <a href="https://www2.jordbruksverket.se/download/18.116fee5d14e0298945d65995/1434627342115/p10_6.pdf">Jordbruksverkets råd till yrkesodlare</a> är 4–5 år mellan morötter, 4–6 år mellan lök, minst 5 år mellan potatis och minst 7 år mellan kål. Har du haft klumprotsjuka ska du vänta minst så länge med kål i den bädden. Odlar du i pallkrage kan du byta ut jorden om en sjukdom har fått fäste.</p>
    <h2 id="vaxtfamiljerna">Växtfamiljerna</h2>
    <table className="w-full text-sm">
      <thead><tr><th scope="col" className="text-left">Familj</th><th scope="col" className="text-left">Exempel</th></tr></thead>
      <tbody>{ROTATION_FAMILIES.map(f => <tr key={f.family}><th scope="row" className="py-1 text-left font-normal">{f.label}</th><td>{f.examples}</td></tr>)}</tbody>
    </table>
    <p>Sallat, spenat, mangold och kryddor som basilika ingår inte i någon av familjerna ovan. Verktyget räknar inte med dem.</p>
  </section>;
}
