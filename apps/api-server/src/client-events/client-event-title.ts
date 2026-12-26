/** Orders name their invitation "... (Draf Klien #IRV-�)" for the admin only. */
export const clientEventTitle = (title: string): string =>
  title.replace(/\s*\(Draf Klien #[^)]*\)\s*$/, '');
