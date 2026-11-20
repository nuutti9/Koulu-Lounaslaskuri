export type SchoolUrlSource = {
  name: string;
};

export function getSchoolSlug(school: SchoolUrlSource) {
  return school.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " ja ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function getSchoolPath(school: SchoolUrlSource) {
  return `/koulu/${getSchoolSlug(school)}`;
}
