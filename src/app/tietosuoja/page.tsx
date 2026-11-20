import type { Metadata } from "next";
import Link from "next/link";
import AnalyticsPreferences from "@/components/AnalyticsPreferences";

export const metadata: Metadata = {
  title: "Tietosuoja ja analytiikka",
  description: "Miten Koululounaslaskuri käsittelee kirjautumisen, AI-analyysien, maksamisen ja vapaaehtoisen käyttöanalytiikan tietoja.",
  alternates: { canonical: "/tietosuoja" },
};

export default function PrivacyPage() {
  return <main className="info-page"><article>
    <Link href="/?valitse=1">← Valitse koulu</Link>
    <h1>Tietosuoja</h1>
    <p>Päivitetty 16.11.2026. Palvelun yhteydenotot ja tietopyynnöt: <a href="mailto:Koululounaslaskuri@gmail.com">Koululounaslaskuri@gmail.com</a>.</p>
    <h2>Kirjautuminen ja tilaus</h2>
    <p>Kirjautuminen toteutetaan Supabasella. Tilin tunnistetta, kirjautumistietoja, tilauksen tilaa ja AI-kokeilujen käyttömääriä käsitellään kirjautumisen ja käyttöoikeuksien ylläpitämiseksi. Google-kirjautumisessa käytetään Googlen välittämiä tilitietoja.</p>
    <h2>Kuvat ja aterioiden kuvaukset</h2>
    <p>AI-analyysiin lähettämäsi kuva tai teksti välitetään OpenAIlle annoksen arvioimista varten. Kuvan kokoa pienennetään selaimessa ennen lähetystä. Älä sisällytä kuvaan kasvoja tai muita tarpeettomia henkilötietoja. API-pyynnössä vastauksen tallentaminen OpenAI-palveluun on asetettu pois päältä; palveluntarjoajan muu käsittely noudattaa sen omia tietosuojakäytäntöjä.</p>
    <p>Analyysin keskeneräinen syöte voidaan säilyttää selaimen välilehtikohtaisessa tallennustilassa, jotta se säilyy kirjautumisen yli. Palvelu ei lähetä aterian kuvaa tai kuvausta käyttöanalytiikkaan.</p>
    <h2>Maksut</h2>
    <p>Stripe käsittelee maksutiedot omalla maksusivullaan. Sovellus käyttää Stripen asiakastunnistetta ja tilauksen tilatietoja käyttöoikeuden tarkistamiseen. Sovellus ei vastaanota maksukortin numeroa.</p>
    <h2>Vapaaehtoinen käyttöanalytiikka</h2>
    <p>Käytämme PostHogin EU-projektia vain, kun sallit analytiikan. Se mittaa sivujen käyttöä ja tapahtumia, kuten kokeilun avaamista, kirjautumista, analyysin onnistumista ja tilauksen aloittamista. Kirjautuneen käyttäjän tapahtumat yhdistetään tilin teknisellä tunnisteella. Analytiikassa ei käytetä sähköpostiosoitettasi.</p>
    <p>Analytiikka voi käyttää selaimeen tallennettavaa tunnistetta tapahtumien yhdistämiseen. Emme ota käyttöön istuntotallenteita, lomakkeiden automaattista seurantaa tai mainosseurantaa. Analytiikan URL-osoitteista poistetaan kyselyparametrit ja sivun sisäiset ankkurit. Selaimen Do Not Track -valinta estää analytiikan.</p>
    <AnalyticsPreferences />
    <h2>Selaimen tallennustila ja tekniset lokit</h2>
    <p>Valittu koulu, ulkoasuteema ja analytiikkavalinta tallennetaan selaimeen. Kirjautuminen tarvitsee istunnon tallennuksen. Vercel ja muut palveluntarjoajat voivat käsitellä teknisiä pyyntötietoja palvelun toimittamista ja suojaamista varten.</p>
    <h2>Tietopyynnöt</h2>
    <p>Voit pyytää tiliisi liittyvien tietojen tarkastamista tai poistamista yllä olevasta sähköpostiosoitteesta. Voit perua käyttöanalytiikan suostumuksen tällä sivulla. Suostumuksen peruminen estää tulevan seurannan.</p>
    <p>Lisätietoja: <a href="https://posthog.com/privacy">PostHog</a>, <a href="https://supabase.com/privacy">Supabase</a>, <a href="https://openai.com/policies/privacy-policy/">OpenAI</a> ja <a href="https://stripe.com/privacy">Stripe</a>.</p>
  </article></main>;
}
