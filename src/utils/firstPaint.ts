/**
 * The page arrives ready to read, before its scripts. This small script runs first, in the page's head:
 * - sets neevv studio's colours before anything is drawn
 * - `role-known`: this browser already answered "Who are you?", so the question is not shown again
 * - `resuming`: neevv studio is being refreshed inside a project, so the front page does not flash by
 * - keeps a tap made before the scripts are ready; replayEarlyTap() carries it out
 * The host test is the same as editionForHost().
 */
export const FIRST_PAINT = `(function(){var d=document,h=d.documentElement,l=location,q=new URLSearchParams(l.search),e=q.get('edition');
var s=e==='architect'||(e!=='personal'&&l.host.toLowerCase().indexOf('architects.')===0);if(s)h.classList.add('studio');
try{if(q.has('role')||localStorage.getItem('neevv_guest_role')||localStorage.getItem('neevv_signed_in'))h.classList.add('role-known')}catch(x){}
if(s&&history.state&&history.state.step)h.classList.add('resuming');
d.addEventListener('click',function(t){if(window.__neevvLive)return;var b=t.target&&t.target.closest&&t.target.closest('button');if(b){window.__neevvTap=b;b.setAttribute('aria-busy','true')}},true)})()`;

/** Scripts are ready: do what the person tapped while they were loading. */
export function replayEarlyTap() {
  const w = window as unknown as { __neevvLive?: boolean; __neevvTap?: HTMLElement };
  if (w.__neevvLive) return;
  w.__neevvLive = true;
  const tap = w.__neevvTap;
  tap?.removeAttribute('aria-busy');
  if (tap?.isConnected) tap.click();
}

export const doneResuming = () => document.documentElement.classList.remove('resuming');
