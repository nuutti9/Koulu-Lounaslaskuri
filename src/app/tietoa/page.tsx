import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Tietoa lounaslaskurista ja Pro-tilauksesta",
  description: "Näin käytät Koululounaslaskuria: koulun ruokalista, annoskoot, kalorit ja makrot sekä kolme ilmaista AI-analyysiä.",
  alternates: { canonical: "/tietoa" },
};

export default function AboutPage() {
  return <main className="info-page"><article>
    <Link href="/?valitse=1">← Valitse koulu</Link>
    <h1>Koulusi ruokalista ja lounaslaskuri</h1>
    <p>Koululounaslaskuri kokoaa tuettujen koulujen ruokalistoja ja auttaa arvioimaan lounaan energian, proteiinin, hiilihydraattien ja rasvan määrää.</p>
    <h2>Näin laskuri toimii</h2>
    <ol><li>Valitse koulusi ja ruokalistan päivä.</li><li>Lisää syömiesi ruokien määrät grammoina tai valitse arvioitu annoskoko.</li><li>Laskuri laskee yhteen annostesi ravintoarvot.</li></ol>
    <h2>Mihin ruokalistat ja ravintoarvot perustuvat?</h2>
    <p>Ruokalistoja haetaan koulujen käyttämistä ruokapalveluista. Kaikista ruoista ei ole saatavilla ravintoarvoja. Tarkista aina erityisruokavaliot ja allergeenit koulun ruokapalvelulta.</p>
    <h2>Mitä AI-analyysi tekee?</h2>
    <p>Voit ottaa kuvan annoksestasi tai kuvailla sitä sanallisesti. Tekoäly yrittää tunnistaa koulusi ruokalistan ruoat ja arvioi niiden määrät grammoina. Voit tarkistaa ja muuttaa arvioituja määriä laskurissa.</p>
    <h2>Mikä on ilmaista?</h2>
    <p>Ruokalistan katsominen ja määrien syöttäminen itse on ilmaista. Uuteen tiliin sisältyy kolme ilmaista AI-analyysiä. Kokeilu ei vaadi maksukorttia eikä aloita maksullista tilausta.</p>
    <h2>Mitä Pro sisältää?</h2>
    <p>Pro on maksullinen tilaus, jolla voit jatkaa AI-analyysien käyttöä kokeilun jälkeen. Tilausvaihtoehdot ja lopullinen hinta näkyvät sovelluksen asetuksissa ja Stripen maksusivulla. Palvelussa on käytön nopeusrajoitus.</p>
    <h2>Kuinka tarkkoja tulokset ovat?</h2>
    <p>Annoskoot, kuvantunnistus ja ravintoarvot ovat arvioita. Kuvasta ei voi päätellä tarkkaa painoa. Laskuri ei ole terveydenhuollon palvelu eikä korvaa ravitsemusalan ammattilaisen ohjeita.</p>
    <h2>Yhteystiedot</h2>
    <p>Puuttuuko koulusi tai huomasitko virheen? <a href="mailto:Koululounaslaskuri@gmail.com">Lähetä palautetta sähköpostilla</a>.</p>
    <p><Link href="/tietosuoja">Tietosuoja ja analytiikkavalinta</Link></p>
  </article></main>;
}
