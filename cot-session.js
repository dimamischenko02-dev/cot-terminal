// The reports stay public. Only mirror the journal's sign-in status in the header.
(() => {
  const session = document.getElementById('session');
  const sdk = document.createElement('script');
  sdk.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  sdk.onload = () => {
    const auth = createJournalClient().auth;
    auth.onAuthStateChange((event, state) => {
      session.replaceChildren();
      if (!state?.user) return;
      const online = document.createElement('span');
      online.className = 'online';
      online.textContent = 'В облаке';
      const logout = document.createElement('button');
      logout.textContent = 'Выйти';
      logout.onclick = async () => {
        logout.disabled = true;
        try {
          unwrap(await auth.signOut({scope:'local'}));
          session.replaceChildren();
        } catch {
          logout.disabled = false;
          online.textContent = 'Не удалось выйти';
        }
      };
      session.append(online, logout);
    });
  };
  document.head.append(sdk);
})();
