// Keep the same buttons and their state when the tablet rotates.
export function mountReaderToolbar(header) {
  const narrow = matchMedia('(max-width: 1050px)');
  const actions = ['library-toggle', 'configuration-toggle', 'connection-toggle'].map(id => {
    const button = document.getElementById(id);
    const home = document.createComment(id);
    button.before(home);
    return {button, home};
  });
  const toggle = document.createElement('button');
  toggle.id = 'reader-more';
  toggle.textContent = '⋯';
  toggle.setAttribute('aria-label', 'More book actions');
  toggle.setAttribute('aria-controls', 'reader-more-actions');
  const menu = document.createElement('div');
  menu.id = 'reader-more-actions';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label','Book actions');
  header.append(toggle, menu);
  function close() {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  }
  function arrange() {
    close();
    toggle.hidden = !narrow.matches;
    for (const {button, home} of actions) {
      if (narrow.matches) menu.append(button);
      else home.after(button);
    }
  }
  toggle.onclick = () => {
    if (!menu.hidden) { close(); return; }
    menu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    menu.querySelector('button:not([hidden]):enabled')?.focus({preventScroll:true});
  };
  menu.addEventListener('click', event => {
    if (event.target.closest('button')) close();
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target) && !toggle.contains(event.target)) close();
  });
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) {
      close(); toggle.focus(); event.preventDefault(); event.stopPropagation();
    }
  });
  narrow.addEventListener('change', arrange);
  arrange();
}
