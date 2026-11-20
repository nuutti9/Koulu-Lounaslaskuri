import Link from "next/link";
export default function NotFound() {
  return <main className="info-page"><article><h1>Sivua ei löytynyt</h1><p>Koulun nimi tai sivun osoite on voinut muuttua.</p><Link href="/?valitse=1">Etsi koulusi ruokalista</Link></article></main>;
}
