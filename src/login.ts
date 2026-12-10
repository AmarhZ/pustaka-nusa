import { ApiError, login } from './api';
import { initChrome } from './chrome';
import { $, initTheme } from './shared';

const form = $<HTMLFormElement>('#f');
const email = $<HTMLInputElement>('#email');
const pass = $<HTMLInputElement>('#p');
const err = $('#e');
const btn = $<HTMLButtonElement>('#go');

/** Hanya izinkan tujuan di situs sendiri (cegah open redirect). */
function safeNext(): string {
  const n = new URLSearchParams(location.search).get('next') ?? '';
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '';
}

form.addEventListener('submit', async (ev: SubmitEvent) => {
  ev.preventDefault();
  err.textContent = '';
  btn.disabled = true;
  try {
    const { role } = await login(email.value, pass.value);
    location.replace(role === 'ADMIN' ? '/admin' : safeNext() || '/akun');
  } catch (e) {
    err.textContent = e instanceof ApiError ? e.message : 'Jaringan bermasalah. Coba lagi.';
    pass.value = '';
    btn.disabled = false;
  }
});
initTheme();
void initChrome();
