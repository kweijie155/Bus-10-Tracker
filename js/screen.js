// The Home Screen app on iPhone: making the page reach the bottom of the screen (an iOS 26 fault, see BUS-10.md).
// Home Screen app on iPhone: mark it so the CSS sizes the page with 100vh, and note when the page still stops short of the screen.
function fitScreen() {
  const app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const full = innerWidth < innerHeight ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  const gap = full - innerHeight;
  document.documentElement.classList.toggle("standalone", !!app);
  document.documentElement.classList.toggle("short", !!app && gap > 1 && gap < 120);
}
export function watchScreen() {
  fitScreen();
  addEventListener("resize", fitScreen);
  if (window.visualViewport) visualViewport.addEventListener("resize", fitScreen);
  addEventListener("orientationchange", () => setTimeout(fitScreen, 300));
  addEventListener("pageshow", fitScreen);
}
