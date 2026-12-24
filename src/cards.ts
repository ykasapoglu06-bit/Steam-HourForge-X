import { DomUtils, parseDocument } from "htmlparser2";

export interface CardGame { appid: number; name: string; remaining: number }
export function parseBadgePage(html: string): { games: CardGame[]; pages: number } {
  const document = parseDocument(html);
  const hasClass = (name: string) => (element: {attribs: Record<string,string>}) =>
    element.attribs.class?.split(/\s+/).includes(name) ?? false;
  const rows = DomUtils.findAll(hasClass('badge_row'), document);
  if (!rows.length && !DomUtils.findOne(el => hasClass('badges_sheet')(el) || hasClass('badge_empty')(el), document)) {
    throw new Error("Steam rozet sayfası okunamadı; oturum veya sayfa yapısı değişmiş olabilir.");
  }
  const games: CardGame[] = [];
  for (const row of rows) {
    const link = DomUtils.findOne(el => el.name === 'a' && hasClass('badge_row_overlay')(el), row);
    const href = link?.attribs.href ?? '';
    const appid = Number(href.match(/gamecards\/(\d+)/)?.[1]);
    if (!Number.isSafeInteger(appid) || appid < 1 || appid > 2147483647 || /border=1/.test(href)) continue;
    const text = DomUtils.textContent(DomUtils.findAll(hasClass('progress_info_bold'), row));
    const remaining = Number(text.match(/(\d+)\s+card drops? remaining/i)?.[1] ?? 0);
    if (!Number.isSafeInteger(remaining) || !remaining) continue;
    const title = DomUtils.findOne(hasClass('badge_title'), row);
    const name = DomUtils.textContent(title?.children.filter(child => child.type === 'text') ?? []).trim();
    games.push({ appid, name: name || `Oyun ${appid}`, remaining });
  }
  let pages = 1;
  for (const element of DomUtils.findAll(hasClass('pagelink'), document)) {
    const page = Number((element.attribs.href ?? '').match(/[?&]p=(\d+)/)?.[1]);
    if (page > 0) pages = Math.max(pages, page);
  }
  if (pages > 100) throw new Error("Rozet sayfası sayısı beklenen sınırı aşıyor.");
  return { games, pages };
}

export async function readCardQueue(steamId: string, cookies: string[]): Promise<CardGame[]> {
  if (!/^\d{17}$/.test(steamId)) throw new Error("Steam kimliği geçersiz.");
  let canonical = `https://steamcommunity.com/profiles/${steamId}/badges/`;
  async function page(number: number) {
    let target = new URL(canonical);
    target.searchParams.set('p', String(number));
    target.searchParams.set('l', 'english');
    for (let redirect = 0; redirect < 4; redirect++) {
      const response = await fetch(target, {
        headers: { Cookie: cookies.join('; '), 'User-Agent': 'Steam HourForge X/2.0 (local dashboard)' },
        redirect: 'manual', signal: AbortSignal.timeout(25_000),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('Steam yönlendirme adresi eksik.');
        const next = new URL(location, target);
        if (next.origin !== 'https://steamcommunity.com' || !/^\/(profiles|id)\/[^/]+\/badges\/?$/.test(next.pathname)) throw new Error('Steam rozet oturumu doğrulanamadı.');
        next.searchParams.set('p', String(number));
        next.searchParams.set('l', 'english');
        target = next;
        canonical = next.origin + next.pathname;
        continue;
      }
      if (!response.ok) throw new Error(`Steam rozet sayfasına erişilemedi (HTTP ${response.status}).`);
      return parseBadgePage(await response.text());
    }
    throw new Error('Steam rozet yönlendirmesi tamamlanamadı.');
  }
  const first = await page(1);
  const games = [...first.games];
  let pages = first.pages;
  for (let number = 2; number <= pages; number++) {
    const result = await page(number);
    pages = Math.max(pages, result.pages);
    games.push(...result.games);
  }
  return [...new Map(games.map(game => [game.appid, game])).values()];
}
