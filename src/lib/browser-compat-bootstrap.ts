/** Runs in <head> before React. Prevents Radix Select/Dialog crashes on browsers without Pointer Events. */
export const browserCompatBootstrapScript = `(function () {
  var proto = typeof Element !== "undefined" ? Element.prototype : null;
  if (!proto) return;
  if (typeof proto.hasPointerCapture !== "function") {
    proto.hasPointerCapture = function () { return false; };
  }
  if (typeof proto.setPointerCapture !== "function") {
    proto.setPointerCapture = function () {};
  }
  if (typeof proto.releasePointerCapture !== "function") {
    proto.releasePointerCapture = function () {};
  }
})();`;
