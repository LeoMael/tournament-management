// La web pública ya tiene en Vercel una copia liviana (WebP) de cada logo: el panel usa la misma y así
// no gasta la descarga de Supabase. El ancho y la calidad deben coincidir con el vercel.json de la web.
export const lightLogoUrl = (logo) =>
  logo ? `https://ragnarokseries.games/_vercel/image?url=${encodeURIComponent(logo)}&w=384&q=80` : null
