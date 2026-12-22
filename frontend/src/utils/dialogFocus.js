// Electron on Windows can lose the typing cursor after alert()/confirm().
if (window.rsoln?.isDesktop) {
  ['alert', 'confirm'].forEach((name) => {
    const native = window[name].bind(window);
    window[name] = (...args) => {
      const result = native(...args);
      window.rsoln.refocus();
      return result;
    };
  });
}
