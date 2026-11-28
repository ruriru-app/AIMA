(() => {
  const themes = [
    {id:'green', label:'リーフグリーン', accent:'#205d47', tint:'#deecd9', page:'#f8f9f4'},
    {id:'peach', label:'ピーチピンク', accent:'#843750', tint:'#ffcdc4', page:'#fff5f2'},
    {id:'sky', label:'スカイブルー', accent:'#215c79', tint:'#bee2f3', page:'#f2f8fc'},
    {id:'lilac', label:'ラベンダー', accent:'#614687', tint:'#e2d4f2', page:'#f8f5fc'},
    {id:'lemon', label:'レモン', accent:'#755724', tint:'#f7dfa0', page:'#fff9ea'},
    {id:'gray', label:'グレー', accent:'#4d5661', tint:'#dce0e4', page:'#f5f6f7'}
  ];
  const key = 'aima.theme';
  const picker = document.getElementById('themePicker');
  const choices = document.getElementById('themeChoices');
  const root = document.documentElement;
  for (const theme of themes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.themeId = theme.id;
    button.textContent = theme.label;
    button.style.setProperty('--swatch', theme.tint);
    button.style.setProperty('--swatch-ink', theme.accent);
    choices.append(button);
  }
  function apply(id) {
    const theme = themes.find(item => item.id === id) || themes[0];
    root.dataset.palette = theme.id;
    root.style.setProperty('--green', theme.accent);
    root.style.setProperty('--mint', theme.tint);
    root.style.setProperty('--bg', theme.page);
    document.querySelector('meta[name="theme-color"]').content = theme.page;
    for (const button of choices.children) {
      button.setAttribute('aria-pressed', String(button.dataset.themeId === theme.id));
    }
  }
  function close() {
    picker.open = false;
    picker.querySelector('summary').focus();
  }
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  apply(saved);
  choices.addEventListener('click', event => {
    const button = event.target.closest('[data-theme-id]');
    if (!button) return;
    apply(button.dataset.themeId);
    try { localStorage.setItem(key, button.dataset.themeId); } catch {}
    close();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener('pointerdown', event => {
    if (picker.open && !picker.contains(event.target)) picker.open = false;
  });
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
})();
