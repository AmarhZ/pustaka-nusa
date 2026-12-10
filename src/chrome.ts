import { getSite } from './api';
import type { Rules, Site } from './api';
import { $$, esc } from './shared';

export interface Chrome { site: Site; rules: Rules }

/** Isi nama perpustakaan, judul tab, dan kontak di kaki halaman dari data yang diisi pengelola. Yang kosong tidak ditampilkan. */
export async function initChrome(): Promise<Chrome | null> {
  try {
    const { site, rules } = await getSite();
    $$('.js-name').forEach((el) => { el.textContent = site.name; });
    document.title = document.title.replace(/\|[^|]*$/, `| ${site.name}`);
    const items: string[] = [];
    if (site.address) items.push(`<li>${esc(site.address)}</li>`);
    if (site.phone) items.push(`<li><a href="tel:${esc(site.phone.replace(/[^+\d]/g, ''))}">${esc(site.phone)}</a></li>`);
    if (site.email) items.push(`<li><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></li>`);
    if (site.instagram) items.push(`<li><a href="${esc(site.instagram)}" rel="noopener noreferrer">Instagram</a></li>`);
    const ul = document.getElementById('foot-links');
    if (ul) ul.innerHTML = items.join('');
    return { site, rules };
  } catch {
    return null; // nama bawaan "Perpustakaan" tetap tampil
  }
}
