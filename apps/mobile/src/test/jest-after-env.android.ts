// WHY: a sheet that closes returns a screen reader to its opener a frame later, and the cleanup after a suite's last test
// closes one too. Without this wait that frame ran after Jest had torn the suite down.
afterAll(() => {
  // WHY: `renderRouter` leaves fake timers on, under which the frame never comes.
  jest.useRealTimers();
  return new Promise((resolve) => requestAnimationFrame(resolve));
});
