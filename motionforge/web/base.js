/* Every look loads this first. window.LOOK already holds props, duration in seconds, width and height.
   A look defines window.draw(t): the whole picture at t seconds, whatever was drawn before. It may define window.ready,
   a promise for anything that has to finish loading. No look reads a clock or Math.random, so a frame never changes. */
const LOOK = window.LOOK;
LOOK.tall = LOOK.height > LOOK.width;
document.documentElement.classList.add(LOOK.tall ? 'tall' : 'wide');
/* These scenes were framed upright. A wide picture keeps `keep` of that height and gains the sides. */
LOOK.fov = (degrees, keep = .62) => LOOK.tall ? degrees : 2 * Math.atan(keep * Math.tan(degrees * Math.PI / 360)) * 180 / Math.PI;
/* Canvas text does not wait for its font, so every face a look declares is loaded before the first frame. */
window.fonts = () => Promise.all([...document.fonts].map((face) => face.load().catch(() => 0)));
