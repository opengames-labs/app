(() => {
  let theme = "system";
  try {
    const stored = window.localStorage.getItem("opengames-theme");
    if (stored === "dark" || stored === "light" || stored === "system") {
      theme = stored;
    }
  } catch {}

  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
})();
