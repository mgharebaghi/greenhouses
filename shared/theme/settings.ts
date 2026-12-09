export const themeStorageKey = "theme";
export const themeMediaQuery = "(prefers-color-scheme: dark)";

export const themeBootstrap = `(() => {
  let choice;
  try { choice = localStorage.getItem(${JSON.stringify(themeStorageKey)}); } catch {}
  const dark = choice === "dark" ||
    (choice !== "light" && matchMedia(${JSON.stringify(themeMediaQuery)}).matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
  root.style.colorScheme = dark ? "dark" : "light";
})();`;
