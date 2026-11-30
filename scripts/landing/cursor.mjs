// Cursor desenhado na página (o Chrome sem janela não mostra o do sistema) e
// o "anel" de clique. Fica visível desde o primeiro quadro e guarda a posição
// entre uma página e outra, para o mouse não reaparecer no meio da tela.
export const CURSOR_SCRIPT = `
(() => {
  if (window.__cursor) return;
  window.__cursor = true;
  const add = () => {
    const c = document.createElement('div');
    c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6L9.6 20z" fill="#0f172a" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {position:'fixed',left:'0',top:'0',zIndex:2147483647,pointerEvents:'none',transform:'translate(-5px,-3px)',transition:'transform 90ms ease-out',filter:'drop-shadow(0 3px 4px rgba(0,0,0,.35))'});
    const ring = document.createElement('div');
    Object.assign(ring.style, {position:'fixed',width:'42px',height:'42px',marginLeft:'-21px',marginTop:'-21px',borderRadius:'999px',border:'3px solid rgba(13,148,136,.9)',background:'rgba(13,148,136,.18)',pointerEvents:'none',zIndex:2147483646,opacity:'0',transform:'scale(.3)'});
    document.documentElement.append(ring, c);
    const pos = JSON.parse(sessionStorage.getItem('__cur') || '[960,540]');
    c.style.left = pos[0] + 'px'; c.style.top = pos[1] + 'px';
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; sessionStorage.setItem('__cur', JSON.stringify([e.clientX, e.clientY])); }, true);
    addEventListener('mousedown', (e) => {
      ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
      ring.style.transition = 'none'; ring.style.opacity = '1'; ring.style.transform = 'scale(.3)';
      requestAnimationFrame(() => requestAnimationFrame(() => { ring.style.transition = 'transform 380ms ease-out, opacity 420ms ease-out'; ring.style.transform = 'scale(1.25)'; ring.style.opacity = '0'; }));
      c.style.transform = 'translate(-5px,-3px) scale(.82)';
    }, true);
    addEventListener('mouseup', () => { c.style.transform = 'translate(-5px,-3px)'; }, true);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
})();`;
