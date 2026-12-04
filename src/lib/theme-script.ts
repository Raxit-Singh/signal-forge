// Sets the light/dark class before the first paint, so there's no flash of the wrong theme. It does what next-themes'
// own script does with this app's settings (localStorage "theme", system by default, class attribute, color-scheme),
// but as a fixed string, so the Content Security Policy can allow it by hash (src/lib/csp.ts).
export const THEME_SCRIPT =
  '(function(){try{var t=localStorage.getItem("theme")||"system";var d=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;if(d!=="light"&&d!=="dark")d="light";var e=document.documentElement;e.classList.remove("light","dark");e.classList.add(d);e.style.colorScheme=d}catch(_){}})()';
