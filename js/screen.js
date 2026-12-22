// The Home Screen app on iPhone: making the page reach the bottom of the screen (an iOS 26 fault, see BUS-10.md).
// Home Screen app on iPhone: mark it so the CSS sizes the page with 100vh, and note when the page still stops short of the screen.
function fitScreen() {
  const app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const full = innerWidth < innerHeight ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  // Shorter than the screen can mean two things. The page starts at the very top, behind the clock (it has a top safe area): then the
  // missing part is a band below it. Or a solid status bar sits above the page (no top safe area): then it reaches the bottom as it should.
  const gap = full - innerHeight, behindClock = parseFloat(getComputedStyle(document.querySelector(".top")).paddingTop) > 0;
  document.documentElement.classList.toggle("standalone", !!app);
  document.documentElement.classList.toggle("short", !!app && behindClock && gap > 1 && gap < 120);
  document.documentElement.classList.toggle("homebar", !!app && !behindClock && gap >= 44 && gap < 120);   // a status bar this tall means an iPhone with a home bar
}
export function watchScreen() {
  fitScreen();
  addEventListener("resize", fitScreen);
  if (window.visualViewport) visualViewport.addEventListener("resize", fitScreen);
  addEventListener("orientationchange", () => setTimeout(fitScreen, 300));
  addEventListener("pageshow", fitScreen);
}
