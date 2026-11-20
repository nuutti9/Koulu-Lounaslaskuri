export const SITE_URL = "https://www.koululounaslaskuri.fi";

export function getSchoolSeoName(name: string) {
  return name.replace(/\s*\(Helsinki\)\s*$/, "").trim();
}

export function getSchoolDescription(name: string) {
  return `Katso ${name} tämän viikon ruokalista ja päivän kouluruoat. Laske samalla aterian kalorit, proteiini, rasva ja hiilihydraatit.`;
}
