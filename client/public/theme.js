// Runs before the page paints, so a light-mode visitor never sees a dark flash.
try {
  if (localStorage.getItem("theme") === "light") document.documentElement.classList.remove("dark");
} catch {}
