/**
 * The page arrives ready to read, before its scripts. This small script runs first, in the page's head:
 * - sets neevv studio's colours before anything is drawn
 * - `role-known`: this browser already answered "Who are you?", so the question is not shown again
 * - `resuming`: neevv studio is being refreshed inside a project, so the front page does not flash by
 * - a file of the page that does not arrive (weak signal, or a tab kept from before an update) reloads the page, see reloadOnce()
 *   if it still does not arrive, a "Load again" bar shows. Its tap is read here, as the framework holds taps back while a file is missing
 * - keeps a tap made before the scripts are ready; replayEarlyTap() carries it out
 * The host test is the same as editionForHost().
 */
export const FIRST_PAINT = `(function(){var d=document,h=d.documentElement,l=location,q=new URLSearchParams(l.search),e=q.get('edition');
var s=e==='architect'||(e!=='personal'&&l.host.toLowerCase().indexOf('architects.')===0);if(s)h.classList.add('studio');
try{if(q.has('role')||localStorage.getItem('neevv_guest_role')||localStorage.getItem('neevv_signed_in'))h.classList.add('role-known')}catch(x){}
if(s&&history.state&&history.state.step)h.classList.add('resuming');
window.__neevvReload=function(){try{var k='neevv_reloaded',n=Date.now();if(n-(+sessionStorage.getItem(k)||0)<60000)return false;sessionStorage.setItem(k,n)}catch(x){return false}l.reload();return true};
d.addEventListener('error',function(v){var t=v.target,u=t&&(t.src||t.href);if(!window.__neevvLive&&u&&/^(SCRIPT|LINK)$/.test(t.tagName)&&/\\/_next\\/static\\/(chunks|css)\\//.test(u)&&!window.__neevvReload())bar()},true);
function bar(){h.classList.remove('resuming');if(!d.body){d.addEventListener('DOMContentLoaded',bar);return}if(window.__neevvLive||d.getElementById('load-again'))return;
var x=d.createElement('div'),b=d.createElement('button');x.id='load-again';x.setAttribute('role','alert');x.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:99;display:flex;gap:16px;align-items:center;justify-content:space-between;padding:12px 20px;background:#17263a;color:#fff;font:16px system-ui,sans-serif';
x.textContent='The page did not load fully. Check your connection.';b.textContent='Load again';b.style.cssText='min-height:44px;padding:0 16px;background:#fff;color:#17263a;font-weight:600;white-space:nowrap';x.appendChild(b);d.body.appendChild(x)}
d.addEventListener('click',function(t){var b=t.target&&t.target.closest&&t.target.closest('button'),x=d.getElementById('load-again');if(x&&x.contains(b)){l.reload();return}if(window.__neevvLive||x)return;if(b){window.__neevvTap=b;b.setAttribute('aria-busy','true')}},true)})()`;

/** True when a file of the site did not arrive. */
export const isMissingFile = (e: unknown) => /ChunkLoadError|Loading (CSS )?chunk/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`);

/** Fetch the page again, at most once a minute so that it can never go round in circles. False when it did not. */
export const reloadOnce = (): boolean => (window as unknown as { __neevvReload?: () => boolean }).__neevvReload?.() ?? false;

/** Asks for a screen's file again after a short wait, for weak signals. */
export function withRetry<T>(load: () => Promise<T>, left = 2): Promise<T> {
  return load().catch((e) => {
    if (!left) throw e;
    return new Promise<T>((resolve, reject) => { setTimeout(() => withRetry(load, left - 1).then(resolve, reject), left === 2 ? 600 : 1800); });
  });
}

/** Scripts are ready: do what the person tapped while they were loading. */
export function replayEarlyTap() {
  const w = window as unknown as { __neevvLive?: boolean; __neevvTap?: HTMLElement };
  if (w.__neevvLive) return;
  w.__neevvLive = true;
  document.getElementById('load-again')?.remove();
  const tap = w.__neevvTap;
  tap?.removeAttribute('aria-busy');
  if (tap?.isConnected) tap.click();
}

export const doneResuming = () => document.documentElement.classList.remove('resuming');
