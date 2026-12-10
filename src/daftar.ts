import { ApiError, register } from './api';
import { initChrome } from './chrome';
import { $, initTheme } from './shared';

const form = $<HTMLFormElement>('#f');
const err = $('#e');
const btn = $<HTMLButtonElement>('#go');

form.addEventListener('submit', async (ev: SubmitEvent) => {
  ev.preventDefault();
  err.textContent = '';
  const v = (id: string): string => $<HTMLInputElement>(id).value;
  if (v('#p') !== v('#p2')) { err.textContent = 'Konfirmasi kata sandi tidak sama.'; return; }
  btn.disabled = true;
  try {
    await register(v('#name').trim(), v('#email'), v('#p'), v('#website'));
    form.innerHTML = `<h2>Pendaftaran diterima</h2>
      <p>Akun Anda akan aktif setelah diverifikasi petugas perpustakaan. Bawa identitas (KTP / kartu pelajar) saat berkunjung agar akun dapat segera disetujui.</p>
      <a class="btn" href="/login" style="text-align:center;text-decoration:none">Ke halaman masuk</a>`;
  } catch (e) {
    err.textContent = e instanceof ApiError ? e.message : 'Jaringan bermasalah. Coba lagi.';
    btn.disabled = false;
  }
});
initTheme();
void initChrome();
