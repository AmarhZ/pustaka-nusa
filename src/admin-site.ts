import { getSite, saveSite } from './api';
import type { Site } from './api';
import { $, toast } from './shared';

const KEYS = ['name', 'address', 'phone', 'email', 'instagram', 'timezone', 'weekdayOpen', 'weekdayClose', 'weekendOpen', 'weekendClose'] as const;
const field = (k: string): HTMLInputElement | HTMLSelectElement => $<HTMLInputElement | HTMLSelectElement>(`#site-${k}`);

export async function renderSite(): Promise<void> {
  try {
    const { site } = await getSite(true);
    KEYS.forEach((k) => { field(k).value = site[k]; });
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Gagal memuat informasi');
  }
}

export function initSite(): void {
  $('#siteform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#site-err');
    err.textContent = '';
    const body = {} as Site;
    KEYS.forEach((k) => { body[k] = field(k).value.trim(); });
    try {
      await saveSite(body);
      toast('Informasi tersimpan');
    } catch (ex) {
      err.textContent = ex instanceof Error ? ex.message : 'Gagal menyimpan';
    }
  });
}
