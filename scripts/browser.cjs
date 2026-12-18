const { chromium } = require("playwright");
if (process.env.TOMO_CHROMIUM) {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = ({ channel, args = [], ...options } = {}) =>
    launch({
      ...options,
      executablePath: process.env.TOMO_CHROMIUM,
      args: [...args, "--enable-unsafe-swiftshader"],
    });
}
